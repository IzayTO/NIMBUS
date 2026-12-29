// Cada par de triángulos conecta dos secciones del pliegue.
// El sello de papel se proyecta con la misma cámara que el cielo.
const segments=18, strips=10;
export const paperVertices=2*segments*strips*6;
export const paperVS=`#version 300 es
precision highp float;
uniform mat3 uCamera, uModel;
uniform vec3 uOffset;
uniform vec2 uFlex, uFov;
uniform float uClock;
out vec3 local;
out vec2 paperUV;
flat out int strip;
const int index6[6]=int[6](0,1,2,2,1,3);
const vec2 profile[11]=vec2[11](
  vec2(0.,-.115),vec2(.057,-.006),vec2(.073,.005),vec2(.13,.007),
  vec2(.34,.023),vec2(.52,.041),vec2(.68,.056),vec2(.84,.07),
  vec2(.946,.081),vec2(1.,.115),vec2(.985,.073));
void main(){
  int quad=gl_VertexID/6, ix=index6[gl_VertexID%6];
  strip=quad%10;
  float side=quad<180?-1.:1.;
  float t=(float((quad/10)%18)+float(ix/2))/18.;
  vec2 crossSection=profile[strip+ix%2];
  float w=crossSection.x;
  float spring=side<0.?uFlex.x:uFlex.y;
  float bow=spring*w*w*(.54+.46*t);
  float ripple=.0028*w*w*sin(uClock*31.+t*11.+side*3.12)*clamp(abs(spring)*27.,.0,1.);
  float y=t*(crossSection.y+bow+ripple)+.009*t*(1.-t)*w;
  local=vec3(side*w*t*.56,y,.63-t*(1.02+.124*w+.055*(1.-smoothstep(.05,.18,w))));
  paperUV=vec2(w*side,t);
  vec3 view=transpose(uCamera)*uModel*(local-uOffset);
  // Proyección perspectiva con plano cercano dentro del pliegue.
  gl_Position=vec4(view.xy/uFov,1.002*view.z-.02002,view.z);
}`;
export const paperFS=`#version 300 es
precision highp float;
precision highp int;
in vec3 local;
in vec2 paperUV;
flat in int strip;
uniform vec3 uSun, uKey, uFill;
uniform mat3 uModel;
uniform vec4 uPaper;
out vec4 frag;
float hash21(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
  vec3 n=normalize(cross(dFdy(local),dFdx(local)));
  vec3 l=transpose(uModel)*uSun;
  float w=abs(paperUV.x), t=paperUV.y;
  float fiber=hash21(floor(local.xz*vec2(1760.,510.)));
  float grain=hash21(gl_FragCoord.xy);
  float rough=(fiber-.5)*.027+(grain-.5)*.016;
  float edge=smoothstep(.91,1.,w);
  float fold=(1.-.29*exp(-w*8.))*(1.-.076*t-.098*exp(-abs(w-.924)*37.));
  if(strip==0)fold*=mix(.32,.73,w/.057);
  if(strip==1)fold*=.84;
  if(strip==2)fold*=.96;
  if(strip>=8)fold*=strip==8?1.05:.72;
  // Sombra de contacto y luz transmitida a través de la hoja.
  float side=sign(paperUV.x);
  float shade=1.-smoothstep(.0,.35,-side*l.x)*.32*exp(-w*6.);
  float lambert=max(0.,dot(l,n));
  float trans=max(0.,dot(-l,n))*(.215+.6*edge);
  float rim=(edge*.15+.17*exp(-t*6.))*max(.0,l.z);
  float warm=uPaper.x;
  vec3 base=vec3(1.,.98,.913);
  vec3 light=mix(uFill,vec3(dot(uFill,vec3(.299,.587,.114))),.22)*(.385+.22*abs(n.y))*(.53+.47*warm) + uKey*warm*(.215+1.69*lambert+trans+rim);
  light+=vec3(.53,.66,1.)*uPaper.z;
  float crease=exp(-abs(w-.073)*390.)+exp(-abs(w-.947)*310.);
  vec3 c=base*light*fold*shade*(1.+rough+.36*crease);
  c=pow(max(vec3(0.),1.-exp(-1.54*c)),vec3(.48));
  c+=rough*.46;
  float fog=uPaper.y*(.24+.44*uPaper.w);
  frag=vec4(mix(c,vec3(.38,.39,.425)*sqrt(uFill+.04),fog),1.);
}`;

// Un rectángulo instanciado por gota, con espacio para la estela. La lente
// recibe una única textura que ya incluye tanto el cielo como el papel.
export const lensVS=`#version 300 es
precision highp float;
uniform vec4 uDrops[176];
uniform vec2 uPixel;
out vec2 vLocal;
flat out vec4 vDrop;
flat out vec4 vMotion;
void main(){
  int base=gl_InstanceID*2;
  vDrop=uDrops[base]; vMotion=uDrops[base+1];
  vec2 q=vec2((gl_VertexID&1)==1?1.:-1.,gl_VertexID>1?1.:-1.);
  float speed=length(vMotion.xy);
  float tail=min(speed*16.,2.);
  vec2 axis=normalize(vMotion.xy+vec2(.00001,-.0005));
  vec2 point=vec2(q.x*1.24,q.y*(1.46+.5*tail)-tail*.5);
  vLocal=mat2(axis.y,-axis.x,axis.x,axis.y)*point;
  vec2 pos=vDrop.xy+vLocal*vDrop.z*uPixel;
  gl_Position=vec4(2.*pos-1.,0.,1.);
}`;
export const lensFS=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vLocal;
flat in vec4 vDrop;
flat in vec4 vMotion;
uniform sampler2D uImage;
uniform vec2 uSize, uPixel, uFov;
uniform vec3 uLensSun, uTint;
uniform float uSunlight;
out vec4 frag;
void main(){
  vec2 axis=normalize(vMotion.xy+vec2(.00001,-.0005));
  float speed=length(vMotion.xy);
  vec2 q=vec2(dot(vLocal,vec2(axis.y,-axis.x)),dot(vLocal,axis));
  q.y/=1.+min(.26,speed*1.9);
  float ang=atan(q.y,q.x+.00001);
  float rad=length(q)*(.995+.057*sin(3.*ang+vDrop.w)+.032*sin(5.*ang-vDrop.w)+.11*q.y);
  float streak=smoothstep(.016,.095,speed)*(1.-smoothstep(.045,.166,abs(q.x+.05*sin(6.*q.y+vDrop.w))))*
      smoothstep(-1.-min(1.73,speed*13.),-.65,q.y)*(1.-smoothstep(-1.,-.61,q.y));
  if(rad>1.04 && streak<=.001)discard;
  vec2 uv=gl_FragCoord.xy/uSize;
  float h=sqrt(max(0.,1.-min(1.,rad*rad)));
  vec3 normal=normalize(vec3(vLocal*.86+axis*.035,h+.26));
  vec2 warp=-normal.xy*(1.21+1.63*h)*vDrop.z*uPixel;
  vec3 refr=texture(uImage,clamp(uv+warp,vec2(.001),vec2(.999))).rgb;
  vec3 front=normalize(vec3((uv*2.-1.)*uFov,1.));
  vec3 reflected=reflect(vec3(front.xy,-front.z),normal);
  vec3 env=texture(uImage,clamp(uv+reflected.xy*.32,.002,.998)).rgb;
  float fresnel=.065+.54*pow(1.-h,2.);
  float glint=pow(max(.0,dot(reflected,uLensSun)),105.);
  float caustic=pow(max(0.,dot(normalize(vLocal+.001),normalize(-uLensSun.xy+vec2(.001,.16)))),6.)*smoothstep(.59,.94,rad);
  vec3 c=mix(refr*(.97-.25*smoothstep(.64,.94,rad)),env,fresnel);
  c+=(.11+uSunlight*.97)*uTint*(glint*1.79+caustic*.62);
  c+=vec3(.15,.177,.204)*pow(max(0.,dot(normal,normalize(vec3(-.25,.66,.6)))),31.);
  float coverage=(1.-smoothstep(.87,1.02,rad))*(.34+.51*(1.-h)+.26*glint);
  frag=vec4(c,clamp((coverage+streak*.21)*vMotion.z,0.,1.));
}`;


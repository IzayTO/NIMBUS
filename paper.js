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
uniform vec3 uOffset;
uniform vec4 uArcs[4],uHue[4];
uniform int uCount;
out vec4 frag;
float hash21(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float fibers(vec2 p){
  vec2 i=floor(p),t=fract(p);
  t=t*t*(3.-2.*t);
  return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),t.x),
             mix(hash21(i+vec2(0.,1.)),hash21(i+1.),t.x),t.y);
}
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
  // La humedad sigue a la hoja y a sus fibras, incluso al flexionarse.
  float wet=0.;
  vec3 viewer=normalize(uOffset-local);
  if(uPaper.z>.001){
    vec2 grainUV=local.xz*vec2(15.,8.);
    float absorb=.62*fibers(grainUV)+.28*fibers(grainUV*3.34)+.10*fiber;
    float threshold=.91-.56*uPaper.z-.062*edge-.071*exp(-w*15.);
    wet=smoothstep(threshold-.18,threshold+.11,absorb)*sqrt(uPaper.z);
    base*=mix(vec3(1.),vec3(.825,.857,.894),wet);
    float lobe=pow(clamp(dot(reflect(-l,n),viewer),0.,1.),mix(6.,21.,wet));
    light+=uKey*warm*lobe*wet*.102;
  }
  for(int i=0;i<4;i++){
    if(i>=uCount)break;
    if(uArcs[i].w<=0.)continue;
    vec3 toFlash=transpose(uModel)*uArcs[i].xyz-local*.076;
    float d2=dot(toFlash,toFlash);
    vec3 dir=toFlash*inversesqrt(max(.000001,d2));
    float incidence=dot(n,dir);
    float scatter=.24+.97*max(0.,incidence)+(.18+.38*edge)*max(0.,-incidence);
    float glint=pow(max(0.,dot(reflect(-dir,n),viewer)),14.)*.14*wet;
    float occlusion=1.-.48*smoothstep(.0,.35,-side*dir.x)*exp(-w*6.);
    light+=mix(uHue[i].rgb,vec3(1.),.3)*(scatter+glint)*occlusion*uArcs[i].w/(1.+2.6*d2);
  }
  float crease=exp(-abs(w-.073)*390.)+exp(-abs(w-.947)*310.);
  vec3 c=base*light*fold*shade*(1.+rough+.36*crease);
  c=pow(max(vec3(0.),1.-exp(-1.54*c)),vec3(.48));
  c+=rough*.46;
  float fog=uPaper.y*(.24+.44*uPaper.w);
  frag=vec4(mix(c,vec3(.38,.39,.425)*sqrt(uFill+.04),fog),1.);
}`;

import {medium, transport} from './shaders.js';
import {channelLight} from './discharge.js';
import {segments,profile,topStart,topEnd,sheet,glTable,modelScale} from './folds.js';
const strips=profile.length-1;
export const paperVertices=2*segments*strips*6;
export const paperVS=`#version 300 es
precision highp float;
uniform mat3 uCamera, uModel;
uniform vec3 uOffset;
uniform vec2 uFlex, uFov;
uniform vec2 uTwist;
out vec2 inkUV;
flat out float wing;
out vec3 local;
out vec2 paperUV;
flat out int strip;
const int index6[6]=int[6](0,1,2,2,1,3);
const vec2 profile[11]=${glTable(profile)};
const vec2 unfolded[11]=${glTable(sheet.edge)};
const int rows=${segments};
void main(){
  int quad=gl_VertexID/6, ix=index6[gl_VertexID%6];
  strip=quad%10;
  float side=quad<rows*10?-1.:1.;
  float t=(float((quad/10)%rows)+float(ix/2))/float(rows);
  vec2 crossSection=profile[strip+ix%2];
  float w=crossSection.x;
  float spring=side<0.?uFlex.x:uFlex.y;
  // Los momentos vienen de los resortes, no del reloj del vértice.
  float torque=side<0.?uTwist.x:uTwist.y;
  float margin=smoothstep(.64,1.,w);
  float bow=spring*w*w*(.44+.56*t);
  float twist=torque*w*w*(2.*t-1.);
  float ripple=margin*torque*(.14*sin(13.*t-1.4*w)+.085*sin(22.*t+side));
  float y=t*(crossSection.y+bow+twist+ripple)+.009*t*(1.-t)*w;
  vec2 endPoint=unfolded[strip+ix%2];
  inkUV=mix(vec2(.5,${sheet.tip[1]}),vec2(.5+side*endPoint.x,endPoint.y),t);
  wing=side;
  local=vec3(side*w*t*.56,y,.63-t*(1.02+.124*w+.055*(1.-smoothstep(.05,.18,w))));
  paperUV=vec2(w*side,t);
  vec3 view=transpose(uCamera)*uModel*(local-uOffset);
  // Proyección perspectiva con plano cercano dentro del pliegue.
  gl_Position=vec4(view.xy/uFov,1.002*view.z-.02002,view.z);
}`;
export const paperFS=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2D;
uniform highp sampler2D uShadow, uInk;
uniform vec3 uEye,uDrift,uWaves;
uniform vec2 uScreen;
uniform float uExposure;
uniform bool uPainted;
uniform int uFogSteps,uQuality;
${medium}
${transport}
${channelLight}
in vec2 inkUV;
flat in float wing;
in vec3 local;
in vec2 paperUV;
flat in int strip;
uniform vec3 uKey,uFill;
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
// Inversa de la respuesta de la cámara. El material seco conserva la
// colorimetría original y la suma de radiancias precede a la curva fílmica.
const vec3 grade=vec3(1.012,1.004,.97);
const vec3 toe=vec3(.055,.04,.062);
vec3 toRadiance(vec3 c){
  vec3 x=pow(clamp((c/grade-.006*toe)/.994,0.,.955),vec3(1./.49));
  vec3 b=1.05*x-.23, a=1.67*(1.-x);
  return (b+sqrt(b*b+.96*a*x))/(2.*a);
}
// Se integra sólo el intervalo de cámara a la superficie deformada.
// Muestras deterministas para no introducir ruido en el borde de las alas.
vec3 throughCloud(vec3 paper){
  if(uFogSteps==0)return paper;
  vec3 ray=uModel*(local-uOffset)*${modelScale};
  float distanceToPaper=length(ray);
  vec3 rd=ray/distanceToPaper;
  vec2 hit=slab(uEye,safeInv(rd));
  hit.y=min(hit.y,distanceToPaper);
  if(hit.x>=hit.y)return paper;
  float mu=clamp(dot(rd,uSun),-1.,1.);
  float back=smoothstep(.36,.99,mu);
  float single=.48*hg(mu,.756)+.24*hg(mu,-.24)+.08;
  float multiple=hg(mu,.34);
  // Sólo en el trayecto corto hacia el papel. En seguimiento el ojo
  // queda más lejos de las alas. Integrar menos extinción y dispersión
  // juntas conserva el detalle de cada pliegue sin aclarar el fondo.
  float paperExtinction=extinction*mix(.73,.65,smoothstep(0.,1.,uPaper.w));
  float ds=(hit.y-hit.x)/float(uFogSteps), T=1.;
  vec3 L=vec3(0.);
  for(int i=0;i<14;i++){
    if(i>=uFogSteps||T<.003)break;
    vec3 world=uEye+rd*(hit.x+(float(i)+.5)*ds);
    vec3 p=evolving(world), wave=uWaves*(.6+.23*p.y);
    vec3 coord=p+wave;
    vec2 s=textureLod(uField,fieldUV(coord),0.).rg;
    float baseD=s.r-.55-evaporation(coord);
    if(baseD<-.125)continue;
    vec4 detail=textureLod(uNoise,(coord-uDrift)*.97,0.);
    float d=baseD+(detail.a-.5)*.125+(detail.g-.5)*.063;
    if(uQuality>0 && abs(d)<.24){
      vec3 q=(coord.zxy+uDrift.yzx*.65)*2.11+(detail.rgb-.5)*.063;
      vec4 fine=textureLod(uNoise,q,0.);
      d+=.086*(fine.a-.52)+.046*(fine.b-.5);
      if(uQuality==2)d+=.047*(textureLod(uNoise,q.yzx*2.36,0.).a-.51);
    }
    float rho=density(d);
    if(rho<.0004)continue;
    float tau=max(0.,depthAt(world+wave)+(rho-density(baseD))*.57);
    vec3 source=sunlightAt(rho,tau,single,multiple,back,p,uKey,uFill,s,detail.g);
    if(uSlots>0)source+=flash(world);
    // En primer plano, incluso dentro de un vóxel saturado, la mezcla
    // de vapor conserva filamentos por debajo de la escala del campo.
    // La modulación sólo actúa donde existe masa y sigue su advección.
    float micro=detail.b;
    if(uQuality>0 && distanceToPaper<.16){
      vec3 mixCoord=(coord-uDrift).yzx*3.57+.084*detail.rgb;
      micro=mix(micro,textureLod(uNoise,mixCoord,0.).r,.72);
    }
    float concentration=1.+(.65*smoothstep(.21,.79,micro)-.325)*
      (1.-smoothstep(.073,.158,distanceToPaper))*smoothstep(.1,.91,rho);
    float absorb=1.-exp(-paperExtinction*ds*rho*concentration);
    L+=T*absorb*source;
    T*=1.-absorb;
  }
  if(uLight>=7)return L+T*paper;
  if(T>.99995)return paper;
  vec2 q=gl_FragCoord.xy/uScreen-.5;
  vec3 hdr=L*(1.13*(1.-.33*dot(q,q))*uExposure)+T*toRadiance(paper);
  vec3 c=(hdr*(1.67*hdr+.23))/(hdr*(1.67*hdr+1.05)+.24);
  c=mix(pow(clamp(c,0.,1.),vec3(.49)),toe,.006)*grade;
  return mix(paper,c,smoothstep(0.,.012,1.-T));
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
  // Los triángulos de las dos mitades tienen arrollado opuesto.
  if(uPainted && strip>=${topStart} && strip<${topEnd} && (gl_FrontFacing==(wing<0.))){
    vec3 ink=texture(uInk,inkUV).rgb;
    base*=mix(vec3(1.),pow(ink,vec3(1.89)),.952);
  }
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
    vec3 toFlash=transpose(uModel)*uArcs[i].xyz-local*${modelScale};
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
  if(uLight>=7){
    // La tinta modifica el albedo antes de integrar la radiancia del vapor.
    // Se conserva el negro real con el Sol apagado, incluso en la fibra.
    vec2 q=gl_FragCoord.xy/uScreen-.5;
    vec3 hdr=throughCloud(c*(1.+rough*.46));
    frag=vec4(develop(hdr*1.13*(1.-.15*dot(q,q))*uExposure),1.);
    return;
  }
  c=pow(max(vec3(0.),1.-exp(-1.54*c)),vec3(.48));
  c+=rough*.46;
  frag=vec4(throughCloud(c),1.);
}`;

import {clamp,ramp} from './air.js';
import {profile,topEnd,modelScale} from './folds.js';
import {medium,transport} from './shaders.js';
import {channelLight} from './discharge.js';

const {sin,cos,exp,abs,hypot}=Math;
const capacity=80; // 2/3 s a los 120 Hz del planeador
const knot=()=>({x:0,y:0,z:0,px:0,py:0,pz:0,vx:0,vy:0,vz:0,
  rx:0,ry:0,rz:0,ux:0,uy:0,uz:0,at:0,life:0,phase:0,radius:0,
  wet:0,load:0,gain:0,curl:0,alpha:0,width:0,noise:0});

// Evaluación de paperVS en el extremo del borde de salida (t = w = 1).
// Guardamos la base de emisión en el mundo. Los puntos antiguos nunca
// vuelven a transformarse con la actitud actual del avión.
function tip(q,s,m,side){
  const flex=side<0?s.left:s.right, twist=side<0?s.twistL:s.twistR;
  const x=side*.56, z=.63-1.02-.124;
  const y=profile[topEnd][1]+flex+twist*(1+.14*sin(11.6)+.085*sin(22+side));
  q.x=s.x+modelScale*(m[0]*x+m[3]*y+m[6]*z);
  q.y=s.y+modelScale*(m[1]*x+m[4]*y+m[7]*z);
  q.z=s.z+modelScale*(m[2]*x+m[5]*y+m[8]*z);
}

class Filament {
  constructor(side){
    this.side=side;
    this.knots=Array.from({length:capacity},knot);
    this.line=new Array(capacity+1);
    this.head=knot();
    this.wind=new Float32Array(3);
    this.clear();
  }
  clear(){this.next=this.count=this.size=this.moist=this.last=0;}
  emit(p,air){
    const s=p.current,m=p.axes,t=p.clock,side=this.side;
    const q=this.knots[this.next];
    this.next=(this.next+1)%capacity;
    this.count=Math.min(capacity,this.count+1);
    tip(q,s,m,side);
    q.at=t;
    q.rx=m[0]*side;q.ry=m[1]*side;q.rz=m[2]*side;
    q.ux=m[3];q.uy=m[4];q.uz=m[5];
    // La humedad del remolino se conserva brevemente tras salir de la nube.
    const wet=air.moisture(q.x,q.y,q.z);
    this.moist+=(wet-this.moist)*(wet>this.moist?.165:.012);
    q.wet=clamp(.45*wet+.37*this.moist+.18*p.moist+(air.storm?.16:0));
    const speed=ramp(.06,.84,p.airspeed);
    const flow=air.wind(q.x,q.y,q.z,air.time-p.acc,this.wind,q.wet);
    const shear=abs(flow[1]-p.wind[1]);
    const twist=side<0?p.leftRate:p.rightRate;
    q.load=clamp(.23*abs(p.rollVelocity)+.27*abs(p.pitchVelocity)+.4*abs(s.bank)
      +.24*abs(p.pull)+.30*abs(p.path)+.52*abs(twist)+2.3*shear
      +side*(.058*p.rollVelocity+.075*p.turn));
    // Variaciones continuas a dos escalas, sin ruido aleatorio por fotograma.
    const n=air.windSample(q.x*.51+side*.31,q.y*.64+t*.52,q.z*.71-t*.42,2);
    const fine=air.windSample(q.x*1.83-t*.51,q.y*.94+side*.23,q.z*1.17+t*1.35,1);
    const vapor=.23+.29*speed+.41*q.wet+.34*q.load+.54*(n-.5)+.28*(fine-.5);
    q.gain=(.072+.43*ramp(.13,1.02,vapor))*ramp(.02,.35,vapor);
    q.life=.152+.20*q.wet+.137*q.load+.052*n+.075*(1-speed);
    q.noise=.62*n+.38*fine;
    q.phase=t*19+side*1.8+n*3.7+fine*1.85;
    q.radius=.00073+.00051*q.noise+.00034*q.wet+.00015*q.load;
    q.curl=(.0006+.0019*q.load+.0014*q.wet+.0012*speed)*(.82+.24*air.windGain);
  }
  advance(p,air,now){
    if(!this.count)return;
    const head=this.head, line=this.line;
    tip(head,p.pose,p.axes,this.side);
    head.px=head.x;head.py=head.y;head.pz=head.z;
    line[0]=head;
    // Retirar la cola disipada antes de consultar el viento. Conservamos
    // un último nodo transparente para que el extremo se afine sin cortes.
    while(this.count>1){
      const i=(this.next+capacity-this.count)%capacity;
      const last=this.knots[i],inner=this.knots[(i+1)%capacity];
      if(last.at+last.life>now||inner.at+inner.life>now)break;
      this.count--;
    }
    let size=1;
    for(let i=0;i<this.count;i++){
      const q=this.knots[(this.next+capacity-i-1)%capacity];
      const age=now-q.at;
      if(i===0){
        head.width=q.radius*.85;head.alpha=q.gain*.77;head.phase=q.phase+age*19;
      }
      if(age<=.00001)continue;
      const f=clamp(age/q.life);
      // Una edad local corta abre un claro suave en la cinta, sin unir
      // directamente dos tramos de vapor separados.
      const dt=Math.max(0,now-Math.max(q.at,this.last));
      const wind=air.wind(q.x,q.y,q.z,air.time-.5*dt,this.wind,q.wet);
      const sink=.009+.02*q.load, inward=.006+.007*q.load;
      q.x+=dt*(wind[0]-sink*q.ux-inward*q.rx);
      q.y+=dt*(wind[1]-sink*q.uy-inward*q.ry);
      q.z+=dt*(wind[2]-sink*q.uz-inward*q.rz);
      const radius=q.curl*ramp(0,.127,age)*(.55+f);
      const a=q.phase+age*(13+9*q.noise);
      const transverse=radius*(cos(a)+.29*sin(2*a));
      const rise=radius*(.74*sin(a)+.26*cos(3*a));
      q.px=q.x+transverse*q.rx+rise*q.ux;
      q.py=q.y+transverse*q.ry+rise*q.uy;
      q.pz=q.z+transverse*q.rz+rise*q.uz;
      q.width=q.radius*(1+1.38*f+.13*sin(2*a));
      q.alpha=q.gain*(.77+.23*ramp(0,.018,age))*(1-ramp(.18,1,f))*exp(-1.18*f);
      line[size++]=q;
    }
    // Omitir el extremo ya imperceptible al transferir la geometría.
    while(size>2&&line[size-2].alpha<.001&&line[size-1].alpha<.001)size--;
    this.size=size;
    this.last=now;
  }
  pack(camera,out,start){
    const m=camera.basis,e=camera.eye,line=this.line,n=this.size;
    if(n<2)return 0;
    let visible=false;
    for(let j=0;j<n;j++){
      const q=line[j],x=q.px-e[0],y=q.py-e[1],z=q.pz-e[2];
      q.vx=m[0]*x+m[1]*y+m[2]*z;
      q.vy=m[3]*x+m[4]*y+m[5]*z;
      q.vz=m[6]*x+m[7]*y+m[8]*z;
      if(q.alpha>.001&&q.vz>.003&&abs(q.vx)<q.vz*camera.fov[0]+.015
          &&abs(q.vy)<q.vz*camera.fov[1]+.015)visible=true;
    }
    if(!visible)return 0;
    let at=start,nx=0,ny=0;
    for(let i=0;i<n;i++){
      const q=line[i],a=line[Math.max(i-1,0)],b=line[Math.min(i+1,n-1)];
      // Normal a la tangente proyectada, sin dividir por la profundidad
      // cerca del ojo. Ambos triángulos comparten exactamente el borde.
      const dx=b.vx*a.vz-a.vx*b.vz,dy=b.vy*a.vz-a.vy*b.vz;
      const len=hypot(dx,dy);
      if(len>1e-11){
        const inv=(ny*dx-nx*dy<0?-1:1)/len;
        nx=-dy*inv;ny=dx*inv;
      }
      for(let k=-1;k<=1;k+=2){
        out[at++]=q.px;out[at++]=q.py;out[at++]=q.pz;out[at++]=k*q.width;
        out[at++]=nx;out[at++]=ny;out[at++]=q.alpha;out[at++]=q.phase;
      }
    }
    return n*2;
  }
}

export class Vortices {
  constructor(){
    this.left=new Filament(-1);this.right=new Filament(1);
    this.buffer=new Float32Array((capacity+1)*4*8);
  }
  clear(){this.left.clear();this.right.clear();}
  emit(p,air){this.left.emit(p,air);this.right.emit(p,air);}
  advance(p,air,t){this.left.advance(p,air,t);this.right.advance(p,air,t);}
  pack(camera){
    this.a=this.left.pack(camera,this.buffer,0);
    this.b=this.right.pack(camera,this.buffer,this.a*8);
    return this.a+this.b;
  }
}

// Sólo se integra la transmitancia hasta cada nodo visible. El atlas solar
// y el campo eléctrico son los de la escena, sin una segunda marcha de pantalla.
export const wakeVS=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2D;
layout(location=0) in vec4 center;
layout(location=1) in vec4 ribbon;
uniform sampler2D uShadow;
uniform vec3 uEye,uDrift,uWaves,uKey,uFill;
uniform mat3 uCamera;
uniform vec2 uFov,uScreen;
uniform int uSteps;
uniform float uExposure,uAttenuation;
${medium}
${transport}
${channelLight}
out highp vec4 tint;
out highp vec2 fiber;

float transmission(vec3 rd,float d) {
  vec2 hit=slab(uEye,safeInv(rd));
  float path=min(hit.y,d)-hit.x;
  if(path<=0.)return 1.;
  float ds=path/float(uSteps), mass=0.;
  for(int i=0;i<9;i++){
    if(i>=uSteps)break;
    vec3 p=evolving(uEye+rd*(hit.x+(float(i)+.5)*ds));
    p+=uWaves*(.6+.23*p.y);
    float rho=textureLod(uField,fieldUV(p),0.).r-.55-evaporation(p);
    if(rho<-.125)continue;
    vec4 grain=textureLod(uNoise,(p-uDrift)*.97,0.);
    mass+=density(rho+(grain.a-.5)*.125+(grain.g-.5)*.063);
  }
  return exp(-mass*ds*extinction*uAttenuation);
}
void main(){
  vec3 ray=center.xyz-uEye;
  vec3 v=transpose(uCamera)*ray;
  float width=max(abs(center.w),3.4*max(.001,v.z)*uFov.y/uScreen.y);
  float edge=sign(center.w);
  gl_Position=vec4((v.xy+ribbon.xy*width*edge)/uFov,1.002*v.z-.02002*${modelScale},v.z);
  fiber=vec2(edge,ribbon.w);
  tint=vec4(0.);
  if(v.z<=.003||ribbon.z<.001||any(greaterThan(abs(v.xy),uFov*v.z+.024)))return;
  float dist=length(ray);
  vec3 rd=ray/max(.0001,dist);
  float T=transmission(rd,dist);
  vec2 hit=slab(center.xyz,safeInv(uSun));
  float tau=hit.y>hit.x?depthAt(center.xyz+hit.x*uSun):0.;
  float mu=clamp(dot(rd,uSun),-1.,1.);
  float forward=hg(mu,.48);
  vec3 c=uFill*(.13+.32*exp(-tau*.14))+uKey*(1.12+.56*forward)*exp(-tau*.74);
  if(uSlots>0)c+=flash(center.xyz)*.83;
  c*=uExposure;
  if(uLight>=7)c=develop(c);
  else c=pow((c*(1.67*c+.23))/(c*(1.67*c+1.05)+.24),vec3(.49));
  float alpha=ribbon.z*T*abs(center.w)/width;
  tint=vec4(c,alpha*smoothstep(.005,.042,v.z)*(.94+.16*min(1.,forward)));
}`;

export const wakeFS=`#version 300 es
precision highp float;
in highp vec4 tint;
in highp vec2 fiber;
out vec4 frag;
void main(){
  float x=fiber.x;
  float core=x+.084*sin(2.*fiber.y);
  float curl=x-.29*cos(fiber.y);
  float profile=.68*exp(-15.*core*core)+.23*exp(-3.8*x*x)+.145*exp(-32.*curl*curl);
  frag=vec4(tint.rgb,tint.a*profile*(1.-smoothstep(.71,1.,abs(x))));
}`;

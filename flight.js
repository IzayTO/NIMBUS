import {Vortices} from './vortices.js';
import {modelScale} from './folds.js';
import {clamp,ramp} from './air.js';

const {sin,cos,atan2,exp,abs,hypot}=Math, H=1/120;
const damp=(a,b,k,dt)=>a+(b-a)*(1-exp(-k*dt));
const wrap=a=>atan2(sin(a),cos(a));
function axes(m,yaw,pitch,bank){
  const x=sin(yaw),z=cos(yaw),u=cos(pitch),v=sin(pitch),a=cos(bank),b=sin(bank);
  m[0]=z*a+x*v*b;m[1]=-u*b;m[2]=x*a-z*v*b;
  m[3]=z*b-x*v*a;m[4]=u*a;m[5]=x*b+z*v*a;
  m[6]=x*u;m[7]=v;m[8]=-z*u;
}
const makePose=()=>({x:0,y:0,z:0,yaw:0,bank:0,pitch:0,left:0,right:0,twistL:0,twistR:0});

export class Glider {
  constructor(){
    this.current=makePose();this.previous=makePose();this.pose=makePose();
    this.axes=new Float32Array(9);this.offset=new Float32Array(3);
    this.wind=new Float32Array(3);this.tip=new Float32Array(3);
    this.flex=new Float32Array(2);this.twist=new Float32Array(2);
    this.keys=new Set();
    this.active=false;
  }
  launch(air){
    this.wake?.clear();
    const s=this.current;
    Object.assign(s,makePose());
    // Buscar una columna real de condensación para el primer cruce, incluso
    // cuando el usuario escoge una semilla asimétrica o de nubes bajas.
    let best=-Infinity;
    for(let i=-9;i<=9;i++)for(let j=-10;j<=12;j++){
      let score=0;
      for(let k=-5;k<=5;k++)score+=air.local(i*.16,j*.12,k*.22);
      score-=.19*abs(i+2)+.12*abs(j-2);
      if(score>best){best=score;s.x=i*.16;s.y=j*.12;}
    }
    Object.assign(this.zone={},air.bounds);
    const zone=this.zone;
    s.z=zone.z+zone.rz+1.96;
    s.x-=.17;s.y+=.066;
    if(air.settings.family==='original'&&air.settings.number===782531){
      s.x=-.74;s.y=.43;s.z=3.77;
    }
    this.turnBack=0;
    Object.assign(this.previous,s);Object.assign(this.pose,s);
    this.recovering=false;this.v=.47;this.path=-.054;this.rollVelocity=this.pitchVelocity=0;
    this.turn=this.pull=this.leftRate=this.rightRate=0;
    this.torqueL=this.torqueR=0;
    this.cruise=air.settings.speed??1;this.airspeed=this.v*this.cruise;
    this.compliance=air.settings.flexibility??1.5;
    this.acc=this.follow=this.targetView=this.clock=0;
    this.pov=air.settings.pov??1;
    this.camPitch=this.camBank=this.trailYaw=0;
    this.wetness=this.moist=0;this.sun=1;this.active=true;
    this.release();
  }
  release(){this.stickX=this.stickY=0;this.keys.clear()}
  stick(x,y){this.stickX=x;this.stickY=y}
  toggle(){this.targetView=1-this.targetView}
  step(air){
    const s=this.current, keys=this.keys;
    Object.assign(this.previous,s);
    if(this.wake){
      axes(this.axes,s.yaw,s.pitch,s.bank);
      this.wake.emit(this,air);
    }
    this.clock+=H;
    const right=+(keys.has('d')||keys.has('arrowright'))-+(keys.has('a')||keys.has('arrowleft'));
    const up=+(keys.has('w')||keys.has('arrowup'))-+(keys.has('s')||keys.has('arrowdown'));
    let inputX=clamp(right+this.stickX,-1,1),inputY=clamp(up+this.stickY,-1,1);
    // La elipse sigue la envolvente de la nube. Un cambio de semilla
    // desplaza sus límites durante el vuelo, no la posición del piloto.
    const zone=this.zone, limits=air.bounds;
    for(const k in zone)zone[k]=damp(zone[k],limits[k],1.58,H);
    const rx=zone.rx+1.84, rz=zone.rz+2.63;
    const dx=s.x-zone.x,dz=s.z-zone.z;
    const radius=hypot(dx/rx,dz/rz);
    const danger=ramp(.71,.98,radius);
    const heading=wrap(atan2(-dx,dz)-s.yaw);
    const outward=ramp(1.29,2.46,abs(heading));
    if(radius<.67||abs(heading)<2.09)this.turnBack=0;
    else if(!this.turnBack&&abs(heading)>2.48){
      this.turnBack=abs(inputX)>.12?Math.sign(inputX):(heading<0?-1:1);
    }
    const side=this.turnBack||Math.sign(heading);
    const avoid=danger*outward*(1-.83*inputX*inputX);
    // En los virajes mantenidos se sigue admitiendo corrección manual.
    // Al alejarse, la asistencia tiene autoridad suficiente para volver.
    inputX=clamp(inputX*(1-.88*avoid)+side*avoid,-1,1);
    const lower=zone.bottom-1.06, upper=zone.top+1.19;
    const upAssist=ramp(lower+.82,lower,s.y);
    const downAssist=ramp(upper-.82,upper,s.y);
    inputY=inputY*(1-Math.max(upAssist,downAssist))+.64*(upAssist-downAssist);
    this.turn=damp(this.turn,inputX,11.7,H);
    this.pull=damp(this.pull,inputY,10.2,H);
    const w=air.wind(s.x,s.y,s.z,air.time-this.acc+H,this.wind,this.moist);
    const gust=w[1]-.018*air.windGain;
    const bankTarget=.76*this.turn+.25*w[0]+.08*gust;
    this.rollVelocity+=(72*(bankTarget-s.bank)-14.4*this.rollVelocity)*H;
    s.bank=clamp(s.bank+this.rollVelocity*H,-.9,.9);

    // El morro responde al mando antes que la trayectoria. Una reserva de
    // sustentación compensa alabeo y tirones largos, sin fijar la velocidad.
    const g=.43,v=this.v,low=1-ramp(.26,.42,v);
    const trim=-.026+.021*cos(this.clock*.68);
    const demand=trim+this.pull*.82-.24*low+.21*gust;
    this.recovering=v<.305||s.pitch-this.path>.39;
    const goal=clamp(demand,this.path-.31,this.path+(this.recovering?.115:.33));
    this.pitchVelocity+=H*(78*(goal-s.pitch)-15.8*this.pitchVelocity);
    s.pitch=clamp(s.pitch+this.pitchVelocity*H,-.95,.87);
    const alpha=s.pitch-this.path;
    const stall=ramp(.29,.56,abs(alpha));
    const bankCos=cos(s.bank);
    const trimLift=g*cos(this.path)/bankCos;
    const natural=v*v*clamp(1.46+8.6*alpha,-.95,3.9)*(1-.77*stall);
    const lift=.32*natural+.68*(trimLift+2.88*(alpha-.031));
    const drag=v*v*(.127+.84*alpha*alpha+.105*s.bank*s.bank+.45*stall);
    const support=.016+(.51-v)*1.74+Math.max(0,sin(this.path))*.32+.21*low;
    this.v=clamp(v+H*(support-drag-g*sin(this.path)),.235,.83);
    this.path=clamp(this.path+H*(lift*bankCos-g*cos(this.path))/v,-.98,.91);
    const yawRate=.84*this.turn+.66*g*Math.tan(s.bank)/Math.max(.36,v)+.34*avoid*side;
    s.yaw+=H*(yawRate+.021*w[0]);
    // v es la velocidad equivalente del planeador asistido. Mantener la
    // reserva de sustentación y la autoridad de giro al volar despacio.
    this.cruise=damp(this.cruise,air.settings.speed??1,3.85,H);
    this.airspeed=this.v*this.cruise;
    const drift=Math.min(1,Math.sqrt(this.cruise));
    let vx=this.airspeed*cos(this.path)*sin(s.yaw)+w[0]*drift;
    let vz=-this.airspeed*cos(this.path)*cos(s.yaw)+w[2]*drift;
    // Frenar sólo la componente exterior. El avión puede deslizarse en
    // tangente. Con el límite encogido se recupera la región sin cortes.
    if(radius>.71){
      let nx=dx/(rx*rx),nz=dz/(rz*rz);
      const inv=1/hypot(nx,nz);nx*=inv;nz*=inv;
      const brake=Math.max(0,vx*nx+vz*nz)*ramp(.71,1,radius)+.35*ramp(.96,1.22,radius);
      vx-=nx*brake;vz-=nz*brake;
    }
    let vy=this.airspeed*sin(this.path)+.68*w[1]*drift;
    vy-=Math.max(0,vy)*downAssist+Math.min(0,vy)*upAssist;
    vy+=.18*(upAssist-downAssist);
    s.x+=H*vx;s.z+=H*vz;s.y+=H*vy;

    // Dos resortes amortiguados, con velocidad local y gradiente transversal.
    this.compliance=damp(this.compliance,air.settings.flexibility??1.5,5,H);
    const load=this.airspeed*this.airspeed, soft=this.compliance;
    for(let side=-1;side<=1;side+=2){
      const tip=air.wind(s.x+side*.27*cos(s.yaw),s.y-.08*side*sin(s.bank),s.z+side*.27*sin(s.yaw),air.time,this.tip,this.moist);
      const k=side<0?'left':'right', r=side<0?'leftRate':'rightRate';
      const pulse=air.windSample(s.x*.38+side*.104,s.y*.31+this.clock*.29,s.z*.26+this.clock*.63,2)-.5;
      const gradient=tip[1]-w[1];
      const shear=side*(.012*this.rollVelocity+.066*tip[0]);
      const pressure=.026*lift+.031*load+.145*tip[1]+.20*gradient+shear+.019*this.pitchVelocity;
      const eddy=pulse*air.windGain*(.037+.057*this.airspeed+.115*abs(gust)+.04*stall+.028*this.moist);
      const target=.157*Math.tanh((pressure+eddy)*soft/.157);
      this[r]+=H*((306-24*soft)*(target-s[k])-14*this[r]);
      s[k]=clamp(s[k]+H*this[r],-.155,.178);
      // El borde de salida responde al gradiente y al cambio de carga
      // con su propio desfase. El vértice de la quilla permanece fijo.
      const twist=side<0?'twistL':'twistR', rate=side<0?'torqueL':'torqueR';
      const moment=soft*(.058*gradient+.28*eddy+shear*.27)+.024*this[r];
      this[rate]+=H*(520*(.035*Math.tanh(moment/.035)-s[twist])-19*this[rate]);
      s[twist]+=this[rate]*H;
    }
  }
  update(dt,aspect,camera,air,playing){
    if(air.settings.vortices){
      if(!this.wake)this.wake=new Vortices();
    }else if(this.wake)this.wake=null;
    if(playing){
      this.acc+=Math.min(dt,.1);
      while(this.acc>=H){this.step(air);this.acc-=H;}
    }
    const p=this.pose,a=this.previous,b=this.current,f=clamp(this.acc/H);
    for(const key in p)p[key]=a[key]+f*(b[key]-a[key]);
    this.flex[0]=p.left;this.flex[1]=p.right;
    this.twist[0]=p.twistL;this.twist[1]=p.twistR;
    axes(this.axes,p.yaw,p.pitch,p.bank);
    // Fecha de la pose interpolada, no del siguiente paso de física.
    if(this.wake&&playing)this.wake.advance(this,air,Math.max(0,this.clock-H+this.acc));
    this.follow=damp(this.follow,this.targetView,5.6,dt);
    if(abs(this.follow-this.targetView)<.001)this.follow=this.targetView;
    const follow=ramp(0,1,this.follow);
    if(playing){
      this.camPitch=damp(this.camPitch,p.pitch,10,dt);
      this.camBank=damp(this.camBank,p.bank,9,dt);
      this.trailYaw=damp(this.trailYaw,p.yaw,7.2,dt);
    }
    const vf=.527+.42*(1-ramp(.43,1.77,aspect))+.07*(this.v-.47);
    // El valor es la amplitud lineal del encuadre a igual distancia.
    // La posición y el brazo de seguimiento dependen sólo del vf original.
    const desired=clamp(air.settings.pov??1,1,1.2);
    this.pov=damp(this.pov,desired,19,dt);
    if(abs(this.pov-desired)<.00012)this.pov=desired;
    const spread=vf*(1+(this.pov-1)*(1-follow));
    camera.fov[0]=spread*aspect;camera.fov[1]=spread;
    const sideView=follow*(this.trailYaw-p.yaw);
    const cameraPitch=p.pitch+clamp(this.camPitch-p.pitch,-.085,.085)*(.34+.62*follow)-follow*.158;
    const cameraRoll=(1-.69*follow)*(.43*p.bank+.49*this.camBank);
    axes(camera.basis,p.yaw+sideView,cameraPitch,cameraRoll);
    const away=Math.max(2.4,1.81/(vf*aspect));
    const o=this.offset;
    o[0]=-sin(sideView)*away*follow;
    o[1]=(.57*vf)*(1-follow)+(.192+.32*vf)*away*follow;
    o[2]=-.4+( .4-away)*follow;
    for(let i=0;i<3;i++){
      const pos=i===0?p.x:i===1?p.y:p.z;
      camera.eye[i]=pos+modelScale*(o[0]*this.axes[i]+o[1]*this.axes[i+3]+o[2]*this.axes[i+6]);
    }
    const humidity=.6*air.moisture(...camera.eye)+.4*air.moisture(p.x,p.y,p.z);
    this.inVapor=humidity>.009;
    this.moist=damp(this.moist,humidity,6,dt);
    if(!air.settings.water)this.wetness=0;
    else if(playing)this.wetness=damp(this.wetness,this.moist,
      this.moist>this.wetness?.89:.098+.13*this.sun+.11*this.airspeed,dt);
    this.sun=damp(this.sun,air.sunlight(p.x,p.y,p.z,camera.sun),8,dt);
    camera.moving=playing||this.follow!==this.targetView||(follow<1&&this.pov!==desired);
    return camera.moving;
  }
}


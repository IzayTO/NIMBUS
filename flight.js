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
const makePose=()=>({x:0,y:0,z:0,yaw:0,bank:0,pitch:0,left:0,right:0});

export class Glider {
  constructor(){
    this.current=makePose();this.previous=makePose();this.pose=makePose();
    this.axes=new Float32Array(9);this.offset=new Float32Array(3);
    this.wind=new Float32Array(3);this.tip=new Float32Array(3);
    this.flex=new Float32Array(2);
    this.keys=new Set();
    this.active=false;
  }
  launch(air){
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
    s.z=air.ocean?5.7:3.77;
    s.y+=air.ocean?.83:.10;
    if(air.settings.family==='original'){s.x=-.74;s.y=air.ocean?1.46:.43;}
    // Compensar la deriva media durante la aproximación sobre el océano.
    if(air.ocean){s.x-=.54;s.pitch=-.106;}
    Object.assign(this.previous,s);Object.assign(this.pose,s);
    this.recovering=false;this.v=.47;this.path=air.ocean?-.176:-.054;this.rollVelocity=this.pitchVelocity=0;
    this.turn=this.pull=this.leftRate=this.rightRate=0;
    this.acc=this.follow=this.targetView=this.clock=0;
    this.camPitch=this.camBank=this.trailYaw=0;
    this.moist=0;this.sun=1;this.active=true;
    this.release();
  }
  release(){this.stickX=this.stickY=0;this.keys.clear()}
  stick(x,y){this.stickX=x;this.stickY=y}
  toggle(){this.targetView=1-this.targetView}
  step(air){
    const s=this.current, keys=this.keys;
    Object.assign(this.previous,s);
    this.clock+=H;
    const right=+(keys.has('d')||keys.has('arrowright'))-+(keys.has('a')||keys.has('arrowleft'));
    const up=+(keys.has('w')||keys.has('arrowup'))-+(keys.has('s')||keys.has('arrowdown'));
    let inputX=clamp(right+this.stickX,-1,1),inputY=clamp(up+this.stickY,-1,1);
    const dist=hypot(s.x,s.z);
    if(!air.ocean && abs(inputX)<.025 && dist>3.8){
      const error=wrap(atan2(-s.x,s.z)-s.yaw);
      inputX=clamp(error*1.35,-.84,.84)*ramp(3.8,5.8,dist);
    }
    this.turn=damp(this.turn,inputX,5,H);
    this.pull=damp(this.pull,inputY,4.6,H);
    const w=air.wind(s.x,s.y,s.z,air.time-this.acc+H,this.wind);
    const gust=w[1]-.018;
    const bankTarget=this.turn*.96+w[0]*.25+sin(this.clock*3.65)*gust*.14;
    this.rollVelocity+=(17*(bankTarget-s.bank)-6.8*this.rollVelocity)*H;
    s.bank=clamp(s.bank+this.rollVelocity*H,-1.13,1.13);

    // Ecuaciones de planeo en unidades de escena. La gravedad intercambia
    // altura por velocidad. El ángulo de ataque cae al recuperar el planeo.
    const g=.43, v=this.v, low=1-ramp(.23,.407,v);
    const floor=air.ocean?-2.79:-1.47;
    const assist=ramp(floor+.46,floor-.74,s.y)*.47-ramp(2.1,3.75,s.y)*.38;
    const trim=-.074+.035*Math.cos(this.clock*.63)-(air.ocean?.178*(1-ramp(3,10,this.clock)):0);
    const desired=clamp(trim+this.pull*.74+assist-.41*low,-.89,.69);
    if(v<.29 || s.pitch-this.path>.34)this.recovering=true;
    if(v>.459 && s.pitch-this.path<.18)this.recovering=false;
    const demand=desired+.09*(1-low)+.033*abs(s.bank)+gust*.26;
    const goal=this.recovering?Math.min(-.08,this.path+.12):clamp(demand,this.path-.16,this.path+.265);
    this.pitchVelocity+=(14.7*(goal-s.pitch)-6.5*this.pitchVelocity)*H;
    s.pitch=clamp(s.pitch+this.pitchVelocity*H,-.98,.87);
    // En una pérdida, alinear el morro con el flujo antes de levantarlo.
    if(this.recovering){
      s.pitch=damp(s.pitch,this.path+.123,8,H);
      this.pitchVelocity*=exp(-6*H);
    }
    const alpha=s.pitch-this.path;
    const stall=ramp(.275,.59,abs(alpha));
    const lift=v*v*clamp(1.08+9.2*alpha,-1.08,3.86)*(1-.84*stall);
    const drag=v*v*(.127+.84*alpha*alpha+.12*s.bank*s.bank+.47*stall);
    this.v=clamp(v+(-drag-g*sin(this.path))*H,.156,1.13);
    this.path=clamp(this.path+H*(lift*cos(s.bank)-g*cos(this.path))/v,-1.14,.90);
    s.yaw+=H*(Math.max(.115,lift)*sin(s.bank)/(v*Math.max(.62,cos(this.path)))+.018*w[0]);
    const floorLift=.19*ramp(floor+.3,floor-1,s.y)+.86*Math.max(0,floor-.57-s.y);
    s.x+=H*(this.v*cos(this.path)*sin(s.yaw)+w[0]);
    s.z+=H*(-this.v*cos(this.path)*cos(s.yaw)+w[2]);
    s.y+=H*(this.v*sin(this.path)+w[1]+floorLift-.14*ramp(2.36,3.7,s.y)-.64*Math.max(0,s.y-3.5));

    // Dos resortes amortiguados, con velocidad local y gradiente transversal.
    for(let side=-1;side<=1;side+=2){
      const tip=air.wind(s.x+side*.27*cos(s.yaw),s.y-.08*side*sin(s.bank),s.z+side*.27*sin(s.yaw),air.time,this.tip);
      const k=side<0?'left':'right', r=side<0?'leftRate':'rightRate';
      const pulse=air.noise(s.x*.38+side*.104,s.y*.31+this.clock*.29,s.z*.26+this.clock*.63,2)-.5;
      const pressure=.036*lift+.042*v*v+.154*tip[1]+side*(.022*this.rollVelocity+.043*tip[0])+.021*this.pitchVelocity;
      const target=clamp(pressure+pulse*(.016+.036*v+.093*abs(gust)+.05*stall),-.058,.109);
      this[r]+=H*(340*(target-s[k])-13*this[r]);
      s[k]+=H*this[r];
    }
  }
  update(dt,aspect,camera,air,playing){
    if(playing){
      this.acc+=Math.min(dt,.1);
      while(this.acc>=H){this.step(air);this.acc-=H;}
    }
    const p=this.pose,a=this.previous,b=this.current,f=clamp(this.acc/H);
    for(const key in p)p[key]=a[key]+f*(b[key]-a[key]);
    this.flex[0]=p.left;this.flex[1]=p.right;
    axes(this.axes,p.yaw,p.pitch,p.bank);
    this.follow=damp(this.follow,this.targetView,5.6,dt);
    if(abs(this.follow-this.targetView)<.001)this.follow=this.targetView;
    const follow=ramp(0,1,this.follow);
    this.camPitch=damp(this.camPitch,p.pitch,10,dt);
    this.camBank=damp(this.camBank,p.bank,9,dt);
    this.trailYaw=damp(this.trailYaw,p.yaw,5,dt);
    const vf=.527+.42*(1-ramp(.43,1.77,aspect))+.07*(this.v-.47);
    camera.fov[0]=vf*aspect;camera.fov[1]=vf;
    const sideView=follow*(this.trailYaw-p.yaw);
    const cameraPitch=p.pitch+clamp(this.camPitch-p.pitch,-.085,.085)*(.34+.62*follow)-follow*.158;
    const cameraRoll=(1-.69*follow)*(.62*p.bank+.38*this.camBank);
    axes(camera.basis,p.yaw+sideView,cameraPitch,cameraRoll);
    const away=Math.max(2.4,1.81/(vf*aspect));
    const o=this.offset;
    o[0]=-sin(sideView)*away*follow;
    o[1]=(.57*vf)*(1-follow)+(.192+.32*vf)*away*follow;
    o[2]=-.4+( .4-away)*follow;
    for(let i=0;i<3;i++){
      const pos=i===0?p.x:i===1?p.y:p.z;
      camera.eye[i]=pos+.076*(o[0]*this.axes[i]+o[1]*this.axes[i+3]+o[2]*this.axes[i+6]);
    }
    const humidity=.6*air.moisture(...camera.eye)+.4*air.moisture(p.x,p.y,p.z);
    this.moist=damp(this.moist,humidity,6,dt);
    this.sun=damp(this.sun,air.sunlight(p.x,p.y,p.z,camera.sun),8,dt);
    camera.moving=playing||this.follow!==this.targetView;
    return camera.moving;
  }
}

const MAX=88;
export class Lens {
  constructor(){
    this.list=Array.from({length:MAX},()=>({r:0}));
    this.buffer=new Float32Array(MAX*8);
    this.clear();
  }
  clear(){
    for(const d of this.list)d.r=0;
    this.credit=this.count=this.cover=0;
  }
  advance(dt,plane,air,aspect,lite){
    const max=lite?52:MAX, wet=plane.moist,v=plane.v;
    const width=Math.max(1,aspect), height=Math.max(1,1/aspect);
    const flow=plane.wind[0]*cos(plane.pose.yaw)+plane.wind[2]*sin(plane.pose.yaw);
    const sideways=flow*.37+sin(plane.pose.bank)*.032;
    this.credit=wet>.02?Math.min(3,this.credit+dt*wet*(20+v*37)):0;
    let total=0, count=0;
    for(let i=0;i<MAX;i++){
      const d=this.list[i];
      if(d.r<=0)continue;
      d.age+=dt;
      const dry=1-ramp(.02,.42,wet);
      const evaporate=dry*d.dryRate+(d.age>d.life||i>=max ? .88 : .026);
      d.r-=dt*evaporate*(.011+.33*d.r);
      if(d.r<=.0014){d.r=0;continue}
      const slide=ramp(.009,.041,d.r);
      d.vx=damp(d.vx,(sideways+(.42*v+.056)*(d.x-.5))*slide,3,dt);
      d.vy=damp(d.vy,(-.037+plane.wind[1]*.12+(d.y-.42)*v*.46)*slide,4,dt);
      d.x+=dt*d.vx/width;d.y+=dt*d.vy/height;
      if(d.x<-.055||d.x>1.055||d.y<-.05||d.y>1.05){d.r=0;continue}
      for(let j=0;j<i;j++){
        const other=this.list[j];
        if(other.r<=0)continue;
        const x=(other.x-d.x)*width,y=(other.y-d.y)*height;
        if(x*x+y*y<.58*(other.r+d.r)**2){
          const m=d.r*d.r+other.r*other.r;
          d.x+=x/width*other.r*other.r/m; d.y+=y/height*other.r*other.r/m;
          d.r=Math.min(.052,Math.sqrt(m));
          other.r=0;
        }
      }
    }
    for(const d of this.list)total+=Math.PI*d.r*d.r;
    for(const d of this.list){
      if(!d.r&&this.credit>=1&&total<.078*aspect*height*height&&count<max){
        this.credit--;
        d.x=.015+Math.random()*.97;d.y=.023+Math.random()*.954;
        if(Math.abs(d.x-.5)<.19 && Math.abs(d.y-.5)<.18)d.x=d.x<.5?d.x*.47:.55+.45*d.x;
        d.r=(.003+.036*Math.random()**1.37)*(1+.16*(aspect<.65||aspect>1.6));
        d.vx=d.vy=d.age=0; d.life=2+Math.random()*6;
        d.dryRate=.20+Math.random()*.77;d.seed=Math.random()*6.28;
        total+=Math.PI*d.r*d.r;
      }
      if(!d.r)continue;
      const k=count++*8,b=this.buffer;
      b[k]=d.x; b[k+1]=d.y; b[k+2]=d.r*ramp(0,.17,d.age+.012); b[k+3]=d.seed;
      b[k+4]=d.vx; b[k+5]=d.vy; b[k+6]=ramp(.001,.008,d.r); b[k+7]=d.age;
    }
    this.count=count;
    this.cover=total/(width*height);
  }
}


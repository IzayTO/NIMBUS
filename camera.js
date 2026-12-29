// Cámara orbital con una trayectoria guiada y un único punto de atención.
// Los objetivos se interpolan en segundos para conservar el tacto a distintos FPS.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const smooth=x=>(x=clamp(x,0,1),x*x*(3-2*x));
const {sin,cos,abs}=Math;
const initial=()=>({yaw:0,pitch:0,distance:8.6,x:0,y:0,z:0,az:.063,alt:.145});

export class Camera {
  constructor(){
    this.eye=new Float32Array(3);
    this.sun=new Float32Array(3);
    this.basis=new Float32Array(9);
    this.fov=new Float32Array(2);
    this.reset();
  }
  reset(){
    this.mode='orbit';
    this.current=initial();
    this.goal=initial();
    this.flight=0;
    this.moving=this.sunMoving=false;
    this.update(0,1,false);
  }
  select(mode) {
    if(this.mode===mode)return;
    this.flight=0;
    if(mode==='fly')this.goal.x=this.goal.y=this.goal.z=0;
    this.mode=mode;
  }
  drag(dx,dy,w,h){
    const unit=Math.min(w,h);
    const a=this.goal;
    if(this.mode==='sun'){
      // Ajustes finos al cruzar la corona y giros amplios para luz frontal.
      const separation=abs(Math.atan2(sin(a.az+a.yaw),cos(a.az+a.yaw)));
      const gain=.79+3.15*smooth((separation-.06)/.78);
      a.az+=dx*gain/unit;
      a.alt=clamp(a.alt-dy*1.26/unit,-.075,1.5);
    } else {
      const speed=this.mode==='fly'?1.28:2.94;
      a.yaw-=dx*speed/unit;
      a.pitch=clamp(a.pitch+dy*speed*.72/unit,-1.56,1.56);
    }
  }
  zoom(ratio){
    if(this.mode!=='orbit')return;
    this.goal.distance=clamp(this.goal.distance*ratio,.055,28);
  }
  pan(dx,dy,w,h){
    if(this.mode!=='orbit')return;
    const a=this.goal,m=this.basis;
    const sx=-dx*2*this.fov[0]*a.distance/w, sy=dy*2*this.fov[1]*a.distance/h;
    a.x=clamp(a.x+m[0]*sx+m[3]*sy,-9,9);
    a.y=clamp(a.y+m[1]*sx+m[4]*sy,-7,7);
    a.z=clamp(a.z+m[2]*sx+m[5]*sy,-8,8);
  }
  update(dt,aspect,playing){
    const a=this.goal, c=this.current;
    const flying=playing && this.mode==='fly';
    if(flying){
      const t=this.flight+=dt;
      a.yaw+=dt*(.082+.028*cos(.34*t));
      a.pitch=clamp(a.pitch+.073*cos(t*.31)*dt,-1.05,1.20);
      const path=6.57+1.67*cos(t*.29)+.48*cos(t*.51);
      a.distance+=(path-a.distance)*(1-Math.exp(-dt*1.5));
    }
    const k=1-Math.exp(-dt*14.8);
    this.moving=flying;
    this.sunMoving=false;
    for(const key in a) {
      const error=a[key]-c[key];
      const inMotion=abs(error)>.000055;
      if(inMotion) {
        if(key==='az'||key==='alt')this.sunMoving=true;
        else this.moving=true;
      }
      c[key]=inMotion?c[key]+k*error:a[key];
    }
    const x=sin(c.yaw), z=cos(c.yaw), v=sin(c.pitch), u=cos(c.pitch), d=c.distance;
    const wide=smooth((aspect-.79)/.57);
    this.eye[0]=c.x+d*x*u; this.eye[1]=c.y+d*v+.19*wide; this.eye[2]=c.z+d*z*u;
    const m=this.basis;
    m[0]=z; m[1]=0; m[2]=-x;
    m[3]=-x*v; m[4]=u; m[5]=-z*v;
    m[6]=-x*u; m[7]=-v; m[8]=-z*u;
    this.sun[0]=sin(c.az)*cos(c.alt);
    this.sun[1]=sin(c.alt);
    this.sun[2]=-cos(c.az)*cos(c.alt);
    this.fov[1]=Math.max(2.45/aspect,2.3+.39*wide)/8.6;
    this.fov[0]=this.fov[1]*aspect;
  }
}

export function gestures(canvas,camera,{tap,begin,wake,stick}){
  const pointers=new Map();
  let tapId=null, stamp=0, startX=0, startY=0;
  const gap=()=>{
    const [a,b]=pointers.values();
    return Math.max(4,Math.hypot(a.x-b.x,a.y-b.y));
  };
  function start(e) {
    if((e.button!==0 && e.button!==2) || pointers.size>=(camera.mode==='paper'?1:2))return;
    e.preventDefault();
    if(begin()===false)return;
    if(pointers.size===0){
      stamp=performance.now(); tapId=e.pointerId;
      startX=e.clientX; startY=e.clientY;
    } else tapId=null;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey});
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }
  function move(e) {
    const p=pointers.get(e.pointerId);
    if(!p)return;
    if(e.pointerType==='mouse' && !(e.buttons&3)){end(e);return;}
    e.preventDefault();
    const dx=e.clientX-p.x, dy=e.clientY-p.y;
    if(Math.hypot(startX-e.clientX,startY-e.clientY)>6)tapId=null;
    const oldGap=pointers.size===2?gap():0;
    p.x=e.clientX; p.y=e.clientY;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(camera.mode==='paper'){
      const range=Math.max(43,Math.min(100,Math.min(w,h)*.148));
      // El ancla sigue al dedo al saturarse el mando. Se puede invertir
      // el giro sin recorrer de vuelta todo el ancho de la pantalla.
      startX=clamp(startX,p.x-range,p.x+range);
      startY=clamp(startY,p.y-range,p.y+range);
      stick(clamp((p.x-startX)/range,-1,1),clamp((startY-p.y)/range,-1,1));
    }else if(oldGap){
      // Diferencial del centroide. El otro contacto se conserva como ancla.
      const newGap=gap();
      // El punto bajo el centro del pellizco conserva su posición en pantalla.
      const [a,b]=pointers.values(), ratio=oldGap/newGap;
      const sx=(a.x+b.x-w)*.5, sy=(a.y+b.y-h)*.5;
      const distance=camera.goal.distance;
      camera.zoom(ratio);
      const scale=camera.goal.distance/distance;
      camera.pan((dx*.5+sx*(scale-1))/scale,(dy*.5+sy*(scale-1))/scale,w,h);
    }else if(p.pan||e.shiftKey)camera.pan(dx,dy,w,h);
    else camera.drag(dx,dy,canvas.clientWidth,canvas.clientHeight);
    wake();
  }
  function end(e){
    if(!pointers.delete(e.pointerId))return;
    if(camera.mode==='paper')stick(0,0);
    if(e.type==='pointerup' && e.pointerId===tapId && performance.now()-stamp<400)tap();
    tapId=null;
    wake();
  }
  function clear(){
    pointers.clear();
    stick(0,0);
    tapId=null;
  }
  canvas.addEventListener('pointerdown',start);
  canvas.addEventListener('pointermove',move);
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,end);
  window.addEventListener('blur',clear);
  window.addEventListener('pagehide',clear);
  document.addEventListener('visibilitychange',clear);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    if(begin()===false)return;
    camera.zoom(Math.exp(clamp(e.deltaY*(e.deltaMode ? .023 : .0012),-.3,.3)));
    wake();
  },{passive:false});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  for(const event of ['gesturestart','gesturechange','gestureend']){
    canvas.addEventListener(event,e=>e.preventDefault(),{passive:false});
  }
  return clear;
}

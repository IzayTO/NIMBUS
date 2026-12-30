import {Electricity} from './lightning.js';
// Una sola referencia espacial para el vuelo, la lente, las sombras y el sonido.
export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
export const ramp=(a,b,x)=>{const f=clamp((x-a)/(b-a));return f*f*(3-2*f);};
const {sin,cos,floor,exp}=Math;

export const lights=[
  // Nombre, acimut, altura, luz, ambiente, horizonte, cenit, suelo, exposición
  ['Hora dorada',.063,.145,[1,1,1],[1,1,1],[.31,.213,.15],[.129,.11,.147],[.125,.086,.089],1],
  ['Amanecer',-.28,.101,[1.22,.61,.38],[1.18,.87,1.22],[.83,.37,.24],[.095,.128,.273],[.135,.085,.164],.95],
  ['Mediodía',.74,1.05,[1.13,1.09,1.025],[2.75,3.74,4.24],[.67,.87,1.15],[.061,.234,.554],[.198,.325,.48],.98],
  ['Atardecer',.178,.046,[1.29,.588,.245],[.99,.748,.86],[.58,.184,.071],[.103,.052,.138],[.091,.038,.074],.93],
  ['Hora azul',-.84,.074,[.34,.355,.65],[.45,.68,1.38],[.259,.235,.35],[.017,.035,.115],[.027,.044,.112],.85],
  ['Luz de luna',.16,.254,[.115,.18,.31],[.15,.25,.48],[.022,.036,.073],[.002,.004,.013],[.007,.014,.033],.86],
  ['Tormenta',-.42,.42,[.27,.355,.44],[.48,.74,1.06],[.145,.19,.22],[.023,.049,.069],[.045,.057,.088],.82]
];
export const familyNames={original:'Cúmulo V1',humilis:'Cumulus humilis',mediocris:'Cumulus mediocris',congestus:'Cumulus congestus',cumulonimbus:'Cumulonimbus',stratocumulus:'Stratocumulus',altocumulus:'Altocumulus',stratus:'Stratus',cirrus:'Cirrus'};
export const defaults=()=>({family:'original',number:782531,scene:'studio',light:0,rate:1,optics:true,activity:0,reduced:false,
  pov:1,vortices:false,speed:1,flexibility:1.5,size:1,retention:1,flare:false,style:0,intensity:1,
  bloom:1,reach:1,thickness:1,length:1,wind:1,condensation:1,water:true});

// Mismo filtrado trilineal que WebGL. Las coordenadas son centros de texel.
function trilerp(buf,x,y,z,channel,tile){
  const i=floor(x),j=floor(y),k=floor(z),u=x-i,v=y-j,w=z-k;
  const X=tile?64:224,Y=tile?64:144,C=tile?4:2;
  const x0=(tile?i&63:i)*C+channel,x1=(tile?(i+1)&63:i+1)*C+channel;
  const y0=(tile?j&63:j)*C*X,y1=(tile?(j+1)&63:j+1)*C*X;
  const z0=(tile?k&63:k)*C*X*Y,z1=(tile?(k+1)&63:k+1)*C*X*Y;
  const a=(1-v)*((1-u)*buf[x0+y0+z0]+u*buf[x1+y0+z0])+v*((1-u)*buf[x0+y1+z0]+u*buf[x1+y1+z0]);
  const b=(1-v)*((1-u)*buf[x0+y0+z1]+u*buf[x1+y0+z1])+v*((1-u)*buf[x0+y1+z1]+u*buf[x1+y1+z1]);
  return (a+w*(b-a))/255;
}

export class Air {
  constructor(data,settings){
    this.electric=new Electricity();
    this.weather=data.noise;
    this.setField(data);
    this.settings=settings;
    this.evolution=new Float32Array(4);
    this.drift=new Float32Array(3);
    this.flow=new Float32Array(3);
    this.reset();
  }
  get storm(){return this.settings.scene==='storm'||this.settings.light===6}
  setField(data){
    this.data=data;
    // Submuestreo del volumen estático para los límites y los candidatos
    // de descarga. La humedad instantánea se comprueba al elegir el canal.
    const [nx,ny,nz]=data.size, samples=new Uint32Array(Math.ceil(nx/4)*Math.ceil(ny/4)*Math.ceil(nz/4));
    let loX=nx,loY=ny,loZ=nz,hiX=0,hiY=0,hiZ=0,n=0;
    for(let z=2;z<nz;z+=4)for(let y=2;y<ny;y+=4)for(let x=2;x<nx;x+=4){
      const k=x+nx*(y+ny*z);
      if(data.field[2*k]<146)continue;
      samples[n++]=x|(y<<8)|(z<<16);
      loX=Math.min(loX,x);loY=Math.min(loY,y);loZ=Math.min(loZ,z);
      hiX=Math.max(hiX,x);hiY=Math.max(hiY,y);hiZ=Math.max(hiZ,z);
    }
    this.sites=samples.subarray(0,n);
    this.bounds=n?{x:(loX+hiX+1-nx)/64,z:(loZ+hiZ+1-nz)/64,
      bottom:(loY+.5-ny*.5)/32,top:(hiY+.5-ny*.5)/32,
      rx:(hiX-loX+4)/64,rz:(hiZ-loZ+4)/64}:
      {x:0,z:0,bottom:-1,top:1,rx:2.2,rz:1.35};
    this.electric.clear();
  }
  get ice(){return this.settings.family==='cirrus'}
  reset(){
    this.time=this.age=0;this.windGain=this.settings.wind;
    this.drift.fill(0);this.evolution.fill(0);
    this.growth=this.settings.scene==='genesis'?.27:1;
    this.electric.clear();this.fading=0;
  }
  noise(x,y,z,c){return trilerp(this.data.noise,x*64-.5,y*64-.5,z*64-.5,c,true)}
  windSample(x,y,z,c){return trilerp(this.weather,x*64-.5,y*64-.5,z*64-.5,c,true)}
  wind(x,y,z,t,out,humidity=0){
    const k=this.storm?2.28:1, gust=this.windSample(x*.128-t*.014,y*.121,z*.121,1)-.5;
    const ripple=sin(x*4.7+z*3.2+t*2.43)*cos(y*6.1-z*1.39-t*1.64);
    const thermal=exp(-.84*((x+.52+.29*sin(t*.27))**2+(z+.31)**2));
    const lift=sin(x*1.32+t*.19+sin(z*.78))*cos(z*1.54-.18*t);
    out[0]=.026+k*(.046*gust+.017*sin(z*1.6+y*1.2+t*.41)+.009*ripple);
    out[1]=.019+.126*thermal+k*(.044*lift+.073*gust+.018*ripple);
    out[2]=.009+k*(.023*cos(x*.78-y*2.3+t*.43)-.033*gust-.012*ripple);
    if(humidity>.001){
      // Rizamientos de menor escala al penetrar en aire húmedo.
      const local=(.012+.021*(1-humidity))*humidity*Math.sqrt(k);
      out[0]+=local*sin(y*7.1+z*5.3+t*3.86);
      out[1]+=local*(.93*sin(x*9.7-y*5.9+t*4.35)+ripple);
      out[2]+=local*.85*cos(x*7.5+z*5.4+t*3.1);
    }
    for(let j=0;j<3;j++)out[j]*=this.windGain;
    return out;
  }
  advance(dt,limit){
    this.time+=dt;
    const genesis=this.settings.scene==='genesis', speed=genesis?this.settings.rate:1;
    this.age+=dt*speed;
    this.windGain+=(this.settings.wind-this.windGain)*(1-exp(-dt*5.6));
    if(Math.abs(this.windGain-this.settings.wind)<.0001)this.windGain=this.settings.wind;
    if(genesis){
      const cycle=(this.age/82+.129)%1;
      this.growth=ramp(.017,.39,cycle)*(1-ramp(.62,.991,cycle));
      this.fading=ramp(.55,.91,cycle)*(1-ramp(.94,1,cycle));
      // La fase continua se comparte con la GPU y las muestras de humedad.
      const v=this.evolution;
      v[0]=this.age*.163+this.drift[0]*1.43;
      v[1]=this.age*.274+this.drift[1]*.81;
      v[2]=this.windGain;
      v[3]=(1-this.growth)*(.53+.47*this.fading);
    }else{this.growth=1;this.fading=0;this.evolution.fill(0);}
    this.wind(.05,.21,.04,this.age,this.flow);
    for(let i=0;i<3;i++)this.drift[i]+=this.flow[i]*dt*speed*.31;
    this.electric.advance(this,dt,limit);
  }
  // Consulta del volumen generado por el Worker, con el mismo umbral
  // de condensación. El detalle subvoxel más fino queda reservado a la GPU.
  local(x,y,z,detail=0){
    const k=1-this.growth;
    const g=this.evolution;
    if(k>0){
      x-=k*(.11+.26*this.fading)*y*g[2];
      z+=.084*g[3]*g[2]*sin(2.3*x+y+g[0]);
      y+=k*(.19+.083*y-.093*cos(x*3+z+this.fading*2))+
         g[3]*(.14*sin(x*2.7-z*1.84+g[0])+.058*sin(4.1*z+2.6*y+g[1]));
    }
    const t=this.age, s=.018*(.6+.23*y);
    x+=s*sin(t*.17);z+=s*(cos(t*.21)-1);y+=s*sin(t*.28);
    if(Math.abs(x)>3.47||Math.abs(y)>2.22||Math.abs(z)>1.97)return 0;
    let d=trilerp(this.data.field,x*32+111.5,y*32+71.5,z*32+63.5,0,false)-.55;
    if(d<-.125)return 0;
    const a=(x-this.drift[0])*.97,b=(y-this.drift[1])*.97,c=(z-this.drift[2])*.97;
    d+=(this.noise(a,b,c,3)-.5)*.125+(this.noise(a,b,c,1)-.5)*.063;
    d-=(1-this.growth)*(.796+.089*y+.077*sin(2.61*x+z+this.fading*4));
    if(k>0)d-=g[3]*(.135*sin(x*2.57-z*1.81+g[0])+.053*cos(y*5.4+z*4.2-g[1]));
    // En el disco solar y los canales visibles incluimos los mismos
    // octavos de erosión que la marcha principal.
    if(detail && Math.abs(d)<.24){
      const X=(z+this.drift[1]*.65)*2.11+(this.noise(a,b,c,0)-.5)*.063;
      const Y=(x+this.drift[2]*.65)*2.11+(this.noise(a,b,c,1)-.5)*.063;
      const Z=(y+this.drift[0]*.65)*2.11+(this.noise(a,b,c,2)-.5)*.063;
      d+=.086*(this.noise(X,Y,Z,3)-.52)+.046*(this.noise(X,Y,Z,2)-.5);
      if(detail===2)d+=.047*(this.noise(Y*2.36,Z*2.36,X*2.36,3)-.51);
    }
    return ramp(-.024,.112,d);
  }
  moisture(x,y,z){return this.local(x,y,z)}
  sunlight(x,y,z,dir){
    let sum=0;
    for(let t=.025;t<5&&sum<5;t=t*1.39+.044){
      sum+=this.moisture(x+dir[0]*t,y+dir[1]*t,z+dir[2]*t)*(.044+t*.39)*14;
    }
    return exp(-sum);
  }
}


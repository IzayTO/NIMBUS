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
export const defaults=()=>({family:'original',number:782531,scene:'studio',light:0,rate:1,optics:true,flashes:false});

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
    this.data=data;
    this.settings=settings;
    this.bolt=new Float32Array(4);
    this.drift=new Float32Array(3);
    this.flow=new Float32Array(3);
    this.reset();
  }
  get storm(){return this.settings.scene==='storm'||this.settings.light===6}
  get ocean(){return this.settings.scene==='ocean'}
  get ice(){return this.settings.family==='cirrus'}
  reset(){
    this.time=this.age=this.strength=this.thunder=0;
    this.drift.fill(0);this.bolt.fill(0);
    this.growth=this.settings.scene==='genesis'?.27:1;
    this.next=4+Math.random()*4;this.flashAge=100;this.fading=0;
  }
  noise(x,y,z,c){return trilerp(this.data.noise,x*64-.5,y*64-.5,z*64-.5,c,true)}
  wind(x,y,z,t,out){
    const k=this.storm?2.28:1, gust=this.noise(x*.128-t*.014,y*.121,z*.121,1)-.5;
    const ripple=sin(x*4.7+z*3.2+t*2.43)*cos(y*6.1-z*1.39-t*1.64);
    const thermal=exp(-.84*((x+.52+.29*sin(t*.27))**2+(z+.31)**2));
    const lift=sin(x*1.32+t*.19+sin(z*.78))*cos(z*1.54-.18*t);
    out[0]=.026+k*(.046*gust+.017*sin(z*1.6+y*1.2+t*.41)+.009*ripple);
    out[1]=.019+.126*thermal+k*(.044*lift+.073*gust+.018*ripple);
    out[2]=.009+k*(.023*cos(x*.78-y*2.3+t*.43)-.033*gust-.012*ripple);
    return out;
  }
  advance(dt){
    this.time+=dt;
    const genesis=this.settings.scene==='genesis', speed=genesis?this.settings.rate:1;
    this.age+=dt*speed;
    if(genesis){
      const cycle=(this.age/82+.129)%1;
      this.growth=ramp(.017,.39,cycle)*(1-ramp(.62,.991,cycle));
      this.fading=ramp(.55,.91,cycle)*(1-ramp(.94,1,cycle));
    }else{this.growth=1;this.fading=0;}
    this.wind(.05,.21,.04,this.age,this.flow);
    for(let i=0;i<3;i++)this.drift[i]+=this.flow[i]*dt*speed*.31;
    this.thunder=0;
    if(this.storm){
      this.flashAge+=dt;
      if(this.time>this.next){
        this.flashAge=0;this.next=this.time+10+Math.random()*16;
        this.strength=.52+Math.random()*.79;
        this.duration=.39+Math.random()*.34;
        for(let i=0;i<90;i++){
          const x=Math.random()*3.8-1.9,y=Math.random()*1.82-.82,z=Math.random()*1.8-.72;
          if(this.local(x,y,z)>.3){
            this.bolt[0]=x;this.bolt[1]=y;this.bolt[2]=z;break;
          }
        }
        this.thunder=this.strength;
      }
      const f=this.flashAge/(this.duration||.5);
      this.bolt[3]=+this.settings.flashes*this.strength*ramp(0,.102,f)*(1-ramp(.14,1,f))*(.76+.24*cos(f*13.));
    }else {this.bolt[3]=0;this.next=this.time+4;}
  }
  // Consulta del volumen generado por el Worker, con el mismo umbral
  // de condensación. El detalle subvoxel más fino queda reservado a la GPU.
  local(x,y,z){
    const k=1-this.growth;
    x-=k*(.11+.26*this.fading)*y;
    y+=k*(.19+.083*y-.093*Math.cos(x*3+z+this.fading*2));
    const t=this.age, s=.018*(.6+.23*y);
    x+=s*sin(t*.17);z+=s*(cos(t*.21)-1);y+=s*sin(t*.28);
    if(Math.abs(x)>3.47||Math.abs(y)>2.22||Math.abs(z)>1.97)return 0;
    let d=trilerp(this.data.field,x*32+111.5,y*32+71.5,z*32+63.5,0,false)-.55;
    if(d<-.125)return 0;
    const a=(x-this.drift[0])*.97,b=(y-this.drift[1])*.97,c=(z-this.drift[2])*.97;
    d+=(this.noise(a,b,c,3)-.5)*.125+(this.noise(a,b,c,1)-.5)*.063;
    d-=(1-this.growth)*(.796+.089*y+.077*sin(2.61*x+z+this.fading*4));
    return ramp(-.024,.112,d);
  }
  // Homólogo de deckField() de shaders.js. Estrato y torres sin bordes entre regiones.
  deck(x,y,z){
    if(!this.ocean||y < -3.36||y>2.15)return 0;
    x-=this.drift[0]*1.8;z-=this.drift[2]*1.8;
    const r=this.noise(x*.027,.31,z*.027,0);
    const n=this.noise(x*.084,.64+.012*y,z*.084,2);
    const height=-1.58+(r-.5)*.94+.49*(n-.5)+2.14*ramp(.49,.94,.65*n+.35*r);
    const a=this.noise(x*.131,y*.164,z*.131,3),b=this.noise(x*.397,y*.394,z*.397,3);
    let d=Math.min(height-y,y+2.85)+(a-.5)*.83+(b-.5)*.42;
    d+=.244*(this.noise(x*1.07,y*1.07,z*1.07,3)-.5)+.108*(this.noise(x*1.07,y*1.07,z*1.07,1)-.5);
    d+=.12*(this.noise(z*2.76,x*2.76,y*2.76,3)+.32*this.noise(z*2.76,x*2.76,y*2.76,0)-.66);
    return ramp(-.067,.157,d);
  }
  moisture(x,y,z){return Math.max(this.local(x,y,z),this.deck(x,y,z))}
  sunlight(x,y,z,dir){
    let sum=0;
    for(let t=.025;t<5&&sum<5;t=t*1.39+.044){
      sum+=this.moisture(x+dir[0]*t,y+dir[1]*t,z+dir[2]*t)*(.044+t*.39)*14;
    }
    return exp(-sum);
  }
}


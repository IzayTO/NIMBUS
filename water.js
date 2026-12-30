// Distancias en fracciones del lado corto de la lente. El volumen se expresa
// en unidades de radio equivalente al cubo. La rejilla sólo indexa gotas vivas.
import {clamp,ramp} from './air.js';
const {sin,cos,hypot,exp,random,PI,cbrt}=Math;
const BEADS=1024, FILMS=88;
// La misma llamada instanciada dibuja las gotas y sus residuos capilares.
export const DROP_LIMIT=BEADS+FILMS;
const CELL=.087, ROW=128;
const mix=(x,y,k)=>x+(y-x)*k;

export class Lens {
  constructor(){
    this.list=Array.from({length:BEADS},()=>({r:0}));
    this.films=Array.from({length:FILMS},()=>({r:0}));
    this.buffer=new Float32Array(DROP_LIMIT*12);
    this.grid=new Int16Array(ROW*ROW);
    this.next=new Int16Array(DROP_LIMIT);
    this.clear();
  }
  clear(){
    for(const d of this.list)d.r=0;
    for(const f of this.films)f.r=0;
    this.count=this.beads=this.cover=this.credit=this.exposure=this.lastV=0;
    this.cluster=this.nextFilm=this.soak=0;this.scale=this.hold=1;
  }
  trace(d,merge){
    const f=this.films[this.nextFilm];
    this.nextFilm=(this.nextFilm+1)%(this.lite?26:FILMS);
    f.x=d.x;f.y=d.y;f.ax=d.ax;f.ay=d.ay;
    f.phase=random()*6.283;f.r=Math.min(.023,d.r*(merge?1.28:.73));
    f.life=merge?.73+random()*1.58:.42+random()*.87;
    f.age=0;f.stretch=merge?.29:.89;
  }
  deposit(d,wet,amount,W,H){
    let x=random(),y=random();
    // La película se rompe antes en el centro, donde el flujo es más rápido.
    if(Math.abs(x-.5)<.24&&Math.abs(y-.5)<.21&&random()<.79){
      if(random()<.5)x=x<.5?x*.45:1-(1-x)*.45;
      else y=y<.5?y*.43:1-(1-y)*.43;
    }
    // Una gota grande nuclea pequeñas gotas cercanas. Se coloca el
    // siguiente grupo fuera del centro con mayor probabilidad.
    const satellite=this.cluster>0;
    if(satellite){
      const angle=random()*6.283,dist=.009+.067*random()**1.62;
      x=clamp(this.cx+cos(angle)*dist/W,.001,.999);
      y=clamp(this.cy+sin(angle)*dist/H,.001,.999);
      this.cluster--;
    }else if(random()<.081+.117*amount){
      this.cluster=1+Math.floor(random()*3);
      this.cx=x;this.cy=y;
    }
    const size=random()*(satellite?.84:1);
    const micro=.515-.073*(amount-1), medium=.879-.031*(amount-1);
    const r=size<micro?.00115+random()**1.55*.0052:
            size<medium?.006+random()*.0069:.0127+random()*.0069;
    d.x=x;d.y=y;d.age=d.weathering=d.vx=d.vy=d.tail=d.strain=0;
    d.traceAt=.11+random()*.24;d.target=-1;d.phase=random()*6.2832;
    d.adhesion=.34+.65*random();
    d.contact=.38+.48*random();
    d.life=1.85+random()*6.8;d.dry=.0018+random()*.0036;
    d.r=r*(.86+.14*wet)*(1+.092*Math.max(0,amount-1));d.initial=d.r;
    d.ax=sin(d.phase);d.ay=cos(d.phase);
  }
  advance(dt,plane,air,aspect,lite){
    const W=Math.max(1,aspect),H=Math.max(1,1/aspect), area=W*H;
    const amount=air.settings.condensation;
    if(!air.settings.water||amount<=0){
      if(this.count||this.exposure)this.clear();
      return;
    }
    this.lite=lite;
    const wet=plane.moist,v=plane.airspeed??plane.v,p=plane.pose;
    const size=air.settings.size??1, hold=air.settings.retention??1;
    this.scale=mix(this.scale,size,this.count?1-exp(-dt*9):1);
    this.hold=mix(this.hold,hold,this.count?1-exp(-dt*10):1);
    const evaporation=dt/this.hold, grip=Math.pow(this.hold,.26);
    const contact=Math.min(2.5,this.scale);
    const mobileScale=Math.sqrt(contact);
    this.soak=mix(this.soak,wet,1-exp(-dt*(wet>.5?.224:.74)));
    const accel=clamp((v-(this.lastV||v))/Math.max(.001,dt),-.55,.55);
    this.lastV=v;
    this.exposure=mix(this.exposure,wet,1-exp(-dt*(wet>this.exposure?5:2.6)));
    if(!this.count&&this.exposure<.012){this.credit=0;return;}
    const flow=plane.wind[0]*cos(p.yaw)+plane.wind[2]*sin(p.yaw);
    const fx=flow*.42-.041*sin(p.bank)-.021*plane.rollVelocity;
    const fy=plane.wind[1]*.21-.047*cos(p.bank)-plane.pitchVelocity*.022;
    const shear=.086+.35*v+.09*accel;
    const dry=1-ramp(.025,.44,this.exposure);
    const response=1-exp(-dt*7.8);
    const beads=this.list, max=Math.round((lite?640:BEADS)*Math.min(1,.19+.81*amount));
    for(const f of this.films)if(f.r){
      f.age+=evaporation*(1-.48*wet);
      if(f.age>=f.life)f.r=0;
    }
    this.credit=Math.min(90,this.credit+dt*this.exposure*(123+v*235)*area*amount);
    if(wet<.002||!plane.inVapor)this.credit=0;
    let areaWet=0,n=0;
    this.grid.fill(-1);
    for(let i=0;i<BEADS;i++){
      const d=beads[i];
      if(!d.r)continue;
      d.age+=dt;
      d.weathering=(d.weathering??0)+evaporation;
      const pinned=d.adhesion;
      d.r-=evaporation*(d.dry+(.28-.13*pinned)*d.r)*(.017+dry+(d.weathering>d.life?.86:0));
      if(d.r<.00054){d.r=0;continue}
      const sx=fx+shear*(d.x-.5), sy=fy+shear*(d.y-.45);
      const stress=hypot(sx,sy)+.052*v;
      const slip=ramp(.006,.024,d.r*(.68+stress*4.3)*mobileScale/((.64+.72*pinned)*grip));
      const release=ramp(.025,.032,d.r)+ramp(.26,.52,stress)*slip;
      const mobility=slip*(.58+.7*slip+2.75*release)/grip;
      d.vx=mix(d.vx,sx*mobility,response);
      d.vy=mix(d.vy,(sy-.105*release)*mobility,response);
      d.x+=d.vx*dt/W; d.y+=d.vy*dt/H;
      if(d.x*W< -d.r*4||d.x*W>W+d.r*4||d.y*H< -d.r*4||d.y*H>H+d.r*4){
        d.r=0;continue;
      }
      const speed=hypot(d.vx,d.vy);
      if(speed>.002){
        d.ax=mix(d.ax,d.vx/speed,response);
        d.ay=mix(d.ay,d.vy/speed,response);
      }
      if(d.age>d.traceAt&&speed>.058&&d.r>.007){
        d.traceAt=d.age+.203+random()*.26;
        if(random()<(lite?.13:.38))this.trace(d,false);
      }
      d.tail=mix(d.tail,ramp(.046,.205,speed),response);
      d.strain=mix(d.strain,clamp(speed*3.75+stress*d.r*29),response);
      // Sólo se busca un compañero en las nueve celdas adyacentes. El
      // donante se encoge y fluye hacia el receptor durante varios pasos.
      const gx=clamp(Math.floor(d.x*W/CELL)+4,1,ROW-2);
      const gy=clamp(Math.floor(d.y*H/CELL)+4,1,ROW-2);
      const cell=gx+ROW*gy;
      if(d.target<0){
        search:for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
          for(let j=this.grid[cell+y*ROW+x];j>=0;j=this.next[j]){
            const b=beads[j];
            if(!b.r||b.target>=0||b.r>.028||d.r>.028)continue;
            const dx=(b.x-d.x)*W, dy=(b.y-d.y)*H;
            const touching=Math.min(.043,b.r*contact)+Math.min(.043,d.r*contact);
            if(dx*dx+dy*dy>.955*touching*touching)continue;
            if(d.r<b.r)d.target=j;
            else b.target=i;
            break search;
          }
        }
      }
      this.next[i]=this.grid[cell];this.grid[cell]=i;
    }
    for(const d of beads){
      if(!d.r)continue;
      if(d.target>=0){
        const b=beads[d.target];
        if(!b.r||b.target>=0||hypot((d.x-b.x)*W,(d.y-b.y)*H)>1.65*contact*(d.r+b.r)){
          d.target=-1;
        }else{
          if(d.r>.0037&&b.r>.005&&random()<(lite?.04:.14))this.trace(b,true);
          const ratio=d.r<.0011||d.r<.15*b.r?1:1-exp(-dt*21);
          const mass=d.r**3*ratio, sum=b.r**3+mass;
          b.x=mix(b.x,d.x,mass/sum);b.y=mix(b.y,d.y,mass/sum);
          b.r=cbrt(sum);d.r=cbrt(Math.max(0,d.r**3-mass));
          d.x=mix(d.x,b.x,ratio*.74);d.y=mix(d.y,b.y,ratio*.74);
          b.strain=Math.min(1,b.strain+.42*mass/sum);
          if(!d.r)continue;
        }
      }
      n++;areaWet+=PI*d.r*d.r;
    }
    // A 100% la reserva equivale a un velo ligero. La fracción mayor
    // sólo se alcanza tras una inmersión prolongada y con el control alto.
    const ceiling=(lite?.165:.222)*area;
    // Una lente ya saturada deja de nuclear gotas nuevas. Así, con
    // radios grandes, las gotas individuales retienen su aumento óptico.
    const budget=Math.min(ceiling/(this.scale*this.scale),Math.min(.147,(.060+.024*this.exposure+.016*this.soak)*
      (amount<1?amount:1+(amount-1)*(.21+.28*this.soak)))*area);
    for(const d of beads){
      if(!d.r&&n<max&&this.credit>=1&&areaWet<budget){
        this.deposit(d,wet,amount,W,H);
        this.credit--;n++;areaWet+=PI*d.r*d.r;
      }
    }
    // Se conserva la distribución de masa. Al agotar el presupuesto de
    // área limitamos la huella de las gotas, sin tocar el caudal de entrada.
    this.pack(aspect,areaWet);
  }
  pack(aspect,areaWet){
    if(areaWet===undefined){
      areaWet=0;
      for(const d of this.list)areaWet+=PI*d.r*d.r;
    }
    const ceiling=(this.lite?.165:.222)*Math.max(aspect,1/aspect);
    const scale=Math.min(this.scale,Math.sqrt(ceiling/Math.max(1e-9,areaWet)));
    let total=0,count=0;
    const b=this.buffer;
    for(const d of this.list){
      if(!d.r)continue;
      const r=Math.min(.043,d.r*scale)*ramp(0,.112,d.age+.008);
      if(r<(this.lite?.00091:.00032))continue;
      const i=12*count++;
      total+=PI*r*r;
      b[i]=d.x;b[i+1]=d.y;b[i+2]=r;b[i+3]=d.phase;
      b[i+4]=d.ax;b[i+5]=d.ay;b[i+6]=d.strain;b[i+7]=d.tail;
      b[i+8]=d.contact*(.55+.45*clamp(d.r/d.initial));
      b[i+9]=d.adhesion;b[i+10]=ramp(.0024,.017,r);
      b[i+11]=d.target<0?0:1;
    }
    this.beads=count;
    for(const f of this.films){
      if(!f.r)continue;
      const i=12*count++, t=f.age/f.life;
      b[i]=f.x;b[i+1]=f.y;b[i+2]=f.r*Math.min(1.55,scale)*(1-.32*t*t);b[i+3]=f.phase;
      b[i+4]=f.ax;b[i+5]=f.ay;b[i+6]=f.stretch;b[i+7]=0;
      b[i+8]=.16*(1-t);b[i+9]=1;b[i+10]=1;b[i+11]=2;
    }
    this.count=count;
    this.cover=total/Math.max(aspect,1/aspect);
  }
}

// Una instancia sólo cubre su huella y el posible filamento aguas atrás.
// La entrada es la escena compuesta, incluido el papel, sin tocar los demás píxeles.
export const lensVS=`#version 300 es
precision highp float;
layout(location=3) in float vertexIndex;
layout(location=0) in vec4 drop;
layout(location=1) in vec4 motion;
layout(location=2) in vec4 material;
uniform vec2 uPixel;
out vec2 q;
flat out vec4 shape;
flat out vec4 fluid;
flat out vec4 axes;
void main(){
  vec2 a=normalize(motion.xy+vec2(.0001,-.00008));
  vec2 across=vec2(a.y,-a.x);
  bool film=material.w>1.5;
  float elong=film?1.+2.3*motion.z:1.+motion.z*.67+material.w*.15;
  vec2 size=vec2(.5*(1.+1./elong),sqrt(elong));
  float tail=2.8*motion.w;
  vec2 corner=vec2((int(vertexIndex)&1)==1?1.:-1.,int(vertexIndex)>1?1.:-1.);
  q=corner*vec2(1.34,1.47+.5*tail)-vec2(0.,.5*tail);
  axes=vec4(across,a);
  fluid=vec4(size,motion.z,motion.w);
  shape=vec4(drop.z,drop.w,film?-material.x:material.x,material.z*(.6+.4*material.y));
  vec2 uv=drop.xy+(across*q.x*size.x+a*q.y*size.y)*uPixel*drop.z;
  gl_Position=vec4(2.*uv-1.,0.,1.);
}`;
export const lensFS=`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 q;
flat in vec4 shape;
flat in vec4 fluid;
flat in vec4 axes;
uniform sampler2D uImage;
uniform vec2 uSize,uPixel,uFov;
uniform vec3 uLensSun,uTint,uSkyUp;
uniform vec4 uLensArc[4],uHue[4];
uniform int uCount;
uniform float uSunlight;
out vec4 frag;

// Casquete deformado en el plano de contacto. Las derivadas se calculan
// en coordenadas locales, también para gotas de sólo dos o tres píxeles.
float cap(vec2 p){
  float seed=shape.y;
  float pin=shape.w;
  p.x+=pin*(.105*sin(seed+2.9*p.y)+.041*sin(6.1*p.y-2.*seed));
  p.x*=1.-(.22*fluid.z+.07*pin)*clamp(p.y,-1.,1.);
  p.y+=pin*(.068*sin(3.5*p.x+seed)+.035*cos(6.2*p.x-seed));
  float s=shape.z;
  return (sqrt(max(.001,1.-s*s*dot(p,p)))-sqrt(1.-s*s))/s;
}
float heightAt(vec2 p){
  float h=cap(p);
  if(fluid.w>.01 && p.y<-.48){
    float reach=.87+2.8*fluid.w;
    if(p.y< -reach)return h;
    float taper=smoothstep(-reach,-.61,p.y)*fluid.w;
    float dx=p.x-.043*sin(shape.y+p.y*4.);
    float width=.017+.11*taper;
    float thread=(1.-dx*dx/(width*width))*.042*taper-.006-.27*(1.-smoothstep(.01,.19,taper));
    float join=max(0.,.075-abs(thread-h));
    h=max(h,thread)+join*join/.3;
  }
  return h;
}
void main(){
  bool residue=shape.z<0.;
  vec2 uv=gl_FragCoord.xy/uSize;
  if(residue){
    // Película local, con un gradiente de espesor mucho menor al del casquete.
    vec2 p=q+vec2(.142*sin(5.*q.y+shape.y),.089*cos(q.x*4.+shape.y));
    float film=1.-smoothstep(.13,1.,dot(p,p));
    if(film<.002)discard;
    vec2 bend=(p+.25*vec2(cos(p.y*5.),sin(p.x*3.)))*shape.z;
    vec2 grad=axes.xy*bend.x+axes.zw*bend.y;
    vec3 tint=textureLod(uImage,uv+grad*uPixel*shape.x*1.26,0.).rgb;
    vec3 r=normalize(vec3(grad*2.+(uv*2.-1.)*uFov,1.));
    float spec=pow(max(0.,dot(r,uLensSun)),43.);
    tint+=.08*uTint*spec*uSunlight;
    frag=vec4(tint,film*(-shape.z)*2.35);
    return;
  }
  float h=heightAt(q);
  float px=1./max(.7,shape.x*min(uSize.x,uSize.y));
  if(h< -px*.6)discard;
  float eps=clamp(px*.31,.014,.114);
  vec2 dx=vec2(eps,0.);
  vec2 slope;
  if(px>.53){
    // Para las gotas subpíxel la derivada analítica evita cuatro muestras.
    slope=-shape.z*q/(sqrt(max(.14,1.-shape.z*shape.z*dot(q,q)))*fluid.xy);
  }else slope=vec2(heightAt(q+dx)-heightAt(q-dx),heightAt(q+dx.yx)-heightAt(q-dx.yx))/(2.*eps*fluid.xy);
  float coverage=smoothstep(-.48,.60,h/(px*max(.082,length(slope))));
  if(coverage<.001)discard;
  vec3 n=normalize(vec3(-(axes.xy*slope.x+axes.zw*slope.y),1.));
  vec3 incident=normalize(vec3((uv*2.-1.)*uFov,-1.));
  const float eta=1./1.333;
  vec3 inside=refract(incident,n,eta);
  vec3 flatRay=refract(incident,vec3(0.,0.,1.),eta);
  vec3 transmitted=refract(inside,vec3(0.,0.,1.),1.333);
  float tir=1.-step(.01,dot(transmitted,transmitted));
  vec2 bend=inside.xy/max(.24,-inside.z)-flatRay.xy/(-flatRay.z);
  vec2 exitAngle=transmitted.xy/max(.30,-transmitted.z)-incident.xy/(-incident.z);
  vec2 delta=2.9*bend+mix(exitAngle,2.*bend,tir)*.88;
  delta*=inversesqrt(1.+.16*dot(delta,delta));
  float focus=smoothstep(.64,3.7,1./px);
  vec2 probe=uv+delta*shape.x*uPixel*(.75+h)*(.79+.21*focus);
  vec3 water=textureLod(uImage,probe,0.).rgb;
  vec3 reflected=reflect(incident,n);
  float cosI=clamp(dot(n,-incident),0.,1.);
  float F=.02037+.97963*pow(1.-cosI,5.);
  vec2 lookup=uv+reflected.xy*.39;
  vec3 env=textureLod(uImage,lookup,0.).rgb;
  float sky=smoothstep(-.48,.62,dot(reflected,uSkyUp));
  env*=.72+.48*sky;
  vec3 c=mix(water,env,clamp(F+.19*tir,0.,.38+.31*focus));
  // Los máximos siguen al entorno y las fuentes reales. Un cielo cubierto
  // o el reverso de una gota no reciben el mismo punto blanco.
  float graze=smoothstep(.07,.67,length(n.xy));
  float spec=pow(clamp(dot(reflected,uLensSun),0.,1.),mix(285.,76.,min(1.,px)));
  float highlight=uSunlight*spec*min(1.,F*11.)*(.16+1.7*graze);
  c+=uTint*highlight;
  for(int i=0;i<4;i++){
    if(i>=uCount)break;
    vec4 l=uLensArc[i];
    if(l.w<=0.)continue;
    float arc=pow(clamp(dot(reflected,l.xyz),0.,1.),mix(45.,116.,focus));
    c+=mix(uHue[i].rgb,vec3(1.),.29)*arc*l.w*(.09+.91*graze)*(.35+.65*focus);
  }
  float film=q.y<-.75&&fluid.w>0.?smoothstep(.003,.074,h):1.;
  frag=vec4(c,coverage*mix(.27,.94,film)*smoothstep(.26,1.25,1./px));
}`;


import {ramp} from './air.js';
import {lightingFor} from './spectra.js';

// El disco de la fuente se integra en CPU, en el mismo volumen del vuelo.
// Recortamos cada rayo contra la caja antes de consultar la densidad.
export function transmission(air,eye,x,y,z,limit=Infinity,quality=1){
  let near=0,far=limit;
  for(let i=0;i<3;i++){
    const h=i===0?3.5:i===1?2.25:2, d=i===0?x:i===1?y:z;
    if(Math.abs(d)<1e-7){if(Math.abs(eye[i])>h)return 1;continue;}
    const a=(-h-eye[i])/d,b=(h-eye[i])/d;
    near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
    if(far<=near)return 1;
  }
  const ds=quality===0?.038:quality===1?.027:.019;
  let depth=0;
  for(let t=near;t<far;t+=ds){
    const span=Math.min(ds,far-t),r=t+.5*span;
    depth+=span*air.local(eye[0]+x*r,eye[1]+y*r,eye[2]+z*r,quality);
    if(depth>.265)return 0;
  }
  return Math.exp(-29*depth);
}
const taps=Array.from({length:16},(_,i)=>{
  const r=Math.sqrt(((i*7)%16+.5)/16),angle=i*2.39996323;
  return [r*Math.cos(angle),r*Math.sin(angle)];
});
export function discVisibility(air,camera,quality){
  const s=camera.sun,eye=camera.eye;
  // Base ortogonal propia del disco. No rota con el alabeo ni se
  // aplasta en el borde de un campo de visión amplio.
  const horizontal=Math.hypot(s[0],s[2]);
  const rx=horizontal>1e-6?-s[2]/horizontal:1,rz=horizontal>1e-6?s[0]/horizontal:0;
  const ux=-s[1]*rz,uy=s[0]*rz-s[2]*rx,uz=s[1]*rx;
  const size=lightingFor(air.settings).id===5?.028:.012;
  const count=quality===0?4:quality===1?8:16;
  let sum=0;
  // Un patrón fijo evita centelleos en las ranuras entre dos lóbulos.
  for(let j=-1;j<count;j++){
    const a=j<0?0:taps[j][0]*size,b=j<0?0:taps[j][1]*size;
    const x=s[0]+a*rx+b*ux, y=s[1]+b*uy, z=s[2]+a*rz+b*uz;
    const k=1/Math.hypot(x,y,z);
    sum+=transmission(air,eye,x*k,y*k,z*k,Infinity,quality);
  }
  return sum/(count+1);
}

export const MAX_GHOSTS=36;
export class Prism {
  constructor(){
    this.data=new Float32Array(MAX_GHOSTS*12);
    this.count=0;
  }
  project(camera,x,y,z,margin){
    const m=camera.basis,f=camera.fov;
    const d=m[6]*x+m[7]*y+m[8]*z;
    if(d<.0001)return 0;
    this.u=.5*(m[0]*x+m[1]*y+m[2]*z)/(f[0]*d);
    this.v=.5*(m[3]*x+m[4]*y+m[5]*z)/(f[1]*d);
    const edge=Math.max(Math.abs(this.u),Math.abs(this.v));
    return 1-ramp(.47,.5+margin,edge);
  }
  add(kind,x,y,w,h,angle,gain,r,g,b,shape=0,soft=0){
    if(this.count>=MAX_GHOSTS||gain<.001)return;
    const a=this.data, i=this.count++*12;
    a[i]=x;a[i+1]=y;a[i+2]=w;a[i+3]=h;
    a[i+4]=Math.cos(angle);a[i+5]=Math.sin(angle);a[i+6]=kind;a[i+7]=shape;
    a[i+8]=r*gain;a[i+9]=g*gain;a[i+10]=b*gain;a[i+11]=soft;
  }
  // Todas las posiciones y radios se expresan en lados cortos de la lente
  // para que un reflejo circular siga siendo circular al girar la pantalla.
  prepare(camera,air,aspect,quality){
    this.count=0;this.visibility=-1;this.electrical=0;
    const cfg=air.settings, c=camera.sun;
    if(!cfg.flare||cfg.intensity<=0)return 0;
    const W=Math.max(1,aspect),H=Math.max(1,1/aspect);
    const power=cfg.reduced?Math.min(cfg.intensity,.72):cfg.intensity;
    const light=lightingFor(cfg),id=light.id;
    const edge=this.project(camera,c[0],c[1],c[2],id===7?.062:.166);
    if(edge>0 && id!==6 && (id<7 || light.strength>0)){
      const vis=discVisibility(air,camera,quality);
      this.visibility=vis;
      const gain=id>=7?Math.min(cfg.reduced?1:1.65,light.strength):
        id===5?.235:id===4?.28:id===0?1:.91;
      const energy=power*edge*vis*ramp(.002,.16,vis)*light.exposure*gain;
      if(energy>.002){
        const sun=ramp(-.10,.58,c[1]),col=light.key,f=Math.max(...col);
        const r=id>=7||id===0?1:col[0]/f,
              g=id>=7?1:id===0?.48+.47*sun:col[1]/f,
              b=id>=7?1:id===0?.16+.71*sun:col[2]/f;
        this.elements(cfg.style,this.u*W,this.v*H,energy,r,g,b,
          Math.min(1.34,Math.max(.68,.37/Math.min(...camera.fov))),quality);
        if(id>=7){
          // La respuesta de cada revestimiento se combina con la fuente
          // sobre las instancias solares, antes de insertar los relámpagos.
          for(let i=8;i<this.count*12;i+=12){
            for(let j=0;j<3;j++)this.data[i+j]*=light.tint[j];
          }
        }
      }
    }
    if(!cfg.reduced && air.electric.channels){
      // Un único chispazo, anclado al tramo más brillante que ya ha
      // recorrido el líder. Nunca se infiere visibilidad del bloom.
      let best=.095,bx=0,by=0;
      const eye=camera.eye;
      for(const s of air.electric.slots){
        if(!s.live||s.hidden||s.power<.24||!s.count)continue;
        const v=s.vertices;
        for(let j=4;j<Math.min(64,s.count);j+=quality===0?16:8){
          const k=j*12;
          if(v[k+10]!==0||v[k+9]>s.stage[0])break;
          const x=v[k]-eye[0],y=v[k+1]-eye[1],z=v[k+2]-eye[2];
          const mask=this.project(camera,x,y,z,0);
          if(!mask)continue;
          const d=Math.hypot(x,y,z);
          const intensity=mask*s.power*v[k+7]/(1+.037*d*d);
          if(intensity<=best)continue;
          const value=intensity*transmission(air,eye,x/d,y/d,z/d,d,quality);
          if(value>best){best=value;bx=this.u*W;by=this.v*H;}
        }
      }
      if(best>.095){
        this.electrical=power*.163*ramp(.095,.84,best);
        this.add(0,bx,by,.081,.081,0,this.electrical,.78,.85,1);
        this.add(4,bx,by,cfg.style===3?.29:.125,.012,0,this.electrical,.65,.79,1);
        if(quality)this.add(1,-bx*.4,-by*.4,.021,.021,0,this.electrical*.34,.52,.65,1,.33);
      }
    }
    return this.count;
  }
  elements(style,x,y,e,r,g,b,zoom,q){
    const dist=Math.hypot(x,y),turn=Math.atan2(y,x),axis=ramp(0,.23,dist);
    const scale=zoom*(.95+.22*axis), k=e*(.3+.7*axis);
    const pearl=(at,radius,amp,tint,focus=.14,oval=1,angle=turn,kind=1)=>{
      const h=radius*scale;
      this.add(kind,at*x,at*y,h*oval,h,angle,k*amp,...tint,focus);
    };
    const halo=(radius,amp,red,green,blue)=>{
      const h=radius*zoom;
      this.add(0,x,y,h,h,0,e*amp,red,green,blue);
    };
    const warm=[r,.22+.78*g,.15+.85*b], cool=[.39+.3*b,.76,.91];
    switch(style){
    case 1:{
      // Dos arcos con centros distintos y una pequeña cáustica en el eje.
      const radius=(.31+.17*axis)*scale;
      halo(.19,.23,r,g,b);
      this.add(2,x*.74,y*.74,radius,radius,turn+.46,e*(.096+.254*axis),1,.9,.96,.028,dist);
      this.add(2,x*.27,y*.27,radius*.62,radius*.62,turn+2.87,k*.29,.83,.94,1,.041,dist+.6);
      pearl(-.85,.095,.115,cool,.64,.69);
      for(let i=0;i<(q?5:3);i++){
        const t=[.61,-.38,-1.31,.38,-.73][i], a=Math.abs(t);
        this.add(5,t*x,t*y,(.021+.044*a)*scale,(.013+.007*i)*scale,turn,k*(.32-i*.025),1,.96,1,dist+.21*i);
      }
      if(q)this.add(2,-x*.5,-y*.5,radius*.32,radius*.32,turn-1.1,k*.21,1,.8,.76,.075,dist);
      break;
    }
    case 2:{
      const a=.12+.17*Math.sin(turn)*axis;
      halo(.21,.37,r,g,b);
      // Apertura de siete láminas, con catorce puntas de difracción.
      this.add(3,x,y,.29*scale,.29*scale,a,e*.95,r,.27+.73*g,.28+.72*b,7);
      pearl(-.95,.083,.187,warm,7,1,a,6);
      pearl(-.36,.043,.14,cool,7,1,a,6);
      pearl(.54,.027,.138,warm,7,1,a,6);
      if(q){
        pearl(.25,.012,.19,cool,7,1,a,6);
        pearl(-1.46,.139,.097,warm,7,1,a,6);
        this.add(7,x,y,.18*scale,.18*scale,0,e*.12,r,g,b,.69,.022);
      }
      break;
    }
    case 3:{
      const source=[.24+.76*r,.29+.71*g,.4+.6*b];
      halo(.14,.18,r,g,b);
      this.add(4,x,y,.99*scale,.014*scale,0,e*.82,...source);
      this.add(4,x,y,.52*scale,.065*scale,0,e*.24,r,g,b);
      pearl(-.66,.061,.105,source,.48,.44,0);
      pearl(.31,.038,.087,cool,.68,.47,0);
      if(q){
        this.add(4,x,y+.011*scale,.69*scale,.004,0,e*.104,...source);
        this.add(4,x-.14*axis,y-.008*scale,.35*scale,.003,0,k*.132,r,g,b);
        pearl(-1.31,.115,.064,warm,.66,.48,0);
      }
      break;
    }
    case 4:{
      const amber=[.79+.21*r,.33+.43*g,.096+.34*b];
      halo(.5,.27,...amber);
      this.add(8,x*.81,y*.81,.36*scale,.38*scale,turn,k*.16,...amber,.43);
      this.add(8,-x*.93,-y*.93,.18*scale,.145*scale,turn+.42,k*.154,...amber,.69);
      pearl(.48,.112,.107,amber,.52,1.09);
      pearl(-.34,.055,.089,[.97,.44,.231],.44);
      if(q)for(let i=0;i<6;i++)pearl(.88-i*.143,.01+.019*(i%3),.083,amber,.47);
      break;
    }
    default:
      halo(.195,.174,r,g,b);
      pearl(-.74,.043,.074,cool,.22);
      pearl(.56,.017,.09,warm,.33);
      pearl(-1.2,.092,.053,warm,.31);
      this.add(7,x,y,.113*scale,.113*scale,0,e*.056,r,g,b,.67,.064);
      if(q){
        pearl(.32,.008,.13,cool,.34);
        pearl(-.25,.014,.042,warm,.6);
        if(q===2)pearl(.038,.022,.048,warm,.64);
      }
    }
  }
}

// Una sola llamada instanciada, exclusivamente en las huellas de la óptica.
// Ninguna textura de destellos ni blanco de renderizado auxiliar.
export const prismVS=`#version 300 es
precision highp float;
layout(location=0) in vec4 rect;
layout(location=1) in vec4 lens;
layout(location=2) in vec4 tint;
layout(location=3) in float idx;
uniform vec2 uPixel;
out vec2 q;
flat out vec4 form;
flat out vec4 color;
void main(){
  q=vec2(mod(idx,2.),floor(idx*.5))*2.-1.;
  vec2 p=rect.xy+mat2(lens.x,lens.y,-lens.y,lens.x)*(q*rect.zw);
  gl_Position=vec4(p*2.*uPixel,0.,1.);
  form=lens;color=tint;
}`;
export const prismFS=`#version 300 es
precision highp float;
in vec2 q;
flat in vec4 form;
flat in vec4 color;
out vec4 frag;
float bell(float x){return exp(-x*x);}
vec3 fringe(float x){
  vec3 a=vec3(x-1.21,x,x+1.21);
  return exp(-a*a*.91);
}
void main(){
  int kind=int(form.z);
  float d=length(q),w=max(.0005,fwidth(d));
  float t=form.w, a=color.w;
  vec3 f=vec3(0.);
  if(kind==0){
    f=vec3(exp(-d*d*6.)*.83+.17*exp(-d*7.));
  }else if(kind==1){
    float soft=max(w,t);
    f=(.42+.58*smoothstep(.34,.8,d))*(1.-smoothstep(.79-soft,.79+soft*.26,d))*
      (.92+.08*fringe((d-.69)/.054));
  }else if(kind==2){
    vec2 n=q/max(.001,d);
    float arc=pow(max(0.,n.x*.93+n.y*.36),2.)+.41*pow(max(0.,-n.x),5.);
    float offset=d-.715-.023*n.y-.035*sin(a*3.)*n.x;
    f=fringe(offset/max(w,t))*arc+.18*fringe((offset+.12)/(2.2*t))*arc;
  }else if(kind==3){
    float angle=atan(q.y,q.x+.000001), rays=abs(sin(angle*t))*d;
    float width=.012+w*2.;
    float rays2=abs(sin(angle*t*3.+.76))*d;
    float envelope=.73+.27*cos(6.*angle+1.2);
    f=vec3((bell(rays/width)+.29*bell(rays2/width))*exp(-3.81*d/envelope));
  }else if(kind==4){
    f=vec3((.64*bell(6.*q.y)+.36*bell(2.5*q.y))*
           (.67*exp(-3.86*abs(q.x))+.33*bell(q.x*2.)));
  }else if(kind==5){
    f=fringe(2.9*q.x+.48*q.y*q.y+sin(t*4.)*.31)*bell(q.y*2.);
  }else if(kind==6){
    float h=6.2831853/t;
    float sd=d*cos(mod(atan(q.y,q.x+.000001)+h*.5,h)-h*.5);
    f=vec3((.46+.54*smoothstep(.43,.69,sd))*(1.-smoothstep(.698-w,.756+w,sd)));
  }else if(kind==7){
    f=fringe((d-t)/max(w,a)*.61)*.62+vec3(.38*bell((d-t)/a));
  }else{
    float theta=atan(q.y,q.x+.00001);
    float ring=d+.019*sin(theta*3.)+.025*cos(theta+.42);
    f=vec3((.58+.42*sin(theta+.57))*(.32*bell((ring-t)/.21)+.68*bell((ring-t)/.071)));
  }
  float edge=1.-smoothstep(.86,1.,max(abs(q.x),abs(q.y)));
  frag=vec4(1.-exp(-f*color.rgb*edge),1.);
}`;

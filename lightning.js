// Canales en coordenadas del mundo. Los puntos de emisión alimentan tanto
// el campo de luz como los reflejos. El orden permite recortar ramas menores.
export const MAX_SEGMENTS=448;
const delay=[0,37,26,18,12.6,8.8,6.2,4.45,3.32,2.32,1.68];
const {random,hypot,sin,cos,exp,PI}=Math;
const rand=(a,b)=>a+(b-a)*random();
const unit=x=>Math.max(0,Math.min(1,x));
function smooth(a,b,t){const x=unit((t-a)/(b-a));return x*x*(3-2*x)}
const distance=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

// Se elige entre zonas condensadas de esta semilla. Genesis puede haber
// vaciado una zona del campo inicial o incluso toda la formación.
function occupied(air,from,kind){
  const sites=air.sites;
  let best=-Infinity,point=null;
  for(let i=0;i<112&&sites.length;i++){
    const bits=sites[Math.floor(random()*sites.length)];
    const x=((bits&255)-111.5)/32, y=(((bits>>8)&255)-71.5)/32, z=((bits>>16)-63.5)/32;
    const rho=air.local(x,y,z);
    if(rho<.22)continue;
    const d=hypot(x-from[0],y-from[1],z-from[2]);
    let score=rand(0,1)+rho*.13;
    if(kind==='base')score-=1.9*y;
    if(kind==='other')score-=Math.abs(d-2.5)*.62;
    if(kind==='internal')score-=Math.abs(d-1.14);
    if(kind==='source')score+=Math.min(1.2,d)*.58;
    if(score>best){best=score;point=[x,y,z]}
  }
  return point;
}

// Desplazamiento en los dos ejes normales a cada tramo, no en pantalla.
function split(points,a,b,depth,spread){
  if(depth===0){points.push(b);return;}
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=hypot(dx,dy,dz);
  if(len<.008){points.push(b);return}
  const x=dx/len,y=dy/len,z=dz/len;
  const lateral=hypot(x,z);
  const ux=lateral>1e-6?z/lateral:1,uz=lateral>1e-6?-x/lateral:0;
  const angle=random()*2*PI,k=rand(.38,.62);
  const r=spread*rand(.34,1.15),s=r*cos(angle),t=r*sin(angle);
  const m=[a[0]+k*dx+ux*s+y*uz*t,a[1]+k*dy+(z*ux-x*uz)*t,a[2]+k*dz+uz*s-y*ux*t];
  split(points,a,m,depth-1,spread*.57);
  split(points,m,b,depth-1,spread*.57);
}
function channel(a,b,depth){
  const points=[a];
  split(points,a,b,depth,.18*distance(a,b));
  return points;
}

export class Electricity {
  constructor(){
    this.vertices=new Float32Array(12*MAX_SEGMENTS);
    this.sources=new Float32Array(9*4);
    this.pulse=new Float32Array(3);
    this.stage=new Float32Array(4);
    this.last=[0,0,0];
    this.serial=0;
    this.clear();
  }
  clear(){
    this.level=this.count=this.burst=0;
    this.age=100;this.wait=0;
    this.duration=0;
    this.pulse.fill(0);this.stage.fill(0);
    this.reduced=false;
  }
  tune(air){
    const level=Math.round(unit(air.settings.activity/10)*10);
    const reduced=air.settings.reduced;
    if(!level){
      if(this.level)this.clear();
      air.bolt[3]=air.thunder=0;
      return;
    }
    if(!this.level)this.wait=rand(.38,.88);
    else if(level!==this.level)this.wait=Math.max((reduced?4.7:1.03)-this.age,this.wait*delay[level]/delay[this.level]);
    if(reduced!==this.reduced){
      this.burst=0;
      if(reduced){
        this.wait=Math.max(this.wait,4.7-this.age);
        if(this.age<this.duration){this.age=100;air.bolt[3]=0;}
      }
    }
    this.level=level;this.reduced=reduced;
  }
  append(points,start,span,weight,order){
    const n=points.length-1, offset=random()*6.28;
    let bright=1;
    for(let i=0;i<n&&this.count<MAX_SEGMENTS;i++){
      const a=points[i],b=points[i+1],u=(i+.5)/n;
      if(distance(a,b)<.0001)continue;
      bright=.69*bright+.31*rand(.5,1.42);
      const taper=1-(order===0?.68:.9)*u**1.85;
      const k=this.count++*12,v=this.vertices;
      v[k]=a[0];v[k+1]=a[1];v[k+2]=a[2];v[k+3]=weight*taper;
      v[k+4]=b[0];v[k+5]=b[1];v[k+6]=b[2];v[k+7]=bright*weight**.68;
      v[k+8]=start+span*i/n;v[k+9]=start+span*(i+1)/n;v[k+10]=order;v[k+11]=offset;
    }
  }
  begin(air){
    const k=this.level/10;
    const internal=random()<.31+.29*k;
    const kind=internal?(random()<.53?'internal':'other'):(random()<.73?'base':'side');
    const a=occupied(air,this.last,kind==='base'?'base':'source');
    if(!a)return false;
    let b;
    if(internal){
      b=occupied(air,a,kind);
      if(!b||distance(a,b)<.12)return false;
    }else if(kind==='base'){
      b=[a[0]+rand(-.81,.81),Math.min(air.bounds.bottom,a[1])-rand(1.05,2.63),a[2]+rand(-.72,.72)];
    }else{
      const side=a[0]>air.bounds.x?1:-1;
      b=[air.bounds.x+side*(air.bounds.rx+rand(.4,1.74)),a[1]+rand(-1.54,.56),a[2]+rand(-1.2,1.2)];
    }
    this.kind=kind;
    this.hidden=internal&&random()<.53;
    this.last=a;
    this.count=0;
    const main=channel(a,b,6);
    if(!this.hidden){
      this.append(main,0,.95,rand(.82,1.16),0);
      const forks=3+Math.floor(random()*5);
      const branches=[];
      for(let j=0;j<forks;j++){
        const u=rand(.04,.86),index=Math.floor(u*(main.length-1)),p=main[index];
        const l=rand(.14,.53)*(1-.36*u),angle=rand(0,PI*2);
        const shift=distance(a,b)*l*rand(.33,1.04);
        const end=[p[0]+l*(b[0]-a[0])+shift*cos(angle),p[1]+l*(b[1]-a[1])+shift*rand(-.7,.7),p[2]+l*(b[2]-a[2])+shift*sin(angle)];
        const branch=channel(p,end,4);
        const strength=rand(.22,.65)*(1-.42*u);
        this.append(branch,u*.95,l*.68,strength,1);
        branches.push({branch,strength,u,l});
      }
      for(const {branch,strength,u,l} of branches){
        for(let i=0;i<3;i++){
          const frac=rand(.17,.84),p=branch[Math.floor(frac*(branch.length-1))];
          const len=rand(.095,.51)*l*distance(a,b);
          const end=[p[0]+rand(-len,len),p[1]+rand(-len,.4*len),p[2]+rand(-len,len)];
          this.append(channel(p,end,3),u*.95+l*frac*.68,.19,strength*rand(.24,.68),2);
        }
      }
    }
    // Nueve emisores, agrupados por tercio de la trayectoria. El primero
    // siempre nace en la nube aun si el resto de la descarga sale al aire.
    for(let i=0;i<9;i++){
      const f=i===0?0:(i+rand(-.38,.38))/8;
      const p=main[Math.floor(unit(f)*(main.length-1))];
      this.sources.set(p,4*i);
      this.sources[4*i+3]=rand(.61,1.24)*(i===0?1.4:1);
    }
    this.serial++;
    this.age=0;
    this.peak=rand(.68,1.29);
    this.leader=rand(.057,.106);
    this.echo=!this.reduced&&random()<.18+.53*k?rand(.17,.269):0;
    this.echoStrength=rand(.25,.74);
    this.duration=this.reduced?.91:this.leader+.37+this.echo;
    this.hue=rand(0,1);
    if(!this.burst&&random()<.44*k*k)this.burst=1+Math.floor(random()*k*2.25);
    const interval=this.burst?rand(1.08,1.68):delay[this.level]*rand(.63,1.44);
    if(this.burst)this.burst--;
    this.wait=Math.max(this.reduced?4.7:1.03,interval);
    air.bolt.set(a);air.thunder=this.peak*(this.reduced?.42:.68)/(1+.46*k);
    return true;
  }
  advance(air,dt){
    air.thunder=0;
    this.tune(air);
    if(!this.level)return;
    this.wait-=dt;
    if(this.wait<=0&&!this.begin(air))this.wait=.82;
    if(this.age>=this.duration){air.bolt[3]=0;return;}
    this.age+=dt;
    const t=this.age-this.leader;
    const echo=this.echo?this.echoStrength*smooth(this.echo-.049,this.echo,t)*exp(-Math.max(0,t-this.echo)*19):0;
    const main=smooth(-this.leader,0,t)*exp(-Math.max(0,t)*12);
    const soft=.26*smooth(0,.32,this.age)*(1-smooth(.34,.91,this.age));
    const power=this.peak*(this.reduced?soft:(main+echo)*(1-smooth(this.duration-.124,this.duration,this.age)));
    air.bolt[3]=power;
    const progress=this.reduced?smooth(0,.37,this.age):unit(this.age/this.leader);
    const tail=echo>.06?.38+.54*this.echoStrength:1;
    this.stage[0]=Math.min(progress*1.28,tail*1.28);
    this.stage[1]=this.reduced?.65:unit(1-t*3.6+echo*.55);
    this.stage[2]=this.age*11;
    this.stage[3]=this.hue;
    this.pulse[0]=.78+.22*(1-progress);
    this.pulse[1]=smooth(.08,.65,progress)*(.95-.42*echo);
    this.pulse[2]=smooth(.28,.92,progress)*tail;
  }
}


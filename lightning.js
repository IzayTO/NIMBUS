// Canales en coordenadas del mundo. Los puntos de emisión alimentan tanto
// el campo de luz como los reflejos. El orden permite recortar ramas menores.
export const MAX_SEGMENTS=448;
export const SLOT_COUNT=4;
// Tiempo base entre grupos. Los brotes secundarios tienen su propio reloj.
const delay=[0,37,26,18,12.6,8.6,5.7,3.83,2.62,1.92,1.48];
const {random,hypot,sin,cos,exp,PI}=Math;
const rand=(a,b)=>a+(b-a)*random();
const unit=x=>Math.max(0,Math.min(1,x));
function smooth(a,b,t){const x=unit((t-a)/(b-a));return x*x*(3-2*x)}
const distance=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

// Se elige entre zonas condensadas de esta semilla. Genesis puede haber
// vaciado una zona del campo inicial o incluso toda la formación.
function occupied(air,from,kind,extent=1){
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
    if(kind==='source'||kind==='base'){
      for(const other of air.electric.slots){
        if(!other.live)continue;
        const a=other.origin;
        score-=2.8*(1-smooth(.12,1.42,hypot(x-a[0],y-a[1],z-a[2])));
      }
    }
    if(kind==='other')score-=Math.abs(d-2.5*extent)*.62;
    if(kind==='internal')score-=Math.abs(d-1.14*extent);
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

// El canal guarda el trazado de referencia para redimensionarlo sin
// volver a sortear sus ramas. El identificador sólo cambia al editar la malla.
class Stroke {
  constructor(){
    this.vertices=new Float32Array(12*MAX_SEGMENTS);
    this.rest=new Float32Array(this.vertices.length);
    this.sources=new Float32Array(9*4);
    this.nodes=new Float32Array(9*4);
    this.origin=new Float32Array(3);
    this.axis=new Float32Array(3);
    this.mist=new Float32Array(4);
    this.stage=new Float32Array(4);
    this.serial=0;
    this.stop();
  }
  stop(){
    this.live=false;this.power=this.count=this.age=0;
  }
  resize(air){
    const length=air.settings.length;
    // Los extremos internos se seleccionaron entre dos focos de densidad.
    // Una corrección en vivo no debe sacar el canal de la formación.
    const scale=this.internal?Math.max(.84,Math.min(1.14,length/this.originalLength)):length;
    for(let i=0;i<this.count*12;i+=12){
      for(let k=0;k<3;k++){
        const p=this.origin[k];
        this.vertices[i+k]=p+(this.rest[i+k]-p)*scale;
        this.vertices[i+k+4]=p+(this.rest[i+k+4]-p)*scale;
      }
    }
    let best=-1,fallback=0;
    for(let i=0;i<36;i+=4){
      for(let j=0;j<3;j++)this.sources[i+j]=this.origin[j]+(this.nodes[i+j]-this.origin[j])*scale;
      const rho=air.local(this.sources[i],this.sources[i+1],this.sources[i+2]);
      if(i===0)this.humidity=rho;
      // Punto de transición entre vapor denso y bruma libre.
      const exposed=(1-rho)*(1-i*.014)+.22*rho;
      if(exposed>best){best=exposed;fallback=i;}
    }
    for(let k=0;k<3;k++){
      this.mist[k]=this.sources[fallback+k];
      this.axis[k]=this.sources[32+k]-this.origin[k];
    }
    this.mist[3]=(this.internal?.48:.95)*(.48+.52*this.humidity)*Math.max(.15,best);
    const inv=1/Math.max(.04,this.axis[0]**2+this.axis[1]**2+this.axis[2]**2);
    for(let k=0;k<3;k++)this.axis[k]*=inv;
    this.length=length;
    this.serial++;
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
  begin(air,level,last,secondary){
    const k=level/10;
    const bounds=air.bounds, extent=air.settings.length;
    const span=.55+.45*unit((bounds.rx+bounds.rz)/3.65);
    const internal=random()<.31+.29*k;
    const kind=internal?(random()<.53?'internal':'other'):(random()<.73?'base':'side');
    const a=occupied(air,last,kind==='base'?'base':'source');
    if(!a)return false;
    let b;
    if(internal){
      b=occupied(air,a,kind,extent*span);
      if(!b||distance(a,b)<.12)return false;
    }else if(kind==='base'){
      b=[a[0]+rand(-.81,.81),Math.min(air.bounds.bottom,a[1])-rand(1.05,2.63)*span,a[2]+rand(-.72,.72)];
    }else{
      const side=a[0]>air.bounds.x?1:-1;
      b=[air.bounds.x+side*(air.bounds.rx+rand(.4,1.74)*span),a[1]+rand(-1.54,.56),a[2]+rand(-1.2,1.2)];
    }
    this.kind=kind;
    this.hidden=internal&&random()<.53;
    this.origin.set(a);this.internal=internal;this.originalLength=extent;
    this.reduced=air.settings.reduced;
    this.count=0;
    const main=channel(a,b,6);
    if(!this.hidden){
      this.append(main,0,.95,rand(.82,1.16),0);
      const forks=2+Math.floor(random()*7);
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
      const f=i===0?0:i===8?1:(i+rand(-.38,.38))/8;
      const p=main[Math.floor(unit(f)*(main.length-1))];
      this.sources.set(p,4*i);
      this.sources[4*i+3]=rand(.61,1.24)*(i===0?1.4:1);
    }
    this.rest.set(this.vertices);this.nodes.set(this.sources);
    this.resize(air);
    this.live=true;this.age=0;
    this.peak=rand(.68,1.29)*(secondary?rand(.49,.86):1);
    this.leader=rand(.057,.112);
    this.echo=!this.reduced&&random()<.18+.52*k?rand(.185,.31):0;
    this.echoStrength=rand(.23,.69);
    this.duration=this.reduced?.98:this.leader+.37+this.echo;
    this.hue=rand(0,1);
    return true;
  }
  advance(dt){
    this.age+=dt;
    const t=this.age-this.leader;
    const echo=this.echo?this.echoStrength*smooth(this.echo-.049,this.echo,t)*exp(-Math.max(0,t-this.echo)*19):0;
    const main=smooth(-this.leader,0,t)*exp(-Math.max(0,t)*12);
    const soft=.26*smooth(0,.32,this.age)*(1-smooth(.34,.91,this.age));
    const power=this.peak*(this.reduced?soft:(main+echo)*(1-smooth(this.duration-.124,this.duration,this.age)));
    this.power=power;
    if(this.age>=this.duration){this.stop();return;}
    const progress=this.reduced?smooth(0,.37,this.age):unit(this.age/this.leader);
    const tail=echo>.06?.38+.54*this.echoStrength:1;
    this.stage[0]=Math.min(progress*1.28,tail*1.28);
    this.stage[1]=this.reduced?.65:unit(1-t*3.6+echo*.55);
    this.stage[2]=this.age*11;
    this.stage[3]=this.hue;
    this.phase=progress*tail;
  }
}

// Cada canal tiene una vida independiente. Los arranques cercanos se
// agrupan y se limita la energía conjunta antes de iluminar la escena.
export class Electricity {
  constructor(){
    this.slots=Array.from({length:SLOT_COUNT},()=>new Stroke());
    this.events=new Float32Array(SLOT_COUNT*4);
    this.last=new Float32Array(3);
    this.clear();
  }
  clear(){
    for(const s of this.slots)s.stop();
    this.level=this.wait=this.burst=this.active=this.channels=this.sounds=0;
    this.groupAge=10;this.reduced=false;
  }
  tune(air){
    const level=Math.round(unit(air.settings.activity/10)*10);
    const reduced=air.settings.reduced;
    if(!level){
      if(this.level)this.clear();
      return;
    }
    if(!this.level)this.wait=rand(.38,.88);
    else if(level!==this.level){
      this.burst=0;
      this.wait=Math.max((reduced?4.7:1.06)-this.groupAge,this.wait*delay[level]/delay[this.level]);
    }
    if(reduced!==this.reduced){
      this.burst=0;
      if(reduced){
        for(const s of this.slots)s.stop();
        this.active=this.channels=this.sounds=0;
        this.wait=Math.max(this.wait,4.7-this.groupAge);
      }
    }
    for(const s of this.slots)if(s.live&&s.length!==air.settings.length)s.resize(air);
    this.level=level;this.reduced=reduced;
  }
  advance(air,dt,limit=SLOT_COUNT){
    this.sounds=0;
    this.tune(air);
    if(!this.level)return;
    this.groupAge+=dt;
    this.wait-=dt;
    const n=this.level;
    const capacity=this.reduced?1:Math.min(limit,n<4?1:n<8?2:n<10?3:4);
    if(this.wait<=0){
      const secondary=this.burst>0;
      let s=null;
      for(let i=0;i<capacity;i++)if(!this.slots[i].live){s=this.slots[i];break;}
      if(s&&s.begin(air,n,this.last,secondary)){
        this.last.set(s.origin);
        const ev=this.events;
        ev.set(s.origin);
        ev[3]=s.peak*(this.reduced?.34:.68)/(1+.046*n);
        this.sounds=1;
        if(!secondary){
          this.groupAge=0;
          const chance=n===10?.94:unit((n-3)*.129);
          this.burst=capacity>1&&random()<chance?1+Math.floor(random()*(capacity-1)):0;
        }else this.burst--;
        const gap=delay[n]*rand(.69,1.41);
        // Una ráfaga comparte la subida luminosa y deja un intervalo oscuro.
        this.wait=this.burst?rand(.039,.108):
          Math.max((this.reduced?4.7:1.06)-this.groupAge,gap-this.groupAge);
      }else{
        this.burst=0;this.wait=Math.max(.65,1.06-this.groupAge);
      }
    }
    let sum=0;
    this.active=this.channels=0;
    for(const s of this.slots){
      if(!s.live)continue;
      s.advance(dt);
      if(s.live){this.active++;this.channels+=s.count;sum+=s.power;}
    }
    if(sum>1.57){
      const gain=(1.57+.23*(1-exp(1.57-sum)))/sum;
      for(const s of this.slots)s.power*=gain;
    }
  }
}

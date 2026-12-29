// Worker dedicado. Unidades del mundo, Y vertical, cámara inicial en +Z.
"use strict";
const NX = 224, NY = 144, NZ = 128, STEP = 1 / 32, SLICE = NX * NY;
const N = 64, MASK = N - 1, NN = N * N;
const saturate = x => Math.max(0, Math.min(1, x));
const smooth = t => t * t * (3 - 2 * t);
let seed = 782531, classic=true;
function random() {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return (seed >>> 0) * 2.3283064365386963e-10;
}

// Una tesela periódica. El ruido de celdas produce lóbulos y las tres
// componentes independientes de ruido suave deforman sus fronteras.
function makeNoise() {
  const tex = new Uint8Array(N ** 3 * 4);
  const cells = 8, mask = cells - 1;
  const table = Float32Array.from({length: cells ** 3 * 6}, random);
  const at = (x,y,z) => ((x & mask) + cells * ((y & mask) + cells * (z & mask))) * 6;
  let p = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / 8, v = y / 8, w = z / 8;
    const i = u | 0, j = v | 0, k = w | 0;
    const a = smooth(u - i), b = smooth(v - j), c = smooth(w - k);
    for (let n = 0; n < 3; n++) {
      const lo = ((1-a)*table[at(i,j,k)+n] + a*table[at(i+1,j,k)+n])*(1-b)
               + ((1-a)*table[at(i,j+1,k)+n] + a*table[at(i+1,j+1,k)+n])*b;
      const hi = ((1-a)*table[at(i,j,k+1)+n] + a*table[at(i+1,j,k+1)+n])*(1-b)
               + ((1-a)*table[at(i,j+1,k+1)+n] + a*table[at(i+1,j+1,k+1)+n])*b;
      tex[p++] = 255 * (lo + (hi - lo)*c) + .5;
    }
    let d = 2;
    for (let dz=k-1; dz<=k+1; dz++) for (let dy=j-1; dy<=j+1; dy++)
      for (let dx=i-1; dx<=i+1; dx++) {
        const h = at(dx,dy,dz);
        const rx = dx + table[h+3] - u, ry = dy + table[h+4] - v, rz = dz + table[h+5] - w;
        d = Math.min(d, rx*rx + ry*ry + rz*rz);
      }
    tex[p++] = 255 * saturate(1 - Math.sqrt(d)) + .5;
  }
  return tex;
}

function sample(tex, x, y, z, n) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const a=x-i, b=y-j, c=z-k;
  const x0=(i&MASK)*4+n, x1=((i+1)&MASK)*4+n;
  const y0=(j&MASK)*N*4, y1=((j+1)&MASK)*N*4;
  const z0=(k&MASK)*NN*4, z1=((k+1)&MASK)*NN*4;
  const l = (tex[x0+y0+z0]*(1-a) + tex[x1+y0+z0]*a)*(1-b)
          + (tex[x0+y1+z0]*(1-a) + tex[x1+y1+z0]*a)*b;
  const h = (tex[x0+y0+z1]*(1-a) + tex[x1+y0+z1]*a)*(1-b)
          + (tex[x0+y1+z1]*(1-a) + tex[x1+y1+z1]*a)*b;
  return (l+(h-l)*c)/255 - .5;
}

// Sección de condensación, columna ascendente, corona y cúmulos adosados.
// Se limita cada unión a la caja de influencia de la primitiva.
const lobes = [
  [-.25,-.99,-.08,2.13,.22,.98],[-1.87,-.94,.05,.77,.37,.74],
  [-2.44,-.94,-.14,.50,.25,.48],[-1.68,-.54,.04,.66,.72,.64],
  [-1.96,-.68,.21,.52,.52,.49],[-1.46,-.88,.63,.42,.36,.52],
  [-.37,-.75,-.31,.66,.55,.73],[.44,-.76,.09,.97,.57,.78],
  [1.26,-.82,-.15,.68,.42,.71],[2.13,-.863,-.34,.78,.32,.42],
  [2.63,-.98,-.44,.39,.20,.33],[-.32,-.82,1.0,.75,.42,.38],
  [.64,-.9,-.94,.58,.40,.48],[-1.12,-.81,-.9,.59,.47,.43],
  [-.86,-.075,-.19,.42,.63,.46],[-.77,.39,-.07,.63,.66,.67],
  [-.62,.85,.04,.74,.52,.65],[-.63,1.25,.02,.37,.43,.4],
  [-1.05,.84,.04,.38,.35,.42],[-.17,.78,-.16,.73,.58,.54],
  [.23,.82,.14,.45,.35,.34],[.44,1.12,-.04,.143,.29,.23],
  [.6,.76,-.13,.34,.28,.28],[-.38,.12,-.76,.37,.5,.43],
  [-.67,.81,-.65,.45,.42,.41],[-.74,.55,.55,.43,.45,.35],
  [-.51,-.31,.42,.33,.50,.37],[.29,-.54,.52,.45,.45,.56],
  [.88,-.39,.24,.56,.63,.54],[1.08,.125,.04,.285,.47,.34],
  [1.27,-.36,-.22,.46,.64,.47],[1.53,-.22,.09,.25,.35,.27],
  [.69,-.19,-.52,.42,.41,.57],[.19,-.14,-.57,.25,.25,.30],
  [-1.97,-.47,-.39,.41,.37,.3],[-1.4,-.33,.29,.22,.27,.23],
  [.37,-.21,.81,.21,.29,.25],[1.74,-.78,.37,.48,.38,.35],
  [-1.51,-.61,-1.12,.28,.24,.25],[.32,-.68,-1.29,.44,.32,.25]
];

// El contorno se decide antes de erosionarlo. Las familias comparten
// ruido periódico, pero tienen distribuciones de masa y alturas distintas.
function formation(type) {
  if(type==='original'){
    if(classic)return lobes;
    // La misma anatomía de V1 admite semillas sin mover los pliegues por separado.
    const side=random()<.5?-1:1, lean=(random()-.5)*.96;
    const lift=.69+.45*random(), center=(random()-.5)*.4, swell=.9+.22*random();
    const knots=lobes.map(([x,y,z,a,b,c])=>{
      const height=saturate((y+1.1)/2.55);
      const column=1+.22*Math.sin(x*1.65+lean*6);
      return [side*(x+lean*height+center*(1-Math.abs(x)*.35)),(y+1.1)*lift-1.1,
        z+.11*Math.sin(x*3+height*4),a*swell*(.88+.22*random()),b*lift*column,c*(.89+.22*random())];
    });
    for(let j=0;j<10;j++){
      const [x,y,z,a,b,c]=knots[3+Math.floor(random()*27)];
      const az=random()*6.283, k=.17+random()*.28;
      knots.push([x+.73*a*Math.cos(az),y+b*random()*.81,z+.68*c*Math.sin(az),k,k*(.61+.66*random()),k]);
    }
    return knots;
  }
  const list=[],r=(a,b)=>a+random()*(b-a);
  const add=(x,y,z,a,b,c)=>list.push([x,y,z,a,b,c]);
  if(type==='stratus'||type==='cirrus')return list;
  if(type==='stratocumulus'||type==='altocumulus'){
    const fine=type==='altocumulus', cols=fine?8:5,rows=fine?5:3;
    const angle=r(-.36,.36), freq=r(1.6,3.8);
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      if(random()<.17 && i!==2)continue;
      const x=((i+.5)/cols-.5)*5.35+r(-.17,.17);
      const z=((j+.5)/rows-.5)*2.8+r(-.13,.13);
      const y=(fine?.26:-.35)+.14*Math.sin(freq*z+x*angle)+r(-.1,.12);
      const size=(fine?.41:.76)*r(.73,1.25);
      add(x,y,z,size,size*r(.43,.79),size*.81);
      if(!fine)add(x+size*.28,y+.26,z-.09,size*.62,size*.5,size*.62);
    }
    return list;
  }
  const small=type==='humilis', storm=type==='cumulonimbus', tower=type==='congestus'||storm;
  const base=small?-.49:tower?-1.48:-.98;
  const peak=small?r(.24,.58):tower?r(1.45,1.86):r(.70,1.2);
  const main=r(-.71,.71), tilt=r(-.32,.32);
  add(0,base+.22,0,r(1.62,2.4),.255,.81);
  const count=small?5:tower?8:6;
  for(let i=0;i<count;i++){
    const x=i===0?main:r(-2.21,2.21), z=i===0?r(-.17,.17):r(-.8,.8);
    const high=i===0?peak:base+(peak-base)*r(.42,.97)*Math.exp(-Math.abs(x-main)*.39);
    const n=Math.max(1,Math.ceil((high-base)/.55));
    const width=(i===0?.94:r(.44,.84))*(small?.85:1);
    for(let j=0;j<n;j++){
      const t=(j+.5)/n;
      const wx=x+tilt*t+r(-.13,.13), wy=base+(high-base)*t;
      const size=width*(1-.35*t)*r(.8,1.18);
      const ry=Math.min((high-base)*.62,size*(small?.57:.96));
      add(wx,wy,z,size,ry,size*r(.76,1.2));
      for(let branch=0;branch<2;branch++){
        const a=r(0,6.283), k=size*r(.29,.56);
        add(wx+Math.cos(a)*size*.8,wy+ry*r(-.1,.72),z+Math.sin(a)*size*.78,k,k*r(.71,1.12),k);
      }
    }
  }
  if(storm){
    // Yunque arrastrado por la cizalladura en altura.
    const dir=random()<.5?-1:1;
    add(.34*dir,1.43,0,2.48,.32,1.2);
    for(let j=0;j<10;j++)add(r(-1.4,2.37)*dir,r(1.28,1.58),r(-.65,.65),r(.56,.98),r(.22,.42),r(.45,.85));
  }
  return list;
}

// Los cirros se forman con filamentos curvos y con caída en el extremo.
// El estrato usa dos superficies de condensación perturbadas.
function layers(sdf,type,noise){
  const threads=type==='cirrus';
  const phase=random()*6.28, shear=random()*.46-.23;
  if(threads){
    for(let k=0;k<23;k++){
      const cy=(k%4-1.5)*.32+random()*.18, cz=(random()-.5)*2.55;
      const start=-2.95+random()*1.85,len=2.4+random()*(2.92-start-2.4);
      const fall=.3+random()*.56;
      for(let x=0;x<NX;x++){
        const wx=(x+.5-NX/2)*STEP, f=(wx-start)/len;
        if(f<0||f>=1)continue;
        const y0=cy+shear*wx+.19*Math.sin(wx*1.4+phase+cz)-fall*f**5;
        const z0=cz+.22*Math.cos(wx*1.5+phase+cy);
        const w=(.05+.11*Math.sin(f*Math.PI))*(1-.31*f);
        for(let z=Math.max(0,Math.floor((z0-.48)*32+NZ/2));z<Math.min(NZ,(z0+.48)*32+NZ/2);z++){
          const dz=((z+.5-NZ/2)*STEP-z0)*.6;
          for(let y=Math.max(0,Math.floor((y0-.27)*32+NY/2));y<Math.min(NY,(y0+.27)*32+NY/2);y++){
            const dy=(y+.5-NY/2)*STEP-y0, i=z*SLICE+y*NX+x;
            sdf[i]=Math.max(sdf[i],w-Math.sqrt(dz*dz+dy*dy));
          }
        }
      }
    }
  }else{
    for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++){
      const wx=(x+.5-NX/2)*STEP,wz=(z+.5-NZ/2)*STEP;
      const h=.18*Math.sin(phase+wx+wz)+.45*sample(noise,x*.22,4,z*.3,0);
      const margin=1.64-Math.hypot(.51*wx,wz);
      for(let y=0;y<NY;y++){
        const wy=(y+.5-NY/2)*STEP;
        sdf[z*SLICE+y*NX+x]=Math.min(margin,.23+h-wy,.52+wy-.31*h);
      }
    }
  }
}

function skeleton(type,noise) {
  const sdf = new Float32Array(SLICE*NZ).fill(-.85);
  for (const [cx,cy,cz,rx,ry,rz] of formation(type)) {
    const r = Math.min(rx,ry,rz), join = Math.min(.18, r*.5);
    const reach = 1 + .59 / r;
    const x0=Math.max(0,Math.floor((cx-rx*reach)/STEP+NX/2));
    const x1=Math.min(NX,Math.ceil((cx+rx*reach)/STEP+NX/2));
    const y0=Math.max(0,Math.floor((cy-ry*reach)/STEP+NY/2));
    const y1=Math.min(NY,Math.ceil((cy+ry*reach)/STEP+NY/2));
    const z0=Math.max(0,Math.floor((cz-rz*reach)/STEP+NZ/2));
    const z1=Math.min(NZ,Math.ceil((cz+rz*reach)/STEP+NZ/2));
    for (let z=z0;z<z1;z++) {
      const dz=((z+.5-NZ/2)*STEP-cz)/rz;
      for (let y=y0;y<y1;y++) {
        const dy=((y+.5-NY/2)*STEP-cy)/ry, yz=dz*dz+dy*dy;
        let p=z*SLICE+y*NX+x0;
        for (let x=x0;x<x1;x++,p++) {
          const dx=((x+.5-NX/2)*STEP-cx)/rx;
          const d=r*(1-Math.sqrt(dx*dx+yz));
          if (d<=-.59) continue;
          const e=sdf[p], h=Math.max(0,join-Math.abs(e-d));
          sdf[p]=Math.max(e,d)+h*h*(.25/join);
        }
      }
    }
  }
  if(type==='cirrus'||type==='stratus')layers(sdf,type,noise);
  return sdf;
}

function buildField(noise,type) {
  const sdf = skeleton(type,noise);
  self.postMessage({stage:'Erosionando bordes y cavidades…'});
  const erosion=({humilis:.76,altocumulus:.53,stratus:.49,cumulonimbus:.93})[type]||1;
  const floor=({humilis:-.49,mediocris:-.98,congestus:-1.48,cumulonimbus:-1.48})[type]??-1.7;
  const field = new Uint8Array(SLICE*NZ*2);
  // Mantener el trazo de los cirros cuando una semilla erosiona demasiadas hebras.
  const distribution=type==='cirrus'?new Uint32Array(256):null;
  for (let z=0,p=0;z<NZ;z++) for (let y=0;y<NY;y++) for (let x=0;x<NX;x++,p++) {
    if (sdf[p] < -.54) continue;
    const u=x*.46+17, v=y*.46, w=z*.46+5;
    const a=sample(noise,u,v,w,0), b=sample(noise,u,v,w,1), c=sample(noise,u,v,w,2);
    const X=x+10*a, Y=y+10*b, Z=z+10*c;
    const puff = sample(noise,X*.89,Y*.89,Z*.89,3);
    const mid = sample(noise,Z*1.94,X*1.94,Y*1.94,3);
    const small = sample(noise,Y*3.95,Z*3.95,X*3.95,3);
    const ragged = sample(noise,X*1.12,Y*1.12,Z*1.12,1);
    const base = (y+.5-NY/2)*STEP + 1.29;
    const offset = .27*a+.10*b+.10*c+.12*ragged;
    const turbulence = .34*puff+.219*mid+.14*small;
    let d;
    if(type==='original'){
    d = Math.min(sdf[p]+offset+turbulence-.034,base+.055*b+.23*turbulence);
    // Pequeña corriente seca que separa la cornisa de la base.
    const wx=(x+.5-NX/2)*STEP, wy=base-1.29, wz=(z+.5-NZ/2)*STEP;
    const ax=(wx-.19+.068*wz), ay=(wy-.29+.15*wz-.34*ax);
    const window=Math.sqrt(ax*ax*.44 + ay*ay)-.166;
    d=Math.min(d,window+.41*turbulence-.04*c);
    const notch = Math.sqrt((wx+1.06)**2+(wy+.55+.2*wz)**2*.78)-.084;
    d=Math.min(d,notch+.49*turbulence);
    }else if(type==='cirrus'){
      const filament=sample(noise,x*.15,y*2.7,z*2.12,2);
      d=sdf[p]-.101+filament*.153+.46*offset+.049*small;
    }else{
      d=Math.min(sdf[p]+erosion*(offset+turbulence-.036),base-1.29-floor+.07*b+.16*turbulence);
      const gap=Math.min(3.33-Math.abs((x+.5-NX/2)*STEP),1.84-Math.abs((z+.5-NZ/2)*STEP),2.1-Math.abs((y+.5-NY/2)*STEP));
      d=Math.min(d,gap*.56+erosion*(.7*turbulence+.44*offset)-.09);
    }
    const border = Math.min(x,NX-1-x,y,NY-1-y,z,NZ-1-z);
    d=Math.min(d,(border-3)*STEP);
    field[p*2] = 255*saturate(d+.55)+.5;
    if(distribution)distribution[field[p*2]]++;
  }
  if(distribution){
    let threshold=255,filled=0;
    while(threshold>138&&filled<8000)filled+=distribution[threshold--];
    const bias=Math.max(0,146-threshold);
    if(bias)for(let i=0;i<field.length;i+=2){
      if(field[i]>98)field[i]=Math.min(255,field[i]+bias);
    }
  }
  self.postMessage({stage:'Calculando la luz ambiental…'});
  // Oclusión de la bóveda celeste a escala local y a escala de la torre.
  for (let z=0;z<NZ;z++) for (let x=0;x<NX;x++) {
    let overhead=0;
    for(let y=NY-1;y>=0;y--) {
      const p=z*SLICE+y*NX+x, i=p*2;
      const d=field[i]/255-.55;
      overhead=overhead*.972 + saturate((d+.027)*7)*.086;
      if (d<-.16) continue;
      let occlusion=0;
      for (let s=4;s<=16;s*=2) {
        const l=2*s, r=l*SLICE, u=l*NX;
        occlusion+=saturate(((x+s<NX ? field[i+l] : 0)-120)/65)+saturate(((x>=s ? field[i-l] : 0)-120)/65)
          +saturate(((field[i+r]||0)-120)/65)+saturate(((field[i-r]||0)-120)/65)
          +saturate(((y+s<NY ? field[i+u] : 0)-120)/65);
      }
      field[i+1]=255*saturate((1-occlusion*.053)/(1+overhead*1.7));
    }
  }
  return field;
}

self.onmessage = ({data:{family='original',number=782531}}) => {
  classic=family==='original'&&number===782531;
  seed=classic?782531:((number|0)^0x46a5d1c3)||-1;
  self.postMessage({stage:'Generando ruido tridimensional…'});
  const noise = makeNoise();
  self.postMessage({stage:'Formando estructuras volumétricas…'});
  const field = buildField(noise,family);
  self.postMessage({field,noise,size:[NX,NY,NZ],tile:N}, [field.buffer,noise.buffer]);
};

import {lights,ramp} from './air.js';

// Las siete entradas de PRISM conservan sus valores originales. Los dos
// identificadores siguientes se comparten con el programa de dispersión.
const natural=lights.map(([name,az,alt,key,fill,horizon,zenith,lower,exposure],id)=>
  ({name,az,alt,key,fill,horizon,zenith,lower,exposure,id,halo:1}));
const custom=new WeakMap();
export const palette=[
  ['White','#ffffff'],['Porcelain','#f5f0e6'],['Rose','#f2aec5'],
  ['Lavender','#bba5eb'],['Mint','#a9e1c6'],['Glacier','#a5cff1'],
  ['Peach','#f5c0a0'],['Coral','#eb8f91'],['Lilac','#c9a2da'],['Lemon','#f2e5a2']
];
const lens=()=>({optics:true,flare:false,style:0,intensity:1,az:null,alt:null});
export function defaultSpectra(){
  return {
    mode:'natural',godRays:1,
    natural:{...lens(),light:0},
    void:{...lens(),space:false,solar:'#ffffff',ambient:'#dce8ff',linked:false,power:1,fill:.48,saturation:1,halo:.8},
    chroma:{...lens(),solar:'#bba5eb',ambient:ambientTone('#bba5eb'),linked:true,power:1,fill:.74,saturation:1,halo:.72}
  };
}

// Los selectores entregan sRGB. Se convierte una sola vez al editar una
// muestra. La saturación pivota alrededor de la luminancia lineal D65.
function linear(hex,saturation){
  const rgb=[1,3,5].map(i=>{
    const x=parseInt(hex.slice(i,i+2),16)/255;
    return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
  });
  const y=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  const c=rgb.map(x=>Math.max(0,y+(x-y)*saturation));
  const gain=1/Math.max(1,...c);
  return c.map(x=>x*gain);
}
// Una fuente amplia de estudio se refleja en tonos algo más suaves.
// Conservamos el canal dominante, los grises y el negro. Al desvincular,
// el selector recupera el mismo color que ya iluminaba la escena.
export function ambientTone(hex){
  const c=linear(hex,1),peak=Math.max(...c);
  return '#'+c.map(x=>{
    const y=.72*x+.28*Math.sqrt(x*peak);
    const srgb=y<=.0031308?12.92*y:1.055*Math.pow(y,1/2.4)-.055;
    return Math.round(srgb*255).toString(16).padStart(2,'0');
  }).join('');
}
const energy=(a,k)=>a.map(v=>v*k);
export function lightingFor(env){
  const bank=env.spectra;
  if(!bank||bank.mode==='natural')return natural[env.light];
  const p=bank[bank.mode],isolated=bank.mode==='void';
  if(custom.has(p))return custom.get(p);
  const sun=linear(p.solar,p.saturation);
  const room=linear(p.ambient,p.saturation);
  const strength=p.power*Math.max(...sun);
  // En VOID el relleno es rebote local. Se extingue al apagar la fuente.
  // En CHROMA el cielo sigue siendo una fuente independiente.
  const bounce=isolated?1.26*ramp(0,.12,strength):2.62;
  const sky=isolated?0:p.fill;
  const key=energy(sun,p.power*(isolated?1.28:1.43));
  const peak=Math.max(...key);
  const tint=key.map(x=>Math.sqrt(x/Math.max(peak,.00001)));
  const rig={
    name:isolated?'Void':'Chroma',id:isolated?7:8,exposure:1,halo:p.halo,
    key,fill:energy(room,p.fill*bounce),
    lower:energy(room,sky*1.49),horizon:energy(room,sky*1.13),zenith:energy(room,sky*.62),
    strength,tint,glint:energy(tint,Math.sqrt(strength))
  };
  custom.set(p,rig);
  return rig;
}

// Persistir sólo los controles de Luz. Un sitio de Pages puede compartir
// origen con otros proyectos. El subdirectorio identifica esta instalación.
const locationKey=()=> 'nimbus.spectra.1:'+new URL('./',location.href).pathname;
const modes=['natural','void','chroma'];
const optics=['optics','flare','style','intensity'];
export function restoreSpectra(env){
  const bank=env.spectra=defaultSpectra();
  try{
    const saved=JSON.parse(localStorage.getItem(locationKey()));
    if(modes.includes(saved?.mode))bank.mode=saved.mode;
    if(Number.isFinite(saved?.godRays))bank.godRays=Math.min(2,Math.max(0,saved.godRays));
    for(const mode of modes){
      const src=saved?.[mode],dst=bank[mode];
      if(!src)continue;
      for(const field of ['linked','optics','flare','space']){
        if(field in dst&&typeof src[field]==='boolean')dst[field]=src[field];
      }
      for(const k of ['solar','ambient']){
        if(k in dst&&typeof src[k]==='string'&&/^#[a-f0-9]{6}$/i.test(src[k]))dst[k]=src[k].toLowerCase();
      }
      for(const k of ['power','fill','halo','saturation','intensity']){
        if(k in dst&&Number.isFinite(src[k]))dst[k]=Math.min(k==='saturation'?1.5:2,Math.max(0,src[k]));
      }
      if(dst.linked)dst.ambient=ambientTone(dst.solar);
      if(Number.isInteger(src.style)&&src.style>=0&&src.style<=4)dst.style=src.style;
      if(mode==='natural'&&Number.isInteger(src.light)&&natural[src.light])dst.light=src.light;
      if(Number.isFinite(src.az)&&Number.isFinite(src.alt)&&src.alt>=-.075&&src.alt<=1.5){
        dst.az=src.az;dst.alt=src.alt;
      }
    }
  }catch{} // Navegación privada o almacenamiento deshabilitado.
  env.light=bank.natural.light;
  selectSpectrum(env,bank.mode);
}
export function selectSpectrum(env,mode){
  const bank=env.spectra;
  bank.mode=mode;
  for(const id of optics)env[id]=bank[mode][id];
}
let timer=0;
export function rememberSpectrum(env,goal,flush=false){
  const bank=env.spectra,p=bank[bank.mode];
  if(bank.mode==='natural')p.light=env.light;
  for(const id of optics)p[id]=env[id];
  p.az=goal.az;p.alt=goal.alt;
  clearTimeout(timer);
  const save=()=>{try{localStorage.setItem(locationKey(),JSON.stringify(bank));}catch{}};
  if(flush)save();else timer=setTimeout(save,220);
}

import {createRenderer,loadVolume,profiles} from './renderer.js';
import {Camera,gestures} from './camera.js';

const $ = id=>document.getElementById(id);
const canvas=$('sky'), ui=$('ui'), loader=$('loading');
const modeButtons=[...document.querySelectorAll('[data-mode]')];
const profileButtons=[...document.querySelectorAll('[data-profile]')];
const camera=new Camera();
let gl, renderer, data, lost=false, playing=true, quality=1, request=0;
let last=0, airTime=0, idleFrames=0, toastTimer;
let aspect=1, width=1, height=1, resizeNeeded=true;
let pixelBudget=profiles[quality].pixels, cooldown=0, slow=0, fast=0;
let frames=0, elapsed=0, ready=false, pendingSync=null;
let wantStats=false, sunWasMoving=false, isResting=false;

function message(text){
  clearTimeout(toastTimer);
  $('toast').textContent=text;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,2200);
}
function fail(error){
  console.error('NIMBUS LAB',error);
  ready=false;
  loader.hidden=false;
  loader.classList.remove('ready');
  loader.classList.add('failed');
  $('status').textContent=gl?'No se pudo preparar la escena. Inténtalo de nuevo.':'Activa WebGL 2 en un navegador compatible y vuelve a intentarlo.';
  $('retry').hidden=false;
}
$('retry').onclick=()=>location.reload();
function schedule(){
  if(!request && ready && !lost && !document.hidden)request=requestAnimationFrame(frame);
}
function wake(){
  idleFrames=0;
  if(isResting){isResting=false;last=0;frames=elapsed=0;}
  schedule();
}
function resetTimings(){
  last=elapsed=frames=slow=fast=0;
  cooldown=performance.now()+2400;
}
function resetResolution(){
  pixelBudget=profiles[quality].pixels;
  resizeNeeded=true;
  resetTimings();
  wake();
}
function fit(){
  const w=Math.max(1,canvas.clientWidth), h=Math.max(1,canvas.clientHeight);
  aspect=w/h;
  const dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(1550000/(w*h)),3072/Math.max(w,h));
  const dw=Math.max(1,Math.round(w*dpr)), dh=Math.max(1,Math.round(h*dpr));
  if(canvas.width!==dw || canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const factor=Math.min(1,Math.sqrt(pixelBudget/(dw*dh)));
  width=Math.max(1,Math.round(dw*factor));
  height=Math.max(1,Math.round(dh*factor));
  renderer.resize(width,height);
  $('resolution').textContent=width+' × '+height;
  resizeNeeded=false;
}
function adapt(now,ms){
  // Medimos la cadencia de fotogramas entregados, no el tiempo de envío a GL.
  const cfg=profiles[quality];
  frames++; elapsed+=ms;
  if(elapsed<750)return;
  const fps=1000*frames/elapsed;
  $('fps').textContent=fps.toFixed(1)+' FPS';
  $('ms').textContent=(elapsed/frames).toFixed(1)+' ms';
  frames=elapsed=0;
  if(!playing || now<cooldown || camera.sunMoving)return;
  slow=fps<cfg.target*.86 ? slow+1 : 0;
  fast=fps>Math.min(57,cfg.target*1.29) ? fast+1 : 0;
  // Umbral y persistencia asimétricos. Una subida cuesta más que una bajada.
  if(slow<2 && fast<6)return;
  const max=Math.min(cfg.max,canvas.width*canvas.height);
  const next=Math.min(max,Math.max(Math.min(max,cfg.min),pixelBudget*(slow>=2 ? .815 : 1.14)));
  if(Math.abs(next-pixelBudget)>pixelBudget*.025){
    pixelBudget=next;
    resizeNeeded=true;
  }
  cooldown=now+(slow>=2?2600:4900);
  slow=fast=0;
}
function frame(now){
  request=0;
  if(!ready || lost || document.hidden)return;
  const delta=last?now-last:16.67;
  if(last && delta<14.2){schedule();return;}
  try {
    // No acumulamos trabajo si la GPU aún procesa un fotograma pesado.
    if(pendingSync){
      const state=gl.clientWaitSync(pendingSync,0,0);
      if(state===gl.TIMEOUT_EXPIRED && delta<180){schedule();return;}
      gl.deleteSync(pendingSync);
      pendingSync=null;
    }
    if(resizeNeeded)fit();
    const dt=Math.min(.075,delta/1000);
    if(playing)airTime+=dt;
    camera.update(dt,aspect,playing);
    const sunInMotion=camera.sunMoving;
    if(sunWasMoving && !sunInMotion)renderer.reset();
    sunWasMoving=sunInMotion;
    renderer.render(camera,airTime,quality,camera.moving,sunInMotion);
    pendingSync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(last && delta>0 && delta<1000)adapt(now,delta);
    last=now;
    if(!loader.classList.contains('ready')){
      loader.classList.add('ready');
      setTimeout(()=>{if(ready&&!lost)loader.hidden=true;},550);
    }
    if(camera.moving || sunInMotion || playing)idleFrames=0;
    else idleFrames++;
    if(idleFrames<18) schedule();
    else {
      isResting=true;
      $('fps').textContent='En pausa'; $('ms').textContent='— ms';
    }
  }catch(e){if(!lost && !gl.isContextLost())fail(e);}
}

function showPanels(menu=false){
  $('qualities').hidden=!menu;
  $('metrics').hidden=menu||!wantStats;
  $('quality').setAttribute('aria-expanded',String(menu));
  $('stats').setAttribute('aria-expanded',String(!menu && wantStats));
  $('toast').hidden=true;
}
function hide(value){
  ui.classList.toggle('gone',value);
  ui.inert=value;
  showPanels(false);
  if(value)message('Toca la pantalla para ver los controles');
}
function chooseMode(mode,notify=true){
  camera.select(mode);
  canvas.dataset.mode=mode;
  for(const btn of modeButtons)btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  showPanels();
  if(notify && !wantStats){
    if(mode==='fly'&&!playing)message('Pulsa reproducir para iniciar el vuelo');
    else message({orbit:'Arrastra para girar · Pellizca para acercar',sun:'Arrastra para mover el Sol',fly:'Vuelo guiado · Arrastra para dirigir'}[mode]);
  }
  wake();
}
function chooseProfile(index){
  quality=index;
  const cfg=profiles[quality];
  for(const b of profileButtons)b.setAttribute('aria-pressed',String(Number(b.dataset.profile)===quality));
  $('qualityName').textContent=$('profileName').textContent=cfg.name;
  $('samples').textContent='Hasta '+cfg.steps;
  showPanels();
  resetResolution();
}
function setPlaying(value){
  playing=value;
  const title=value?'Pausar':'Reanudar';
  $('toggle').setAttribute('aria-label',title);
  $('toggle').title=title;
  $('toggle').querySelector('use').setAttribute('href',value?'#pause':'#play');
  resetTimings();
  showPanels();
  wake();
}
function reset(){
  clearInput();
  airTime=0;
  camera.reset();
  renderer?.reset();
  chooseMode('orbit',false);
  setPlaying(true);
}
for (const b of modeButtons)b.onclick=()=>chooseMode(b.dataset.mode);
for (const b of profileButtons)b.onclick=()=>chooseProfile(+b.dataset.profile);
$('toggle').onclick=()=>setPlaying(!playing);
$('home').onclick=reset;
$('clean').onclick=()=>hide(true);
$('quality').onclick=()=>showPanels($('qualities').hidden);
$('stats').onclick=()=>{wantStats=$('metrics').hidden;showPanels();};

const clearInput=gestures(canvas,camera,{
  begin:()=>{showPanels();},
  tap:()=>{if(ui.classList.contains('gone'))hide(false);},
  wake
});
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape'){hide(false);return;}
  if(!ready || e.repeat)return;
  if(e.key.toLowerCase()==='h')hide(!ui.classList.contains('gone'));
  if(e.key.toLowerCase()==='r')reset();
  if(e.code==='Space' && e.target.tagName!=='BUTTON'){e.preventDefault();setPlaying(!playing);}
});
function invalidate(){
  resizeNeeded=true;
  resetTimings();
  wake();
}
window.addEventListener('resize',invalidate);
window.visualViewport?.addEventListener('resize',invalidate);
window.addEventListener('pageshow',invalidate);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    cancelAnimationFrame(request); request=0;
  }else invalidate();
});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  lost=true;ready=false;
  cancelAnimationFrame(request); request=0;
  renderer=null; pendingSync=null;
  loader.hidden=false;
  loader.classList.remove('ready');
  $('status').textContent='Recuperando el renderizador…';
  clearInput();
  setTimeout(()=>{if(lost)$('retry').hidden=false;},5500);
});
function initialize(){
  if(lost || !data || ready)return;
  try{
    renderer=createRenderer(gl,data);
    ready=true;
    $('retry').hidden=true;
    invalidate();
  }catch(e){if(!gl.isContextLost())fail(e);}
}
canvas.addEventListener('webglcontextrestored',()=>{
  lost=false;
  initialize();
});
async function offline(){
  const state=$('cacheState');
  if(!('serviceWorker' in navigator) || !window.isSecureContext){
    state.textContent='No disponible';return;
  }
  try{
    const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    const worker=reg.installing;
    if(worker)worker.addEventListener('statechange',()=>{
      if(worker.state==='redundant' && !reg.active)state.textContent='No disponible';
    });
    await navigator.serviceWorker.ready;
    state.textContent='Listo';
  }catch{state.textContent='No disponible';}
}
async function start(){
  chooseMode('orbit',false);
  chooseProfile(1);
  offline();
  try{
    gl=canvas.getContext('webgl2',{alpha:false,depth:false,stencil:false,antialias:false,preserveDrawingBuffer:false});
    if(!gl)throw Error('WebGL 2 no disponible');
    data=await loadVolume();
    initialize();
  }catch(e){fail(e);}
}
start();

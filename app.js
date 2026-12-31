import {restoreSpectra,rememberSpectrum,selectSpectrum,defaultSpectra,lightingFor} from './spectra.js';
import {paperStudio,loadSheet} from './studio.js';
import {createRenderer,loadVolume,profiles} from './renderer.js';
import {Camera,gestures} from './camera.js';

import {Air,defaults,familyNames,lights} from './air.js';
import {Glider} from './flight.js';
import {Lens} from './water.js';
import {Soundscape} from './audio.js';
import {environmentMenu,titles,nextSeed} from './settings.js';
import {watchViewport} from './viewport.js';

const $ = id=>document.getElementById(id);
const canvas=$('sky'), ui=$('ui'), loader=$('loading');
const modeButtons=[...document.querySelectorAll('[data-mode]')];
const profileButtons=[...document.querySelectorAll('[data-profile]')];
const camera=new Camera(), plane=new Glider(), lens=new Lens(), sound=new Soundscape();
let settings=defaults(), air, busy=false, lite=false;
let dismissTimer=0, lastPulse=-Infinity, nextGuard=0;
restoreSpectra(settings);
setLight(true);
settings.reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let gl, renderer, data, lost=false, playing=true, quality=1, request=0;
let last=0, idleFrames=0, toastTimer;
let aspect=1, width=1, height=1, resizeNeeded=true;
let pixelBudget=profiles[quality].pixels, cooldown=0, slow=0, fast=0;
let frames=0, elapsed=0, ready=false, pendingSync=null;
let wantStats=false, sunWasMoving=false, isResting=false;

let editor,editing=false,design=null,canStore=true;
const sheetReady=loadSheet().then(value=>{
  design=value;renderer?.setArt(value);if(plane.active)wake();
}).catch(()=>{canStore=false;});

function previewPaper(art,ratio,yaw,pitch){
  if(lost||!renderer||!ready)return null;
  if(resizeNeeded)fit();
  renderer.preview(art,ratio,yaw,pitch);
  return canvas;
}
function returnFromPaper(art,note){
  const changed=design!==art;
  design=art;renderer?.setArt(design);
  editing=false;
  ui.hidden=false;ui.inert=false;
  if(changed&&plane.active)showPanels();
  else $('openPaper').focus({preventScroll:true});
  resetTimings();wake();
  if(note)message(note);
}
$('openPaper').onclick=async()=>{
  if(!ready||lost||busy||editing)return;
  await sheetReady;
  if(!ready||lost||busy||editing||$('studio').hidden)return;
  if(!editor)editor=paperStudio(design,previewPaper,returnFromPaper,canStore);
  clearInput();plane.release();sound.quiet();
  editing=true;
  cancelAnimationFrame(request);request=0;
  ui.hidden=true;ui.inert=true;
  $('toast').hidden=true;
  editor.open();
};

function message(text){
  clearTimeout(toastTimer);
  $('toast').textContent=text;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,2200);
}
function fail(error){
  console.error('NIMBUS LAB',error);
  ready=false; sound.quiet();
  loader.hidden=false;
  loader.classList.remove('ready');
  loader.classList.add('failed');
  $('status').textContent=gl?'No se pudo preparar la escena. Inténtalo de nuevo.':'Activa WebGL 2 en un navegador compatible y vuelve a intentarlo.';
  $('retry').hidden=false;
}
$('retry').onclick=()=>location.reload();
function schedule(){
  if(!editing && !request && ready && !busy && !lost && !document.hidden)request=requestAnimationFrame(frame);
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
  lite=false;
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
  if(plane.active)lens.pack(aspect);
  diagnostic();
}
function diagnostic(){
  const pct=Math.round(Math.sqrt(width*height/(canvas.width*canvas.height))*100);
  $('adaptive').textContent=(lite?'Efectos reducidos':'Completa')+' · '+pct+'%';
  $('volumes').textContent='1';
  $('waterRow').hidden=!plane.active;
  $('arcs').textContent=String(air?.electric.active||0);
  $('water').textContent=lens.beads+' · '+(lens.cover*100).toFixed(1)+'%';
}
function adapt(now,ms){
  // Medimos la cadencia de fotogramas entregados, no el tiempo de envío a GL.
  const cfg=profiles[quality];
  frames++; elapsed+=ms;
  if(elapsed<750)return;
  diagnostic();
  const fps=1000*frames/elapsed;
  $('fps').textContent=fps.toFixed(1)+' FPS';
  $('ms').textContent=(elapsed/frames).toFixed(1)+' ms';
  frames=elapsed=0;
  if(!playing || now<cooldown || now-lastPulse<460 || camera.sunMoving || !$('studio').hidden)return;
  slow=fps<cfg.target*.86 ? slow+1 : 0;
  fast=fps>Math.min(57,cfg.target*1.29) ? fast+1 : 0;
  // Umbral y persistencia asimétricos. Una subida cuesta más que una bajada.
  if(slow<2 && fast<6)return;
  if((slow>=2&&!lite)||(fast>=6&&lite&&pixelBudget>=Math.min(cfg.pixels,canvas.width*canvas.height)*.96)){
    lite=slow>=2;
    slow=fast=0;
    cooldown=now+3100;
    diagnostic();
    return;
  }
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
  if(editing || !ready || busy || lost || document.hidden)return;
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
    // El panel mantiene el avión en posición. Los controles eléctricos
    // y ópticos siguen produciendo una vista previa en la misma escena.
    const running=playing&&(!plane.active||$('studio').hidden);
    const previous=air.electric.active;
    if(playing)air.advance(dt,lite?2:quality===0?3:4);
    if(wantStats&&previous!==air.electric.active)$('arcs').textContent=String(air.electric.active);
    if(playing&&air.electric.sounds&&now>nextGuard){
      lastPulse=now;nextGuard=now+2600;
    }
    camera.update(dt,aspect,running);
    if(plane.active){
      plane.update(dt,aspect,camera,air,running);
      if(playing)lens.advance(dt,plane,air,aspect,lite);
    }
    if(playing&&sound.enabled){
      try{sound.update(air,plane,camera);}
      catch(e){
        console.warn('Audio',e);
        sound.enabled=false;
        $('sound').checked=false;
        message('Audio interrumpido');
      }
    }
    const sunInMotion=camera.sunMoving;
    if(sunWasMoving && !sunInMotion)renderer.reset();
    sunWasMoving=sunInMotion;
    renderer.render(camera,air,quality,plane,lens,lite);
    pendingSync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(last && delta>0 && delta<1000)adapt(now,delta);
    last=now;
    if(!loader.classList.contains('ready')){
      loader.classList.add('ready');
      clearTimeout(dismissTimer);
      dismissTimer=setTimeout(()=>{if(ready&&!lost&&!busy)loader.hidden=true;},550);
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

function adjust(id,value){
  if(!ready||busy||lost||settings[id]===value)return;
  if(id==='backdrop'){
    const bank=settings.spectra;
    if(bank.mode!=='void'||bank.void.space===value)return;
    // El fondo queda fuera del historial de la luz y del volumen.
    bank.void.space=value;
    rememberSpectrum(settings,camera.goal);
    wake();return;
  }
  if(id==='godRays'){
    settings.spectra.godRays=value;
    rememberSpectrum(settings,camera.goal);
    wake();return;
  }
  if(id==='spectrum'){
    const bank=settings.spectra;
    if(bank.mode===value)return;
    rememberSpectrum(settings,camera.goal);
    const first=bank[value].az===null;
    if(first){
      // La primera visita conserva el ángulo y las ópticas que ya se ven.
      const old=bank[bank.mode];
      for(const k of ['az','alt','optics','flare','style','intensity'])bank[value][k]=old[k];
    }
    selectSpectrum(settings,value);
    setLight(false);
    rememberSpectrum(settings,camera.goal);
    labels();wake();return;
  }
  if(id==='photometry'){
    const bank=settings.spectra;
    if(bank.mode==='natural')return;
    // Nueva referencia únicamente para los cambios de radiometría. El
    // renderizador mantiene intactos los volúmenes y su atlas de sombra.
    bank[bank.mode]={...bank[bank.mode],...value};
    rememberSpectrum(settings,camera.goal);
    wake();return;
  }
  settings[id]=value;
  if(id==='light'){setLight(false,true);labels();renderer.reset();}
  if(['light','optics','flare','intensity','style'].includes(id))rememberSpectrum(settings,camera.goal);
  if(id==='optics')renderer.reset();
  if((id==='activity'&&!value)||(id==='reduced'&&value))sound.stopThunder();
  if(id==='activity'||id==='reduced'||id==='length')air.electric.tune(air);
  if(!settings.water||settings.condensation===0)lens.clear();
  if(!settings.water)plane.wetness=0;
  if(id==='size'&&!playing&&plane.active){lens.scale=value;lens.pack(aspect);}
  diagnostic();wake();
}
const toggleEnvironment=environmentMenu(sound,()=>settings,applySettings,()=>{showPanels();wake()},message,adjust,{
  get active(){return plane.active;},
  get external(){return plane.targetView===1;},
  toggle:changeView
});
function showPanels(menu=false,studio=false){
  const wasOpen=!$('studio').hidden;
  toggleEnvironment(studio);
  if(wasOpen||studio)wake();
  $('qualities').hidden=!menu;
  $('metrics').hidden=menu||studio||!wantStats;
  $('quality').setAttribute('aria-expanded',String(menu));
  $('stats').setAttribute('aria-expanded',String(!menu && !studio && wantStats));
  $('toast').hidden=true;
}
function hide(value){
  ui.classList.toggle('gone',value);
  ui.inert=value;
  showPanels(false);
  if(value)message('Toca la pantalla para ver los controles');
}
function chooseMode(mode,notify=true){
  const paper=mode==='paper',changed=paper!==plane.active;
  if(ready&&changed)transition();
  clearInput();
  plane.release();
  if(paper&&!plane.active&&air){
    plane.launch(air);
    if(!playing)setPlaying(true);
  }else if(!paper)plane.active=false;
  if(changed){
    lens.clear();renderer?.reset();resetTimings();
  }
  ui.classList.toggle('flying',paper);
  $('view').hidden=!paper;
  viewLabel();
  camera.select(mode);
  diagnostic();
  canvas.dataset.mode=mode;
  for(const btn of modeButtons)btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  showPanels();
  if(notify && !wantStats){
    if(mode==='fly'&&!playing)message('Pulsa reproducir para iniciar el vuelo');
    else message({orbit:'Gira con un dedo · Mueve y acerca con dos',sun:lightingFor(settings).id===5?'Arrastra para mover la Luna':'Arrastra para mover el Sol',fly:'Vuelo guiado · Arrastra para dirigir',paper:'Paper Flight · Arrastra para pilotar'}[mode]);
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
  if(!playing){clearInput();plane.release();sound.quiet();}
  const title=value?'Pausar':'Reanudar';
  $('toggle').setAttribute('aria-label',title);
  $('toggle').title=title;
  $('toggle').querySelector('use').setAttribute('href',value?'#pause':'#play');
  resetTimings();
  showPanels();
  wake();
}
function viewLabel(){
  const ext=plane.active&&plane.targetView===1;
  $('view').setAttribute('aria-pressed',String(ext));
  $('lensName').textContent=ext?'3ª':'1ª';
}
function changeView(){
  if(!plane.active)return;
  plane.toggle();viewLabel();renderer?.reset();wake();
}
function transition(){
  // Un fundido del canvas dejaría ver el fondo dorado de carga en VOID.
  if(settings.spectra.mode!=='natural')return;
  if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    canvas.animate?.([{opacity:.57},{opacity:1}],{duration:380,easing:'ease-out'});
}
function setLight(instant,preset=false){
  const bank=settings.spectra,p=bank[bank.mode];
  const base=lights[bank.mode==='natural'?settings.light:0];
  const az=preset?base[1]:p.az??base[1];
  const alt=preset?base[2]:p.alt??base[2];
  camera.goal.az=az;camera.goal.alt=alt;
  if(instant){camera.current.az=az;camera.current.alt=alt;}
}
function reset(){
  if(!ready||busy)return;
  const paper=plane.active;
  plane.active=false;
  clearInput();lens.clear();sound.quiet();
  camera.reset();air.reset();setLight(true,true);rememberSpectrum(settings,camera.goal);
  renderer.reset();
  chooseMode(paper?'paper':'orbit',false);
  setPlaying(true);
}
function labels(){
  const name=familyNames[settings.family];
  $('sceneName').textContent=settings.scene!=='studio'?titles[settings.scene]:settings.family==='original'?'Cúmulo':name.replace('Cumulus ','C. ');
  $('timeName').textContent=lightingFor(settings).name;
  $('scene').title=titles[settings.scene]+' · '+name+' · '+$('timeName').textContent;
}
function status(text){if(!lost)$('status').textContent=text;}
async function applySettings(next,home=false){
  if(busy||lost||!ready)return;
  const generate=settings.number!==next.number||settings.family!==next.family;
  const restart=settings.family!==next.family||settings.scene!==next.scene||home;
  const previousLight=settings.light;
  const mode=home?'orbit':camera.mode;
  const wasExternal=plane.active&&plane.targetView;
  showPanels();
  if(!generate&&!restart&&previousLight===next.light){wake();return;}
  clearInput();plane.release();sound.quiet();
  try{
    if(generate){
      busy=true;
      $('diceButton').disabled=true;
      clearTimeout(dismissTimer);
      loader.hidden=false;
      loader.classList.add('preparing');loader.classList.remove('ready');
      $('sceneTitle').textContent=next.scene==='studio'?familyNames[next.family]:titles[next.scene];
      status('Preparando el campo de densidad…');
      const nextData=await loadVolume(next,status);
      status('Actualizando el volumen…');
      if(!lost&&renderer)renderer.replace(nextData);
      data=nextData;
    }
    if(home)next.spectra={...settings.spectra,mode:'natural',natural:defaultSpectra().natural};
    settings=next;
    const newPreset=home||(settings.spectra.mode==='natural'&&previousLight!==settings.light);
    labels();
    if(restart){
      if(!generate)transition();
      air=new Air(data,settings);lens.clear();plane.active=false;
      camera.reset();setLight(true,newPreset);
      chooseMode(mode,false);
      if(wasExternal&&plane.active)changeView();
      setPlaying(true);
    }else{
      air.settings=settings;
      if(generate)air.setField(data);
      air.electric.tune(air);
      if(newPreset){transition();setLight(false,true);}
    }
    rememberSpectrum(settings,camera.goal);
    renderer?.reset();resetTimings();diagnostic();
  }catch(error){
    console.error(error);
    if(!lost)message('No se pudo preparar la nube. Se conserva la escena anterior.');
  }finally{
    busy=false;
    $('diceButton').disabled=false;
    if(!lost&&!renderer)initialize();
    wake();
  }
}
// Un toque trabaja siempre sobre la configuración activa. No aplica
// borradores del panel ni relanza el avión al cambiar únicamente la semilla.
$('diceButton').onclick=()=>{
  if(!ready||busy||lost)return;
  const number=nextSeed(settings.number);
  return applySettings({...settings,number});
};
$('scene').onclick=()=>{
  if(!ready||busy)return;
  const opening=$('studio').hidden;
  showPanels(false,opening);
  if(opening){clearInput();plane.release();}
};
$('view').onclick=changeView;
for (const b of modeButtons)b.onclick=()=>chooseMode(b.dataset.mode);
for (const b of profileButtons)b.onclick=()=>chooseProfile(+b.dataset.profile);
$('toggle').onclick=()=>setPlaying(!playing);
$('home').onclick=reset;
$('clean').onclick=()=>hide(true);
$('quality').onclick=()=>showPanels($('qualities').hidden);
$('stats').onclick=()=>{wantStats=$('metrics').hidden;showPanels();};

const clearInput=gestures(canvas,camera,{
  begin:()=>{
    // El gesto que cierra un panel no se transfiere a la cámara.
    if(editing)return false;
    if(!$('studio').hidden||!$('qualities').hidden){showPanels();return false;}
    return ready&&!busy&&!lost;
  },
  stick:(x,y)=>plane.stick(x,y),
  tap:()=>{if(ui.classList.contains('gone'))hide(false);},
  wake:()=>{
    if(camera.mode==='sun')rememberSpectrum(settings,camera.goal);
    wake();
  }
});
window.addEventListener('keydown',e=>{
  if(editing){if(e.key==='Escape')editor.back();return;}
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape'){hide(false);return;}
  if(!ready||busy||e.repeat||!$('studio').hidden)return;
  const key=e.key.toLowerCase();
  if(key==='h')hide(!ui.classList.contains('gone'));
  if(key==='r')reset();
  if(key==='c')changeView();
  if(plane.active && ['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown'].includes(key)){
    e.preventDefault();plane.keys.add(key);
  }
  if(e.code==='Space' && e.target.tagName!=='BUTTON'){e.preventDefault();setPlaying(!playing);}
});
window.addEventListener('keyup',e=>plane.keys.delete(e.key.toLowerCase()));
window.addEventListener('pointerup',()=>{if(!editing)sound.resume();},{passive:true});
window.addEventListener('blur',()=>{plane.release();if(editing)editor.finish();});
window.addEventListener('pagehide',()=>{plane.release();sound.quiet();rememberSpectrum(settings,camera.goal,true);});
function invalidate(){
  resizeNeeded=true;
  if(editing)editor.fit();
  resetTimings();
  wake();
}
watchViewport(invalidate);
window.addEventListener('pageshow',invalidate);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    rememberSpectrum(settings,camera.goal,true);
    plane.release();sound.quiet();
    cancelAnimationFrame(request); request=0;
  }else invalidate();
});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  lost=true;ready=false;plane.release();sound.quiet();
  cancelAnimationFrame(request); request=0;
  renderer=null; pendingSync=null;
  loader.hidden=false;
  loader.classList.remove('ready');
  $('sceneTitle').textContent='NIMBUS LAB · SPECTRA 1.1';
  $('status').textContent='Recuperando el renderizador…';
  clearInput();
  setTimeout(()=>{if(lost)$('retry').hidden=false;},5500);
});
function initialize(){
  if(lost || busy || !data || ready)return;
  try{
    renderer=createRenderer(gl,data);
    renderer.setArt(design);
    ready=true;
    if(editing){loader.hidden=true;loader.classList.add('ready');}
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
    data=await loadVolume(settings,status);
    air=new Air(data,settings);
    labels();
    status('Preparando la iluminación…');
    await new Promise(resolve=>setTimeout(resolve,0));
    initialize();
  }catch(e){fail(e);}
}
start();

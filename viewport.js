// El lienzo se mide aparte de los controles. En el inicio de iOS la
// altura del viewport puede omitir transitoriamente una franja de la pantalla.
export function stageSize(w,h,visible,screenW,screenH,installed,focused,previous){
  const landscape=w>h;
  let width=Math.round(w), height=Math.round(h);
  const keyboard=focused&&previous.width===width&&visible<previous.height*.8;
  if(keyboard)height=previous.height;
  if(installed&&screenW&&screenH){
    const short=Math.min(screenW,screenH),long=Math.max(screenW,screenH);
    const sw=landscape?long:short, sh=landscape?short:long;
    // Excluir multitarea, ventanas de escritorio y escalado de la página.
    if(Math.abs(sw-width)<=3&&height>=sh*.78&&height<=sh+3)height=Math.max(height,sh);
  }
  return {width,height,keyboard};
}

export function watchViewport(invalidate){
  const vv=window.visualViewport, root=document.documentElement;
  const ui=document.getElementById('ui'),seed=document.getElementById('seed');
  const mode=window.matchMedia?.('(display-mode: standalone)');
  let last={width:0,height:0}, timer, queued=0;
  function measure(){
    queued=0;
    const w=root.clientWidth||window.innerWidth,h=window.innerHeight||root.clientHeight;
    if(!w||!h)return;
    const focused=document.activeElement===seed;
    const visible=vv?.height||h;
    const installed=navigator.standalone===true||!!mode?.matches;
    const next=stageSize(w,h,visible,window.screen?.width,window.screen?.height,installed,focused,last);
    const dirty=next.width!==last.width||next.height!==last.height;
    if(dirty){
      root.style.setProperty('--stage-w',next.width+'px');
      root.style.setProperty('--stage-h',next.height+'px');
    }
    ui.classList.toggle('typing',next.keyboard);
    ui.style.setProperty('--ui-h',next.keyboard?Math.round(visible)+'px':'100%');
    ui.style.setProperty('--ui-y',next.keyboard?Math.round(vv?.offsetTop||0)+'px':'0px');
    last=next;
    if(dirty)invalidate();
  }
  function schedule(){
    if(!queued)queued=requestAnimationFrame(measure);
  }
  function settle(){
    measure();
    clearTimeout(timer);
    timer=setTimeout(schedule,320);
  }
  for(const ev of ['resize','orientationchange','pageshow'])window.addEventListener(ev,settle);
  for(const ev of ['focus','blur'])seed.addEventListener(ev,settle);
  vv?.addEventListener('resize',schedule);
  vv?.addEventListener('scroll',schedule);
  mode?.addEventListener?.('change',settle);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)settle();});
  measure();
}

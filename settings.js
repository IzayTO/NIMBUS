import {defaults, lights, familyNames} from './air.js';

const $=id=>document.getElementById(id);
export const titles={studio:'Nube',storm:'Thunderhead',genesis:'Genesis'};
export const nextSeed=n=>(n+1+Math.floor(Math.random()*4294967295))>>>0;

export function environmentMenu(sound,read,apply,dismiss,message,live,view){
  const choices=[...document.querySelectorAll('[data-scene]')];
  const family=$('family'),light=$('light'),seed=$('seed'),panel=$('studio');
  for(const [id,name] of Object.entries(familyNames))family.add(new Option(name,id));
  lights.forEach(([name],i)=>light.add(new Option(name,String(i))));
  const sections=['cloud','light','electric','flight','water','audio'];
  const levels=['Apagado','Actividad aislada','Muy ocasional','Ocasional','Ligera','Moderada',
    'Activa','Frecuente','Intensa','Muy intensa','Máxima'];
  const multipliers=['bloom','reach','thickness','length','flexibility','size','retention'];
  const percentages=['wind','condensation','volume','speed','pov','intensity'];
  const sliders=[...multipliers,...percentages];
  let scene,current='cloud';
  try{
    const name=sessionStorage.getItem('nimbus.tab');
    if(sections.includes(name))current=name;
  }catch{}
  function select(name,focus=false){
    current=name;
    for(const id of sections){
      const active=id===name,tab=$('tab-'+id);
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      $('page-'+id).hidden=!active;
    }
    $('pages').scrollTop=0;
    if(focus)$('tab-'+name).focus({preventScroll:true});
    try{sessionStorage.setItem('nimbus.tab',name);}catch{}
  }
  sections.forEach((id,i)=>{
    const tab=$('tab-'+id);
    tab.onclick=()=>select(id);
    tab.onkeydown=e=>{
      let index;
      if(e.key==='ArrowLeft')index=(i+sections.length-1)%sections.length;
      else if(e.key==='ArrowRight')index=(i+1)%sections.length;
      else if(e.key==='Home')index=0;
      else if(e.key==='End')index=sections.length-1;
      else return;
      e.preventDefault();select(sections[index],true);
    };
  });
  function indicate(){
    const n=+$('activity').value;
    const label=n+' · '+levels[n];
    $('magnet').style.setProperty('--tick',String(n));
    $('level').textContent=label;
    $('activity').setAttribute('aria-valuetext',label);
  }
  $('activity').oninput=()=>{
    indicate();
    live('activity',+$('activity').value);
  };
  function enableWater(on){
    for(const k of ['condensation','size','retention'])$(k).disabled=!on;
  }
  $('flareStyle').onchange=()=>live('style',+$('flareStyle').value);
  for(const id of ['reduced','optics','waterEnabled','flare','vortices']){
    $(id).onchange=()=>{
      if(id==='waterEnabled')enableWater($(id).checked);
      live(id==='waterEnabled'?'water':id,$(id).checked);
    };
  }
  function display(id){
    const n=+$(id).value;
    const text=percentages.includes(id)?n+' %':n.toFixed(2)+'×';
    $(id+'Value').textContent=text;
    $(id).setAttribute('aria-valuetext',text);
  }
  for(const id of sliders)$(id).oninput=()=>{
    display(id);
    const n=+$(id).value;
    if(id==='volume')sound.level=n/100;
    else live(id,percentages.includes(id)?n/100:n);
  };
  function refresh(){
    for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.scene===scene));
    $('speedRow').hidden=scene!=='genesis';
    family.disabled=scene==='storm';
  }
  function fill(s){
    scene=s.scene;family.value=s.family;light.value=String(s.light);
    seed.value=String(s.number);$('rate').value=String(s.rate);
    $('activity').value=String(s.activity);
    $('reduced').checked=s.reduced;$('optics').checked=s.optics;
    $('vortices').checked=s.vortices;
    $('waterEnabled').checked=s.water;enableWater(s.water);
    $('flare').checked=s.flare;$('flareStyle').value=String(s.style);
    $('sound').checked=sound.enabled;
    for(const id of sliders){
      $(id).value=String(id==='volume'?Math.round(sound.level*100):percentages.includes(id)?Math.round(s[id]*100):s[id]);
      display(id);
    }
    $('viewRow').hidden=!view.active;
    $('perspective').value=view.external?'1':'0';
    indicate();refresh();select(current);
  }
  function toggle(on){
    if(panel.hidden===!on)return;
    panel.hidden=!on;
    $('ui').classList.toggle('open',on);
    $('scene').setAttribute('aria-expanded',String(on));
    if(on)fill(read());
    else if(document.activeElement===seed)seed.blur();
  }
  // Formación y escenario son borradores hasta pulsar Explorar. El resto
  // se escucha y se ve en directo, también al cambiar de pestaña.
  for(const b of choices)b.onclick=()=>{
    if(b.dataset.scene===scene)return;
    const old=scene;
    scene=b.dataset.scene;
    if(scene==='storm'){
      family.value='cumulonimbus';light.value='6';
    }else if(old==='storm'){
      family.value=read().family;
      light.value=read().scene==='storm'?'0':String(read().light);
    }
    refresh();
  };
  light.onchange=()=>live('light',+light.value);
  $('rate').onchange=()=>live('rate',+$('rate').value);
  $('perspective').onchange=()=>{if(view.active&&Number(view.external)!==+$('perspective').value)view.toggle();};
  seed.oninput=()=>{seed.value=seed.value.replace(/[^0-9]/g,'').slice(0,10);};
  seed.onkeydown=e=>{if(e.key==='Enter')seed.blur();};
  $('roll').onclick=()=>{seed.value=String(nextSeed(+seed.value||0));};
  $('close').onclick=dismiss;
  $('v1').onclick=()=>apply({...defaults(),reduced:read().reduced},true);
  $('apply').onclick=()=>{
    if(!seed.value||+seed.value>4294967295){
      select('cloud');
      seed.value=String(read().number);
      seed.focus();seed.select();
      message('Usa una semilla entre 0 y 4294967295');
      return;
    }
    return apply({...read(),family:family.value,number:+seed.value,scene,light:+light.value,rate:+$('rate').value});
  };
  $('sound').onchange=async()=>{
    const button=$('sound');
    button.disabled=true;
    try{await sound.enable(button.checked);}
    catch{button.checked=false;message('No se pudo activar el audio');}
    finally{button.disabled=false;}
  };
  return toggle;
}

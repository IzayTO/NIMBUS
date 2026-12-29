import {defaults, lights, familyNames} from './air.js';

const $=id=>document.getElementById(id);
export const titles={studio:'Nube', ocean:'Cloud Ocean', storm:'Thunderhead', genesis:'Genesis'};

export function environmentMenu(sound,read,apply,dismiss,message){
  const choices=[...document.querySelectorAll('[data-scene]')];
  const family=$('family'), light=$('light'), seed=$('seed'), panel=$('studio');
  for(const [id,name] of Object.entries(familyNames))family.add(new Option(name,id));
  lights.forEach(([name],i)=>light.add(new Option(name,String(i))));
  let scene;
  function refresh(){
    for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.scene===scene));
    $('speedRow').hidden=scene!=='genesis';
    $('flashRow').hidden=scene!=='storm'&&+light.value!==6;
    family.disabled=scene==='storm';
    seed.disabled=family.value==='original';
    if(seed.disabled)seed.value='782531';
  }
  function fill(s){
    scene=s.scene;family.value=s.family;light.value=String(s.light);
    seed.value=String(s.number);$('rate').value=String(s.rate);
    $('optics').checked=s.optics;$('flashes').checked=s.flashes;
    refresh();
  }
  function toggle(on){
    panel.hidden=!on;
    $('scene').setAttribute('aria-expanded',String(on));
    if(on){
      fill(read());panel.scrollTop=0;
    }
  }
  for(const b of choices)b.onclick=()=>{
    const old=scene;
    scene=b.dataset.scene;
    if(scene==='storm'){
      family.value='cumulonimbus';light.value='6';
    }else if(scene==='ocean'){
      if(family.value==='original')seed.value='1854';
      if(family.value==='original'||old==='storm')family.value='congestus';
      light.value='3';
    }else if(old==='storm'){
      light.value='0';
    }
    refresh();
  };
  light.onchange=family.onchange=refresh;
  $('diceButton').onclick=()=>{
    if(family.value==='original')family.value='mediocris';
    seed.value=String(Math.floor(Math.random()*1e9));
    refresh();
  };
  seed.oninput=()=>{seed.value=seed.value.replace(/[^0-9]/g,'').slice(0,10)};
  $('close').onclick=dismiss;
  $('v1').onclick=()=>apply(defaults(),true);
  $('apply').onclick=()=>{
    if(!seed.value||+seed.value>4294967295){
      seed.value=String(read().number);
      seed.focus();seed.select();
      message('Usa una semilla entre 0 y 4294967295');
      return;
    }
    apply({family:family.value,number:+seed.value,scene,light:+light.value,
      optics:$('optics').checked,flashes:$('flashes').checked,rate:+$('rate').value});
  };
  $('sound').onchange=async()=>{
    const button=$('sound');
    button.disabled=true;
    try{await sound.enable(button.checked);}
    catch{button.checked=false;message('No se pudo activar el audio');}
    finally{button.disabled=false;}
  };
  $('volume').oninput=()=>{sound.level=+$('volume').value/100};
  return toggle;
}

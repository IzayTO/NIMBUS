import {sheet,topStart,topEnd} from './folds.js';
const $=id=>document.getElementById(id);
const {w,h,edge,tip}=sheet;
let revision=0;
function surface(copy){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  if(copy)ctx.drawImage(copy,0,0,w,h);
  return canvas;
}

// Sólo se persiste el último original aplicado. La operación de escritura
// sustituye el registro de manera atómica y nunca guarda guías ni historial.
function store(op,blob){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('nimbus-paper',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('studio');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>{req.onsuccess=()=>req.result.close();reject(new Error('Almacenamiento ocupado'));};
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const tx=db.transaction('studio',op==='get'?'readonly':'readwrite');
        const table=tx.objectStore('studio');
        const job=op==='put'?table.put(blob,'sheet'):table[op]('sheet');
        tx.oncomplete=()=>resolve(job.result);
        tx.onabort=()=>reject(tx.error);
      }catch(e){reject(e);}
      finally{db.close();}
    };
  });
}
export async function loadSheet(){
  const blob=await store('get');
  if(!blob)return null;
  const url=URL.createObjectURL(blob);
  try{
    const image=new Image();
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
    return {revision:++revision,canvas:surface(image)};
  }finally{URL.revokeObjectURL(url);}
}
async function persist(art){
  if(!art){await store('delete');return;}
  const image=await new Promise(resolve=>art.canvas.toBlob(resolve,'image/png'));
  if(!image)throw Error('La hoja no se pudo codificar');
  await store('put',image);
}

function guides(svg){
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const point=(p,side=1)=>[(.5+side*p[0])*w,p[1]*h].join(' ');
  const nose=tip[0]*w+' '+tip[1]*h;
  let cut='M0 0H'+w+'V'+h+'H0Z',creases='',edges='',labels='';
  for(const sign of [-1,1]){
    const path='M'+nose+edge.slice(topStart,topEnd+1).map(p=>'L'+point(p,sign)).join('')+'Z';
    cut+=path;edges+=path;
    for(const i of [topStart+1,topEnd-1])creases+='M'+nose+'L'+point(edge[i],sign);
    labels+='<text x="'+(.5+sign*.184)*w+'" y="'+h*.705+'">ALA '+(sign<0?'IZQUIERDA':'DERECHA')+'</text>';
  }
  svg.innerHTML='<path d="'+cut+'" fill="#4c4754" opacity=".137" fill-rule="evenodd"/>'+
    '<path d="'+edges+'" stroke="#816539" stroke-width="2.6" fill="none" opacity=".7"/>'+
    '<path d="'+creases+'M'+nose+'L'+point(edge[0])+'" stroke="#6e6371" stroke-width="2.3" opacity=".7" stroke-dasharray="10 10"/>'+
    '<g font-size="21" fill="#5c4d42" font-weight="600" text-anchor="middle" opacity=".73" letter-spacing="2">'+labels+
    '<text x="50%" y="91%" transform="rotate(-90 512 '+h*.91+')" text-anchor="start">PLIEGUE</text>'+
    '<text x="14%" y="20%">OCULTO</text><text x="86%" y="20%">OCULTO</text></g>';
}

const pens={pen:['Bolígrafo',5,.99],marker:['Marcador',18,.89],
  highlighter:['Resaltador',42,.34],eraser:['Borrador',48,1]};
const palette=[['Grafito','#242437'],['Coral','#e64c51'],['Ámbar','#ee873a'],
  ['Amarillo','#f4cf46'],['Verde','#25a580'],['Azul','#285bc5'],['Violeta','#9258c6']];
function stroke(ctx,op){
  if(op.clear){ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);return;}
  const pts=op.points,n=pts.length;
  ctx.lineCap=ctx.lineJoin='round';
  ctx.strokeStyle=op.color;
  ctx.beginPath();ctx.moveTo(pts[0],pts[1]);
  if(n===2)ctx.lineTo(pts[0]+.01,pts[1]);
  for(let i=2;i<n-2;i+=2)ctx.quadraticCurveTo(pts[i],pts[i+1],(pts[i]+pts[i+2])*.5,(pts[i+1]+pts[i+3])*.5);
  ctx.lineTo(pts[n-2],pts[n-1]);
  if(op.pen==='marker'){
    ctx.lineWidth=op.width*1.094;
    ctx.globalAlpha=.115;ctx.stroke();
  }
  // Una sola operación de mezcla por pasada, también con eventos coalescidos.
  ctx.lineWidth=op.width;ctx.globalAlpha=pens[op.pen][2];ctx.stroke();
  ctx.globalAlpha=1;
}

export function paperStudio(initial,preview,leave,storageReadable=true){
  const root=$('paperStudio'),area=$('workArea'),pad=$('inkPad'),proof=$('planeProof');
  const page=$('pageSurface'),fold=$('unfold'), picker=$('pigment');
  pad.width=w;pad.height=h;
  const ctx=pad.getContext('2d',{alpha:false});
  const base=surface(initial?.canvas), checkpoint=base.getContext('2d');
  const stable=surface(base), flat=stable.getContext('2d');
  let open=false,inspect=false,busy=false,applied=initial;
  let pen='marker',color=picker.value;
  let active=null,contact=null,frame=0,drag=null;
  let yaw=-.22,pitch=.82;
  let ops=[],cursor=0,baseBlank=!initial,baseRev=initial?.revision||0;
  let appliedRev=baseRev;
  const tag=()=>cursor?ops[cursor-1].revision:baseRev;
  const blank=()=>cursor?!!ops[cursor-1].clear:baseBlank;
  const dirty=()=>tag()!==appliedRev;
  const undo=$('inkUndo'),redo=$('inkRedo'),save=$('savePaper');
  guides(fold);
  function state(){
    undo.disabled=cursor===0;redo.disabled=cursor===ops.length;
    $('inkClear').disabled=blank();
    $('paperReset').disabled=blank()&&!applied;
    save.disabled=busy;
  }
  function schedule(){
    if(!frame&&open)frame=requestAnimationFrame(paint);
  }
  function paint(){
    frame=0;
    if(!open)return;
    if(inspect){
      const ratio=area.clientWidth/Math.max(1,area.clientHeight);
      const scale=Math.min(2,window.devicePixelRatio||1,Math.sqrt(1100000/(area.clientWidth*area.clientHeight||1)));
      const width=Math.max(1,Math.round(area.clientWidth*scale)),height=Math.max(1,Math.round(area.clientHeight*scale));
      if(proof.width!==width||proof.height!==height){proof.width=width;proof.height=height;}
      const sky=preview(blank()?null:{canvas:pad,revision:tag()},ratio,yaw,pitch);
      if(sky)proof.getContext('2d',{alpha:false}).drawImage(sky,0,0,width,height);
    }else{
      ctx.drawImage(stable,0,0);
      if(pending)stroke(ctx,pending.op);
      if(active&&active.points.length>2)stroke(ctx,active);
    }
  }
  function rebuild(){
    flat.drawImage(base,0,0);
    for(let i=0;i<cursor;i++)stroke(flat,ops[i]);
    ctx.drawImage(stable,0,0);
    state();schedule();
  }
  function commit(op){
    ops.length=cursor;
    op.revision=++revision;
    ops.push(op);cursor++;
    // Un único punto de partida y hasta 36 acciones. Se evita guardar
    // decenas de copias completas de la textura en la memoria del teléfono.
    if(cursor>36){
      const oldest=ops.shift();cursor--;
      stroke(checkpoint,oldest);baseBlank=!!oldest.clear;baseRev=oldest.revision;
    }
    stroke(flat,op);
    ctx.drawImage(stable,0,0);state();schedule();
  }
  // El rectángulo transformado contiene el lienzo Y las guías. Nunca
  // redimensionamos el bitmap ni multiplicamos el ancho de la herramienta.
  const pointers=new Map(),badge=$('zoomHint');
  const limit=(x,k)=>Math.max(-k,Math.min(k,x));
  let zoom=1,tx=0,ty=0,fitScale=0,gesture=null,blocked=false;
  let pending=null,tapTimer=0,hintTimer=0;
  function transform(next,x,y){
    zoom=Math.min(5,Math.max(1,next));
    tx=limit(x,Math.max(0,(w*fitScale*zoom-area.clientWidth)/2));
    ty=limit(y,Math.max(0,(h*fitScale*zoom-area.clientHeight)/2));
    page.style.transform='translate('+tx+'px,'+ty+'px) scale('+zoom+')';
  }
  function hint(){
    badge.hidden=false;
    badge.textContent=Math.round(zoom*100)+' %'+(zoom>1?'  ·  Doble toque para ajustar':'');
    clearTimeout(hintTimer);
    hintTimer=setTimeout(()=>{badge.hidden=true;},970);
  }
  function flushTap(){
    clearTimeout(tapTimer);
    const op=pending?.op;
    pending=null;
    if(op)commit(op);
  }
  function finish(){
    pointers.clear();blocked=false;gesture=null;
    flushTap();
    const op=active;active=null;contact=null;
    if(op?.points.length)commit(op);
    badge.hidden=true;
  }
  function point(event,last=false){
    const p=pointers.get(contact),r=p.rect;
    const pts=active.points;
    // Filtro espacial de baja latencia en píxeles de pantalla. Conserva
    // los extremos exactos y deja pasar enseguida los movimientos rápidos.
    function add(e,end){
      const x=(e.clientX-r.left)*w/r.width, y=(e.clientY-r.top)*h/r.height;
      const n=pts.length;
      if(!n){pts.push(x,y);return;}
      const dx=x-pts[n-2],dy=y-pts[n-1];
      const d=Math.hypot(dx,dy)*r.width/w;
      if(d<(end?.001:.29))return;
      const response=end?1:.47+.53*Math.min(1,d/5);
      pts.push(pts[n-2]+dx*response,pts[n-1]+dy*response);
    }
    const samples=event.getCoalescedEvents?.();
    if(samples?.length&&!last){
      for(const sample of samples)add(sample,false);
    }else add(event,last);
    schedule();
  }
  function beginGesture(){
    if(pointers.size<2){gesture=null;return;}
    const [a,b]=pointers.values(),box=area.getBoundingClientRect();
    const cx=box.left+box.width*.5,cy=box.top+box.height*.5;
    gesture={a,b,cx,cy,scale:zoom,span:Math.max(3,Math.hypot(a.x-b.x,a.y-b.y)),
      x:((a.x+b.x)*.5-cx-tx)/zoom,y:((a.y+b.y)*.5-cy-ty)/zoom};
  }
  function moveGesture(){
    const g=gesture,{a,b}=g;
    // El centro del pellizco puede cambiar durante el cambio de escala.
    const z=Math.max(1,Math.min(5,g.scale*Math.hypot(a.x-b.x,a.y-b.y)/g.span));
    transform(z,(a.x+b.x)*.5-g.cx-g.x*z,(a.y+b.y)*.5-g.cy-g.y*z);
    hint();
  }
  area.onpointerdown=e=>{
    if(!open||busy||inspect||e.button!==0||pointers.has(e.pointerId))return;
    e.preventDefault();
    const x=e.clientX,y=e.clientY;
    area.setPointerCapture(e.pointerId);
    const p={x,y,x0:x,y0:y,travel:0,start:e.timeStamp};
    pointers.set(e.pointerId,p);
    if(pointers.size>1){
      // El primer dedo sólo produjo una previsualización. La navegación
      // no se convierte en una operación de tinta ni invalida Rehacer.
      blocked=true;
      active=null;contact=null;flushTap();schedule();
      beginGesture();
      return;
    }
    const r=pad.getBoundingClientRect();
    if(!r.width||!r.height)return;
    if(pending){
      if(e.timeStamp-pending.at<=285&&Math.hypot(x-pending.x,y-pending.y)<24){
        clearTimeout(tapTimer);
      }else flushTap();
    }
    if(x<r.left||y<r.top||x>r.right||y>r.bottom){flushTap();return;}
    p.rect=r;
    contact=e.pointerId;
    active={pen,color:pen==='eraser'?'#ffffff':color,width:+$('brushSize').value,points:[]};
    point(e);
  };
  area.onpointermove=e=>{
    const p=pointers.get(e.pointerId);
    if(!p)return;
    p.x=e.clientX;p.y=e.clientY;
    if(gesture){moveGesture();return;}
    if(blocked)return;
    p.travel=Math.max(p.travel,Math.hypot(p.x-p.x0,p.y-p.y0));
    if(pending&&p.travel>5)flushTap();
    if(contact===e.pointerId)point(e);
  };
  function lift(e,cancel){
    const p=pointers.get(e.pointerId);
    if(!p)return;
    const isPen=e.pointerId===contact;
    if(isPen&&!cancel)point(e,true);
    pointers.delete(e.pointerId);
    if(blocked){
      // Aunque quede un dedo apoyado, no se inicia otro trazo hasta
      // que se levanten todos. Reanclar si entra o sale un tercer dedo.
      beginGesture();
      if(!pointers.size)blocked=false;
      return;
    }
    if(!isPen)return;
    const op=active;
    active=null;contact=null;
    if(cancel){flushTap();schedule();return;}
    const tap=Math.max(p.travel,Math.hypot(e.clientX-p.x0,e.clientY-p.y0))<5&&e.timeStamp-p.start<245;
    if(tap&&pending){
      clearTimeout(tapTimer);pending=null;transform(1,0,0);state();hint();schedule();return;
    }
    flushTap();
    if(tap){
      // Dibujar el punto de inmediato, pero no modificar el historial
      // hasta descartar el segundo toque.
      pending={op,at:e.timeStamp,x:p.x0,y:p.y0};
      tapTimer=setTimeout(flushTap,290);
      undo.disabled=$('inkClear').disabled=$('paperReset').disabled=false;
      schedule();
    }else commit(op);
  }
  area.onpointerup=e=>lift(e,false);
  area.onpointercancel=e=>lift(e,true);
  area.onlostpointercapture=e=>{if(e.target===area)lift(e,true);};
  area.addEventListener('wheel',e=>{
    if(inspect||busy||pointers.size)return;
    e.preventDefault();
    const b=area.getBoundingClientRect(),x=e.clientX-b.left-b.width*.5,y=e.clientY-b.top-b.height*.5;
    const z=Math.max(1,Math.min(5,zoom*Math.exp(-.002*e.deltaY*(e.deltaMode===1?16:1))));
    transform(z,x-(x-tx)*z/zoom,y-(y-ty)*z/zoom);hint();
  },{passive:false});
  for(const name of ['gesturestart','gesturechange','gestureend']){
    area.addEventListener(name,e=>{if(!inspect)e.preventDefault();},{passive:false});
  }
  undo.onclick=()=>{finish();if(cursor){cursor--;rebuild();}};
  redo.onclick=()=>{finish();if(cursor<ops.length){cursor++;rebuild();}};
  $('inkClear').onclick=()=>{finish();if(!blank())commit({clear:true});};
  $('paperReset').onclick=()=>{
    finish();
    if(!confirm('¿Restaurar la hoja blanca? Podrás deshacerlo antes de aplicar.'))return;
    if(!blank())commit({clear:true});
  };
  $('showGuides').onclick=e=>{
    const hidden=!fold.hasAttribute('hidden');
    if(hidden)fold.setAttribute('hidden','');else fold.removeAttribute('hidden');
    e.currentTarget.setAttribute('aria-pressed',String(!hidden));
  };
  const tools=[...document.querySelectorAll('[data-pen]')],swatches=[];
  function sample(){
    const size=2+27*$('brushSize').value/72;
    const circle=$('penSample');
    circle.style.width=circle.style.height=size+'px';
    circle.style.background=pen==='eraser'?'#fff':color;
    circle.style.opacity=String(pens[pen][2]);
  }
  function choose(name){
    pen=name;
    for(const btn of tools)btn.setAttribute('aria-pressed',String(btn.dataset.pen===pen));
    $('penName').textContent=pens[pen][0];$('brushSize').value=String(pens[pen][1]);sample();
  }
  function tint(hex){
    color=hex;picker.value=hex;
    let custom=true;
    for(const [b,value] of swatches){
      b.setAttribute('aria-pressed',String(value===hex));
      if(value===hex)custom=false;
    }
    picker.parentNode.classList.toggle('custom',custom);
    picker.parentNode.style.setProperty('--custom',hex);
    if(pen==='eraser')choose('marker');else sample();
  }
  for(const btn of tools)btn.onclick=()=>choose(btn.dataset.pen);
  for(const [label,hex] of palette){
    const btn=document.createElement('button');
    btn.title=label;btn.setAttribute('aria-label',label);
    btn.style.setProperty('--swatch',hex);btn.onclick=()=>tint(hex);
    swatches.push([btn,hex]);$('swatches').insertBefore(btn,picker.parentNode);
  }
  $('brushSize').oninput=e=>{pens[pen][1]=+e.target.value;sample();};
  picker.oninput=()=>tint(picker.value);
  choose(pen);tint(color);
  function angle(dx,dy){
    yaw+=dx; pitch=Math.max(-1.55,Math.min(1.55,pitch+dy));schedule();
  }
  proof.onpointerdown=e=>{
    if(drag||busy)return;
    proof.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  proof.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const unit=3.3/Math.min(proof.clientWidth,proof.clientHeight);
    angle((e.clientX-drag.x)*unit,(e.clientY-drag.y)*unit);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  proof.onlostpointercapture=proof.onpointerup=proof.onpointercancel=e=>{if(e.pointerId===drag?.id)drag=null;};
  proof.onkeydown=e=>{
    if(e.key.startsWith('Arrow')){
      e.preventDefault();
      angle((Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))*.17,
        (Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown'))*.17);
    }
  };
  function fit(){
    if(!open)return;
    if(inspect){schedule();return;}
    const ratio=Math.min(area.clientWidth/w,area.clientHeight/h,1.45);
    if(!ratio)return;
    const rescale=fitScale?ratio/fitScale:1;
    if(fitScale!==ratio){finish();drag=null;}
    fitScale=ratio;
    page.style.width=w*ratio+'px';page.style.height=h*ratio+'px';
    transform(zoom,tx*rescale,ty*rescale);schedule();
  }
  function view(mode){
    finish();drag=null;inspect=mode;
    root.classList.toggle('inspect',mode);
    page.hidden=$('inkTools').hidden=mode;
    proof.hidden=$('turnHint').hidden=!mode;
    $('showSheet').setAttribute('aria-pressed',String(!mode));
    $('showPlane').setAttribute('aria-pressed',String(mode));
    fit();
  }
  $('showSheet').onclick=()=>view(false);
  $('showPlane').onclick=()=>view(true);
  function close(message){
    if(busy||!open)return;
    finish();open=false;root.hidden=true;drag=null;
    if(frame)cancelAnimationFrame(frame);
    frame=0;
    proof.width=proof.height=1;
    leave(applied,message||(dirty()?'Borrador conservado durante esta sesión':''));
  }
  $('leavePaper').onclick=()=>close();
  save.onclick=async()=>{
    if(busy)return;
    finish();
    if(!dirty()){close();return;}
    if(applied&&blank()&&!confirm('¿Aplicar el papel original y retirar el dibujo guardado?'))return;
    const next=blank()?null:{canvas:surface(stable),revision:tag()};
    busy=true;root.inert=true;save.textContent='Guardando…';state();
    let ok=false;
    try{
      if(storageReadable){await persist(next);ok=true;}
    }catch{}
    applied=next;appliedRev=tag();
    busy=false;root.inert=false;save.textContent='Aplicar';state();
    close(ok?(next?'Diseño aplicado':'Papel original restaurado'):'Aplicado solo en esta sesión. Almacenamiento local no disponible.');
  };
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(fit).observe(area);
  return {
    open(){open=true;root.hidden=false;rebuild();view(false);$('showSheet').focus({preventScroll:true});},
    fit,back:()=>close(),finish
  };
}


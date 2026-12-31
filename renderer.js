import {wakeVS,wakeFS} from './vortices.js';
import {Prism,prismVS,prismFS,MAX_GHOSTS} from './optics.js';
import {lensVS,lensFS,DROP_LIMIT} from './water.js';
import {MAX_SEGMENTS,SLOT_COUNT} from './lightning.js';
import {arcVertex,arcFragment} from './discharge.js';
import {paperVS,paperFS,paperVertices} from './paper.js';
import {ramp} from './air.js';
import {lightingFor} from './spectra.js';
import {createStarField} from './space.js';
import {vertex, light, volume, glow, finish, charge, electricGlow} from './shaders.js';

export const profiles = [
  {name:'Performance', step:.069, steps:84, air:10, light:18, pixels:153600, min:88000, max:330000, target:60},
  {name:'Balanced', step:.046, steps:124, air:18, light:24, pixels:315000, min:148000, max:630000, target:30},
  {name:'Cinematic', step:.027, steps:208, air:32, light:34, pixels:685000, min:340000, max:1150000, target:20}
];

export function loadVolume(settings,status){
  return new Promise((resolve,reject)=>{
    const worker = new Worker(new URL('./volume.js', import.meta.url));
    worker.onmessage=({data})=>{
      if(data.stage){status(data.stage);return;}
      worker.terminate();resolve(data);
    };
    worker.onerror = e => { worker.terminate(); reject(new Error(e.message || 'Error al generar el volumen')); };
    worker.postMessage(settings);
  });
}

function compile(gl,fs,vs=vertex){
  const program=gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const uniforms = Object.create(null);
  function loc(name){
    if(!(name in uniforms))uniforms[name]=gl.getUniformLocation(program,name);
    return uniforms[name];
  }
  return {
    program,
    i:(k,x)=>gl.uniform1i(loc(k),x), f:(k,x)=>gl.uniform1f(loc(k),x),
    v2:(k,x,y)=>gl.uniform2f(loc(k),x,y), v3:(k,v)=>gl.uniform3fv(loc(k),v),
    v4:(k,v)=>gl.uniform4fv(loc(k),v), m3:(k,v)=>gl.uniformMatrix3fv(loc(k),false,v),
    tex:(k,n,t)=>{
      gl.activeTexture(gl.TEXTURE0+n);
      gl.bindTexture(t.target,t.id);
      gl.uniform1i(loc(k),n);
    }
  };
}

function texture(gl, target, wrap) {
  const id=gl.createTexture();
  gl.bindTexture(target,id);
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(target,gl.TEXTURE_WRAP_S,wrap);
  gl.texParameteri(target,gl.TEXTURE_WRAP_T,wrap);
  if(target===gl.TEXTURE_3D) gl.texParameteri(target,gl.TEXTURE_WRAP_R,wrap);
  return {id,target};
}

function fieldTexture(gl,data,size,repeat) {
  const tex=texture(gl,gl.TEXTURE_3D,repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texStorage3D(tex.target,1,repeat?gl.RGBA8:gl.RG8,...size);
  gl.texSubImage3D(tex.target,0,0,0,0,...size,repeat?gl.RGBA:gl.RG,gl.UNSIGNED_BYTE,data);
  return tex;
}

function surface(gl,width,height,mask=false) {
  const tex=texture(gl,gl.TEXTURE_2D,gl.CLAMP_TO_EDGE);
  gl.texStorage2D(tex.target,1,mask ? gl.R8 : gl.RGBA8,width,height);
  const buffer=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,tex.target,tex.id,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Búfer de dibujo incompleto');
  gl.clear(gl.COLOR_BUFFER_BIT);
  return {width,height,buffer,tex,dispose(){gl.deleteFramebuffer(buffer);gl.deleteTexture(tex.id);}};
}

// Las dos pasadas instanciadas comparten el formato de atributos. Un
// índice por vértice mantiene válido el divisor cero también en WebGL.
function batch(gl,capacity,vertices){
  const vao=gl.createVertexArray(), stream=gl.createBuffer(), ids=gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,ids);
  gl.bufferData(gl.ARRAY_BUFFER,Float32Array.from({length:vertices},(_,i)=>i),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,1,gl.FLOAT,false,4,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,stream);
  gl.bufferData(gl.ARRAY_BUFFER,capacity*48,gl.DYNAMIC_DRAW);
  for(let i=0;i<3;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,16*i);
    gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
  return {
    draw(src,n,dirty=true){
      if(!n)return;
      gl.bindVertexArray(vao);
      if(dirty){
        gl.bindBuffer(gl.ARRAY_BUFFER,stream);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,src,0,n*12);
        gl.bindBuffer(gl.ARRAY_BUFFER,null);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,vertices,n);
      gl.bindVertexArray(null);
    },
    dispose(){gl.deleteVertexArray(vao);gl.deleteBuffer(stream);gl.deleteBuffer(ids)}
  };
}
function attachDepth(gl,target){
  gl.bindFramebuffer(gl.FRAMEBUFFER,target.buffer);
  const depth=gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,target.width,target.height);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No se pudo reservar profundidad');
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);
  return depth;
}

export function createRenderer(gl,data) {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  const grid = fieldTexture(gl,data.field,data.size,false);
  const detail = fieldTexture(gl,data.noise,[data.tile,data.tile,data.tile],true);
  const shadow=compile(gl,light), scene=compile(gl,volume), filter=compile(gl,glow), post=compile(gl,finish);
  const paper=compile(gl,paperFS,paperVS),lensPass=compile(gl,lensFS,lensVS);
  const arc=compile(gl,arcFragment,arcVertex), field=compile(gl,charge);
  const halo=compile(gl,electricGlow);
  const channels=Array.from({length:SLOT_COUNT},()=>batch(gl,MAX_SEGMENTS,14));
  const drops=batch(gl,DROP_LIMIT,4);
  const up=new Float32Array(3);
  const key=new Float32Array(3),paperLighting=new Float32Array(4),lensDir=new Float32Array(3);
  let layer=null,depthBuffer=null;
  function discardLayer(){
    if(!layer)return;
    gl.deleteRenderbuffer(depthBuffer);layer.dispose();layer=depthBuffer=null;
  }
  function withDepth(){
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    if(layer?.width===w&&layer.height===h)return;
    discardLayer();
    layer=surface(gl,w,h);
    depthBuffer=attachDepth(gl,layer);
  }
  const atlases = [[96,60,8,6],[168,108,12,7]];
  const maps = atlases.map(([w,h,n,m])=>surface(gl,w*n,h*m,true));
  const prevView=new Float32Array(9), prevEye=new Float32Array(3), prevFov=new Float32Array(2);
  const lastSun=new Float32Array([2,2,2]);
  let previousRig=null, previousRays=1;
  let buffers=[], read=0, frame=0, oldQuality=-1, oldMap=-1, history=0;
  const start=(p,f)=>{
    gl.bindFramebuffer(gl.FRAMEBUFFER,f?.buffer || null);
    gl.viewport(0,0,f?.width || gl.drawingBufferWidth,f?.height || gl.drawingBufferHeight);
    gl.useProgram(p.program);
  };
  function draw(){ gl.drawArrays(gl.TRIANGLES,0,3); }
  function resize(w,h){
    if(buffers[0]?.width===w && buffers[0].height===h) return;
    releaseSkyMask();
    releaseTargets();
    for(const b of buffers) b.dispose();
    const layer=d=>surface(gl,Math.max(1,Math.round(w/d)),Math.max(1,Math.round(h/d)));
    buffers=[layer(1),layer(1),layer(4),layer(16)];
    history=0;
  }
  function downsample(input,output){
    start(filter,output);
    filter.tex('uScene',0,input.tex);
    filter.v2('uDelta',1/input.width,1/input.height);
    draw();
  }
  const grids=[[64,40,8,4],[84,54,8,6],[112,72,10,6]];
  let illumination=null, strokes=null, arcDepth=null, electric=null;
  let lastGrid=-1, lastAir=null, span=0, branch=false;
  const heads=new Float32Array(16),axes=new Float32Array(16),mist=new Float32Array(16),hues=new Float32Array(16);
  const arcDir=new Float32Array(16),paperDir=new Float32Array(16);
  const versions=new Int32Array(4),sent=new Int32Array(4),ranges=new Float32Array(4);
  function releaseTargets(){
    if(strokes){gl.deleteRenderbuffer(arcDepth);strokes.dispose();}
    if(electric){
      for(const f of electric.pair)gl.deleteFramebuffer(f.buffer);
      electric.light.dispose();electric.local.dispose();electric.wide.dispose();
    }
    strokes=arcDepth=electric=null;
  }
  function releaseElectric(){
    releaseTargets();
    illumination?.dispose();
    illumination=lastAir=null;
    lastGrid=-1;versions.fill(-1);sent.fill(0);
  }
  // La segunda salida se comparte entre ambos cuadros del historial.
  // Puede contener luz eléctrica y transmitancia o sólo transmitancia.
  function pairedTargets(w,h,extra){
    return buffers.slice(0,2).map(target=>{
      const buffer=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,target.tex.id,0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,extra.tex.id,0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No se pudo separar la luz del volumen');
      return {width:w,height:h,buffer};
    });
  }
  let stars=null,skyMask=null;
  function releaseSkyMask(){
    if(!skyMask)return;
    for(const f of skyMask.pair)gl.deleteFramebuffer(f.buffer);
    skyMask.visibility.dispose();
    skyMask=null;
  }
  function createTargets(w,h,lite){
    const light=surface(gl,w,h);
    const pair=pairedTargets(w,h,light);
    const level=n=>surface(gl,Math.max(1,Math.round(w/n)),Math.max(1,Math.round(h/n)));
    return {pair,light,lite,local:level(lite?4:3),wide:level(lite?16:9)};
  }
  function flare(input,out){
    start(halo,out);
    halo.tex('uScene',0,input.tex);
    halo.v2('uDelta',1/input.width,1/input.height);
    halo.f('uStride',input.width/out.width*.343);
    draw();
  }
  function discharge(camera,air,w,h,quality,lite){
    const e=air.electric, cfg=air.settings;
    span=0;branch=false;heads.fill(0);
    if(!e.active){
      if(!cfg.activity&&(electric||illumination))releaseElectric();
      return;
    }
    const mode=lite?0:quality,layout=grids[mode];
    if(!electric||electric.lite!==lite){
      releaseTargets();electric=createTargets(w,h,lite);
    }
    if(!illumination||lastGrid!==mode){
      const [x,y,a,b]=layout;
      illumination?.dispose();illumination=surface(gl,x*a,y*b);
      versions.fill(-1);lastGrid=mode;
    }
    if(lastAir!==air){versions.fill(-1);lastAir=air;}
    const reach=cfg.reduced?Math.min(1,cfg.reach):cfg.reach;
    let update=false;
    for(let i=0;i<SLOT_COUNT;i++){
      const s=e.slots[i];
      if(!s.live||s.power<.00001)continue;
      const offset=i*4;
      span=i+1;
      if(s.count)branch=true;
      heads.set(s.origin,offset);heads[offset+3]=s.power;
      axes.set(s.axis,offset);axes[offset+3]=s.phase;
      mist.set(s.mist,offset);
      hues[offset]=.40+.19*s.hue;hues[offset+1]=.69-.13*s.hue;hues[offset+2]=1;
      if(versions[i]===s.serial&&Math.abs(ranges[i]-reach)<.0001)continue;
      if(!update){
        start(field,illumination);
        field.tex('uField',0,grid);field.v4('uGrid',layout);
        field.v2('uLife',air.growth,air.fading);field.v4('uEvolution',air.evolution);
        field.f('uReach',reach);field.i('uTaps',mode===0?2:mode===1?3:5);
        update=true;
      }
      gl.colorMask(i===0,i===1,i===2,i===3);
      field.v4('uSources[0]',s.sources);draw();
      if(versions[i]!==s.serial)sent[i]=0;
      versions[i]=s.serial;ranges[i]=reach;
    }
    if(update)gl.colorMask(true,true,true,true);
    if(!branch)return;
    if(!strokes){
      strokes=surface(gl,w,h);
      arcDepth=attachDepth(gl,strokes);
    }
    start(arc,strokes);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.GREATER);gl.clearDepth(0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    arc.v3('uEye',camera.eye);arc.m3('uCamera',camera.basis);
    arc.v2('uFov',...camera.fov);arc.v2('uSize',w,h);
    arc.f('uThickness',cfg.reduced?Math.min(1,cfg.thickness):cfg.thickness);
    const budget=mode===0?144:mode===1?296:MAX_SEGMENTS;
    const cap=Math.max(100,Math.round(budget/(1+(e.active-1)*.21)));
    for(let i=0;i<span;i++){
      const s=e.slots[i];
      if(!s.live||!s.count||!heads[4*i+3])continue;
      arc.f('uSlot',i);arc.f('uPower',s.power);arc.v4('uStage',s.stage);
      const count=Math.min(s.count,cap);
      channels[i].draw(s.vertices,count,sent[i]<count);
      sent[i]=Math.max(sent[i],count);
    }
    gl.clearDepth(1);gl.depthFunc(gl.LESS);gl.disable(gl.DEPTH_TEST);
  }
  // Un mismo emisor espacial para la lente y el papel. Se elige entre
  // los nodos alcanzados por el frente de la descarga, con oclusión local.
  function flightLights(air,camera,p){
    const m=camera.basis,eye=camera.eye;
    arcDir.fill(0);paperDir.fill(0);
    for(let i=0;i<span;i++){
      const j=4*i,s=air.electric.slots[i];
      if(!heads[j+3])continue;
      let closest=Infinity,ax=0,ay=0,az=0;
      for(let k=0;k<=Math.round(8*s.phase)*4;k+=4){
        const x=s.sources[k]-eye[0],y=s.sources[k+1]-eye[1],z=s.sources[k+2]-eye[2];
        const d=x*x+y*y+z*z;
        if(d<closest){ax=x;ay=y;az=z;closest=d;}
      }
      const d=Math.max(.001,Math.sqrt(closest));
      let fog=0;
      for(let k=0;k<10;k++){
        const t=(k+.5)/10;
        fog+=air.local(eye[0]+ax*t,eye[1]+ay*t,eye[2]+az*t);
      }
      const amp=s.power*(.16*Math.exp(-fog*d*.04)+.84*Math.exp(-fog*d*.21));
      for(let k=0;k<3;k++)arcDir[j+k]=(ax*m[3*k]+ay*m[3*k+1]+az*m[3*k+2])/d;
      arcDir[j+3]=amp/(1+.062*closest);
      paperDir[j]=eye[0]+ax-p.pose.x;paperDir[j+1]=eye[1]+ay-p.pose.y;
      paperDir[j+2]=eye[2]+az-p.pose.z;paperDir[j+3]=amp;
    }
  }
  const waves=new Float32Array(3);
  let art=null,ink=null,inkStamp=-1;
  function setArt(next){
    art=next;
    if(!next && ink){gl.deleteTexture(ink.id);ink=null;inkStamp=-1;}
  }
  // Cada revisión es única, también entre boceto y hoja aplicada.
  function bindSheet(sheet){
    if(sheet && (!ink||inkStamp!==sheet.revision)){
      gl.activeTexture(gl.TEXTURE0+4);
      if(!ink)ink=texture(gl,gl.TEXTURE_2D,gl.CLAMP_TO_EDGE);
      else gl.bindTexture(ink.target,ink.id);
      gl.texImage2D(ink.target,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet.canvas);
      gl.generateMipmap(ink.target);
      gl.texParameteri(ink.target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      inkStamp=sheet.revision;
    }
    paper.tex('uInk',4,sheet?ink:maps[0].tex);
    paper.i('uPainted',sheet?1:0);
  }
  function paperField(pass,map,slots){
    pass.tex('uField',0,grid);pass.tex('uNoise',1,detail);
    pass.tex('uShadow',2,maps[map].tex);
    pass.tex('uRadiance',3,slots?illumination.tex:maps[0].tex);
    pass.i('uSlots',slots);if(pass===paper)pass.i('uCount',slots);
  }
  function drawSheet(){
    gl.enable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES,0,paperVertices);
  }
  function presentSheet(){
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
    const w=layer.width,h=layer.height;
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  // La vista Avión reutiliza programa, búfer, profundidad y contexto de
  // Paper Flight. Sólo se presenta al cambiar el dibujo, el ángulo o el área.
  function preview(sheet,ratio,yaw,pitch){
    withDepth();start(paper,layer);
    gl.clearColor(.155,.148,.18,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.clearColor(0,0,0,0);
    const x=Math.sin(yaw),z=Math.cos(yaw),a=Math.sin(pitch),b=Math.cos(pitch);
    paper.m3('uCamera',[z,0,x,-x*a,b,z*a,-x*b,-a,z*b]);
    paper.m3('uModel',[1,0,0,0,1,0,0,0,1]);
    const dist=2.82;
    paper.v3('uOffset',[x*b*dist,a*dist,-z*b*dist]);
    paper.v2('uFov',.271*Math.max(1,ratio),.271*Math.max(1,1/ratio));
    paper.v2('uFlex',.02,.02);paper.v2('uTwist',0,0);
    paper.v3('uSun',[-.39,.79,.47]);paper.v3('uKey',[.88,.84,.78]);paper.v3('uFill',[1.48,1.49,1.64]);
    // Mesa neutra para identificar la tinta incluso si el Sol está apagado.
    paper.i('uLight',0);
    paper.v4('uPaper',[1,0,0,0]);paper.i('uFogSteps',0);
    paperField(paper,0,0);bindSheet(sheet);drawSheet();presentSheet();
  }
  // El papel y las estelas leen los mismos campos en el mismo instante.
  function airUniforms(pass,camera,air,light,map,quality,lite){
    paperField(pass,map,span);
    pass.m3('uCamera',camera.basis);
    pass.v2('uFov',camera.fov[0],camera.fov[1]);
    pass.v2('uScreen',layer.width,layer.height);
    pass.v3('uEye',camera.eye);pass.v3('uDrift',air.drift);
    pass.v3('uWaves',waves);pass.v4('uAtlas',atlases[map]);
    pass.v2('uLife',air.growth,air.fading);pass.v4('uEvolution',air.evolution);
    pass.i('uLight',light.id);
    pass.f('uExposure',light.exposure);
    if(span){
      pass.v4('uGrid',grids[lite?0:quality]);
      pass.v4('uHeads[0]',heads);pass.v4('uAxes[0]',axes);
      pass.v4('uHues[0]',hues);
    }
    pass.v3('uSun',camera.sun);pass.v3('uKey',key);pass.v3('uFill',light.fill);
  }
  let vapor=null,stripVAO=null,stripBuffer=null;
  function drawVortices(wake,camera,air,light,map,quality,lite,follow){
    const vertices=wake.pack(camera);
    if(!vertices)return;
    if(!vapor){
      vapor=compile(gl,wakeFS,wakeVS);
      stripVAO=gl.createVertexArray();
      stripBuffer=gl.createBuffer();
      gl.bindVertexArray(stripVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER,stripBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,wake.buffer.byteLength,gl.DYNAMIC_DRAW);
      for(let i=0;i<2;i++){
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,16*i);
      }
    }else{
      gl.bindVertexArray(stripVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER,stripBuffer);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER,0,wake.buffer,0,vertices*8);
    gl.useProgram(vapor.program);
    airUniforms(vapor,camera,air,light,map,quality,lite);
    vapor.i('uSteps',lite?4:5+2*quality);
    vapor.f('uAttenuation',.73-.08*ramp(0,1,follow));
    // La profundidad ya contiene los pliegues opacos. Las dos cintas
    // semitransparentes sólo leen esa profundidad, sin taparse entre sí.
    gl.depthMask(false);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    if(wake.a)gl.drawArrays(gl.TRIANGLE_STRIP,0,wake.a);
    if(wake.b)gl.drawArrays(gl.TRIANGLE_STRIP,wake.a,wake.b);
    gl.disable(gl.BLEND);gl.depthMask(true);
    gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
  }
  function aircraft(camera,air,p,lens,light,map,quality,lite){
    const w=layer.width,h=layer.height;
    start(paper,layer);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    waves[0]=.018*Math.sin(air.age*.17);waves[1]=.018*Math.sin(air.age*.28);
    waves[2]=.018*(Math.cos(air.age*.21)-1);
    key.set(light.key);
    if(light.id===0){
      const blend=ramp(-.10,.58,camera.sun[1]);
      key[1]=.44+.503*blend;key[2]=.1+.74*blend;
    }
    airUniforms(paper,camera,air,light,map,quality,lite);bindSheet(art);
    paper.m3('uModel',p.axes);
    paper.v3('uOffset',p.offset);paper.v2('uFlex',p.flex[0],p.flex[1]);
    paper.v2('uTwist',p.twist[0],p.twist[1]);
    paper.i('uQuality',quality);
    paper.i('uFogSteps',4+quality*2+Math.round((3+quality)*p.follow));
    paperLighting[0]=p.sun;
    paperLighting[1]=p.moist;
    if(span)flightLights(air,camera,p);
    paperLighting[2]=air.settings.water?p.wetness:0;
    if(span){paper.v4('uArcs[0]',paperDir);paper.v4('uHue[0]',hues);}
    paperLighting[3]=p.follow;
    paper.v4('uPaper',paperLighting);
    drawSheet();
    if(p.wake&&air.settings.vortices)drawVortices(p.wake,camera,air,light,map,quality,lite,p.follow);
    presentSheet();
    if(!lens.count)return;
    start(lensPass,null);
    const m=camera.basis, l=camera.sun;
    for(let i=0;i<3;i++)lensDir[i]=l[0]*m[3*i]+l[1]*m[3*i+1]+l[2]*m[3*i+2];
    lensPass.tex('uImage',0,layer.tex);
    up[0]=m[1];up[1]=m[4];up[2]=m[7];
    lensPass.v3('uSkyUp',up);
    lensPass.i('uCount',span);
    if(span){lensPass.v4('uLensArc[0]',arcDir);lensPass.v4('uHue[0]',hues);}
    lensPass.v2('uSize',w,h);lensPass.v2('uPixel',Math.min(1,h/w),Math.min(1,w/h));
    lensPass.v2('uFov',camera.fov[0],camera.fov[1]);
    lensPass.v3('uLensSun',lensDir);
    // La cara exterior del agua recibe la fuente directa en la propia
    // cámara. En vista de seguimiento puede estar al otro lado del borde.
    const direct=air.settings.flare&&air.settings.intensity>0?lensFlare.visibility:-1;
    lensPass.f('uSunlight',direct<0?p.sun:.89*direct+.11*p.sun);
    lensPass.v3('uTint',light.glint||key);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    drops.draw(lens.buffer,lens.count);
    gl.disable(gl.BLEND);
  }
  let lensFlare=null,ghosts=null,opticalPass=null;
  function optics(count){
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    if(!opticalPass){
      opticalPass=compile(gl,prismFS,prismVS);
      ghosts=batch(gl,MAX_GHOSTS,4);
    }
    start(opticalPass,null);
    opticalPass.v2('uPixel',Math.min(1,h/w),Math.min(1,w/h));
    // Reflexiones internas después de la interfaz agua/aire. El aporte
    // decrece al acercarse al blanco, sin subir la exposición de la escena.
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE_MINUS_DST_COLOR,gl.ONE);
    ghosts.draw(lensFlare.data,count);
    gl.disable(gl.BLEND);
  }
  let prevGrowth=-1, prevFade=-1,previousPhase=-1;
  function render(camera,air,quality,plane,lens,lite) {
    const time=air.age,move=camera.moving,changingSun=camera.sunMoving;
    const env=air.settings,lighting=lightingFor(env);
    const space=lighting.id===7 && env.spectra.void.space;
    if(!space && skyMask)releaseSkyMask();
    // Ajustar sólo la historia dentro del cono de dispersión. Al apagar
    // los haces se elimina su residuo desde el primer fotograma.
    const rays=env.spectra?.godRays??1;
    let rayHistory=1;
    if(rays!==previousRays){
      rayHistory=(!rays||!previousRays)?0:.36*(1-ramp(.01,.19,Math.abs(rays-previousRays)));
      previousRays=rays;
    }
    // Los cambios de color no invalidan el atlas de sombras.
    let historyLimit=1;
    if(previousRig!==lighting){
      const last=previousRig;
      if(!last || last.id!==lighting.id || !lighting.strength || !last.strength){
        history=0;
      }else{
        let difference=Math.abs(last.halo-lighting.halo);
        for(let i=0;i<3;i++)difference=Math.max(difference,
          Math.abs(last.key[i]-lighting.key[i]),Math.abs(last.fill[i]-lighting.fill[i]));
        historyLimit=.31*(1-ramp(.015,.22,difference));
      }
      previousRig=lighting;
    }
    // Entre rayos, una escena sin ninguna fuente no tiene radiancia.
    // La simulación, la cámara y el audio siguen su curso en app.js.
    if(lighting.id===7 && !space && !lighting.strength && !air.electric.active){
      history=0;
      if(!env.activity&&(electric||illumination))releaseElectric();
      if(!plane.active)discardLayer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const growing=env.scene==='genesis'&&air.growth<.999;
    const active=plane.active;
    if(active)withDepth();else discardLayer();
    const {eye,basis,sun,fov}=camera, config=profiles[quality];
    const map=(changingSun||growing)?0:1, atlas=atlases[map];
    if(quality!==oldQuality) history=0;
    if(map!==oldMap || quality!==oldQuality ||
      (growing&&Math.abs(previousPhase-air.evolution[0])>.045)||Math.abs(prevGrowth-air.growth)>.009 || Math.abs(prevFade-air.fading)>.064 ||
      Math.abs(sun[0]-lastSun[0])+Math.abs(sun[1]-lastSun[1])+Math.abs(sun[2]-lastSun[2])>.00015) {
      start(shadow,maps[map]);
      shadow.tex('uField',0,grid);
      shadow.v3('uSun',sun);
      shadow.v4('uAtlas',atlas);
      shadow.v2('uLife',air.growth,air.fading);
      shadow.v4('uEvolution',air.evolution);
      previousPhase=air.evolution[0];
      prevGrowth=air.growth;prevFade=air.fading;
      shadow.i('uLightSteps',map?config.light:14);
      draw();
      lastSun.set(sun);
      oldMap=map; oldQuality=quality;
    }
    const src=buffers[read], dst=buffers[1-read], {width:w,height:h}=dst;
    discharge(camera,air,w,h,quality,lite);
    // En tormenta T cabe en el alfa libre de TEMPEST. Entre descargas
    // basta un canal R8 a resolución interna, sólo si se ve el espacio.
    if(space && !span && !skyMask){
      const visibility=surface(gl,w,h,true);
      skyMask={visibility,pair:pairedTargets(w,h,visibility)};
    }
    start(scene,span?electric.pair[1-read]:space?skyMask.pair[1-read]:dst);
    scene.tex('uField',0,grid);
    scene.tex('uNoise',1,detail);
    scene.tex('uShadow',2,maps[map].tex);
    scene.tex('uHistory',3,src.tex);
    scene.v4('uAtlas',atlas);
    scene.v2('uLife',air.growth,air.fading);
    scene.i('uLight',lighting.id);
    scene.f('uGodRays',rays);scene.f('uRayHistory',rayHistory);
    if(lighting.id>=7)scene.f('uHalo',lighting.halo);
    scene.v3('uKey',lighting.key);scene.v3('uFill',lighting.fill);
    scene.v3('uHorizon',lighting.horizon);scene.v3('uZenith',lighting.zenith);scene.v3('uLower',lighting.lower);
    scene.f('uExposure',lighting.exposure);
    scene.v3('uDrift',air.drift);scene.v4('uEvolution',air.evolution);
    scene.i('uChannel',branch?1:0);scene.i('uSlots',span);
    scene.tex('uDischarge',4,branch?strokes.tex:buffers[2].tex);
    scene.tex('uRadiance',5,span?illumination.tex:maps[0].tex);
    if(span){
      scene.v4('uGrid',grids[lite?0:quality]);
      scene.v4('uHeads[0]',heads);scene.v4('uAxes[0]',axes);
      scene.v4('uHues[0]',hues);scene.v4('uMist[0]',mist);
      scene.f('uReach',env.reduced?Math.min(1,env.reach):env.reach);
    }
    scene.i('uOptics',env.optics?1:0);scene.i('uIce',air.ice?1:0);scene.i('uStorm',air.storm?1:0);
    scene.f('uTime',time); scene.f('uFrame',frame);
    scene.f('uStep',config.step);
    scene.f('uHistoryWeight',Math.min(historyLimit,history/(history+1),changingSun ? .27 : (move ? .56 : .871)));
    scene.i('uMaxSteps',config.steps);
    scene.i('uAirSteps',lite?Math.ceil(config.air*.6):config.air);
    scene.i('uQuality',quality);
    scene.v2('uSize',w,h);
    scene.v2('uFov',fov[0],fov[1]);
    // La reproyección usa la óptica del fotograma al que se vuelve.
    if(!history)prevFov.set(fov);
    scene.v2('uPreviousFov',prevFov[0],prevFov[1]);
    scene.v3('uEye',eye); scene.v3('uSun',sun);
    scene.m3('uCamera',basis);
    scene.v3('uPreviousEye',prevEye); scene.m3('uPreviousView',prevView);
    draw();
    downsample(dst,buffers[2]); downsample(buffers[2],buffers[3]);
    if(span){flare(electric.light,electric.local);flare(electric.local,electric.wide);}
    start(post,layer);
    post.i('uLight',lighting.id);
    post.f('uElectricBloom',span?(env.reduced?Math.min(.65,env.bloom):env.bloom):0);
    post.tex('uTransient',3,span?electric.light.tex:dst.tex);
    post.tex('uLocalGlow',4,span?electric.local.tex:dst.tex);
    post.tex('uFarGlow',5,span?electric.wide.tex:dst.tex);
    post.tex('uScene',0,dst.tex); post.tex('uGlow',1,buffers[2].tex); post.tex('uWide',2,buffers[3].tex);
    post.v2('uSize',w,h);
    post.f('uSharp',move ? .27 : .62);
    draw();
    if(space){
      if(!stars)stars=createStarField(gl,compile);
      stars.draw(camera,dst.tex,span?electric.light.tex:skyMask.visibility.tex,span);
    }
    let ghostsVisible=0;
    if(env.flare && env.intensity>0){
      if(!lensFlare)lensFlare=new Prism();
      ghostsVisible=lensFlare.prepare(camera,air,gl.drawingBufferWidth/gl.drawingBufferHeight,lite?0:quality);
    }
    if(active)aircraft(camera,air,plane,lens,lighting,map,quality,lite);
    if(ghostsVisible)optics(ghostsVisible);
    read=1-read;
    prevEye.set(eye);prevFov.set(fov);
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) prevView[i*3+j]=basis[j*3+i];
    frame=(frame+1)%4096;
    history=Math.min(history+1,30);
  }
  // Reutilizamos los dos volúmenes de GPU. El intercambio se realiza entre
  // fotogramas, una vez que el Worker entrega el campo completo.
  function replace(next){
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(grid.target,grid.id);
    gl.texSubImage3D(grid.target,0,0,0,0,...next.size,gl.RG,gl.UNSIGNED_BYTE,next.field);
    gl.bindTexture(detail.target,detail.id);
    gl.texSubImage3D(detail.target,0,0,0,0,next.tile,next.tile,next.tile,gl.RGBA,gl.UNSIGNED_BYTE,next.noise);
    history=frame=0; oldMap=-1;versions.fill(-1);
  }
  return {resize,render,replace,preview,setArt,reset(){history=frame=0;},dispose(){
    stars?.dispose();releaseSkyMask();
    if(vapor){gl.deleteBuffer(stripBuffer);gl.deleteVertexArray(stripVAO);gl.deleteProgram(vapor.program);}
    if(opticalPass){ghosts.dispose();gl.deleteProgram(opticalPass.program);}
    setArt(null);releaseElectric();for(const batch of channels)batch.dispose();drops.dispose();discardLayer();
    for(const b of [...buffers,...maps]) b.dispose();
    for(const t of [grid,detail]) gl.deleteTexture(t.id);
    for(const s of [shadow,scene,filter,post,paper,lensPass,arc,field,halo]) gl.deleteProgram(s.program);
  }};
}

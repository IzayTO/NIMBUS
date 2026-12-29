import {lensVS,lensFS,DROP_LIMIT} from './water.js';
import {MAX_SEGMENTS} from './lightning.js';
import {arcVertex,arcFragment} from './discharge.js';
import {paperVS,paperFS,paperVertices} from './paper.js';
import {lights,ramp} from './air.js';
import {vertex, light, volume, glow, finish, charge} from './shaders.js';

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
    return uniforms[name] ??= gl.getUniformLocation(program,name);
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
  const channels=batch(gl,MAX_SEGMENTS,14), drops=batch(gl,DROP_LIMIT,4);
  const tint=new Float32Array(3), arcDir=new Float32Array(4),up=new Float32Array(3);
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
  const prevView=new Float32Array(9), prevEye=new Float32Array(3);
  const lastSun=new Float32Array([2,2,2]);
  let buffers=[], read=0, frame=0, oldQuality=-1, oldMap=-1, history=0;
  const start=(p,f)=>{
    gl.bindFramebuffer(gl.FRAMEBUFFER,f?.buffer || null);
    gl.viewport(0,0,f?.width || gl.drawingBufferWidth,f?.height || gl.drawingBufferHeight);
    gl.useProgram(p.program);
  };
  function draw(){ gl.drawArrays(gl.TRIANGLES,0,3); }
  function resize(w,h){
    if(buffers[0]?.width===w && buffers[0].height===h) return;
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
  let illumination=null, strokes=null, arcDepth=null, lastDischarge=null, lastSerial=-1;
  let lastGrid=-1, sent=0, flashing=false;
  function releaseElectric(){
    if(strokes){gl.deleteRenderbuffer(arcDepth);strokes.dispose();}
    illumination?.dispose();
    strokes=illumination=arcDepth=lastDischarge=null;
    lastGrid=lastSerial=-1;sent=0;
  }
  function discharge(camera,air,w,h,quality,lite){
    const e=air.electric, live=air.bolt[3]>0.;
    const mode=lite?0:quality;
    const layout=grids[mode];
    if(flashing&&!live)history=0;
    flashing=live;
    if(!live){
      if(!air.settings.activity&&illumination)releaseElectric();
      return;
    }
    const fresh=e!==lastDischarge||e.serial!==lastSerial;
    if(fresh)sent=0;
    if(fresh||lastGrid!==mode){
      const [x,y,a,b]=layout;
      if(!illumination||lastGrid!==mode){
        illumination?.dispose();illumination=surface(gl,x*a,y*b);
      }
      start(field,illumination);
      field.tex('uField',0,grid);
      field.v4('uGrid',layout);
      field.v2('uLife',air.growth,air.fading);
      field.v4('uSources[0]',e.sources);
      field.i('uTaps',mode===0?2:mode===1?3:5);
      draw();
      lastDischarge=e;lastSerial=e.serial;lastGrid=mode;
    }
    tint[0]=.40+.19*e.hue;tint[1]=.69-.13*e.hue;tint[2]=1.;
    if(!e.count)return;
    if(!strokes||strokes.width!==w||strokes.height!==h){
      if(strokes){gl.deleteRenderbuffer(arcDepth);strokes.dispose();}
      strokes=surface(gl,w,h);
      arcDepth=attachDepth(gl,strokes);
    }
    start(arc,strokes);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.GREATER);gl.clearDepth(0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    arc.v3('uEye',camera.eye);arc.m3('uCamera',camera.basis);
    arc.v2('uFov',...camera.fov);arc.v2('uSize',w,h);
    arc.v4('uStage',e.stage);
    const count=Math.min(e.count,mode===0?148:mode===1?282:MAX_SEGMENTS);
    channels.draw(e.vertices,count,sent<count);
    sent=Math.max(sent,count);
    gl.clearDepth(1);gl.depthFunc(gl.LESS);gl.disable(gl.DEPTH_TEST);
  }
  function aircraft(camera,air,p,lens,light){
    const w=layer.width,h=layer.height;
    start(paper,layer);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    paper.m3('uModel',p.axes);paper.m3('uCamera',camera.basis);
    paper.v3('uOffset',p.offset);paper.v2('uFlex',p.flex[0],p.flex[1]);
    paper.v2('uFov',camera.fov[0],camera.fov[1]);
    paper.f('uClock',p.clock);
    key.set(light[3]);
    if(air.settings.light===0){
      const blend=ramp(-.10,.58,camera.sun[1]);
      key[1]=.44+.503*blend;key[2]=.1+.74*blend;
    }
    paper.v3('uSun',camera.sun);paper.v3('uKey',key);paper.v3('uFill',light[4]);
    paperLighting[0]=p.sun;
    paperLighting[1]=p.moist;
    const {x,y,z}=p.pose, b=air.bolt;
    paperLighting[2]=b[3]/(1+3*((b[0]-x)**2+(b[1]-y)**2+(b[2]-z)**2));
    paperLighting[3]=p.follow;
    paper.v4('uPaper',paperLighting);
    gl.drawArrays(gl.TRIANGLES,0,paperVertices);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    if(!lens.count)return;
    start(lensPass,null);
    const m=camera.basis, l=camera.sun;
    for(let i=0;i<3;i++)lensDir[i]=l[0]*m[3*i]+l[1]*m[3*i+1]+l[2]*m[3*i+2];
    lensPass.tex('uImage',0,layer.tex);
    up[0]=m[1];up[1]=m[4];up[2]=m[7];
    lensPass.v3('uSkyUp',up);
    arcDir.fill(0);
    if(b[3]>0){
      const ax=b[0]-camera.eye[0],ay=b[1]-camera.eye[1],az=b[2]-camera.eye[2];
      const d=Math.max(.001,Math.hypot(ax,ay,az));
      for(let i=0;i<3;i++)arcDir[i]=(ax*m[3*i]+ay*m[3*i+1]+az*m[3*i+2])/d;
      let fog=0;
      for(let j=1;j<=12;j++){
        const s=(j-.5)/12;
        fog+=air.local(camera.eye[0]+ax*s,camera.eye[1]+ay*s,camera.eye[2]+az*s);
      }
      arcDir[3]=b[3]*Math.exp(-fog*d*.14)/(1+.052*d*d);
    }
    lensPass.v4('uLensArc',arcDir);
    lensPass.v2('uSize',w,h);lensPass.v2('uPixel',Math.min(1,h/w),Math.min(1,w/h));
    lensPass.v2('uFov',camera.fov[0],camera.fov[1]);
    lensPass.v3('uLensSun',lensDir);lensPass.f('uSunlight',p.sun);
    lensPass.v3('uTint',key);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    drops.draw(lens.buffer,lens.count);
    gl.disable(gl.BLEND);
  }
  let prevGrowth=-1, prevFade=-1;
  function render(camera,air,quality,plane,lens,lite) {
    const time=air.age,move=camera.moving,changingSun=camera.sunMoving;
    const env=air.settings, lighting=lights[env.light];
    const growing=env.scene==='genesis'&&air.growth<.999;
    const active=plane.active;
    if(active)withDepth();else discardLayer();
    const {eye,basis,sun,fov}=camera, config=profiles[quality];
    const map=(changingSun||growing)?0:1, atlas=atlases[map];
    if(quality!==oldQuality) history=0;
    if(map!==oldMap || quality!==oldQuality ||
      Math.abs(prevGrowth-air.growth)>.009 || Math.abs(prevFade-air.fading)>.064 ||
      Math.abs(sun[0]-lastSun[0])+Math.abs(sun[1]-lastSun[1])+Math.abs(sun[2]-lastSun[2])>.00015) {
      start(shadow,maps[map]);
      shadow.tex('uField',0,grid);
      shadow.v3('uSun',sun);
      shadow.v4('uAtlas',atlas);
      shadow.v2('uLife',air.growth,air.fading);
      prevGrowth=air.growth;prevFade=air.fading;
      shadow.i('uLightSteps',map?config.light:14);
      draw();
      lastSun.set(sun);
      oldMap=map; oldQuality=quality;
    }
    const src=buffers[read], dst=buffers[1-read], {width:w,height:h}=dst;
    discharge(camera,air,w,h,quality,lite);
    start(scene,dst);
    scene.tex('uField',0,grid);
    scene.tex('uNoise',1,detail);
    scene.tex('uShadow',2,maps[map].tex);
    scene.tex('uHistory',3,src.tex);
    scene.v4('uAtlas',atlas);
    scene.v2('uLife',air.growth,air.fading);
    scene.i('uLight',env.light);
    scene.v3('uKey',lighting[3]);scene.v3('uFill',lighting[4]);
    scene.v3('uHorizon',lighting[5]);scene.v3('uZenith',lighting[6]);scene.v3('uLower',lighting[7]);
    scene.f('uExposure',lighting[8]);
    scene.v4('uBolt',air.bolt);scene.v3('uDrift',air.drift);
    const channel=flashing&&air.electric.count>0;
    scene.i('uChannel',channel?1:0);
    scene.tex('uDischarge',4,channel?strokes.tex:buffers[2].tex);
    scene.tex('uRadiance',5,flashing?illumination.tex:maps[0].tex);
    scene.v4('uGrid',grids[lite?0:quality]);
    scene.v3('uPulse',air.electric.pulse);
    scene.v3('uElectricTint',tint);
    scene.i('uOptics',env.optics?1:0);scene.i('uIce',air.ice?1:0);scene.i('uStorm',air.storm?1:0);
    scene.f('uTime',time); scene.f('uFrame',frame);
    scene.f('uStep',config.step);
    scene.f('uHistoryWeight',Math.min(history/(history+1),changingSun ? .27 : (move ? .56 : .871)));
    scene.i('uMaxSteps',config.steps);
    scene.i('uAirSteps',lite?Math.ceil(config.air*.6):config.air);
    scene.i('uQuality',quality);
    scene.v2('uSize',w,h);
    scene.v2('uFov',fov[0],fov[1]);
    scene.v3('uEye',eye); scene.v3('uSun',sun);
    scene.m3('uCamera',basis);
    scene.v3('uPreviousEye',prevEye); scene.m3('uPreviousView',prevView);
    draw();
    downsample(dst,buffers[2]); downsample(buffers[2],buffers[3]);
    start(post,layer);
    post.tex('uScene',0,dst.tex); post.tex('uGlow',1,buffers[2].tex); post.tex('uWide',2,buffers[3].tex);
    post.v2('uSize',w,h);
    post.f('uSharp',move ? .27 : .62);
    draw();
    if(active)aircraft(camera,air,plane,lens,lighting);
    read=1-read;
    prevEye.set(eye);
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
    history=frame=0; oldMap=-1;lastSerial=-1;
  }
  return {resize,render,replace,reset(){history=frame=0;},dispose(){
    releaseElectric();channels.dispose();drops.dispose();discardLayer();
    for(const b of [...buffers,...maps]) b.dispose();
    for(const t of [grid,detail]) gl.deleteTexture(t.id);
    for(const s of [shadow,scene,filter,post,paper,lensPass,arc,field]) gl.deleteProgram(s.program);
  }};
}

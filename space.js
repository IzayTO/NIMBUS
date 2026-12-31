// Un catálogo fijo en la esfera celeste. No consume el generador de la
// formación ni depende de la hora, la orientación o la posición del avión.
export function starCatalogue(){
  let seed=0x1493ca71;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const total=10800,stars=new Float32Array(total*8);
  let i=0;
  function add(x,y,z,light){
    const k=1/Math.hypot(x,y,z);
    stars[i++]=x*k;stars[i++]=y*k;stars[i++]=z*k;stars[i++]=light;
    // Mayoría de blancos, algunas gigantes cálidas y estrellas blanco-azuladas.
    const temp=random()-.41,blue=Math.max(0,temp),gold=Math.max(0,-temp);
    stars[i++]=1-.42*blue;
    stars[i++]=1-.20*blue-.31*gold;
    stars[i++]=1-.67*gold;
    stars[i++]=.47+.19*random()+.54*light;
  }
  // Densidad por ángulo sólido, sin ecuador, polos ni caras de cubo.
  while(i<8*9020){
    const y=random()*2-1,a=2*Math.PI*random(),r=Math.sqrt(1-y*y);
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    const v=random(),power=.054+.17*v*v+.36*v**11+.49*v**69;
    add(x,y,z,power);
    if(random()<.028){
      const gap=.0018+.013*random();
      add(x+gap*(2*random()-1),y+gap*(2*random()-1),z+gap*(2*random()-1),.045+power*.49);
    }
  }
  // Asociaciones sueltas. La variación de densidad sólo proviene de las
  // estrellas más débiles. Todo el espacio entre ellas sigue negro.
  while(i<stars.length){
    const y=random()*2-1,a=random()*2*Math.PI,r=Math.sqrt(1-y*y);
    const x=r*Math.cos(a),z=r*Math.sin(a);
    const spread=.015+.135*random(),n=5+Math.floor(random()*19);
    for(let j=0;j<n && i<stars.length;j++){
      const radius=spread*(.07+random());
      add(x+radius*(2*random()-1),y+radius*(2*random()-1),z+radius*(2*random()-1),.035+.142*random()**2);
    }
  }
  return stars;
}

export const starVS=`#version 300 es
layout(location=0) in vec4 source;
layout(location=1) in vec4 tint;
uniform mat3 uCamera;
uniform vec2 uFov,uViewport;
uniform float uScale;
flat out vec4 profile;
flat out vec3 temperature;
void main(){
    // Una dirección, sin traslación ni jitter de la marcha volumétrica.
    vec3 view=source.xyz*uCamera;
    vec2 xy=view.xy/uFov;
    gl_Position=vec4(xy,0.,view.z);
    float width=max(.52,tint.w*uScale);
    float extent=width*(3.8+9.*source.w);
    gl_PointSize=ceil(2.*extent+2.);
    profile=vec4((.5+.5*xy/max(.001,view.z))*uViewport,1./(width*width),source.w);
    temperature=tint.rgb;
}`;

export const starFS=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uVisibility,uScene;
uniform vec2 uViewport,uChannel;
flat in vec4 profile;
flat in vec3 temperature;
out vec4 frag;
void main(){
    // El centro continuo evita saltos al cruzar la cuadrícula de píxeles.
    vec2 delta=gl_FragCoord.xy-profile.xy;
    float r2=dot(delta,delta)*profile.z;
    float power=profile.w;
    float core=exp(-.5*r2);
    float wing=1./(1.+.142*r2);
    float halo=1./(1.+.027*r2);
    float light=power*(.90*core+(.10+.11*power)*wing*wing+.048*power*power*halo*halo);
    if(light<.0019)discard;

    vec2 uv=gl_FragCoord.xy/uViewport;
    float T=dot(texture(uVisibility,uv).ra,uChannel);
    // El resplandor del Sol y los haces reducen el contraste local.
    vec3 sky=texture(uScene,uv).rgb;
    light*=T*smoothstep(.004,.12,T)/(1.+28.*dot(sky,sky));
    frag=vec4(light*mix(temperature,vec3(1.),.78*power*core),1.);
}`;

// Una sola lista estática. El papel y el agua se componen después.
export function createStarField(gl,compile){
  const pass=compile(gl,starFS,starVS);
  const vao=gl.createVertexArray(),buffer=gl.createBuffer();
  const list=starCatalogue(),count=list.length/8;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,list,gl.STATIC_DRAW);
  for(let i=0;i<2;i++){
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,16*i);
  }
  gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
  return {
    draw(camera,scene,mask,electric){
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      gl.useProgram(pass.program);
      pass.tex('uScene',0,scene);
      pass.tex('uVisibility',1,mask);
      pass.v2('uChannel',electric?0:1,electric?1:0);
      pass.v2('uViewport',w,h);
      pass.f('uScale',Math.min(1.45,Math.sqrt(Math.min(w,h)/840)));
      pass.m3('uCamera',camera.basis);
      pass.v2('uFov',camera.fov[0],camera.fov[1]);
      gl.bindVertexArray(vao);
      gl.enable(gl.BLEND);gl.blendFunc(gl.ONE_MINUS_DST_COLOR,gl.ONE);
      gl.drawArrays(gl.POINTS,0,count);
      gl.disable(gl.BLEND);gl.bindVertexArray(null);
    },
    dispose(){
      gl.deleteVertexArray(vao);gl.deleteBuffer(buffer);gl.deleteProgram(pass.program);
    }
  };
}

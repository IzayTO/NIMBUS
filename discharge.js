// La caja del tramo se orienta en el espacio 3D, con radio suficiente
// para integrar su núcleo subpíxel. No se orienta la rama hacia la cámara.
export const arcVertex=`#version 300 es
precision highp float;
layout(location=3) in float vertexIndex;
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
layout(location=2) in vec4 timing;
uniform vec3 uEye;
uniform mat3 uCamera;
uniform vec2 uFov, uSize;
uniform vec4 uStage;
flat out vec3 vA,vD;
flat out vec2 vEnergy;
const int corners[14]=int[14](0,1,2,3,7,1,5,0,4,2,6,7,4,5);
void main(){
    float leader=clamp((uStage.x-timing.x)/max(.00001,timing.y-timing.x),0.,1.);
    float twig=timing.z;
    float fade=mix(1.,uStage.y*clamp(.88+.39*sin(timing.w+uStage.z),0.,1.),min(1.,twig));
    vA=a.xyz-uEye;
    vD=(b.xyz-a.xyz)*max(.001,leader);
    vEnergy=vec2(a.w,b.w*fade);
    if(leader<.001||fade<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 dir=normalize(vD);
    vec3 right=normalize(cross(dir, abs(dir.y)<.9?vec3(0,1,0):vec3(1,0,0)));
    vec3 up=cross(dir,right);
    int i=corners[int(vertexIndex)];
    vec3 side=vec3((i&1)*2-1,(i&2)-1,(i&4)/2-1);
    vec3 point=vA+vD*max(0.,side.z);
    float px=length(point)*2.*uFov.y/uSize.y;
    float radius=max(.006+.011*a.w,px*(3.7+1.6*a.w));
    vec3 v=transpose(uCamera)*(point+radius*(right*side.x+up*side.y+dir*side.z));
    gl_Position=vec4(v.xy/uFov,v.z-.004,v.z);
}`;

export const arcFragment=`#version 300 es
precision highp float;
uniform vec2 uFov,uSize;
uniform mat3 uCamera;
flat in vec3 vA,vD;
flat in vec2 vEnergy;
out vec4 frag;
void main(){
    vec3 r=normalize(uCamera*vec3((gl_FragCoord.xy*2./uSize-1.)*uFov,1.));
    float k=dot(vD,r);
    float along=clamp((k*dot(vA,r)-dot(vA,vD))/max(1.e-12,dot(vD,vD)-k*k),0.,1.);
    vec3 p=vA+vD*along;
    float t=dot(p,r);
    if(t<.016)discard;
    float dist=length(p-t*r);
    float px=max(.00004,t*2.*uFov.y/uSize.y);
    float width=.00265*vEnergy.x;
    float sigma=sqrt(.16*px*px+.56*width*width);
    float core=exp(-.5*dist*dist/(sigma*sigma))*min(1.,width/sigma)*vEnergy.y;
    float penumbra=exp(-dist/(px*1.43+.0031))*vEnergy.x*vEnergy.y;
    float energy=core+penumbra*.08;
    if(energy<.001)discard;
    // Retener el máximo en intersecciones evita puntos blancos en cada nudo.
    gl_FragDepth=energy/(1.+energy);
    float d=min(t/64.,.9999)*255.;
    frag=vec4(floor(d)/255.,fract(d),sqrt(core*.625),sqrt(penumbra*.5));
}`;

// Campo de iluminación independiente de la cámara. Se calcula una sola
// vez por descarga. RGB almacena las tres fases espaciales por separado.
export const fieldFragment=`
uniform vec4 uSources[9],uGrid;
uniform int uTaps;
void main(){
    vec2 cell=floor(gl_FragCoord.xy/uGrid.xy);
    vec3 coord=vec3(fract(gl_FragCoord.xy/uGrid.xy),(dot(cell,vec2(1.,uGrid.z))+.5)/(uGrid.z*uGrid.w));
    vec3 p=(coord-.5)/scale;
    vec3 phases=vec3(0.);
    if(textureLod(uField,fieldUV(evolving(p)),0.).r>.19){
        for(int i=0;i<9;i++){
            vec3 v=uSources[i].xyz-p;
            float d2=dot(v,v);
            if(d2>3.61)continue;
            float d=sqrt(d2),integral=0.;
            for(int j=0;j<5;j++){
                if(j>=uTaps)break;
                vec3 q=evolving(p+v*((float(j)+.5)/float(uTaps)));
                float rho=density(textureLod(uField,fieldUV(q),0.).r-.55-evaporation(q));
                integral+=rho;
            }
            float tau=integral*d*(extinction/float(uTaps));
            float direct=4.1*exp(-tau*.53)/(1.+25.*d2);
            float diffused=1.03*exp(-tau*.085)/(1.+4.6*d2)+.23*exp(-tau*.022)/(1.+2.*d2);
            phases[i/3]+=uSources[i].w*(direct+diffused)*(1.-smoothstep(1.36,1.9,d));
        }
    }
    frag=vec4(encode(phases),1.);
}`;

export const scattering=`
uniform sampler2D uDischarge,uRadiance;
uniform vec4 uGrid;
uniform vec3 uPulse,uElectricTint;
uniform bool uChannel;
vec3 flash(vec3 p){
    if(uBolt.w<=0.)return vec3(0.);
    vec3 tc=fieldUV(p);
    float z=clamp(tc.z*uGrid.z*uGrid.w-.5,0.,uGrid.z*uGrid.w-1.001);
    float k=floor(z);
    vec2 xy=clamp(tc.xy,.5/uGrid.xy,1.-.5/uGrid.xy);
    vec2 a=vec2(mod(k,uGrid.z),floor(k/uGrid.z));
    vec2 b=vec2(mod(k+1.,uGrid.z),floor((k+1.)/uGrid.z));
    vec3 c=textureLod(uRadiance,(xy+a)/uGrid.zw,0.).rgb;
    vec3 e=textureLod(uRadiance,(xy+b)/uGrid.zw,0.).rgb;
    float energy=dot(decode(mix(c,e,fract(z))),uPulse)*uBolt.w;
    return energy*mix(uElectricTint,vec3(.84,.91,1.),smoothstep(.42,3.6,energy));
}`;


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
uniform float uThickness;
flat out vec3 vA,vD;
flat out vec2 vEnergy;
const int corners[14]=int[14](0,1,2,3,7,1,5,0,4,2,6,7,4,5);
void main(){
    float leader=clamp((uStage.x-timing.x)/max(.00001,timing.y-timing.x),0.,1.);
    float twig=timing.z;
    float fade=mix(1.,uStage.y*clamp(.88+.39*sin(timing.w+uStage.z),0.,1.),min(1.,twig));
    vA=a.xyz-uEye;
    vD=(b.xyz-a.xyz)*max(.001,leader);
    float size=a.w*(1.+(uThickness-1.)/(1.+twig*1.18));
    vEnergy=vec2(size,b.w*fade);
    if(leader<.001||fade<.01){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 dir=normalize(vD);
    vec3 right=normalize(cross(dir, abs(dir.y)<.9?vec3(0,1,0):vec3(1,0,0)));
    vec3 up=cross(dir,right);
    int i=corners[int(vertexIndex)];
    vec3 side=vec3((i&1)*2-1,(i&2)-1,(i&4)/2-1);
    vec3 point=vA+vD*max(0.,side.z);
    float px=length(point)*2.*uFov.y/uSize.y;
    float radius=max(.006+.011*size,px*(3.7+1.6*size));
    vec3 v=transpose(uCamera)*(point+radius*(right*side.x+up*side.y+dir*side.z));
    gl_Position=vec4(v.xy/uFov,v.z-.004,v.z);
}`;

export const arcFragment=`#version 300 es
precision highp float;
uniform vec2 uFov,uSize;
uniform mat3 uCamera;
uniform float uSlot,uPower;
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
    float energy=core+penumbra*.125;
    if(energy<.001)discard;
    // En un cruce gana el tramo más luminoso. El último byte guarda
    // dos bits de identidad del canal y seis del perfil de su corona.
    gl_FragDepth=(energy*uPower)/(1.+energy*uPower);
    float d=min(t/64.,.9999)*255.;
    float profile=floor(63.*core/energy+.5);
    frag=vec4(floor(d)/255.,fract(d),sqrt(min(1.,energy*.48)),(64.*uSlot+profile)/255.);
}`;

// El atlas RGBA es común a todas las descargas. Cada inserción escribe
// sólo una componente. El pulso temporal se aplica en la marcha de cámara.
export const fieldFragment=`
uniform vec4 uSources[9],uGrid;
uniform int uTaps;
uniform float uReach;
void main(){
    vec2 cell=floor(gl_FragCoord.xy/uGrid.xy);
    vec3 coord=vec3(fract(gl_FragCoord.xy/uGrid.xy),(dot(cell,vec2(1.,uGrid.z))+.5)/(uGrid.z*uGrid.w));
    vec3 p=(coord-.5)/scale;
    float energy=0.;
    if(textureLod(uField,fieldUV(evolving(p)),0.).r>.19){
        float invR=1./uReach;
        for(int i=0;i<9;i++){
            vec3 v=uSources[i].xyz-p;
            float d2=dot(v,v), r2=d2*invR*invR;
            if(r2>3.61)continue;
            float d=sqrt(d2),integral=0.;
            for(int j=0;j<5;j++){
                if(j>=uTaps)break;
                vec3 q=evolving(p+v*((float(j)+.5)/float(uTaps)));
                float rho=density(textureLod(uField,fieldUV(q),0.).r-.55-evaporation(q));
                integral+=rho;
            }
            // La distancia óptica real conserva las sombras. La escala
            // controla la caída geométrica y el transporte difuso.
            float tau=integral*d*(extinction/float(uTaps));
            float direct=4.1*exp(-tau*.53)/(1.+25.*r2);
            float diffused=1.03*exp(-tau*.085)/(1.+4.6*r2)+.23*exp(-tau*.022)/(1.+2.*r2);
            energy+=uSources[i].w*(direct+diffused)*(1.-smoothstep(1.36,1.9,d*invR));
        }
    }
    frag=vec4(sqrt(energy/(1.+energy)));
}`;

export const channelLight=`
uniform sampler2D uDischarge,uRadiance;
uniform vec4 uGrid;
uniform vec4 uHeads[4],uAxes[4],uHues[4],uMist[4];
uniform bool uChannel;
uniform int uSlots;
uniform float uReach;
vec3 flash(vec3 p){
    vec3 tc=fieldUV(p);
    float z=clamp(tc.z*uGrid.z*uGrid.w-.5,0.,uGrid.z*uGrid.w-1.001);
    float k=floor(z);
    vec2 xy=clamp(tc.xy,.5/uGrid.xy,1.-.5/uGrid.xy);
    vec2 a=vec2(mod(k,uGrid.z),floor(k/uGrid.z));
    vec2 b=vec2(mod(k+1.,uGrid.z),floor((k+1.)/uGrid.z));
    vec4 c=textureLod(uRadiance,(xy+a)/uGrid.zw,0.);
    vec4 e=textureLod(uRadiance,(xy+b)/uGrid.zw,0.);
    vec4 q=mix(c,e,fract(z));
    vec4 energy=q*q/max(vec4(.003),1.-q*q);
    vec3 scattering=vec3(0.);
    for(int i=0;i<4;i++){
        if(i>=uSlots)break;
        if(uHeads[i].w<=0.)continue;
        float s=clamp(dot(p-uHeads[i].xyz,uAxes[i].xyz),0.,1.);
        float front=1.-smoothstep(uAxes[i].w-.16,uAxes[i].w+.21,s);
        float amp=energy[i]*uHeads[i].w*(.12+.88*front);
        scattering+=amp*mix(uHues[i].rgb,vec3(.84,.91,1.),smoothstep(.42,3.6,amp));
    }
    return scattering;
}
`;
export const scattering=channelLight+`
// Integral aproximada de una distribución de neblina localizada en la
// transición del canal al aire libre. Su centro sigue al canal en 3D.
vec3 veiling(vec3 rd,float T,float depth){
    vec3 light=vec3(0.);
    for(int i=0;i<4;i++){
        if(i>=uSlots)break;
        if(uHeads[i].w<=0.)continue;
        vec3 axis=uMist[i].xyz-uEye;
        float z=dot(rd,axis);
        float radius=(.27+.35*uMist[i].w)*uReach;
        float dist=length(rd*max(0.,z)-axis)/radius;
        if(dist>3.||z< -radius)continue;
        float fog=smoothstep(-radius,.48*radius,z)*(1.-smoothstep(.35,3.,dist));
        if(uLight==7){
            // Sin niebla de fondo que lleve el destello al hemisferio opuesto.
            fog*=smoothstep(-.06,.48,z/radius)*(1.-smoothstep(1.16,2.55,dist));
        }
        float cover=mix(1.,T,smoothstep(-.52*radius,.24*radius,z-depth));
        float phase=.64+.36*max(0.,dot(rd,normalize(axis+vec3(1.e-5))));
        float strength=uLight==5||uLight==4||uLight==6?.34:.147;
        light+=uHues[i].rgb*(strength*uHeads[i].w*uMist[i].w*phase*cover*fog/
            ((1.+dist*dist*3.2)*(1.+.004*dot(axis,axis))));
    }
    return light;
}`;

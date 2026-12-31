import {fieldFragment,scattering} from './discharge.js';
import {atmosphere} from './atmosphere.js';
// GLSL ES 3.00. Solo se requieren formatos filtrables del núcleo de WebGL 2.
export const vertex = `#version 300 es
out vec2 uv;
void main(){
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(uv*2.0-1.0,0,1);
}`;

// Las dos marchas (escena y distancia al papel) comparten densidad,
// profundidad al sol, fase y dispersión múltiple.
export const medium=`
uniform sampler3D uField, uNoise;
uniform vec3 uSun;
uniform vec2 uLife;
uniform vec4 uEvolution;
// Cizalladura y ascenso dentro del mismo campo, compartidos por el atlas
// de sombra, los rayos de cámara y la consulta de humedad en CPU.
vec3 evolving(vec3 p){
    if(uLife.x>=1.)return p;
    float k=1.-uLife.x;
    vec4 g=uEvolution;
    p.x-=k*(.11+.26*uLife.y)*p.y*g.z;
    p.z+=.084*g.w*g.z*sin(2.3*p.x+p.y+g.x);
    p.y+=k*(.19+.083*p.y-.093*cos(p.x*3.+p.z+uLife.y*2.))
        +g.w*(.14*sin(p.x*2.7-p.z*1.84+g.x)+.058*sin(4.1*p.z+2.6*p.y+g.y));
    return p;
}
float evaporation(vec3 p){
    if(uLife.x>=1.)return 0.;
    return (1.-uLife.x)*(.796+.089*p.y+.077*sin(2.61*p.x+p.z+uLife.y*4.))
        +uEvolution.w*(.135*sin(p.x*2.57-p.z*1.81+uEvolution.x)+.053*cos(p.y*5.4+p.z*4.2-uEvolution.y));
}
uniform vec4 uAtlas; // ancho y alto por corte, columnas y filas
const vec3 box = vec3(3.5, 2.25, 2.0);
const vec3 scale = 0.5 / box;
const float extinction = 29.0;
float sat(float x) { return clamp(x,0.,1.); }
vec3 fieldUV(vec3 p){ return p*scale+.5; }
float density(float d) { return smoothstep(-.024,.112,d); }
vec3 safeInv(vec3 v) {
    return mix(vec3(-1.), vec3(1.), greaterThanEqual(v,vec3(0.))) / max(abs(v),vec3(.00001));
}
vec2 slab(vec3 p, vec3 invD) {
    vec3 a = (-box-p) * invD, b = (box-p)*invD;
    vec3 l=min(a,b), h=max(a,b);
    return vec2(max(0.,max(l.x,max(l.y,l.z))),min(h.x,min(h.y,h.z)));
}
float hash(vec2 p) {
    return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
// Curva reversible de almacenamiento HDR en un búfer normalizado de 8 bits.
vec3 encode(vec3 c){return sqrt(c/(1.+c));}
vec3 decode(vec3 q){return q*q/max(vec3(.003),1.-q*q);}
`;

// La curva de estudio conserva la energía nula y usa un hombro común
// parcial para evitar blanquear los colores intensos de forma prematura.
export const studioFilm=`
vec3 develop(vec3 c){
    c=max(vec3(0.),c);
    float peak=max(c.r,max(c.g,c.b));
    vec3 shoulder=mix(c,vec3(peak),.18*smoothstep(.28,2.4,peak));
    vec3 y=c*(1.67*shoulder+.23)/(shoulder*(1.67*shoulder+1.05)+.24);
    return pow(clamp(y,0.,1.),vec3(.49));
}
`;

export const transport=`
uniform int uLight;
${studioFilm}
float depthAt(vec3 p) {
    vec3 tc=fieldUV(p);
    float count=uAtlas.z*uAtlas.w;
    float z=clamp(tc.z*count-.5,.0,count-1.001);
    float k=floor(z);
    vec2 xy=clamp(tc.xy,.5/uAtlas.xy,1.-.5/uAtlas.xy);
    vec2 a=vec2(mod(k,uAtlas.z),floor(k/uAtlas.z));
    vec2 b=vec2(mod(k+1.,uAtlas.z),floor((k+1.)/uAtlas.z));
    float d0=textureLod(uShadow,(a+xy)/uAtlas.zw,0.).r;
    float d1=textureLod(uShadow,(b+xy)/uAtlas.zw,0.).r;
    float d=mix(d0,d1,fract(z));
    return d*d*(extinction/.32);
}

// Henyey-Greenstein, normalizada respecto de la fase isotrópica.
float hg(float mu,float g) {
    float den=max(.0001,1.+g*g-2.*g*mu);
    return (1.-g*g)/(den*sqrt(den));
}

vec3 sunlightAt(float rho,float tau,float single,float multiple,float back,
    vec3 p, vec3 solar, vec3 fillColor,vec2 s,float detailG) {
    float powder=1.-exp(-4.2*rho);
    // Sucesivas aproximaciones de dispersión, cada vez menos
    // direccionales, con una longitud de transporte creciente.
    float direct=single*exp(-tau*1.21);
    float scatter=.55*multiple*exp(-tau*.39)
                +.28*exp(-tau*.126)+.1*exp(-tau*.047);
    float brightness=(direct+scatter)*(.63+.45*powder);
    if(uLight>=7){
        // Sin la dominante del horizonte ni el rebote del suelo de Hora
        // dorada. El canal verde contiene la apertura local de la bóveda.
        float openSky=mix(.034,.136,s.g)*(.65+.32*smoothstep(-1.4,1.25,p.y)+.13*detailG);
        return solar*brightness*(1.03-.32*back)+fillColor*openSky;
    }
    vec3 ambient=mix(vec3(.048,.038,.051),vec3(.101,.086,.122),s.g);
    ambient*=.62+.37*smoothstep(-1.4,1.25,p.y)+.13*detailG;
    // La base fina recibe luz reflejada desde las capas inferiores.
    float baseLight=1.-smoothstep(-1.38,-1.12,p.y);
    ambient+=baseLight*baseLight*solar*(.12+.53*back)*(.36+.64*s.g);
    return ambient*fillColor+solar*brightness*(1.03-.32*back);
}
`;

const header = `#version 300 es
precision highp float;
precision highp sampler3D;
precision highp sampler2D;
in vec2 uv;
layout(location=0) out vec4 frag;

${medium}`;

// Volumen de profundidad óptica al sol, independiente del punto de vista.
// Los primeros pasos se concentran cerca de la muestra para preservar el relieve.
export const light = header + `
uniform int uLightSteps;
void main() {
    vec2 slice = floor(gl_FragCoord.xy / uAtlas.xy);
    float k = slice.y*uAtlas.z+slice.x;
    vec3 tc = vec3(fract(gl_FragCoord.xy/uAtlas.xy),(k+.5)/(uAtlas.z*uAtlas.w));
    vec3 origin = (tc-.5)/scale;
    float endT = slab(origin, safeInv(uSun)).y;
    float t = .0, integral = 0.;
    float inc = 1.0/float(uLightSteps);
    for(int j=0; j<36; ++j) {
        if(j>=uLightSteps || integral>3.) break;
        float f=float(j+1)*inc;
        float next=min(endT, .62*f+2.38*f*f+5.8*f*f*f);
        vec3 tc2=tc+uSun*scale*((t+next)*.5);
        vec3 shape=evolving((tc2-.5)/scale);
        float d=textureLod(uField,fieldUV(shape),0.).r-.55;
        integral+=density(d-evaporation(shape))*(next-t);
        if(next>=endT) break;
        t=next;
    }
    frag=vec4(sqrt(clamp(integral*.32,0.,1.)),0.,0.,1.);
}`;

export const charge = header + fieldFragment;

export const volume = header + `
layout(location=1) out vec4 transientLight;
uniform sampler2D uShadow, uHistory;
uniform float uTime, uFrame, uHistoryWeight, uRayHistory, uStep;
uniform vec2 uFov, uPreviousFov, uSize;
uniform vec3 uEye, uPreviousEye;
uniform mat3 uCamera, uPreviousView;
uniform int uMaxSteps, uQuality, uAirSteps;

${transport}
${atmosphere}
${scattering}
vec3 sky(vec3 rd, float mu, vec3 sunColor) {
    if(uLight>=7)return studioSky(rd,sunColor);
    float h=rd.y;
    vec3 lower=vec3(.125,.086,.089);
    vec3 horizon=vec3(.31,.213,.15);
    vec3 zenith=vec3(.129,.11,.147);
    vec3 c=mix(lower,horizon,smoothstep(-.5,.04,h));
    c=mix(c,zenith,smoothstep(-.025,.57,h));
    float sunset=1.-smoothstep(.14,.98,uSun.y);
    c=mix(c,vec3(.14,.27,.53)*(.62+.35*(1.-h)),1.-sunset);
    float theta=length(rd-uSun);
    c=mix(c,vec3(.063,.102,.212),.48*smoothstep(.08,.84,theta)*smoothstep(.01,.5,h));
    float halo=.136*exp(-theta*4.)+.42*exp(-theta*11.)
              +.014/(.009+theta*theta)+.0024/(.00035+theta*theta);
    float disc=1.-smoothstep(.010,.014,theta);
    if(uLight==0)return c+sunColor*(halo+14.*disc);
    c=mix(uLower,uHorizon,smoothstep(-.47,.042,h));
    c=mix(c,uZenith,smoothstep(.004,.65,h));
    if(uLight==5){
        c+=stars(rd)*vec3(.43,.51,.73);
        if(theta<.38)c+=moon(rd,theta);
        return c;
    }
    if(uLight==4)c+=stars(rd)*.19;
    if(uLight==6)return c+sunColor*halo*.18;
    return c+sunColor*(halo+disc*9.)*(uLight==4?.32:1.);
}

// Integramos también la luz en el aire entre el ojo y la masa opaca.
// El rayo de luz que llega desde fuera del campo se proyecta a su cara de entrada.
float airVisibility(vec3 rd, float limit, float rnd) {
    vec3 invL=safeInv(uSun);
    float sum=0.;
    for(int i=0; i<36; ++i) {
        if(i>=uAirSteps)break;
        float t=limit*((float(i)+rnd)/float(uAirSteps));
        vec3 q=uEye+rd*t;
        sum+=solarShadow(q,invL);
    }
    return 1.-sum/float(uAirSteps);
}

void main() {
    float jitter=fract(hash(gl_FragCoord.xy)+uFrame*.61803399);
    vec2 subpixel=fract(uFrame*vec2(.754877666,.56984029))-.5;
    vec2 xy=2.*(uv+subpixel*.8/uSize)-1.;
    vec3 rd=normalize(uCamera*vec3(xy*uFov,1.));
    float mu=clamp(dot(rd,uSun),-1.,1.);
    float aureole=smoothstep(.85,1.,mu);
    float back=smoothstep(.36,.99,mu);
    vec3 solar=mix(vec3(1.,.44,.10),vec3(1.,.943,.84),smoothstep(-.10,.58,uSun.y));
    if(uLight!=0)solar=uKey;
    vec3 sunColor=solar*(uLight==0?vec3(1.,1.13,1.23):vec3(1.));
    vec3 bg=sky(rd,mu,sunColor);
    vec2 hit=slab(uEye,safeInv(rd));
    float t=hit.x;
    // RG guarda la distancia lineal del canal y BA su emisión HDR.
    // Integramos hasta esa distancia con las mismas muestras que la nube.
    float T=1., weightedDepth=0.;
    float arcDistance=-1., transmission=1.;
    vec3 electric=vec3(0.),emission=vec3(0.);
    if(uChannel){
        vec4 stroke=texelFetch(uDischarge,ivec2(gl_FragCoord.xy),0);
        if(stroke.b>0.){
            arcDistance=64.*(stroke.r+stroke.g/255.);
            float label=floor(stroke.a*255.+.5);
            int id=min(3,int(label/64.));
            float core=mod(label,64.)/63.;
            vec3 tint=mix(15.6*uHues[id].rgb,vec3(15.6,16.7,19.),core);
            emission=tint*(uHeads[id].w*stroke.b*stroke.b/.48);
        }
    }
    vec3 radiance=vec3(0.);
    vec3 winds=uDrift;
    vec3 waves=.018*vec3(sin(uTime*.17),sin(uTime*.28),cos(uTime*.21)-1.);
    float single=.48*hg(mu,.756)+.24*hg(mu,-.24)+.08;
    float multiple=hg(mu,.34);
    if(t<hit.y) {
        for(int i=0;i<208;i++) {
            if (i>=uMaxSteps || t>=hit.y || T<.004) break;
            vec3 p=evolving(uEye+rd*t);
            vec2 s=textureLod(uField,fieldUV(p+waves*(.6+.23*p.y)),0.).rg;
            float d=s.r-.55-evaporation(p);
            if(d<-.125) {
                t+=max(uStep,(-d-.069)*.51);
                continue;
            }
            float stepScale = mix(.71,1.44,smoothstep(.005,.19,d));
            float ds=min(hit.y-t,uStep*stepScale);
            if(ds<=0.) break;
            vec3 world=uEye+rd*(t+(.5+.72*(jitter-.5))*ds);
            p=evolving(world);
            vec3 coord=p+waves*(.6+.23*p.y);
            s=textureLod(uField,fieldUV(coord),0.).rg;
            d=s.r-.55-evaporation(coord);
            vec4 detail=textureLod(uNoise,(coord-winds)*.97,0.);
            d+=(detail.a-.5)*.125+(detail.g-.5)*.063;
            if(uQuality>0 && abs(d)<.24){
                vec3 q=(coord.zxy+winds.yzx*.65)*2.11+(detail.rgb-.5)*.063;
                vec4 fine=textureLod(uNoise,q,0.);
                d+=.086*(fine.a-.52)+.046*(fine.b-.5);
                if(uQuality==2) d+=.047*(textureLod(uNoise,q.yzx*2.36,0.).a-.51);
            }
            float rho=density(d);
            if(rho>.0004) {
                float tau=depthAt(world+waves*(.6+.23*p.y));
                tau=max(0.,tau+(rho-density(s.r-.55-evaporation(coord)))*.57);
                float opacity=1.-exp(-rho*extinction*ds);
                float w=T*opacity;
                vec3 source=sunlightAt(rho,tau,single,multiple,back,p,solar,uFill,s,detail.g);
                if(uSlots>0)electric+=w*flash(world);
                radiance+=w*source;
                weightedDepth+=w*t;
                if(arcDistance>t){
                    transmission=T*(arcDistance>=t+ds ? 1.-opacity :
                        exp(-rho*extinction*(arcDistance-t)));
                }
                T*=1.-opacity;
            }
            t+=ds;
        }
    }
    float range=min(18.,length(uEye));
    float meanDist=T<.997 ? weightedDepth/max(.003,1.-T) : range;
    vec3 color=radiance+T*bg;
    float haze=(.016+.026*back)*min(meanDist/8.,1.35);
    if(uLight>=7){
        // T ya oculta el disco y su corona detrás de cada columna de vapor.
        // Sin contribución de velo infinito en el espacio negro.
        haze=uLight==7?0.:haze*.51;
        color=mix(color,uHorizon,haze*(1.-T));
        if(any(greaterThan(solar,vec3(0.)))){
            float theta=length(rd-uSun);
            vec3 rings=optics(rd,mu,T,theta);
            if(uLight==7)rings*=smoothstep(.0,.38,1.-T);
            color+=rings*solar;
            if(uGodRays>0. && aureole>.001 && uAirSteps>1){
                float extent=mix(meanDist,range+1.8,T);
                float beam=shafts(rd,extent,.5+.68*(jitter-.5));
                float phase=aureole*(.24+.76*exp(-theta*5.))*min(1.15,extent*.13);
                // En CHROMA los haces se leen contra un fondo luminoso.
                float boost=1.25+2.2*min(1.,max(uHorizon.r,max(uHorizon.g,uHorizon.b)));
                float flux=phase*beam*boost*uGodRays;
                color+=solar*(flux/(1.+.6*flux));
            }
        }
    }else{
        color=mix(color,uLight==0?vec3(.67,.47,.36):uHorizon,haze*(1.-T));
        color+=optics(rd,mu,T,length(rd-uSun));
    }
    if(uLight<7 && aureole>.001 && uAirSteps>0) {
        float extent=mix(meanDist,range+1.8,T);
        float phase=.24+.76*exp(-length(rd-uSun)*5.);
        float air=aureole*phase*min(1.15,extent*.13)*(uLight==6?.18:1.);
        // La luz difusa del cielo despejado existe incluso sin haces.
        // Descomponerla antes de ajustar el contraste deja intacto el halo.
        vec3 base=color+sunColor*air*(.56*T);
        if(uGodRays>0.){
            float lit=airVisibility(rd,extent,.5+.82*(jitter-.5));
            color+=sunColor*air*mix(.92,.56,T)*lit;
            color*=1.-air*(1.-lit)*mix(.18,.93,T);
            // 100 % conserva la ecuación original. Al realzar el contraste,
            // comprimir suavemente las sombras y los máximos en HDR.
            if(uGodRays<1.)color=mix(base,color,uGodRays);
            else if(uGodRays>1.){
                vec3 dif=color-base;
                vec3 knee=1.+max(dif,0.)+max(-dif,0.)/max(color,vec3(.001));
                color+=(uGodRays-1.)*dif/knee;
            }
        }else color=base;
    }
    if(uSlots>0){
        electric*=1.-haze*(1.-T);
        electric+=veiling(rd,T,meanDist);
    }
    if(arcDistance>0.){
        // Si la marcha terminó por opacidad antes del canal no queda núcleo.
        if(t<arcDistance && T<.004)transmission=0.;
        float visible=transmission*smoothstep(.003,.047,transmission);
        electric+=visible*emission;
    }
    vec3 code=encode(max(vec3(0.),color*uExposure));
    // Reproyección del centro óptico y rechazo de desoclusiones.
    float depth=meanDist/22.;
    vec3 prev=uPreviousView*(uEye+rd*meanDist-uPreviousEye);
    vec2 histUV=.5+.5*prev.xy/(max(.01,prev.z)*uPreviousFov)-subpixel*.8/uSize;
    float valid=step(.01,prev.z)*step(max(abs(histUV.x-.5),abs(histUV.y-.5)),.50);
    vec4 hist=texture(uHistory,histUV);
    float reproj=abs(hist.a-length(prev)/22.);
    float history=aureole>.001?min(uRayHistory,uHistoryWeight):uHistoryWeight;
    float weight=history*valid*(1.-smoothstep(.003,.04,reproj));
    // La reproyección de la nube no puede teñir un rayo que ya ha
    // abandonado el volumen y el soporte angular del Sol.
    if(uLight==7 && hit.x>=hit.y && mu<=.955 &&
       (uGodRays<=0.||aureole<=.001))weight=0.;
    vec3 delta=abs(hist.rgb-code);
    weight*=1.-.72*smoothstep(.134,.41,max(delta.x,max(delta.y,delta.z)));
    // Sólo el primer destino se reproyecta. Una descarga no deja energía
    // en la historia de la nube, ni siquiera al apagarse entre dos cuadros.
    // T procede de la misma integral que oculta el Sol. Espacio la lee
    // en el alfa eléctrico o, si no hay descargas, en un único canal R8.
    transientLight=uSlots>0?vec4(encode(electric*uExposure),T):vec4(T,0.,0.,0.);
    frag=vec4(mix(code,hist.rgb,weight),depth);
}`;

// Filtrado separable por escalas. El alpha del render contiene profundidad.
export const glow = header + `
uniform sampler2D uScene;
uniform vec2 uDelta;
void main(){
    vec3 c=texture(uScene,uv+uDelta).rgb+texture(uScene,uv-uDelta).rgb
          +texture(uScene,uv+vec2(uDelta.x,-uDelta.y)).rgb
          +texture(uScene,uv+vec2(-uDelta.x,uDelta.y)).rgb;
    frag=vec4(c*.25,1.);
}`;

// Filtro independiente en espacio lineal. El primer nivel recupera
// núcleos de menos de un píxel sin incluir las altas luces del Sol.
export const electricGlow=header+`
uniform sampler2D uScene;
uniform vec2 uDelta;
uniform float uStride;
void main(){
    vec3 sum=vec3(0.);
    for(int y=0;y<3;y++)for(int x=0;x<3;x++){
        vec2 offset=(vec2(x,y)-1.)*uDelta*uStride;
        vec3 rgb=decode(texture(uScene,uv+offset).rgb);
        sum+=rgb*smoothstep(.008,.36,max(rgb.b,max(rgb.r,rgb.g)));
    }
    frag=vec4(encode(sum/9.),1.);
}`;

export const finish = header + `
uniform sampler2D uTransient,uLocalGlow,uFarGlow;
uniform float uElectricBloom;
uniform sampler2D uScene, uGlow, uWide;
uniform vec2 uSize;
uniform float uSharp;
uniform int uLight;
${studioFilm}
void main(){
    vec2 h=1./uSize;
    vec3 center=texture(uScene,uv).rgb;
    vec3 avg=.25*(texture(uScene,uv+vec2(h.x,0.)).rgb+texture(uScene,uv-vec2(h.x,0.)).rgb
                +texture(uScene,uv+vec2(0.,h.y)).rgb+texture(uScene,uv-vec2(0.,h.y)).rgb);
    vec3 detail=clamp((center-avg)*uSharp,vec3(-.032),vec3(.032));
    vec3 c=decode(clamp(center+detail,.0,.999));
    vec3 g=decode(texture(uGlow,uv).rgb), w=decode(texture(uWide,uv).rgb);
    c+=.047*max(g-.49,0.)+.047*max(w-.46,0.);
    if(uElectricBloom>0.){
        vec3 bolt=decode(texture(uTransient,uv).rgb);
        vec3 nearLight=decode(texture(uLocalGlow,uv).rgb);
        vec3 farLight=decode(texture(uFarGlow,uv).rgb);
        c+=bolt+uElectricBloom*(.118*nearLight+.092*farLight);
    }
    // Curva fílmica con hombro suave y negros ligeramente levantados.
    vec2 q=uv-.5;
    if(uLight>=7){
        c=develop(c*(1.13*(1.-.15*dot(q,q))));
        // El negro de VOID debe sobrevivir también al tramado final.
        c+=(hash(gl_FragCoord.xy)-.5)*.007*smoothstep(vec3(0.),vec3(.048),c);
        frag=vec4(c,1.);
        return;
    }
    c*=1.13*(1.-.33*dot(q,q));
    c=(c*(1.67*c+.23))/(c*(1.67*c+1.05)+.24);
    c=pow(clamp(c,0.,1.),vec3(.49));
    c=mix(c,vec3(.055,.04,.062),.006);
    c*=vec3(1.012,1.004,.97);
    c+=vec3((hash(gl_FragCoord.xy)-.5)*.007);
    frag=vec4(c,1.);
}`;

// Funciones GLSL para las condiciones ópticas.
export const atmosphere=`
uniform vec3 uKey, uFill, uHorizon, uZenith, uLower, uDrift;
uniform float uHalo;
uniform float uExposure;
uniform bool uOptics, uIce, uStorm;

// 7 = VOID, 8 = CHROMA. Ambas fuentes conservan el tamaño angular
// de PRISM. El reflejo interno de la lente se calcula aparte.
vec3 studioSky(vec3 rd,vec3 lamp){
    vec3 c=vec3(0.);
    if(uLight==8){
        // Bóveda continua, sin línea de horizonte ni estrellas. Sólo el
        // color ambiental contribuye lejos de la fuente.
        float y=smoothstep(-.91,.93,rd.y);
        c=mix(mix(uLower,uHorizon,y),mix(uHorizon,uZenith,y),y);
    }
    float d=length(rd-uSun);
    if(d>=.30||!any(greaterThan(lamp,vec3(0.))))return c;
    float disk=1.-smoothstep(.010,.014,d);
    float falloff=1.-smoothstep(.112,.30,d);
    float aureole=falloff*(.00093/(.00023+d*d)+.22*exp(-d*21.)+.068*exp(-d*8.));
    return c+lamp*(disk*12.+aureole*uHalo);
}

// El mismo presupuesto del aire, acotado al tramo delante de la nube.
// La distancia al umbral de condensación modula el polvo de agua exterior.
// El atlas de profundidad solar dibuja las ranuras de luz entre lóbulos.
float localShafts(vec3 rd,float start,float end,float jitter){
    float path=end-start;
    if(path<=.0001)return 0.;
    float ds=path/float(uAirSteps);
    float sum=0.;
    for(int i=0;i<36;i++){
        if(i>=uAirSteps)break;
        vec3 q=uEye+rd*(start+(float(i)+jitter)*ds);
        vec3 p=evolving(q);
        float proximity=textureLod(uField,fieldUV(p),0.).r-evaporation(p);
        if(proximity<=.09||proximity>=.62)continue;
        vec3 margin=box-abs(q);
        float soft=smoothstep(.015,.32,min(margin.x,min(margin.y,margin.z)));
        float vapor=smoothstep(.09,.52,proximity)*(1.-smoothstep(.525,.62,proximity));
        sum+=soft*vapor*exp(-depthAt(q)*.74);
    }
    return .39*(1.-exp(-.86*ds*sum));
}

float random2(vec2 p){
    vec3 q=fract(p.xyx*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
float stars(vec3 rd){
    // Coordenadas sobre las caras de un cubo. El patrón gira con el mundo.
    vec3 a=abs(rd);
    vec2 uv=a.x>max(a.y,a.z)?rd.zy/a.x:(a.y>a.z?rd.xz/a.y:rd.xy/a.z);
    vec2 q=uv*128.;
    float z=random2(floor(q));
    vec2 offset=fract(vec2(813.4,247.3)*z)*.72+.14;
    float d=length(fract(q)-offset);
    return smoothstep(.956,1.,z)*exp(-80.*d*d)*smoothstep(.01,.4,rd.y);
}
vec3 moon(vec3 rd,float theta){
    vec3 axis=normalize(cross(vec3(0.,1.,0.),uSun));
    vec2 q=vec2(dot(rd,axis),dot(rd,cross(uSun,axis)))/.028;
    float disk=1.-smoothstep(.95,1.03,length(q));
    float relief=textureLod(uNoise,vec3(q*.16,.44),0.).r*.32+textureLod(uNoise,vec3(q*.54,.1),0.).a*.124;
    vec3 n=normalize(vec3(q,sqrt(max(.001,1.-dot(q,q)))));
    float phase=max(.0,dot(n,normalize(vec3(-.54,.24,.79))));
    return vec3(.69,.81,1.)*(disk*(.093+pow(phase,.49)*(1.4+relief))+.12*exp(-theta*10.)+.36*exp(-theta*39.));
}
float band(float distance,float width){return exp(-distance*distance/(width*width));}
vec3 spectrum(float d,float w){
    return vec3(band(d-w,w*.87),band(d,w*.84),band(d+w,w*.85));
}
vec3 optics(vec3 rd, float mu, float T,float theta){
    if(!uOptics||uLight==5)return vec3(0.);
    vec3 c=vec3(0.);
    if(uIce && mu>0. && uSun.y>.04){
        // Cuerda unitaria para un halo de 22 grados.
        c+=.080*spectrum(.38162-theta,.006)*smoothstep(-.02,.12,rd.y)*sqrt(T);
    }
    if(theta<.141 && !uIce){
        float wet=4.*T*(1.-T);
        c+=wet*(.37*spectrum(theta-.054,.007)+.135*spectrum(theta-.087,.006));
    }
    if(mu<-.55){
        float anti=length(rd+uSun);
        if(uStorm && uSun.y<.65 && uSun.y>.018){
            c+=.125*spectrum(anti-.704,.012)*smoothstep(-.13,.21,rd.y)*(.24+.76*T);
        }
        if(rd.y<-.025 && uEye.y>.33 && anti<.16){
            c+=(1.-T)*smoothstep(.33,1.43,uEye.y)*
               (.156*spectrum(anti-.06,.009)+.061*spectrum(anti-.097,.007)+.092*exp(-anti*27.));
        }
    }
    return c;
}
`;

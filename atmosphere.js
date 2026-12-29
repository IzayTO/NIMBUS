// Funciones GLSL para las condiciones ópticas y el segundo volumen extensible.
export const atmosphere=`
uniform vec3 uKey, uFill, uHorizon, uZenith, uLower, uDrift;
uniform vec4 uBolt;
uniform int uLight, uDeckSteps;
uniform float uExposure;
uniform bool uOptics, uIce, uStorm;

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
// Canales ramificados dentro del volumen. Distancia transversal al eje
// quebrado del rayo a la altura de cada muestra.
vec2 jag(float y){
    float a=floor(y);
    return mix(vec2(random2(vec2(a,4.)),random2(vec2(a,5.))),
               vec2(random2(vec2(a+1.,4.)),random2(vec2(a+1.,5.))),fract(y))-.5;
}
vec3 flash(vec3 p){
    if(uBolt.w<.0001)return vec3(0.);
    vec3 v=p-uBolt.xyz;
    float y=.47-v.y;
    vec2 spine=v.xz+.25*jag(y*5.2+uBolt.x)+.077*jag(y*18.);
    float k=length(spine);
    float twig=length(spine-vec2(1.,-.32)*(y-.45)*.76);
    float fork=length(spine+vec2(.58,.65)*(y-.66));
    float d=min(k,min(max(.45-y,twig),max(.66-y,fork)));
    float env=smoothstep(-.28,.16,y)*(1.-smoothstep(1.,1.6,y));
    float energy=env*(1.81*exp(-d*6.)+5.2*exp(-d*38.))+.41*exp(-1.75*dot(v,v));
    return vec3(.51,.669,1.)*energy*uBolt.w;
}

// Estrato continuo de dos escalas regionales. Solo el primer plano
// necesita las octavas rápidas. No se instancian copias de la nube central.
float deckField(vec3 p,float farLOD){
    p.xz-=uDrift.xz*1.8;
    float r=textureLod(uNoise,vec3(p.x*.027,.31,p.z*.027),0.).r;
    float n=textureLod(uNoise,vec3(p.x*.084,.64+.012*p.y,p.z*.084),0.).b;
    float top=-1.58+(r-.5)*.94+.49*(n-.5)+2.14*smoothstep(.49,.94,.65*n+.35*r);
    float d=min(top-p.y,p.y+2.85);
    if(d< -1.)return d;
    float erosion=smoothstep(-1.,-.4,d);
    d+=erosion*.83*(textureLod(uNoise,p*vec3(.131,.164,.131),0.).a-.5);
    if(farLOD<1.){
        d+=erosion*(1.-farLOD)*.42*(textureLod(uNoise,p*.397,0.).a-.5);
        if(farLOD<.66){
            vec4 grit=textureLod(uNoise,p*1.07,0.);
            d+=erosion*(1.-smoothstep(.04,.66,farLOD))*(.244*(grit.a-.5)+.108*(grit.g-.5));
        }
    }
    return d;
}
void ocean(vec3 rd,vec3 sun,vec3 bg,float mu,
           inout vec3 rad,inout float T,inout float mid){
    float invY=safeInv(rd).y;
    float a=(-3.4-uEye.y)*invY,b=(2.22-uEye.y)*invY;
    float start=max(0.,min(a,b)),end=min(78.,max(a,b));
    if(start>=end)return;
    vec3 result=vec3(0.);
    float tr=1.,depth=0.,t=start;
    bool placed=false;
    float h=1./float(uDeckSteps);
    float forward=.46+.75*pow(max(.0,mu),7.);
    for(int j=0;j<64;j++){
        if(j>=uDeckSteps||t>end||tr<.008)break;
        float ds=min(end-t,(3.15+.97*t+2.11*t*sqrt(t))*h);
        float l=t+ds*.5;
        if(l>=mid&&!placed){
            result+=tr*rad;
            depth+=tr*(1.-T)*mid;
            tr*=T;placed=true;
            if(tr<.008)break;
        }
        vec3 p=uEye+rd*l;
        float lod=smoothstep(1.7,18.,l);
        float d=deckField(p,lod);
        if(d<-.29 && t<4.){
            t+=max(ds,(-d-.29)*.56*(1.-smoothstep(2.,4.,t)));
            continue;
        }
        if(abs(d)<.32&&l<4.85&&uDeckSteps>24){
            vec4 grit=textureLod(uNoise,p.zxy*2.76,0.);
            d+=.12*(grit.a+.32*grit.r-.66)*(1.-smoothstep(2.,4.85,l));
        }
        float rho=smoothstep(-.067-.46*lod,.157+.69*lod,d);
        if(rho>.001){
            float shade=smoothstep(-.19-.47*lod,.28+.42*lod,deckField(p+uSun*(.19+.22*lod),lod));
            float dim=1.;
            if(l<10. && uDeckSteps>24){
              float tip=smoothstep(-.082,.158,deckField(p+uSun*.086,lod));
              shade=mix(shade,tip,.43*(1.-smoothstep(3.,10.,l)));
              dim-=.76*smoothstep(-.16,.24,deckField(p+uSun*.78,.64))*(1.-smoothstep(7.,10.,l));
              vec2 hbox=slab(p,safeInv(uSun));
              if(hbox.x<hbox.y)dim*=.27+.73*exp(-.33*depthAt(p+uSun*hbox.x));
            }
            float bright=(.054+.946*pow(1.-shade,1.45))*dim;
            vec3 c=uFill*vec3(.111,.113,.152)*(.49+.79*smoothstep(-2.9,-.9,p.y))
                  +sun*(.026+forward*bright*1.66)*(.67+.29*rho);
            c=mix(c,mix(bg,uHorizon,.61),1.-exp(-.066*l));
            float opacity=(1.-exp(-rho*min(ds,1.4)*9.6))*(1.-smoothstep(42.,78.,l));
            result+=tr*opacity*c;depth+=tr*opacity*min(l,21.);
            tr*=1.-opacity;
        }
        t+=max(.0001,ds);
    }
    if(!placed){result+=tr*rad;depth+=tr*(1.-T)*mid;tr*=T;}
    rad=result; T=tr;
    if(tr<.997)mid=depth/(1.-tr);
}
`;


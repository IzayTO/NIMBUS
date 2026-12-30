import {clamp} from './air.js';

// El grafo solo se crea desde un toque. El ruido es local. Las bandas viajan
// a distintas velocidades y comparten la oclusión acústica de la humedad.
export class Soundscape {
  constructor(){
    this.enabled=false;
    this.level=.42;
    this.wind=new Float32Array(3);
    this.rumbles=new Set();
  }
  build(){
    const c=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
    this.master=c.createGain();this.master.gain.value=0;
    this.master.connect(c.destination);
    this.mist=c.createBiquadFilter();
    this.mist.type='lowpass';this.mist.Q.value=-3;
    this.mist.connect(this.master);
    // Dos reflexiones cortas compartidas. No hay realimentación ni una
    // cola de reverberación reservada por rayo.
    this.thunderBus=c.createGain();
    this.thunderBus.gain.value=.72;
    this.thunderBus.connect(this.mist);
    for(const [seconds,amount] of [[.137,.17],[.318,.112]]){
      const tap=c.createDelay(.4),level=c.createGain(),filter=c.createBiquadFilter();
      tap.delayTime.value=seconds;level.gain.value=amount;
      filter.type='lowpass';filter.frequency.value=195;
      this.thunderBus.connect(tap);tap.connect(filter);filter.connect(level);level.connect(this.mist);
    }
    const hiss=this.hiss=c.createBuffer(1,Math.floor(5.7*c.sampleRate),c.sampleRate);
    const samples=hiss.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    const band=(hz,q,rate)=>{
      const src=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
      src.buffer=hiss;src.loop=true;src.playbackRate.value=rate;
      f.type='bandpass';f.frequency.value=hz;f.Q.value=q;
      g.gain.value=0;
      const pan=c.createStereoPanner?.();
      src.connect(f);f.connect(g);
      if(pan){g.connect(pan);pan.connect(this.mist);}else g.connect(this.mist);
      src.start(0,Math.random()*5);
      return {src,hz:f.frequency,pan:pan?.pan,level:g.gain};
    };
    this.breeze=band(310,.74,.965);
    this.gust=band(114,.94,.727);
    this.whistle=band(970,15,1.113);
    this.paper=band(3900,1.32,.843);
  }
  async enable(on){
    clearTimeout(this.stopTimer);
    if(on){
      if(!this.ctx)this.build();
      await this.ctx.resume();
    }
    this.enabled=on;
    if(!on){
      this.quiet();
      // Dejar acabar el fundido antes de suspender el grafo.
      this.stopTimer=setTimeout(()=>{
        if(!this.enabled)this.ctx?.suspend().catch(()=>{});
      },350);
    }
  }
  resume(){
    if(this.enabled&&this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
  }
  quiet(){
    if(!this.ctx)return;
    this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.045);
    this.stopThunder();
  }
  stopThunder(){
    for(const r of this.rumbles){
      r.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      r.gain.gain.setTargetAtTime(0,this.ctx.currentTime,.05);
      r.src.stop(this.ctx.currentTime+.24);
    }
    this.rumbles.clear();
  }
  rumble(bolt,camera){
    const c=this.ctx,eye=camera.eye;
    const d=Math.hypot(bolt[0]-eye[0],bolt[1]-eye[1],bolt[2]-eye[2]);
    const near=1/(1+d*.22),t=c.currentTime+.18+d*.284/(1+d*.071);
    const level=bolt[3]*.91*near/Math.sqrt(1+.31*this.rumbles.size);
    if(this.rumbles.size>=8){
      // Se retiran primero las colas que casi han terminado.
      let oldest=null;
      for(const r of this.rumbles)if(!oldest||r.until<oldest.until)oldest=r;
      oldest.gain.gain.cancelScheduledValues(c.currentTime);
      oldest.gain.gain.setTargetAtTime(0,c.currentTime,.029);
      oldest.src.stop(c.currentTime+.13);
      this.rumbles.delete(oldest);
    }
    const f=c.createBiquadFilter(),gain=c.createGain(),src=c.createBufferSource();
    const width=.57+Math.random()*.64,tail=2.47+Math.random()*1.56+.41*(1-near);
    f.type='lowpass';
    f.frequency.setValueAtTime(130+near*near*1040*width,t);
    f.frequency.exponentialRampToValueAtTime(49+21*width,t+tail*.86);
    const crest=t+.029+(1-near)*.158;
    gain.gain.value=0;gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(level,crest);
    gain.gain.exponentialRampToValueAtTime(level*(.19+Math.random()*.18),crest+.21);
    gain.gain.linearRampToValueAtTime(level*(.47+Math.random()*.23),crest+.32+.43*width);
    gain.gain.exponentialRampToValueAtTime(.0001,t+tail);
    src.buffer=this.hiss;src.playbackRate.value=.40+Math.random()*.30;
    const pan=c.createStereoPanner?.();
    src.connect(f);f.connect(gain);
    if(pan){gain.connect(pan);pan.connect(this.thunderBus);}else gain.connect(this.thunderBus);
    const record={src,gain,pan,until:t+tail,x:bolt[0],y:bolt[1],z:bolt[2]};
    this.rumbles.add(record);
    src.onended=()=>{
      this.rumbles.delete(record);
      src.disconnect();f.disconnect();gain.disconnect();pan?.disconnect();
    };
    src.start(t,Math.random());src.stop(t+tail+.032);
  }
  update(air,p,camera){
    if(!this.enabled)return;
    const t=this.ctx.currentTime;
    if(t-this.last<.038 && !air.electric.sounds)return;
    this.last=t;
    const w=p.active?p.wind:air.wind(...camera.eye,air.time,this.wind);
    const v=p.active?(p.airspeed??p.v):0, wet=p.active?p.moist:air.moisture(...camera.eye);
    const side=w[0]*camera.basis[0]+w[2]*camera.basis[2];
    const shake=clamp(Math.abs(w[1])*5+Math.abs(side)*2.2+(air.storm?.24*air.windGain:0));
    const flex=p.active?clamp(Math.abs(p.leftRate)+Math.abs(p.rightRate)+Math.abs(p.turn)*.24):0;
    const set=(param,value,k=.152)=>param?.setTargetAtTime(value,t,k);
    set(this.master.gain,this.level*.74,.085);
    set(this.mist.frequency,7900-6840*wet,.32);
    set(this.breeze.level,.155*Math.sqrt(air.windGain)+v*.23+shake*.08);
    set(this.breeze.hz,240+v*195+shake*92);
    set(this.gust.level,.056*air.windGain+shake*.35,.1);
    set(this.gust.pan,clamp(side*9+(p.active?p.turn*.48:0),-1,1));
    set(this.whistle.hz,575+v*749+side*530);
    set(this.whistle.level,v*.132+.038*flex);
    set(this.paper.hz,2340+v*1520+flex*1280,.06);
    set(this.paper.level,p.active?.003+flex*.061:0,.042);
    set(this.paper.pan,p.active?clamp((p.rightRate-p.leftRate)*2,-1,1):0);
    if(air.electric.sounds)this.rumble(air.electric.events,camera);
    const eye=camera.eye,m=camera.basis;
    for(const r of this.rumbles)if(r.pan){
      const x=r.x-eye[0],y=r.y-eye[1],z=r.z-eye[2];
      const lateral=(x*m[0]+y*m[1]+z*m[2])/Math.max(.18,Math.hypot(x,y,z));
      set(r.pan.pan,.88*lateral,.054);
    }
  }
}

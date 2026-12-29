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
  rumble(bolt,eye,power){
    const c=this.ctx;
    const d=Math.hypot(bolt[0]-eye[0],bolt[1]-eye[1],bolt[2]-eye[2]);
    const t=c.currentTime+.46+d*.28, level=power*.83/(1+d*.154);
    const f=c.createBiquadFilter(), gain=c.createGain(), src=c.createBufferSource();
    f.type='lowpass';f.frequency.value=180;
    f.frequency.setValueAtTime(265,t);
    f.frequency.exponentialRampToValueAtTime(59,t+3.6);
    gain.gain.value=0;
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(level,t+.16);
    gain.gain.exponentialRampToValueAtTime(level*.38,t+.65);
    gain.gain.linearRampToValueAtTime(level*.64,t+.87);
    gain.gain.exponentialRampToValueAtTime(.0001,t+4.73);
    src.buffer=this.hiss;src.playbackRate.value=.43+Math.random()*.27;
    src.connect(f);f.connect(gain);gain.connect(this.mist);
    const record={gain,src};this.rumbles.add(record);
    src.onended=()=>{this.rumbles.delete(record);src.disconnect();f.disconnect();gain.disconnect()};
    src.start(t);src.stop(t+4.8);
  }
  update(air,p,camera){
    if(!this.enabled)return;
    const t=this.ctx.currentTime;
    if(t-this.last<.038 && !air.thunder)return;
    this.last=t;
    const w=p.active?p.wind:air.wind(...camera.eye,air.time,this.wind);
    const v=p.active?p.v:0, wet=p.active?p.moist:air.moisture(...camera.eye);
    const side=w[0]*camera.basis[0]+w[2]*camera.basis[2];
    const shake=clamp(Math.abs(w[1])*5+Math.abs(side)*2.2+(air.storm?.24:0));
    const flex=p.active?clamp(Math.abs(p.leftRate)+Math.abs(p.rightRate)+Math.abs(p.turn)*.24):0;
    const set=(param,value,k=.152)=>param?.setTargetAtTime(value,t,k);
    set(this.master.gain,this.level*.74,.085);
    set(this.mist.frequency,7900-6840*wet,.32);
    set(this.breeze.level,.155+v*.23+shake*.08);
    set(this.breeze.hz,240+v*195+shake*92);
    set(this.gust.level,.056+shake*.35,.1);
    set(this.gust.pan,clamp(side*9+(p.active?p.turn*.48:0),-1,1));
    set(this.whistle.hz,575+v*749+side*530);
    set(this.whistle.level,v*.132+.038*flex);
    set(this.paper.hz,2340+v*1520+flex*1280,.06);
    set(this.paper.level,p.active?.003+flex*.061:0,.042);
    set(this.paper.pan,p.active?clamp((p.rightRate-p.leftRate)*2,-1,1):0);
    if(air.thunder)this.rumble(air.bolt,camera.eye,air.thunder);
  }
}

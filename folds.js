// La malla es un abanico de triángulos con un vértice común en el morro.
// Al abrir cada pliegue se preservan las longitudes de los tres lados.
export const profile=[[0,-.115],[.057,-.006],[.073,.005],[.13,.007],
  [.34,.023],[.52,.041],[.68,.056],[.84,.07],[.946,.081],[1,.115],[.985,.073]];
export const segments=24;
export const topStart=1;
export const topEnd=9;
export const modelScale=.076;
const dot=(p,q)=>p.reduce((n,x,i)=>n+x*q[i],0);
let angle=0,prev;
const fan=profile.map(([w,y])=>{
  const t=Math.max(0,Math.min(1,(w-.05)/.13));
  const edge=[w*.56,y,1.02+.124*w+.055*(1-t*t*(3-2*t))];
  const r=Math.hypot(...edge);
  if(prev)angle+=Math.acos(Math.min(1,dot(prev,edge)/(Math.hypot(...prev)*r)));
  prev=edge;
  return [r*Math.sin(angle),r*Math.cos(angle)];
});
const width=Math.max(...fan.map(p=>p[0]))*2.044, height=Math.max(...fan.map(p=>p[1]))*1.061;
export const sheet={w:1024,h:Math.round(1024*height/width),tip:[.5,.029],
  edge:fan.map(([x,y])=>[x/width,.029+y/height])};
export const glTable=points=>'vec2['+points.length+']('+points.map(([x,y])=>'vec2('+x.toFixed(8)+','+y.toFixed(8)+')').join(',')+')';


// node tests/tempo.mjs — playback must reach the same pose at the edited time.
import assert from "node:assert/strict";
import C from "../runtime/dad-cues.js";
const near=(x,y)=>assert(Math.abs(x-y)<1e-7,x+" != "+y);
const sample=(p,f)=>C.pose(p,p.delay+f*p.duration);
const samePose=(a,b)=>{for(const k of ["x","y","r","z","light"])near(a[k],b[k])};
for(const type of Object.keys(C.names)){
  const original=C.shake({type,delay:.3,zoom:1.28,flash:.55,curve:[[0,.4],[.35,1.4],[1,1]]});
  const h=C.hitFraction(original),after=u=>h+u*(1-h);
  const keys=[[after(.32),after(.18)],[after(.45),after(.64)]];
  if(h)keys.unshift([h*.51,h*.84]);
  const edited=C.shake({...original,timing:keys});
  assert.equal(C.hitTime(edited),C.hitTime(original));
  for(const [s,t] of [[0,0],[h,h],...keys,[1,1]]){
    near(C.sourceAt(edited,t),s);
    near(C.timeAt(edited,s),t);
    samePose(sample(original,s),sample(edited,t));
  }
  let last=-1;
  for(let i=0;i<=1000;i++){
    const t=i/1000,s=C.sourceAt(edited,t);
    assert(s>last&&s<=1);
    near(C.timeAt(edited,s),t);
    samePose(sample(original,s),sample(edited,t));
    last=s;
  }
}
const orig=C.shake(C.sonar);
const slow=C.shake({...orig,timing:[[.305,.4]]});
const fast=C.shake({...orig,timing:[[.305,.2]]});
samePose(sample(orig,.305),sample(slow,.4));
samePose(sample(orig,.305),sample(fast,.2));
assert(sample(fast,.26).z>sample(orig,.26).z&&sample(orig,.26).z>sample(slow,.26).z);
assert.equal(sample(C.shake({...slow,zoom:1}),.4).z,1);
for(let i=0;i<=192;i++){
  const t=i/60;
  if(t<=1||t>=1.85)assert.deepEqual(C.pose(slow,t),C.pose(orig,t));
}
for(const timing of [null,[],[1],[[.25,".4"]],[[0,.1]],[[.5,.45]],[[.6,.5]],[[.4,.6]],[[.9,1]],
    [[.2,.1],[.2,.3]],[[.1,.2],[.3,.19]],Array.from({length:31},(_,i)=>[(i+1)/100,(i+1)/100])])
  assert.throws(()=>C.decode("dadShake",{type:"charge",timing}));
console.log("PASS five presets, monotone timing, inverse, fixed hit, same pose, no extra zoom, invalid keys");
console.log("Sonar at 1.5 s: before/after",C.pose(orig,1.5),C.pose(slow,1.5));

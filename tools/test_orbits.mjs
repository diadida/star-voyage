import assert from 'node:assert/strict';
import {orbitPosition,orbitTrack,compressedRadius,demoOrbitPosition,advanceOrbitDemo,ORBIT_DEMO_PERIODS_SECONDS} from '../space-orbits.js';
const now=Date.parse('2026-12-10T12:00:00Z');
let previous=0;
for(let i=0;i<8;i++){
  const p=orbitPosition(i,now);assert.ok(p.au>previous);previous=p.au;
  assert.ok(Math.abs(Math.hypot(...p.display)-compressedRadius(p.au))<1e-9);
  assert.ok(orbitTrack(i,now).every(v=>v.every(Number.isFinite)));
}
const earth=orbitPosition(2,Date.parse('2000-01-01T12:00:00Z')).vector;
assert.ok(Math.abs(earth[0]+.177)<.003&&Math.abs(earth[2]+.967)<.003,'J2000 Earth position must match the published reference');
console.log('PASS: eight date-dependent heliocentric positions, radial order and J2000 Earth reference');
for(let i=0;i<8;i++){
  const start=demoOrbitPosition(i,now,0),original=orbitPosition(i,now),moved=demoOrbitPosition(i,now,5),closed=demoOrbitPosition(i,now,ORBIT_DEMO_PERIODS_SECONDS[i]);
  assert.deepEqual(start,original,'Demonstration must start at the date-correct position');
  assert.ok(Math.hypot(...start.display.map((v,j)=>v-closed.display[j]))<1e-9,'One display period must close the same orbit');
  const a=start.vector,b=moved.vector,dot=a.reduce((s,v,j)=>s+v*b[j],0)/(Math.hypot(...a)*Math.hypot(...b));
  assert.ok(Math.acos(Math.min(1,dot))>3*Math.PI/180,`Planet ${i}: visibly move within five seconds`);
  assert.ok(a[2]*b[0]-a[0]*b[2]>0,'Every planet must orbit in the prograde direction');
}
assert.equal(advanceOrbitDemo(12,5,{paused:true}),12);
assert.equal(advanceOrbitDemo(12,5,{animate:false}),12);
assert.equal(advanceOrbitDemo(12,5,{speed:3}),27);
assert.equal(advanceOrbitDemo(12,0),12);
console.log('PASS: all eight visible prograde revolutions, date-correct starting positions, closed paths, pause and speed');

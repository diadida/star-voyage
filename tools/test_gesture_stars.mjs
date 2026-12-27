import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import { StarIntent, FingerPointer } from '../gesture-intent.js';
import { orbitTrack } from '../space-orbits.js';
import { overviewPose } from '../space-layout.js';

const {SolarSystem}=await import('../space-effects.js');
const star=new StarIntent();
for (const t of [0,100,220,430,600,820])
  assert.equal(star.update(null,true,t).enter,false,'no accidental entry on an empty sky');
star.reset();
star.update(3,false,0);
star.update(7,false,150);
assert.equal(star.update(7,false,390).selected,false);
assert.equal(star.update(7,false,450).locked,7);
star.update(null,true,500);
assert.equal(star.update(2,true,660).locked,7);
assert.equal(star.update(null,false,810).progress,0,'release cancels the first hold');
star.update(null,true,880);
star.update(6,true,1070);
assert.equal(star.update(0,true,1310).enter,false);
assert.equal(star.update(0,true,1430).enter,true,'single pinch confirms the locked target');
assert.equal(star.update(0,true,1550).enter,false);
star.reset(0);
star.update(0,true,0);
star.update(0,true,180);
assert.equal(star.update(0,true,560).enter,false,'stalled feed cannot complete a pinch');
star.update(0,false,630);
assert.equal(star.update('sun',false,750).locked,0);
for (const t of [880,1050,1210,1390])
  assert.equal(star.update('sun',false,t).locked,0,'hovering elsewhere cannot replace Mercury');
star.reset();
star.update('sun',false,750);
star.update(null,false,830);
star.update('sun',false,920);
assert.equal(star.update('sun',false,1050).selected,true,'one brief miss tolerated');
star.reset();
assert.equal(star.update(null,true,1100).locked,null);
console.log('PASS: dwell, cancellation, target retention, one confirmation and interrupted frames');

// Move away BEFORE pinching. Crossing a different orbit for longer than
// the dwell interval must keep the original target, including index zero.
for (const locked of [0,2,5,'sun']) {
  star.reset(locked);
  for(const t of [0,160,320,480,650,810]) {
    const step=star.update(7,false,t);
    assert.equal(step.locked,locked);
    assert.equal(step.aim,null);
    assert.equal(step.selected,false);
  }
  for(const t of [900,1060,1220,1380,1450]) {
    const step=star.update(null,true,t);
    assert.equal(step.locked,locked);
    assert.equal(step.enter,t===1450);
  }
  assert.equal(star.update(3,true,1600).enter,false);
}
star.reset(3);
star.update(null,false,0,true);
star.update(null,false,180,true);
assert.equal(star.update(5,false,270).locked,3,'brief fist does not cancel');
for(const t of [400,600,800,1000])assert.equal(star.update(null,false,t,true).released,false);
assert.equal(star.update(null,false,1050,true).released,true);
assert.equal(star.locked,null);
star.update(5,false,1120);
star.update(5,false,1300);
assert.equal(star.update(5,false,1420).locked,5,'select a new destination after explicit release');
console.log('PASS: hands-free pointing after lock, hold fist to reselect, repeated lock cycle');

const pointer=new FingerPointer();
pointer.update({pointer_x:.5,pointer_y:.48,pinched:true,ratio:.42},0);
const [x]=pointer.update({pointer_x:.506,pointer_y:.48,pinched:false,ratio:.55},60);
assert.ok(x>.5 && x<.506);
assert.equal(pointer.pinching,true);
pointer.update({x:1,y:0,ratio:.7,pinched:false},130);
assert.equal(pointer.pinching,false);
pointer.reset();
assert.deepEqual(pointer.update({x:1.2,y:-.3,pinched:false,ratio:1},180),[1,0]);
console.log('PASS: fingertip smoothing, pinch threshold stability and cursor bounds');

const lines=Array.from({length:8},(_,i)=>new THREE.LineLoop(new THREE.BufferGeometry()
  .setFromPoints(orbitTrack(i,Date.UTC(2026,11,13)).map(p=>new THREE.Vector3(...p)))));
for(const [w,h] of [[1280,720],[390,844]]) {
  globalThis.innerWidth=w; globalThis.innerHeight=h;
  const camera=new THREE.PerspectiveCamera(42,w/h,.1,600);
  camera.position.fromArray(overviewPose(w,h));
  camera.lookAt(0,0,0);
  camera.setViewOffset(w,h,w<=700?0:-w*.05,w<=700?46:h*.02,w,h);
  camera.updateMatrixWorld();
  const system=Object.assign(Object.create(SolarSystem.prototype),{
    lines,engine:{camera},orbits:{visible:true},screen:[],sunRadius:2.15,
  });
  for (const [i,line] of lines.entries()) {
    const position=line.geometry.attributes.position;
    for (const j of [0,48,108,168,212,255]) {
      const v=new THREE.Vector3().fromBufferAttribute(position,j);
      v.lerp(new THREE.Vector3().fromBufferAttribute(position,(j+1)%position.count),.5).project(camera);
      const x=(v.x+1)*w/2,y=(1-v.y)*h/2;
      if(!system.pickSun(x,y))assert.equal(system.handPick(x,y,w,h),i,'hit real projected orbit '+i);
    }
  }
  system.orbits.visible=false;
  assert.equal(system.handPick(5,5,w,h),null);
  system.screen=[{visible:true,x:50,y:80,radius:12}];
  assert.equal(system.handPick(55,79,w,h),0);
}
console.log('PASS: all 8 orbit lines projected to desktop and mobile, hidden orbit and planet priority');

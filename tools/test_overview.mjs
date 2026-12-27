import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import {overviewPose,milestoneLayout} from '../space-layout.js';
import {MISSIONS} from '../space-explore-data.js';
import {orbitPosition,demoOrbitPosition} from '../space-orbits.js';

const date=Date.parse('2026-12-12T12:00:00Z');
for(const [w,h] of [[1280,720],[846,800],[390,844],[320,730],[1568,1253]]){
  const pose=overviewPose(w,h);assert.ok(pose.every(Number.isFinite));
  const camera=new THREE.PerspectiveCamera(42,w/h,.1,650);camera.position.fromArray(pose);camera.lookAt(0,0,0);
  camera.setViewOffset(w,h,w<=700?0:-w*.025,h*(w<=700?.11:.055),w,h);camera.updateMatrixWorld();
  for(let i=0;i<8;i++)for(const seconds of [0,50,120,300]){
    const p=new THREE.Vector3(...demoOrbitPosition(i,date,seconds).display).project(camera);
    assert.ok(Math.abs(p.x)<.99&&Math.abs(p.y)<.99&&Math.abs(p.z)<1,`${w}x${h}: planet ${i} must stay inside the fitted overview`);
  }
}
for(const width of [520,650,1000,1400]){
  const points=milestoneLayout(MISSIONS,width);
  assert.ok(points.every(p=>p.percent>0&&p.percent<100&&p.lane<=1),'Two non-overlapping rows fit the supported axis widths');
  for(let i=0;i<points.length;i++)for(let j=0;j<i;j++)if(points[i].lane===points[j].lane)
    assert.ok((points[i].percent-points[j].percent)*width/100>=30-1e-8,'Same-row hit targets must not overlap');
  assert.notEqual(points[7].lane,points[8].lane,'The two 2024 launches need separate hit rows');
}
console.log('PASS: overview camera fit across five viewports; chronological timeline spacing and distinct 2024 hit targets');

// Execute the actual camera-preset method to verify resize cancels old flights.
const { Universe } = await import('../space-scene.js');
const state={mode:'galaxy',sun:false,index:2};
const sink={classList:{toggle(){}},setAttribute(){}};
globalThis.document = { getElementById: () => sink };
globalThis.innerWidth=390;globalThis.innerHeight=844;
const engine=Object.assign(Object.create(Universe.prototype),{
  state, camera:new THREE.PerspectiveCamera(),controls:{enabled:false,target:new THREE.Vector3(),update(){}},
  flight:{to:new THREE.Vector3(0,30,70)},solar:{positions:Array.from({length:8},(_,i)=>orbitPosition(i,date))},
});
engine.homePreset('overview',false);assert.equal(engine.flight,null);assert.equal(engine.controls.enabled,true);
assert.ok(engine.camera.position.distanceTo(new THREE.Vector3(...overviewPose(390,844)))<1e-10);
engine.homePreset('top',false);assert.equal(state.homePreset,'top');assert.equal(engine.controls.target.length(),0);
engine.homePreset('overview',false);assert.equal(state.homePreset,'overview');
console.log('PASS: actual instant camera fit cancels stale flights, re-enables controls and synchronizes view presets');

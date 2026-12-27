import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import { PLANETS, SATELLITES } from '../space-bodies.js';

const { portraitFrame, applyFrame, travelArc } = await import('../space-cinema.js');
const { SatelliteSystem, SatelliteStudy, partialMaps } = await import('../space-satellites.js');

for (const [w,h] of [[1920,1080],[1280,720],[820,740],[844,390],[390,844],[320,640]]) {
  const camera = new THREE.PerspectiveCamera(42,w/h,.01,1000);
  for (const rings of [true,false]) {
    const frame = portraitFrame(w,h,rings);
    camera.position.set(0,0,frame.distance);
    camera.updateMatrixWorld();
    applyFrame(camera,w,h,frame);
    const p = new THREE.Vector3().project(camera);
    assert.ok(Math.abs((1+p.x)/2-frame.x) < 1e-6);
    assert.ok(Math.abs((1-p.y)/2-frame.y) < 1e-6);
    const radius = h / (2 * Math.tan(frame.fov*Math.PI/360)) *
                   frame.size / Math.sqrt(frame.distance**2 - frame.size**2);
    assert.ok(radius < w*Math.min(frame.x,1-frame.x));
    assert.ok(radius < h*Math.min(frame.y,1-frame.y));
  }
}
const end = new THREE.Vector3(0,10,65);
for (const start of [new THREE.Vector3(0,0,-18),new THREE.Vector3(-12,-7,8)]) {
  const v = new THREE.Vector3();
  assert.ok(travelArc(start,end,0,v).distanceTo(start)<1e-6);
  for (let i=1;i<=100;i++) {
    travelArc(start,end,i/100,v);
    assert.ok(v.length() >= start.length()-1e-6 && v.length() <= end.length()+1e-6);
  }
  assert.ok(v.distanceTo(end)<1e-6);
}

// Use the real mesh builder with a minimal stand-in for the label container.
globalThis.document = {createElement:()=>({}),getElementById:()=>({append(){}})};
const scene = new THREE.Scene();
const study = new SatelliteStudy(scene);
const seen = [];
for (const data of PLANETS) {
  const system = new SatelliteSystem({data,root:new THREE.Group(),tilt:new THREE.Group()},{});
  for (const record of system.records) {
    if (record.data.id==='moon') continue; // separate LRO/LOLA close-up
    seen.push(record.data.id);
    const {mesh} = record;
    mesh.position.set(8,1,-2);
    study.show(record,false);
    assert.equal(scene.children.length,1);
    assert.equal(study.node.geometry,mesh.geometry);
    assert.equal(study.node.material,mesh.material);
    assert.equal(study.node.position.length(),0);
    assert.equal(mesh.position.x,8);
    if (record.plume) {
      assert.equal(study.node.children[mesh.children.indexOf(record.plume)].visible,false);
      assert.equal(record.plume.visible,true);
    }
    study.update(false,1);
    const scale = study.node.scale.x;
    study.update(true,1);
    assert.ok(scale>0 && Math.abs(study.node.scale.x/scale-.6)<1e-6);
    const vertices=mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    let min=Infinity,max=0;
    for(let i=0;i<vertices.count;i++) {
      const r=v.fromBufferAttribute(vertices,i).length();
      min=Math.min(r,min);
      max=Math.max(r,max);
    }
    assert.ok(min>0 && Number.isFinite(max));
    assert.ok(record.data.irregular ? max/min>1.25 : max/min<1.001);
  }
}
assert.deepEqual(seen,SATELLITES.filter(s=>s.id!=='moon').map(s=>s.id));
assert.ok([...partialMaps].every(id=>seen.includes(id)));
study.clear();
assert.equal(scene.children.length,0);
console.log('PASS: portrait framing, camera arcs and 11 satellite close-ups with shared geometry');

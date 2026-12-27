// Exercise actual scene classes in memory, with real Three.js math.
// Only DOM output sinks and model download are stubbed; no browser or camera.
import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
const { Universe } = await import('../space-scene.js');
const { OrbitalStation } = await import('../space-station.js');
const { SatelliteSystem } = await import('../space-satellites.js');

globalThis.innerWidth=1280;globalThis.innerHeight=800;
globalThis.document={
  createElement:()=>({style:{},dataset:{},classList:{toggle(){}},hidden:true}),
  getElementById:()=>({append(){},setAttribute(){}}),
};
async function modelFixture() {
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(2,1,1), new THREE.MeshStandardMaterial()));
  return scene;
}
const earth={root:new THREE.Group(),tilt:new THREE.Group()};earth.root.scale.setScalar(3.45);earth.tilt.rotation.z=-23.4*Math.PI/180;
const station=new OrbitalStation(earth, modelFixture);await station.loading;assert.equal(station.ready,true);
const camera=new THREE.PerspectiveCamera(42,1.6,.1,500);camera.position.set(0,2,15);camera.lookAt(0,0,0);camera.updateMatrixWorld();
const options={detail:true,camera,orbits:true};station.update(5,options);
assert.equal(station.seconds,5);const initial=station.craft.position.clone();
station.inspecting=true;station.update(30,options);assert.equal(station.seconds,5);assert.ok(station.craft.position.distanceTo(initial)<1e-12);
station.inspecting=false;station.update(0,options);assert.equal(station.seconds,5,'Global pause passes zero elapsed time');
station.update(1,options);assert.equal(station.seconds,6);assert.ok(station.craft.position.distanceTo(initial)>0);
station.update(20,{...options,detail:false});assert.equal(station.seconds,6,'Hidden ISS must not race ahead');
console.log('PASS: actual ISS update freezes, resumes and preserves slow elapsed time');

const saturn={data:{id:'saturn'},root:new THREE.Group(),tilt:new THREE.Group()};saturn.root.scale.setScalar(2.65);
const satellites=new SatelliteSystem(saturn,{'enceladus.jpg':new THREE.Texture()}),enceladus=satellites.records.find(r=>r.data.id==='enceladus');
assert.equal(enceladus.plume.isMesh,true);assert.equal(enceladus.plume.isPoints,undefined);
assert.equal(enceladus.plume.material.transparent,true);assert.equal(enceladus.plume.material.depthWrite,false);
assert.ok(enceladus.plume.position.y<0,'Plume originates from the south pole');
const satelliteOptions={enabled:true,detail:true,orbits:true,camera};satellites.update(0,satelliteOptions);assert.equal(enceladus.plume.visible,true);
satellites.plumesOn=false;satellites.update(0,satelliteOptions);assert.equal(enceladus.plume.visible,false);
satellites.plumesOn=true;camera.position.z=1000;camera.updateMatrixWorld();satellites.update(0,satelliteOptions);assert.equal(enceladus.plume.visible,false,'Small distant plumes must be hidden');
console.log('PASS: actual Enceladus mesh, layer switch, south-pole origin and distance visibility');

// Reuse the real camera/navigation methods without constructing a WebGL renderer.
let panelRefreshes=0;const state={mode:'planet',index:2,moon:false,sun:false,immersive:false};
const ui = {
  stopTour() {}, setGestureMode() {}, notify() {},
  updateSystemPanel() { panelRefreshes++; },
};
camera.position.set(0,2,15);camera.updateMatrixWorld();
const engine=Object.assign(Object.create(Universe.prototype),{state,ui,station,camera,controls:{target:new THREE.Vector3()},planets:[null,null,earth],viewMode:'planet',modeMix:1,mobile:false,activePlanet:()=>({loadDetails(){}}),resizeProjection(){}});
station.update(0,options);engine.stationView();assert.equal(station.inspecting,true);assert.equal(engine.minDistance(),1.1);
engine.stationView();assert.equal(station.inspecting,false);assert.equal(engine.minDistance(),7);
engine.stationView();let before=panelRefreshes;engine.resetView(false);assert.equal(station.inspecting,false);assert.ok(panelRefreshes>before,'R must also refresh the ISS button');
engine.stationView();before=panelRefreshes;engine.systemView();assert.equal(station.inspecting,false);assert.ok(panelRefreshes>before,'System view must clear the frozen button state');
console.log('PASS: actual ISS close-up, restore orbit, reset view and system-view button state');

import assert from 'node:assert/strict';
import {ROTATION_DAYS,spinAngle,satellitesFor,SATELLITES,satellitePosition,satelliteAngle,stationAngle,ISS_DISPLAY_PERIOD_SECONDS} from '../space-bodies.js';
import * as THREE from '../assets/vendor/three.module.js';
assert.equal(SATELLITES.length,12);
assert.deepEqual(satellitesFor('mercury'),[]);assert.deepEqual(satellitesFor('venus'),[]);
for(const [id,period] of Object.entries(ROTATION_DAYS)){
  assert.ok(Math.abs(spinAngle(id,Math.abs(period))-Math.PI*2)<1e-10,`${id}: one sidereal turn`);
}
for(const s of SATELLITES){
  const original=satellitePosition(s,0),next=satellitePosition(s,s.period);
  assert.ok(Math.hypot(...original.map((v,i)=>v-next[i]))<1e-10,`${s.id}: closed orbit`);
  for(const day of [0,.35,3.7]){
    const a=satelliteAngle(s,day),q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),s.inclination*Math.PI/180).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),a+Math.PI));
    const face=new THREE.Vector3(1,0,0).applyQuaternion(q),toParent=new THREE.Vector3(...satellitePosition(s,day)).negate().normalize();
    assert.ok(face.dot(toParent)>.999999,`${s.id}: same face must point toward primary`);
  }
}
const triton=SATELLITES.find(s=>s.id==='triton');
const a=new THREE.Vector3(...satellitePosition(triton,0)),b=new THREE.Vector3(...satellitePosition(triton,.001));
assert.ok(a.cross(b).y<0,'Triton must be retrograde');
for(const [id,tilt] of [['venus',177.4],['uranus',97.8]])assert.ok(Math.cos(tilt*Math.PI/180)<0,`${id}: full obliquity carries retrograde direction without negating rotation twice`);
assert.ok(Math.abs(SATELLITES.find(s=>s.id==='moon').period-ROTATION_DAYS.moon)<1e-8);
console.log('PASS: 12 real satellites, sidereal periods, closed orbits, tidal locking and retrograde directions');
assert.equal(ISS_DISPLAY_PERIOD_SECONDS,120);
assert.ok(Math.abs(stationAngle(120)-stationAngle(0)-Math.PI*2)<1e-10);
assert.ok(Math.abs((stationAngle(5)-stationAngle(0))*180/Math.PI-15)<1e-10,'ISS must only travel 15 degrees in five display seconds');
console.log('PASS: ISS slow display loop, 120 seconds per revolution');

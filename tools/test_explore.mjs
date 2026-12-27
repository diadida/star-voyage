import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import {SUN,MOON} from '../space-bodies.js';
import {MISSIONS,searchCatalog,diameterKm,diameterRatio} from '../space-explore-data.js';
import {parseOrbitDate,orbitPosition} from '../space-orbits.js';

assert.equal(diameterKm(SUN),1400000,'Approximate-value prefix must not break the solar comparison');
assert.equal(diameterKm(MOON),3474.8);
assert.equal(diameterRatio({diameter:'142,984'},{diameter:'12,756'}),142984/12756);
for(const date of ['1800-01-01','2000-02-29','2024-05-03','2050-01-01'])assert.ok(Number.isFinite(parseOrbitDate(date)),date);
for(const date of ['1799-12-31','2050-01-02','2023-02-29','2000-02-30','2024-13-01','',null,'2024-5-3'])assert.ok(Number.isNaN(parseOrbitDate(date)),String(date));
assert.equal(MISSIONS.length,9);assert.equal(new Set(MISSIONS.map(m=>m.id)).size,9);
assert.deepEqual(MISSIONS.map(m=>m.date),MISSIONS.map(m=>m.date).toSorted());
assert.ok(MISSIONS.every(m=>Number.isFinite(parseOrbitDate(m.date))&&new URL(m.source).protocol==='https:'));
const catalog=[{id:'earth',name:'地球',en:'EARTH',category:'body',aliases:'diqiu 蓝色星球'},
  ...MISSIONS.map(m=>({...m,category:'mission',description:m.summary,aliases:m.agency+' '+m.date}))];
assert.equal(searchCatalog(catalog,'ＥＡＲＴＨ')[0].id,'earth');
assert.equal(searchCatalog(catalog,'CASSINI HUYGENS')[0].id,'cassini');
assert.equal(searchCatalog(catalog,'嫦娥')[0].id,'change6');
assert.equal(searchCatalog(catalog,'NASA 2024','mission')[0].id,'clipper');
assert.equal(searchCatalog(catalog,'NASA','body').length,0);
assert.equal(searchCatalog(catalog,'不存在的天体').length,0);
console.log('PASS: physical diameter ratios, nine sourced milestones, bilingual search and strict epoch-date boundaries');

const { SolarSystem } = await import('../space-effects.js');
// Test the real date mutation without constructing a renderer.
const solar=Object.create(SolarSystem.prototype);solar.lines=Array.from({length:8},()=>new THREE.LineLoop(new THREE.BufferGeometry()));
let disposed=0;solar.lines.forEach(line=>line.geometry.addEventListener('dispose',()=>disposed++));
const time=parseOrbitDate('1969-07-16');assert.equal(solar.setDate(time),true);
assert.equal(disposed,8,'Old GPU geometry must be disposed when switching epoch');
assert.equal(solar.animate,false);assert.equal(solar.orbitSeconds,0);assert.equal(solar.epoch,time);
assert.deepEqual(solar.positions[2],orbitPosition(2,time));
const before=Array.from(solar.lines[2].geometry.attributes.position.array);
solar.setDate(parseOrbitDate('2000-01-01'));
assert.notDeepEqual(Array.from(solar.lines[2].geometry.attributes.position.array),before,'Orbit lines must be rebuilt for the new date');
assert.equal(solar.setDate(NaN),false);assert.equal(solar.epoch,parseOrbitDate('2000-01-01'));
console.log('PASS: real epoch mutation recalculates positions, rebuilds orbital tracks, disposes geometry and stops the compressed demo');

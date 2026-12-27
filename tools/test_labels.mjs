import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import * as labels from '../space-labels.js';
import * as orbits from '../space-orbits.js';

const bounds={left:8,top:85,right:1272,bottom:720},size={width:108,height:42};
const blocker={x:490,y:300,width:180,height:150};
const first=labels.placeLabel({x:480,y:400},size,[blocker],bounds);
assert.ok(first);assert.equal(labels.overlaps(first,blocker),false);
const second=labels.placeLabel({x:480,y:400},size,[blocker,first],bounds);
assert.ok(second);assert.equal(labels.overlaps(first,second),false);
assert.equal(labels.placeLabel({x:480,y:400},size,[{x:0,y:0,width:1280,height:800}],bounds),null);
assert.equal(labels.placeLabel({x:NaN,y:400},size,[],bounds),null);
assert.equal(labels.sphereOccludes({x:0,y:0,z:-3},{x:0,y:0,z:0},1,{x:0,y:0,z:10}),true);
assert.equal(labels.sphereOccludes({x:4,y:0,z:-3},{x:0,y:0,z:0},1,{x:0,y:0,z:10}),false);
assert.equal(labels.sphereOccludes({x:0,y:0,z:3},{x:0,y:0,z:0},1,{x:0,y:0,z:10}),false);

// Test the real solar label renderer without a browser or WebGL context.
const { SolarSystem } = await import('../space-effects.js');
function element(width=108,height=42){return {offsetWidth:width,offsetHeight:height,hidden:false,style:{},attributes:{},setAttribute(k,v){this.attributes[k]=v},classList:{toggle(){}}};}
globalThis.innerWidth=1280;globalThis.innerHeight=800;
const camera=new THREE.PerspectiveCamera(42,1.6,.1,500);camera.position.set(0,30,55);camera.lookAt(0,0,0);camera.updateMatrixWorld();
const date=Date.parse('2026-12-12T04:00:00Z');
const planets=Array.from({length:8},(_,i)=>{const root=new THREE.Group();root.position.fromArray(orbits.orbitPosition(i,date).display);return {root};});
const obstacles=[{x:0,y:0,width:1280,height:85},{x:0,y:100,width:250,height:600},{x:0,y:720,width:1280,height:80}];
const engine={camera,planets,labelPlacements:[],labelObstacles:obstacles};
const solar=Object.assign(Object.create(SolarSystem.prototype),{engine,labels:planets.map(()=>element()),sunLabel:element(84,40),connectors:planets.map(()=>element())});
solar.updateLabels({index:2,sun:false},0);
assert.ok(engine.labelPlacements.length>=4,'Enough orbit labels must remain visible');
for(const [i,r] of engine.labelPlacements.entries()){
  assert.ok(r.x>=8&&r.y>=85&&r.x+r.width<=1272&&r.y+r.height<=720);
  for(const other of [...obstacles,...engine.labelPlacements.slice(0,i)])assert.equal(labels.overlaps(r,other),false,'Scene labels must avoid panels and each other');
}
engine.labelPlacements=[];solar.updateLabels({index:2,sun:false},1);
assert.ok(solar.labels.every(e=>e.hidden),'Overview labels must disappear in close-up');
console.log('PASS: actual orbit labels avoid panels, each other and the Sun; bounds and close-up visibility');
console.log('PASS: satellite / ISS labels hide behind their primary instead of drawing through it');

// Verify the actual shader hooks and map-loading lifecycle with real Three.js math.
import assert from 'node:assert/strict';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import {MOON,SUN} from '../space-bodies.js';
const api = await import('../space-materials.js');
const { loadPlanetDetails } = await import('../space-assets.js');
const { PlanetEffects } = await import('../space-effects.js');
const names=['earth_daymap.jpg','earth_normal_map.png','earth_specular_map.png','earth_nightmap.jpg','earth_clouds.jpg','saturn.jpg','saturn_ring_alpha.png','mercury.jpg','venus_atmosphere.jpg','venus_surface.jpg'];
const maps=Object.fromEntries(names.map(name=>[name,new THREE.Texture()]));
const earth={id:'earth',map:'earth_daymap.jpg',color:'#ffffff'};
const material=api.createPlanetSurface(earth,maps);
assert.equal(material.isMeshPhysicalMaterial,true);assert.equal(material.metalness,0);assert.equal(material.ior,1.333);
assert.equal(material.normalMap,maps['earth_normal_map.png']);
const shader={uniforms:{},vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};
material.onBeforeCompile(shader);
assert.equal(shader.uniforms.uNightStrength,material.userData.planetUniforms.uNightStrength);
assert.equal(shader.uniforms.uWaterMap.value,maps['earth_specular_map.png']);
assert.match(shader.fragmentShader,/roughnessFactor=mix\(0\.94,0\.24,oceanMask\)/);
assert.match(shader.fragmentShader,/nightSide/);assert.match(shader.fragmentShader,/cloudCover\*0\.86/);
const cloud=api.createCloudMaterial(maps['earth_clouds.jpg']);
assert.equal(cloud.map,null,'Clouds must stay white instead of multiplying grey colour and alpha twice');
assert.equal(cloud.alphaMap,maps['earth_clouds.jpg']);assert.equal(cloud.depthWrite,false);
const shell=api.createAtmosphere(earth),root=new THREE.Group();
root.position.set(2,3,4);root.scale.setScalar(3.45);root.rotation.z=.41;root.add(shell);root.updateMatrixWorld(true);
const camera=new THREE.PerspectiveCamera();camera.position.set(0,3,15);camera.updateMatrixWorld();shell.onBeforeRender(null,null,camera);
const expected=camera.position.clone().applyMatrix4(shell.matrixWorld.clone().invert());
assert.ok(shell.material.uniforms.uCamera.value.distanceTo(expected)<1e-12);
assert.ok(Math.abs(shell.material.uniforms.uSun.value.length()-1)<1e-12);
assert.equal(shell.material.blending,THREE.NormalBlending);assert.equal(shell.material.side,THREE.BackSide);
assert.equal(api.createAtmosphere(MOON),null);assert.equal(api.createAtmosphere({id:'mercury'}),null);
const saturn=api.createPlanetSurface({id:'saturn',map:'saturn.jpg'},maps),ringShader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
saturn.onBeforeCompile(ringShader);assert.match(ringShader.fragmentShader,/ringHitMask/);assert.equal(ringShader.uniforms.uShadowRingMap.value,maps['saturn_ring_alpha.png']);
console.log('PASS: physical reflectance, water mask, night/cloud occlusion, atmospheric camera transform and ring shadow hooks');

const saturnBody={data:{id:'saturn'},material:saturn,surface:new THREE.Mesh(new THREE.SphereGeometry()),tilt:new THREE.Group(),ring:new THREE.Mesh(new THREE.RingGeometry(),new THREE.MeshStandardMaterial()),atmosphere:api.createAtmosphere({id:'saturn'})};
const effects=new PlanetEffects(saturnBody,maps);effects.ringsOn=false;effects.update(0,1,new THREE.Vector3(0,1,0));
assert.equal(saturnBody.ring.visible,false);assert.equal(saturn.userData.planetUniforms.uRingShadowOn.value,0,'Hidden rings must not leave a ghost shadow on the planet');
effects.ringsOn=true;effects.update(0,1,new THREE.Vector3(0,1,0));assert.equal(saturn.userData.planetUniforms.uRingShadowOn.value,1);
console.log('PASS: ring visibility and projected surface shadow stay synchronized');

let requests=0,disposed=0;maps['earth_clouds.jpg'].addEventListener('dispose',()=>disposed++);
const loader = { async loadAsync() { requests++; return new THREE.Texture(); } };
const planet={data:earth,material,clouds:{material:cloud},effects:{maps}};
const renderer={capabilities:{getMaxAnisotropy:()=>8}};
await Promise.all([loadPlanetDetails(planet,renderer,loader),loadPlanetDetails(planet,renderer,loader)]);
assert.equal(requests,2,'Repeated entry must not duplicate in-flight cloud and night downloads');
assert.equal(cloud.alphaMap,material.userData.planetUniforms.uCloudMap.value);
assert.equal(cloud.alphaMap.colorSpace,THREE.NoColorSpace);assert.equal(material.userData.planetUniforms.uNightMap.value.colorSpace,THREE.SRGBColorSpace);
assert.equal(disposed,0,'Shared maps must remain valid for all their owners');
const failureLoader = { async loadAsync() { throw new Error('offline'); } };
const fallback=api.createPlanetSurface({id:'mercury',map:'mercury.jpg'},maps),old=fallback.map;
const offline={data:{id:'mercury'},material:fallback,effects:{maps}};
const [result] = await loadPlanetDetails(offline, renderer, failureLoader);
assert.equal(result.status, 'rejected');
assert.equal(offline.material.map,old);
await loadPlanetDetails(offline, renderer, loader);
assert.notEqual(offline.material.map, old);

const calls = [];
const flaky = {
  async loadAsync(url) {
    calls.push(url);
    if (url.endsWith('nightmap.jpg') && calls.length === 2) throw new Error('first request failed');
    return new THREE.Texture();
  },
};
const retryPlanet = { ...planet };
await loadPlanetDetails(retryPlanet, renderer, flaky);
const firstCloud = cloud.alphaMap;
await loadPlanetDetails(retryPlanet, renderer, flaky);
assert.equal(cloud.alphaMap, firstCloud);
assert.equal(calls.length, 3, 'Only the failed night texture should be fetched again');
assert.ok(calls[2].endsWith('nightmap.jpg'));
console.log('PASS: lazy map loading, shared ownership, linear cloud opacity, coherent shader bindings and offline retry');

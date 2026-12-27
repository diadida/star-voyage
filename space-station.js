import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {stationAngle} from './space-bodies.js';
import {placeLabel,labelSize,sphereOccludes} from './space-labels.js';

async function loadStationModel() {
  const draco = new DRACOLoader();
  draco.setDecoderPath('./assets/vendor/addons/libs/draco/gltf/');
  try {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    return (await loader.loadAsync('./assets/nasa/iss.glb')).scene;
  } finally {
    draco.dispose();
  }
}

// ISS geometry is from NASA. Size, altitude and initial phase are illustrative;
// Orbital inclination is retained; the display uses a slow 120 second loop.
export class OrbitalStation{
  constructor(earth, loadModel = loadStationModel){
    this.earth=earth;this.enabled=true;this.seconds=0;this.inspecting=false;this.ready=false;
    this.frame=new THREE.Group();this.frame.quaternion.copy(earth.tilt.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),51.64*Math.PI/180));earth.root.add(this.frame);
    this.craft=new THREE.Group();this.frame.add(this.craft);
    const points=Array.from({length:180},(_,i)=>{const a=i/180*Math.PI*2;return new THREE.Vector3(Math.cos(a)*1.32,0,Math.sin(a)*1.32);});
    this.orbit=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#d8c795',transparent:true,opacity:.16,depthWrite:false}));this.frame.add(this.orbit);
    this.label=document.createElement('span');this.label.className='satellite-label station-label';this.label.textContent='ISS · 国际空间站';this.label.hidden=true;document.getElementById('satelliteLabels').append(this.label);
    this.loading = this.load(loadModel);
  }
  async load(loadModel){
    try{
      const model = await loadModel();
      const box=new THREE.Box3().setFromObject(model),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
      model.position.sub(center);const pivot=new THREE.Group();pivot.add(model);pivot.scale.setScalar(.26/Math.max(size.x,size.y,size.z));this.craft.add(pivot);
      model.traverse(n=>{if(n.isMesh){n.frustumCulled=false;for(const material of (Array.isArray(n.material)?n.material:[n.material])){material.side=THREE.DoubleSide;}}});
      this.ready=true;this.label.dataset.loaded='true';
    }catch(error){this.label.dataset.loaded='false';console.warn('NASA ISS model unavailable',error);}
  }
  update(dt,{detail,camera,orbits,labelObstacles=[],labelPlacements=[]}){
    this.frame.visible=detail&&this.enabled&&this.ready;this.label.hidden=!this.frame.visible;if(!this.frame.visible)return;
    if(!this.inspecting)this.seconds+=dt;
    const a=stationAngle(this.seconds);this.craft.position.set(Math.cos(a)*1.32,0,Math.sin(a)*1.32);this.craft.rotation.y=-a;
    this.label.textContent=this.inspecting?'ISS · 已定格':'ISS · 国际空间站（慢速）';
    this.orbit.visible=orbits;
    const p=this.craft.getWorldPosition(new THREE.Vector3()).project(camera),earth=this.earth.root.getWorldPosition(new THREE.Vector3()),craft=this.craft.getWorldPosition(new THREE.Vector3());
    const hiddenBehind=sphereOccludes(craft,earth,this.earth.root.getWorldScale(new THREE.Vector3()).x,camera.position);
    const x=(p.x*.5+.5)*innerWidth,y=(-p.y*.5+.5)*innerHeight;
    const box=!hiddenBehind&&p.z>-1&&p.z<1?placeLabel({x,y},labelSize(this.label,{width:178,height:27}),[...labelObstacles,...labelPlacements],{left:8,top:85,right:innerWidth-8,bottom:innerHeight-80}):null;
    this.label.hidden=!box;
    if(box){this.label.style.transform=`translate(${Math.round(box.x)}px,${Math.round(box.y)}px)`;labelPlacements.push(box);}
  }
}

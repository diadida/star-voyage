import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { starField, celestialSphere } from './space-stellar.js';
import { applyFrame, travelArc } from './space-cinema.js';
import { SolarSystem, PlanetEffects } from "./space-effects.js";
import { PLANETS, MOON, SUN, currentBody, satelliteAngle } from './space-bodies.js';
import { SatelliteSystem, SatelliteStudy } from './space-satellites.js';
import { OrbitalStation } from './space-station.js';
import { uiLabelObstacles } from './space-labels.js';
import { overviewPose, closeupDistance } from './space-layout.js';
import { Planet, MeteorShower, WarpTunnel, glowTexture, seededRandom } from './space-objects.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;

// Keep planets, moons and solar rotation synchronized on slower displays.
// Clamp long stalls and avoid simulating time spent in a background tab.
export function frameDeltas(last, now, { paused, speed }) {
  const elapsed = Math.max(0, Math.min((now - (last ?? now)) / 1000, 0.25));
  return {
    elapsed,
    simulation: paused ? 0 : elapsed * speed,
    visual: Math.min(elapsed, 0.045),
  };
}

export class Universe {
  constructor(maps, state, ui) {
    this.state = state;
    this.ui = ui;
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    this.maps = maps;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#03060d");
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(this.displayRatio());
    this.frameBudget = [];
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.setAttribute(
      "aria-label",
      "三维星球画面，可拖动旋转，滚轮缩放",
    );
    this.renderer.domElement.tabIndex = 0;
    $("universe").append(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 650);
    this.camera.position.set(0, 39, 65);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.enabled = true;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 250;
    this.controls.minPolarAngle = 0.04;
    this.controls.maxPolarAngle = Math.PI - 0.15;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.target.set(0, 0, 0);
    this.camera.lookAt(this.controls.target);
    this.controls.addEventListener("start", () => {
      this.state.manualUntil = performance.now() + 450;
      this.ui.stopTour();
    });
    this.controls.addEventListener("change", () => {
      this.syncZoom();
    });
    this.ambient = new THREE.AmbientLight("#dce5ef", 0.04);
    this.scene.add(this.ambient);
    const key = new THREE.DirectionalLight("#fffaf4", 3.4);
    key.position.set(-12, 7, 8);
    this.key = key;
    this.lightingIndex = 0;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight("#839dc3", 0.02);
    rim.position.set(8, -2, -10);
    this.scene.add(rim);
    this.rim=rim;
    this.glow = glowTexture();
    this.angle = (-this.state.index / 8) * TAU;
    this.targetAngle = this.angle;
    this.modeMix = 0;
    this.galaxyYaw = 0;
    this.galaxyPitch = 0.59;
    this.last = null;
    this.time = 0;
    this.gravityTarget = 0;
    this.viewMode = "galaxy";
    this.warp = new WarpTunnel(this.camera);
    this.scene.add(this.camera);
    this.meteors = new MeteorShower(this.scene, this.reducedMotion.matches);
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.planets = PLANETS.map((data) => {
      const planet = new Planet(data, maps, aniso);
      this.scene.add(planet.root);
      planet.effects = new PlanetEffects(planet, maps);
      planet.satellites = new SatelliteSystem(planet,maps);
      return planet;
    });
    this.moonDetail=new Planet(MOON,maps,aniso);
    this.moonDetail.material.normalMap=maps['moon_normal.png'];
    this.moonDetail.material.normalScale=new THREE.Vector2(1.2,1.2);
    this.moonDetail.material.displacementMap=maps['moon_height.png'];
    this.moonDetail.material.displacementScale=maps.moonRelief?(maps.moonRelief.maxKm-maps.moonRelief.minKm)/1737.4:0;
    this.moonDetail.material.displacementBias=maps.moonRelief?maps.moonRelief.minKm/1737.4:0;
    this.moonDetail.surface.geometry.dispose();this.moonDetail.surface.geometry=new THREE.SphereGeometry(1,192,128);
    this.moonDetail.effects=new PlanetEffects(this.moonDetail,maps);this.moonDetail.root.visible=false;this.scene.add(this.moonDetail.root);
    this.addStars();
    this.addGalaxy();
    this.solar = new SolarSystem(this, this.ui.selectPlanet, this.ui.enterPlanet, this.ui.selectSun);
    this.sunDetail=new Planet(SUN,maps,aniso);this.sunDetail.material.dispose();this.sunDetail.material=this.solar.sunMaterial.clone();this.sunDetail.surface.material=this.sunDetail.material;
    this.sunDetail.corona=new THREE.Mesh(new THREE.PlaneGeometry(11.5,11.5),this.solar.corona.material.clone());this.sunDetail.corona.material.uniforms.uRadius.value=1/11.5;
    this.sunDetail.root.add(this.sunDetail.corona);this.sunDetail.effects={auroras:[]};this.sunDetail.root.visible=false;this.scene.add(this.sunDetail.root);
    this.study=new SatelliteStudy(this.scene);
    this.station=new OrbitalStation(this.planets[2]);
    this.homeOrbits = this.solar.orbits;
    this.sun = this.solar.sun;
    this.addDetailOrbit();
    this.pointerEvents();
    this.resize();
    addEventListener("resize", () => this.resize());
    this.renderer.domElement.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.lost = true;
      this.ui.notify("3D 显示暂时中断，正在等待恢复…", 10000);
    });
    this.renderer.domElement.addEventListener("webglcontextrestored", () =>
      location.reload(),
    );
    document.addEventListener("visibilitychange", () => { this.last = null; });
    this.renderer.setAnimationLoop((now) => this.render(now));
  }
  addStars() {
    this.stars = starField();
    this.scene.add(this.stars);
    const map = this.maps['../sky/milky_way_eso.jpg'] || this.maps['stars_milky_way.jpg'];
    if (map) {
      this.sky = celestialSphere(map);
      this.scene.add(this.sky);
    }
  }
  updateSky(mode) {
    const ratio = this.renderer.getPixelRatio();
    this.stars.position.copy(this.camera.position);
    this.stars.material.uniforms.uDensity.value = ratio * (mode === 'portrait' ? 1.12 : .88);
    if (this.sky) {
      this.sky.position.copy(this.camera.position);
      this.sky.material.uniforms.uLight.value = mode === 'portrait' ? .19 : mix(.115,.072,this.modeMix);
    }
  }
  displayRatio() {
    return Math.min(devicePixelRatio, 1.75, Math.max(.85, Math.sqrt(3400000 / (innerWidth*innerHeight))));
  }
  // Only drop resolution after sustained slow frames. Ignore loading, camera
  // cuts and background tabs. PNG capture always uses the requested size.
  adjustResolution(dt) {
    if (!dt || this.flight || document.hidden) return;
    const samples = this.frameBudget;
    samples.push(dt);
    if (samples.length < 60) return;
    const median = samples.sort((a,b)=>a-b)[30];
    samples.length = 0;
    const current = this.renderer.getPixelRatio();
    const next = median > .046 ? Math.max(.78,current*.84) :
      median < .019 ? Math.min(current*1.12,this.displayRatio()) : current;
    if (Math.abs(next-current) > .04) {
      this.renderer.setPixelRatio(next);
      this.galaxyMaterial.uniforms.uRatio.value = next;
    }
  }
  addGalaxy() {
    const random = seededRandom(42),
      positions = [],
      colors = [],
      sizes = [],
      scattered = [],
      seeds = [];
    const warm = new THREE.Color("#ffe7ba"),
      cool = new THREE.Color("#73acd7"),
      violet = new THREE.Color("#a4a4cc");
    for (let i = 0; i < 24500; i++) {
      const r = Math.pow(random(), 1.12) * 19 + 0.12,
        arm = i % 4,
        angle = (arm / 4) * TAU + r * 0.45;
      const spread =
        Math.pow(random(), 2) * (random() < 0.5 ? -1 : 1) * (1.7 + r * 0.08);
      const x = Math.cos(angle) * r + Math.cos(angle + Math.PI / 2) * spread;
      const z = Math.sin(angle) * r + Math.sin(angle + Math.PI / 2) * spread;
      positions.push(x, (random() - 0.5) * (0.24 + r * 0.033), z);
      const c = warm
        .clone()
        .lerp(i % 3 ? cool : violet, clamp(r / 14))
        .multiplyScalar(0.35 + random() * 0.75);
      colors.push(c.r, c.g, c.b);
      sizes.push(0.9 + random() * 2.2 + (r < 2 ? 1 : 0));
      seeds.push(random() * TAU);
      const theta = random() * TAU,
        cs = random() * 2 - 1,
        rs = 9 + random() * 24,
        ss = Math.sqrt(1 - cs * cs);
      scattered.push(
        rs * ss * Math.cos(theta),
        rs * cs * 0.6,
        rs * ss * Math.sin(theta),
      );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    geometry.setAttribute(
      "aScatter",
      new THREE.Float32BufferAttribute(scattered, 3),
    );
    geometry.setAttribute("aSeed", new THREE.Float32BufferAttribute(seeds, 1));
    this.galaxyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScatter: { value: 0 },
        uOpacity: { value: 1 },
        uRatio: { value: this.renderer.getPixelRatio() },
        uAttractor: { value: new THREE.Vector3() },
        uGravity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      vertexShader:
        "attribute float aSize; attribute float aSeed; attribute vec3 aScatter; uniform float uTime; uniform float uScatter; uniform float uRatio; uniform vec3 uAttractor; uniform float uGravity; varying vec3 vColor; varying float vPulse; void main(){ vec3 p=mix(position,aScatter,uScatter); vec3 q=uAttractor-p; float influence=exp(-dot(q,q)/50.0)*uGravity; p+=q*influence*0.22+vec3(-q.z,0.0,q.x)*influence*0.2; p.y+=sin(aSeed+uTime*0.3)*0.035; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*uRatio*34.0/max(8.0,-mv.z),0.7,5.8); vColor=color*(1.0+influence*0.7); vPulse=0.78+0.22*sin(aSeed+uTime*0.5); }",
      fragmentShader:
        "uniform float uOpacity; varying vec3 vColor; varying float vPulse; void main(){float d=length(gl_PointCoord-.5)*2.0;if(d>1.0)discard;float a=pow(1.0-d,2.2)*uOpacity*vPulse;gl_FragColor=vec4(vColor*2.15,a);}",
    });
    this.galaxy = new THREE.Group();
    this.galaxy.position.set(12, 20, -180);
    this.galaxy.scale.setScalar(4.3);
    this.galaxy.rotation.set(this.galaxyPitch, 0, -0.25);
    this.disk = new THREE.Group();
    this.disk.rotation.x = Math.PI / 2;
    this.disk.scale.z = 0.58;
    this.galaxy.add(this.disk);
    this.galaxyPoints = new THREE.Points(geometry, this.galaxyMaterial);
    this.galaxyPoints.frustumCulled = false;
    this.disk.add(this.galaxyPoints);
    this.core = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glow,
        color: "#ffe1a5",
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.core.scale.set(9, 9, 1);
    this.galaxy.add(this.core);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glow,
        color: "#6d93bd",
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.scale.set(33, 19, 1);
    this.galaxy.add(halo);
    this.galaxyHalo = halo;
    this.scene.add(this.galaxy);
    this.nebula = [];
    for (let i = 0; i < 76; i++) {
      const r = 3 + random() * 15,
        a = ((i % 4) / 4) * TAU + r * 0.45;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glow,
          color: i % 3 ? "#5b8bc4" : "#a394b6",
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      sprite.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      sprite.scale.setScalar(4 + random() * 3);
      this.disk.add(sprite);
      this.nebula.push(sprite);
    }
  }
  addDetailOrbit() {
    const pts=Array.from({length:240},(_,i)=>{const a=i/240*TAU;return new THREE.Vector3(Math.sin(a)*5.6,-.9,Math.cos(a)*5.6);});
    this.detailOrbit=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:'#8797ac',transparent:true,opacity:.065}));
    this.scene.add(this.detailOrbit);
  }
  homePose(){
    return new THREE.Vector3(...overviewPose(innerWidth,innerHeight));
  }
  homePreset(preset='overview',animate=true){
    if(this.state.mode!=='galaxy')return;
    this.state.homePreset=preset;
    $('galaxyTab').classList.toggle('active',preset!=='top');$('orbitTab').classList.toggle('active',preset==='top');
    for(const [id,name] of [['overviewPreset','overview'],['topPreset','top'],['innerPreset','inner'],['focusSelected','focus']]){
      $(id).classList.toggle('active',name===preset);$(id).setAttribute('aria-pressed',String(name===preset));
    }
    let position=this.homePose(),target=new THREE.Vector3();
    if(preset==='top')position.set(0,position.length(),.2);
    if(preset==='inner')position.set(0,14,24);
    if(preset==='focus'){
      if(!this.state.sun)target.fromArray(this.solar.positions[this.state.index].display);
      position.copy(target).add(new THREE.Vector3(8,6,11));
    }
    if(!animate){this.flight=null;this.controls.enabled=true;this.camera.position.copy(position);this.controls.target.copy(target);this.controls.update();$('universe').setAttribute('aria-busy','false');return;}
    this.resizeProjection();
    this.flight={start:performance.now(),duration:800,warp:false,mixFrom:this.modeMix,position:this.camera.position.clone(),target:this.controls.target.clone(),targetTo:target,to:position};
    this.controls.enabled=false;
    $('universe').setAttribute('aria-busy','true');
  }
  draw(){this.renderer.render(this.scene,this.camera);}
  toggleLighting(){
    this.lightingIndex=(this.lightingIndex+1)%3;
    this.key.position.fromArray([[-12,7,8],[7,3,-12],[0,8,12]][this.lightingIndex]);
    $('lightButton').textContent=['自然侧光','背光轮廓','柔和全光'][this.lightingIndex];
  }
  resize() {
    const w=innerWidth,h=innerHeight;
    this.mobile=w<=700;this.camera.aspect=w/h;
    this.resizeProjection();
    this.renderer.setSize(w,h);
    this.frameBudget.length = 0;
    this.renderer.setPixelRatio(this.displayRatio());
    this.galaxyMaterial.uniforms.uRatio.value = this.renderer.getPixelRatio();
    if(this.portrait){this.portrait.fit();this.lastAspect=w/h;return;}
    if(this.state.mode==='planet' && !this.station.inspecting && this.lastAspect && Math.abs(this.lastAspect-w/h)>.35) {
      this.homeSnapshot={position:this.homePose(),target:new THREE.Vector3()};
      const d=closeupDistance(w,h,this.state.satellite?.id||currentBody(this.state).id);
      if(this.flight)this.flight.to.setLength(d);
      else this.camera.position.sub(this.controls.target).setLength(d).add(this.controls.target);
    }
    if(this.state.mode==='galaxy'&&!this.state.immersive&&(!this.homeFitted||Math.abs((this.lastAspect||w/h)-w/h)>.45)){this.homePreset('overview',false);this.homeFitted=true;}this.lastAspect=w/h;
  }
  select(index) {
    if(this.state.mode==='planet')this.resetView(false,this.state.touring);
    else if (!this.portrait && this.state.homePreset==='focus') this.homePreset('focus');
  }
  setMode(mode,forceWarp=false){
    const wasInspectingStation=this.station.inspecting;
    this.station.inspecting=false;
    if(!this.state.moon&&this.lunarLight){this.key.position.copy(this.lunarLight.position);this.lightingIndex=this.lunarLight.index;$('lightButton').textContent=this.lunarLight.label;this.lunarLight=null;}
    $('universe').setAttribute('aria-busy','true');
    const old=this.viewMode,warp=forceWarp||mode!==old;
    if(old==='galaxy'&&mode==='planet')this.homeSnapshot={position:this.camera.position.clone(),target:this.controls.target.clone()};
    this.viewMode=mode;
    const targetTo=mode==='galaxy'&&this.homeSnapshot?this.homeSnapshot.target.clone():new THREE.Vector3();
    const to=mode==='planet'?new THREE.Vector3(0,.145,1).setLength(closeupDistance(innerWidth,innerHeight,this.state.satellite?.id||currentBody(this.state).id)):(this.homeSnapshot?.position.clone()||this.homePose());
    const subject=mode==='planet'?this.entryStart:null;this.entryStart=null;this.subjectTransition=subject?{...subject,progress:0}:null;
    this.flight={start:performance.now(),duration:subject?1600:warp?1100:700,warp:warp&&!subject,mixFrom:this.modeMix,position:this.camera.position.clone(),target:this.controls.target.clone(),targetTo,to,subject};
    this.controls.enabled=false;this.controls.enablePan=mode==='galaxy';this.state.transitionUntil=performance.now()+this.flight.duration+80;
    if(mode==='planet')this.activePlanet().loadDetails(this.renderer);
    this.resizeProjection();
    if(wasInspectingStation)this.ui.updateSystemPanel();
  }
  resizeProjection(opening = null, t = 1){
    const w=innerWidth, h=innerHeight, overview=this.state.mode==='galaxy';
    const lens=this.mobile && this.state.handPreview && !this.state.immersive;
    const x=lens&&!overview ? .46 : this.mobile||this.state.immersive ? .5 : overview ? .55 : .536;
    const lensOffset=h<700 ? 60 : 77;
    const mobileY=overview ? .5-(lens?46:57)/h : .5-(lens?lensOffset:95)/h;
    const y=this.state.immersive ? .5 : this.mobile ? mobileY : .48;
    const fov=lens&&!overview ? 48 : 42;
    const from=opening?.frame || {x,y,fov};
    applyFrame(this.camera,w,h,{x:mix(from.x,x,t), y:mix(from.y,y,t), fov:mix(from.fov,fov,t)});
  }
  resetView(announce=true,warp=false){
    if(this.state.mode==='galaxy'){this.homePreset('overview');return;}
    this.setMode('planet',warp);this.ui.setGestureMode('rotate');
    if(announce)this.ui.notify('已恢复初始观察视角');
  }
  activePlanet(){return this.state.sun?this.sunDetail:this.state.moon?this.moonDetail:this.planets[this.state.index];}
  prepareMoonEntry(){
    const system=this.planets[2].satellites,record=system.records.find(r=>r.data.id==='moon');
    this.entryStart={id:'moon',position:record.mesh.getWorldPosition(new THREE.Vector3()),scale:record.mesh.getWorldScale(new THREE.Vector3()).x*record.mesh.geometry.parameters.radius};
    this.moonDetail.rotationDays=0;this.moonDetail.phaseOffset=satelliteAngle(record.data,system.days)+Math.PI;
    this.moonDetail.tilt.quaternion.copy(record.frame.getWorldQuaternion(new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),record.data.inclination*Math.PI/180));
  }
  minDistance(){return this.state.mode==='galaxy'?6:this.station.inspecting?1.1:(currentBody(this.state).id==='saturn'?9:7);}
  maxDistance(){return this.state.mode==='galaxy'?(this.mobile?270:160):(this.state.moon?28:42);}
  inspectSatellite(data) {
    const satelliteSystem=this.planets[this.state.index].satellites;
    const record=satelliteSystem.records.find(r=>r.data.id===data.id);
    if (!record || data.id==='moon') return;
    this.state.satellite=data;
    this.study.show(record,satelliteSystem.plumesOn);
    this.setMode('planet');
    this.flight.study=true;
  }
  systemView(){
    this.station.inspecting=false;
    if(this.state.moon){this.ui.selectPlanet(2);this.systemView();return;}
    this.flight={start:performance.now(),duration:850,warp:false,mixFrom:this.modeMix,position:this.camera.position.clone(),target:this.controls.target.clone(),targetTo:new THREE.Vector3(),to:new THREE.Vector3(0,this.mobile?16:10,this.mobile?36:31)};
    this.controls.enabled=false;$('universe').setAttribute('aria-busy','true');
    this.ui.updateSystemPanel();
  }
  stationView(){
    if(!this.station.ready){this.ui.notify('国际空间站模型仍在载入，请稍后再试。');return;}
    this.ui.stopTour();
    if(this.station.inspecting){this.station.inspecting=false;this.resetView(false);this.ui.updateSystemPanel();return;}
    this.station.enabled=true;this.station.inspecting=true;
    const target=this.station.craft.getWorldPosition(new THREE.Vector3()),out=target.clone().sub(this.planets[2].root.position).normalize();
    this.flight={start:performance.now(),duration:950,warp:false,mixFrom:this.modeMix,position:this.camera.position.clone(),target:this.controls.target.clone(),targetTo:target,to:target.clone().addScaledVector(out,this.mobile?4.5:3.6)};
    this.controls.enabled=false;$('universe').setAttribute('aria-busy','true');this.ui.setGestureMode('rotate');this.ui.updateSystemPanel();
    this.ui.notify('国际空间站已定格放大，可旋转、缩放观察；点击「恢复绕行」继续。',4200);
  }
  lunarView(side='near'){
    if(!this.state.moon)return;
    const p=this.moonDetail,axis=side==='far'?new THREE.Vector3(-1,0,0):side==='pole'?new THREE.Vector3(.1,1,.1):new THREE.Vector3(1,0,0);
    axis.applyQuaternion(p.surface.quaternion).applyQuaternion(p.tilt.quaternion).normalize();
    if(!this.lunarLight)this.lunarLight={position:this.key.position.clone(),index:this.lightingIndex,label:$('lightButton').textContent};
    this.key.position.copy(axis).multiplyScalar(12).add(new THREE.Vector3(-4,5,0));this.lightingIndex=0;$('lightButton').textContent='地形侧光';
    this.flight={start:performance.now(),duration:850,warp:false,mixFrom:this.modeMix,position:this.camera.position.clone(),target:this.controls.target.clone(),targetTo:new THREE.Vector3(),to:axis.multiplyScalar(closeupDistance(innerWidth,innerHeight,"moon"))};
    this.controls.enabled=false;$('universe').setAttribute('aria-busy','true');
  }
  zoom(value){
    if(this.flight)return;
    const distance=Math.exp(mix(Math.log(this.maxDistance()),Math.log(this.minDistance()),clamp(value)));
    const direction=this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(direction,distance);this.controls.update();this.syncZoom();
  }
  syncZoom(){
    const d=this.camera.position.distanceTo(this.controls.target);
    $('zoomSlider').value=String(Math.round(clamp((Math.log(this.maxDistance())-Math.log(d))/(Math.log(this.maxDistance())-Math.log(this.minDistance())))*100));
  }
  rotate(dx,dy){
    if(this.flight)return;
    const sph=new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    sph.theta-=dx*4.2;sph.phi=clamp(sph.phi+dy*3.2,.04,Math.PI-.08);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(sph));this.controls.update();
  }
  pan(dx,dy){
    if(this.flight)return;this.camera.updateMatrixWorld();const scale=this.camera.position.distanceTo(this.controls.target)*.8;
    const offset=new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld,0).multiplyScalar(-dx*scale).addScaledVector(new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld,1),dy*scale);
    this.camera.position.add(offset);this.controls.target.add(offset);this.controls.update();
  }
  attract(x, y, strength = 1) {
    this.gravityTarget = strength;
    if (this.state.mode !== "galaxy") return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x * 2 - 1, -y * 2 + 1), this.camera);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
        this.camera.getWorldDirection(new THREE.Vector3()),
        this.galaxy.position,
      ),
      point = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, point)) {
      this.disk.worldToLocal(point);
      point.y = 0;
      if (point.length() > 25) point.setLength(25);
      this.galaxyMaterial.uniforms.uAttractor.value.copy(point);
    }
  }
  pointerEvents(){
    const canvas=this.renderer.domElement;let down=null;
    canvas.addEventListener('pointerdown',e=>{if(this.portrait||e.button!==0)return;down={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false};this.state.manualUntil=performance.now()+450;if(this.state.mode==='galaxy')this.attract(e.clientX/innerWidth,e.clientY/innerHeight);});
    canvas.addEventListener('pointermove',e=>{
      if(this.portrait)return;
      if(down){if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)down.moved=true;this.state.manualUntil=performance.now()+350;if(this.state.mode==='galaxy')this.attract(e.clientX/innerWidth,e.clientY/innerHeight);}
      else if(this.state.mode==='galaxy'){this.solar.hoverIndex=this.solar.pick(e.clientX,e.clientY);canvas.style.cursor=this.solar.pickSun(e.clientX,e.clientY)||this.solar.hoverIndex>=0?'pointer':'grab';}
    });
    canvas.addEventListener('pointerup',e=>{if(!this.portrait&&down&&!down.moved&&this.state.mode==='galaxy'){if(this.solar.pickSun(e.clientX,e.clientY))this.ui.selectSun();else{const i=this.solar.pick(e.clientX,e.clientY);if(i>=0)this.ui.selectPlanet(i);}}down=null;this.gravityTarget=0;});
    for(const name of ['pointercancel','pointerleave'])canvas.addEventListener(name,()=>{down=null;this.gravityTarget=0;this.solar.hoverIndex=-1;});
    canvas.addEventListener('dblclick',e=>{if(!this.portrait&&this.state.mode==='galaxy'){if(this.solar.pickSun(e.clientX,e.clientY)){if(!this.state.sun)this.ui.selectSun();this.ui.enterPlanet();}else{const i=this.solar.pick(e.clientX,e.clientY);if(i>=0){this.ui.selectPlanet(i);this.ui.enterPlanet();}}}});
  }
  render(now) {
    const { state } = this;
    if (this.lost || document.hidden) {
      this.last = null;
      return;
    }
    const { elapsed, simulation, visual } = frameDeltas(this.last, now, state);
    this.last = now;
    this.adjustResolution(elapsed);
    if (this.portrait) {
      this.portrait.render(elapsed);
      return;
    }
    this.time += simulation;
    if (!state.satellite && this.study.node) this.study.clear();
    let studyProgress=1;
    let openingMix=0;
    const opening=this.flight?.opening;
    const ease = this.reducedMotion.matches ? 1 : 1 - Math.exp(-visual * 4.2),
      target = state.mode === "planet" ? 1 : 0;
    this.modeMix = mix(this.modeMix, target, ease);
    this.angle = mix(this.angle, this.targetAngle, ease);
    if (this.flight) {
      const t = clamp(
          (now - this.flight.start) /
            (this.reducedMotion.matches ? 1 : this.flight.duration),
        ),
        e = t * t * (3 - 2 * t);
      // Keep scene changes synchronized with camera travel, including low frame rates.
      this.modeMix=mix(this.flight.mixFrom,target,e);
      if (this.flight.study) studyProgress=e;
      this.warp.update(t, this.flight.warp && !this.reducedMotion.matches);
      if (opening) {
        openingMix=1-e;
        travelArc(this.flight.position,this.flight.to,e,this.camera.position);
        this.resizeProjection(opening,e);
      } else if (this.flight.study || (!this.flight.subject && this.flight.target.lengthSq()<1e-8 &&
                 this.flight.targetTo?.lengthSq()<1e-8)) {
        travelArc(this.flight.position,this.flight.to,e,this.camera.position);
      } else this.camera.position.lerpVectors(this.flight.position, this.flight.to, e);
      if(this.flight.subject){
        const moving=this.flight.subject.position.clone().lerp(new THREE.Vector3(),e);
        this.controls.target.lerpVectors(this.flight.target,moving,Math.min(1,t*3));this.subjectTransition.progress=e;
      }else this.controls.target.lerpVectors(this.flight.target,this.flight.targetTo||new THREE.Vector3(),e);
      this.camera.lookAt(this.controls.target);
      if (t === 1) {
        this.flight = null;
        this.controls.enabled = true;
        this.syncZoom();
        $("universe").setAttribute("aria-busy", "false");
      }
    } else {
      this.warp.update(0, false);
      this.controls.update();
    }
    this.ui.tickTour(elapsed);
    const mm = this.modeMix;
    this.controls.minDistance=this.minDistance();this.controls.maxDistance=this.maxDistance();
    this.controls.enablePan=state.mode==='galaxy';
    this.study.update(this.mobile,studyProgress);
    const previous=this.solar.positions[state.index]?.display;
    this.solar.update(elapsed, state, mm);
    if (previous && !this.flight && state.mode==='galaxy' && state.homePreset==='focus' && !state.sun) {
      const delta=new THREE.Vector3(...this.solar.positions[state.index].display).sub(new THREE.Vector3(...previous));
      this.camera.position.add(delta);
      this.controls.target.add(delta);
    }
    this.camera.updateMatrixWorld();
    const keyDirection = this.key.position.clone().normalize();
    if (opening) keyDirection.lerp(opening.light.clone().normalize(),openingMix).normalize();
    const hasLabels=mm<.2 || (state.mode==='planet' && mm>.85 && !state.satellite &&
      !state.moon && !state.sun && this.planets[state.index].satellites.records.length);
    this.labelObstacles=hasLabels?uiLabelObstacles():[];
    this.labelPlacements=[];
    this.planets.forEach((p,i)=>{
      const home=new THREE.Vector3(...this.solar.positions[i].display),selected=i===state.index&&!state.moon&&!state.sun;
      // In the opening pullback, reveal the other worlds on their own
      // orbits. Moving them in from behind the Sun breaks the orbit lines.
      const reveal=opening && state.mode==='galaxy' && !selected;
      const destination=reveal?home:selected?new THREE.Vector3():home.clone().add(new THREE.Vector3(0,0,-160));
      p.root.position.copy(home).lerp(destination,mm);
      p.root.scale.setScalar(mix(this.solar.sizes[i],selected?(p.data.id==='saturn'?2.65:3.45)*(this.mobile?.6:1):.2,mm));
      if (reveal) p.root.scale.setScalar(this.solar.sizes[i]*THREE.MathUtils.smoothstep(1-mm,.06,.7));
      if (opening && selected) p.root.scale.setScalar(mix(p.root.scale.x,opening.size,openingMix));
      p.root.visible=!state.satellite && (selected||mm<.94);p.update(simulation);
      const sun=home.clone().negate().normalize().lerp(keyDirection,mm).normalize();
      p.effects.update(simulation,selected?mm:0,sun);p.effects.setScan(state.scan&&selected&&state.mode==='planet');
      p.axes.visible=p.meridian.visible=state.axes&&selected&&state.mode==='planet';
      p.satellites.update(simulation,{enabled:p.root.visible,detail:selected&&state.mode==='planet'&&mm>.85,orbits:state.orbits,camera:this.camera,hideMoon:state.moon&&state.mode==='planet',labelObstacles:this.labelObstacles,labelPlacements:this.labelPlacements});
    });
    this.station.update(state.paused ? 0 : elapsed,{detail:state.mode==='planet'&&state.index===2&&!state.moon&&!state.sun&&mm>.85,camera:this.camera,orbits:state.orbits,labelObstacles:this.labelObstacles,labelPlacements:this.labelPlacements});
    const lunar=this.moonDetail;lunar.root.visible=state.moon&&state.mode==='planet';
    if(lunar.root.visible){const travel=this.subjectTransition?.id==='moon'?this.subjectTransition:null,progress=travel?.progress??1;lunar.root.position.copy(travel?.position||new THREE.Vector3()).multiplyScalar(1-progress);lunar.root.scale.setScalar(mix(travel?.scale||.12,this.mobile?2.07:3.65,progress));lunar.update(simulation);lunar.effects.update(simulation,mm,this.key.position.clone().normalize());lunar.effects.setScan(state.scan);lunar.axes.visible=lunar.meridian.visible=state.axes;}
    const star=this.sunDetail;star.root.visible=state.sun&&state.mode==='planet';
    if(star.root.visible){star.root.scale.setScalar(mix(this.solar.sunRadius,this.mobile?2.05:3.65,mm));star.material.uniforms.uDays.value=this.solar.rotationDays;star.material.uniforms.uTime.value=this.time;star.corona.material.uniforms.uTime.value=this.time;star.corona.quaternion.copy(this.camera.quaternion);star.axes.visible=star.meridian.visible=state.axes;}
    this.solar.selectionRing.position.copy(this.planets[state.index].root.position);
    this.solar.updateLabels(state,mm);
    this.key.intensity=mix(.14,this.lightingIndex===2?2.8:3.4,mm);
    this.ambient.intensity=mix(.46,[.025,.012,.38][this.lightingIndex],mm);
    this.rim.intensity=mix(.10,this.lightingIndex===2?.08:0,mm);
    const storedLight = this.key.position.clone();
    if (opening) {
      this.key.position.lerp(opening.light,openingMix);
      this.key.intensity = mix(this.key.intensity,4.25,openingMix);
      this.ambient.intensity = mix(this.ambient.intensity,.04,openingMix);
    }
    this.galaxy.rotation.x = mix(
      this.galaxy.rotation.x,
      this.galaxyPitch,
      0.06,
    );
    this.disk.rotation.y = this.galaxyYaw + this.time * 0.012;
    this.galaxyMaterial.uniforms.uTime.value = this.time;
    this.galaxyMaterial.uniforms.uGravity.value = mix(
      this.galaxyMaterial.uniforms.uGravity.value,
      state.mode === "galaxy" ? this.gravityTarget : 0,
      ease,
    );
    this.galaxyMaterial.uniforms.uScatter.value = mix(
      this.galaxyMaterial.uniforms.uScatter.value,
      state.scatter ? 1 : 0,
      ease * 0.7,
    );
    this.galaxyMaterial.uniforms.uOpacity.value = mix(.10, .05, mm);
    this.updateSky(state.mode);
    this.core.material.opacity =
      (1 - this.galaxyMaterial.uniforms.uScatter.value) * mix(.12,.025,mm);
    this.galaxyHalo.material.opacity = mix(.055,.012,mm);
    this.nebula.forEach(
      (sprite) =>
        (sprite.material.opacity =
          0.04 *
          (1 - this.galaxyMaterial.uniforms.uScatter.value) *
          mix(1, 0.12, mm)),
    );
    this.homeOrbits.visible = state.orbits && mm < 0.85;
    this.detailOrbit.visible = state.mode==='planet' && state.orbits && mm > 0.5&&!state.moon&&!state.sun&&!state.satellite;
    this.detailOrbit.rotation.z = 0.2;
    this.detailOrbit.scale.setScalar(
      currentBody(state).id === "saturn" ? 1.35 : 1,
    );
    this.sun.visible = !(state.sun&&state.mode==='planet')&&mm<.58;
    this.sun.scale.setScalar(THREE.MathUtils.smoothstep(1-mm,.42,.75));
    this.stars.rotation.y = this.time * 0.00025;
    this.meteors.update(visual, state.meteors);
    this.draw();
    this.key.position.copy(storedLight);
  }
  async capture() {
    const source = this.renderer.domElement,
      canvas = document.createElement("canvas"),
      size = this.renderer.getSize(new THREE.Vector2()),
      ratio = this.renderer.getPixelRatio();
    const scale = Math.min(2200 / size.x, 1800 / size.y);
    canvas.width = Math.round(size.x * scale);
    canvas.height = Math.round(size.y * scale);
    const ctx = canvas.getContext("2d"),
      w = canvas.width,
      h = canvas.height,
      p = this.state.satellite ? {...this.state.satellite,diameter:2*this.state.satellite.radius} : currentBody(this.state);
    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      this.updateSky(this.state.mode);
      this.galaxyMaterial.uniforms.uRatio.value = scale;
      this.draw();
      ctx.drawImage(source, 0, 0, w, h);
    } finally {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(size.x, size.y, false);
      this.updateSky(this.state.mode);
      this.galaxyMaterial.uniforms.uRatio.value = ratio;
      this.draw();
    }
    const shade = ctx.createLinearGradient(0, 0, w * 0.63, 0);
    shade.addColorStop(0, "rgba(3,8,17,.88)");
    shade.addColorStop(1, "rgba(3,8,17,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    const bottom = ctx.createLinearGradient(0, h * 0.78, 0, h);
    bottom.addColorStop(0, "transparent");
    bottom.addColorStop(1, "rgba(3,8,17,.85)");
    ctx.fillStyle = bottom;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
    ctx.fillStyle = "#d9bb86";
    ctx.font = `${Math.round(h * 0.014)}px "Segoe UI", sans-serif`;
    ctx.fillText("THE CELESTIAL ATLAS", w * 0.065, h * 0.11);
    ctx.fillStyle = "#edf2f7";
    ctx.font = `${Math.round(h * 0.075)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(
      this.state.mode === "galaxy" ? "太阳系" : p.name,
      w * 0.065,
      h * 0.25,
    );
    ctx.fillStyle = "#d9bb86";
    ctx.font = `${Math.round(h * 0.021)}px Georgia, serif`;
    ctx.fillText(
      this.state.mode === "galaxy"
        ? "SOLAR SYSTEM / HELIOCENTRIC"
        : p.en.split("").join(" "),
      w * 0.068,
      h * 0.31,
    );
    ctx.fillStyle = "#8fa4bf";
    ctx.font = `${Math.round(h * 0.015)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(
      this.state.mode === "galaxy"
        ? "绕日公转演示 · 周期、距离与大小经过压缩"
        : "直径 " + p.diameter + " km  /  "+(this.state.sun?'差异自转 ':this.state.satellite?'绕母星公转 ':'公转 ') + p.period + " 地球日",
      w * 0.068,
      h * 0.37,
    );
    ctx.strokeStyle = "#d9bb8666";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.065, h * 0.895);
    ctx.lineTo(w * 0.935, h * 0.895);
    ctx.stroke();
    ctx.fillStyle = "#c9d4e2";
    ctx.font = `${Math.round(h * 0.014)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText("星河漫游  ·  此刻，宇宙在眼前", w * 0.065, h * 0.93);
    const stamp = new Date().toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour12: false,
    });
    ctx.fillStyle = "#7f91a9";
    ctx.font = `${Math.round(h * 0.012)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText(stamp, w * 0.935, h * 0.93);
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748b";
    ctx.font = `${Math.round(h * 0.009)}px "Segoe UI", sans-serif`;
    ctx.fillText(
      this.state.moon?"Moon: NASA SVS / Ernie Wright · LRO / LROC / LOLA · Adapted":p.id==='earth'?"Earth: NASA Earth Observatory / Blue Marble · ISS: NASA / Michael D. Carbajal":"Planets: Solar System Scope / INOVE · CC BY 4.0 · Satellites: NASA/JPL/USGS",
      w * 0.065,
      h * 0.958,
    );
    if(this.maps['../sky/milky_way_eso.jpg'])ctx.fillText('Galaxy panorama: ESO/S. Brunier · CC BY 4.0 · resized',w*.065,h*.978);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new Error("Image export failed");
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.download =
      (this.state.mode === "galaxy" ? "太阳系" : p.name) +
      "-星河漫游-" +
      Date.now() +
      ".png";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

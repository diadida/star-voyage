import * as THREE from 'three';
import { PLANETS } from './space-bodies.js';
import { textureRoot } from './space-assets.js';

const $ = id => document.getElementById(id);
const rad = THREE.MathUtils.degToRad;

// Frame in screen space. The offset moves the optical centre without turning
// a sphere into an ellipse. Keep the entire globe clear of the title.
export function portraitFrame(w, h, saturn) {
  const vertical = w <= 700 && h > w || w / h < .96;
  const radius = vertical
    ? Math.min(w * (saturn ? .265 : .322), h * (saturn ? .15 : .17))
    : Math.min(w * (saturn ? .19 : .204), h * (saturn ? .306 : .324));
  const fov = 24;
  const size = 3.3;
  const distance = size * Math.hypot(1, h / (2 * radius * Math.tan(rad(fov / 2))));
  return {x:vertical ? .5 : .733, y:vertical ? .287 : .44, fov, size, distance};
}

export function applyFrame(camera, w, h, { x, y, fov }) {
  camera.fov = fov;
  camera.setViewOffset(w, h, w * (.5 - x), h * (.5 - y), w, h);
  camera.updateProjectionMatrix();
}

// Travel along the short arc even when the visitor turned the planet around.
// Linear interpolation between opposite camera positions crosses the globe.
export function travelArc(from, to, t, out) {
  const a = new THREE.Spherical().setFromVector3(from);
  const b = new THREE.Spherical().setFromVector3(to);
  const turn = Math.atan2(Math.sin(b.theta-a.theta), Math.cos(b.theta-a.theta));
  return out.setFromSphericalCoords(
    Math.exp(THREE.MathUtils.lerp(Math.log(a.radius), Math.log(b.radius), t)),
    THREE.MathUtils.lerp(a.phi,b.phi,t), a.theta + turn*t
  );
}

// A portrait borrows the real planet, its high-resolution maps and lighting.
// No duplicate canvas, texture pool, animation loop or parallel solar clock.
export class Portrait {
  constructor(engine) {
    this.engine = engine;
    const e = engine;
    e.portrait = this;
    e.flight = e.subjectTransition = null;
    e.warp.update(0, false);
    e.controls.enabled = true;
    e.controls.enablePan = false;
    e.controls.target.set(0, 0, 0);
    e.station.inspecting = false;
    e.station.frame.visible = false;
    for (const node of [e.moonDetail.root,e.sunDetail.root,e.solar.sun,e.solar.belts,
      e.solar.orbits,e.solar.selectionRing,e.detailOrbit,e.galaxy]) node.visible = false;
    e.solar.solarGlow.intensity = 0;
    this.savedLight = e.key.position.clone();
    this.savedLayers = [];
    for(const p of e.planets) {
      for(const effect of [p.clouds,p.atmosphere]) {
        if (effect) { this.savedLayers.push([effect,'visible',effect.visible]); effect.visible=true; }
      }
      this.savedLayers.push([p.effects,'ringsOn',p.effects.ringsOn]);
      p.effects.ringsOn=true;
    }
    e.key.position.set(-12, 9, 3.5);
    e.key.intensity = 4.25;
    e.ambient.intensity = .04;
    e.rim.intensity = .055;
    e.renderer.domElement.style.cursor = 'grab';
    e.solar.hoverIndex = -1;
    this.show(e.state.index);
  }
  show(index) {
    const e = this.engine;
    this.planet = e.planets[index];
    this.planet.loadDetails(e.renderer);
    for (const p of e.planets) p.root.visible = p === this.planet;
    const p = this.planet;
    p.root.position.set(0,0,0);
    if (p.data.id === 'earth' && !p.rotationDays) p.phaseOffset = -1.55;
    p.satellites.group.visible = false;
    p.axes.visible = p.meridian.visible = false;
    p.effects.setScan(false);
    this.sun = e.key.position.clone().normalize();
    this.age = 0;
    this.fit(true);
  }
  fit(reset = false) {
    const { camera, controls } = this.engine;
    const previous = this.frame;
    const frame = this.frame = portraitFrame(innerWidth,innerHeight,this.planet.data.id === 'saturn');
    applyFrame(camera,innerWidth,innerHeight,frame);
    this.planet.root.scale.setScalar(frame.size);
    controls.minDistance = Math.max(9, frame.distance * .57);
    controls.maxDistance = frame.distance * 1.55;
    if (reset) {
      camera.position.set(0,this.planet.data.id === 'saturn' ? .025 : .095,1).setLength(frame.distance);
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
    } else camera.position.multiplyScalar(frame.distance / previous.distance);
  }
  render(dt) {
    const e = this.engine, p = this.planet;
    const seconds = e.reducedMotion.matches || e.state.paused ? 0 : dt;
    this.age += seconds;
    e.controls.update();
    p.update(seconds * .065);
    p.effects.update(seconds * .35,1,this.sun);
    // A short dolly on each cut, independent of the user's zoom setting.
    p.root.scale.setScalar(this.frame.size * (e.reducedMotion.matches ? 1 : 1 - .065 * Math.exp(-this.age * 2.6)));
    e.updateSky('portrait');
    e.draw();
  }
  launch(destination) {
    const e = this.engine;
    const frame = this.frame;
    const light = e.key.position.clone();
    for(const [object,property,value] of this.savedLayers) object[property]=value;
    e.portrait = null;
    e.galaxy.visible = true;
    e.key.position.copy(this.savedLight);
    e.modeMix = 1;
    e.controls.enablePan = true;
    e.camera.fov = 42;
    e.resizeProjection();
    e.homePreset('overview');
    const overview = { position:e.flight.to.clone(), target:new THREE.Vector3() };
    destination();
    e.homeSnapshot = overview;
    const flight = e.flight;
    flight.duration = 1450;
    flight.warp = false;
    flight.opening = { frame, light, size:this.planet.root.scale.x };
    $('transitionFlash').classList.remove('active');
    e.state.transitionUntil = performance.now() + (e.reducedMotion.matches ? 0 : flight.duration);
    e.renderer.domElement.focus({ preventScroll:true });
  }
}

export function bindCinema({ engine, select, music, fullscreen, tour, inspect, prepare }) {
  const nav = $('filmPlanets');
  const buttons = PLANETS.map((planet, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = planet.name + ' · ' + planet.en;
    b.setAttribute('aria-label', '预览' + planet.name);
    const disc = document.createElement('i');
    disc.className = planet.id;
    disc.style.backgroundImage = 'url("' + textureRoot + planet.map + '")';
    b.append(disc, planet.name);
    b.addEventListener('click', () => choose(i));
    nav.append(b);
    return b;
  });
  function choose(i) {
    if (!engine.portrait) return;
    const index = (i + PLANETS.length) % PLANETS.length;
    const planet = PLANETS[index];
    if (index !== engine.state.index) {
      select(index);
      engine.portrait.show(index);
    }
    $('filmName').textContent = planet.name;
    $('filmEnglish').textContent = planet.en;
    $('filmNumber').textContent = String(index+1).padStart(2,'0');
    $('filmInspect').setAttribute('aria-label','近观'+planet.name);
    buttons.forEach((b,n) => b.setAttribute('aria-pressed',String(index === n)));
  }
  function open() {
    prepare();
    new Portrait(engine);
    document.body.classList.add('in-prologue');
    $('prologue').hidden = false;
    choose(engine.state.index);
  }
  function launch(action = () => {}) {
    if (!engine.portrait) return;
    $('prologue').hidden = true;
    document.body.classList.remove('in-prologue');
    engine.portrait.launch(action);
  }
  $('filmEnter').onclick = () => launch();
  $('filmTour').onclick = () => launch(tour);
  $('filmInspect').onclick = () => launch(inspect);
  $('filmNext').onclick = () => choose(engine.state.index+1);
  $('filmPrev').onclick = () => choose(engine.state.index-1);
  $('filmGuide').onclick = () => $('helpDialog').showModal();
  $('filmFull').onclick = fullscreen;
  $('filmAudio').onclick = () => music.toggle();
  $('returnPrologue').onclick = () => { open(); $('filmEnter').focus({preventScroll:true}); };
  addEventListener('keydown', event => {
    if (!engine.portrait || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key === 'enter' && event.target.tagName === 'BUTTON') return;
    const actions = { arrowleft: $('filmPrev').onclick, arrowright: $('filmNext').onclick,
      enter: $('filmEnter').onclick, f: fullscreen, r: () => engine.portrait.fit(true) };
    if (Object.hasOwn(actions,key)) {
      event.preventDefault();
      if (!event.repeat || key.startsWith('arrow')) actions[key]();
    }
  });
  open();
}

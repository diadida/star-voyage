// Renderable objects receive elapsed time and flags from the scene.
import * as THREE from 'three';
import { DAYS_PER_SECOND, spinAngle } from './space-bodies.js';
import { createPlanetSurface, createCloudMaterial, createAtmosphere, POLAR_RADIUS } from './space-materials.js';
import { loadPlanetDetails } from './space-assets.js';

const TAU = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x));

export function seededRandom(seed = 2077) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d"),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.08, "rgba(255,255,255,.8)");
  g.addColorStop(0.25, "rgba(255,255,255,.19)");
  g.addColorStop(0.55, "rgba(255,255,255,.035)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export class Planet {
  constructor(data, maps, anisotropy) {
    this.data = data;
    this.root = new THREE.Group();
    this.root.userData.planet = data.id;
    this.tilt = new THREE.Group();
    this.tilt.rotation.z = -THREE.MathUtils.degToRad(data.tilt);
    this.root.add(this.tilt);
    this.rotationDays=0;
    if (data.id === "saturn") {
      // Choose the azimuth of the spin pole while preserving obliquity.
      const angle=THREE.MathUtils.degToRad(data.tilt);
      const pole=new THREE.Vector3(-Math.sin(angle)*.87, Math.cos(angle),Math.sin(angle)*Math.sqrt(1-.87**2));
      this.tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),pole);
    }
    const map = maps[data.map];
    if (map) {map.anisotropy = anisotropy;map.wrapS=THREE.RepeatWrapping;}
    this.material=createPlanetSurface(data,maps);
    if(data.id==='earth')this.nightStrength=this.material.userData.planetUniforms.uNightStrength;
    this.surface = new THREE.Mesh(
      new THREE.SphereGeometry(1, 144, 96),
      this.material,
    );
    this.surface.userData.planet = data.id;
    this.tilt.add(this.surface);
    if (data.id === "earth") {
      this.clouds = new THREE.Mesh(
        new THREE.SphereGeometry(1.0018, 96, 64),
        createCloudMaterial(maps['earth_clouds.jpg']),
      );
      this.tilt.add(this.clouds);
    }
    const flatten=POLAR_RADIUS[data.id]||1;
    this.surface.scale.y=flatten;if(this.clouds)this.clouds.scale.y=flatten;
    this.axes=new THREE.Group();this.tilt.add(this.axes);this.axes.visible=false;
    this.axes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,-1.52,0),new THREE.Vector3(0,1.52,0)]),new THREE.LineBasicMaterial({color:'#d6b987',transparent:true,opacity:.55,depthWrite:false})));
    const meridian=Array.from({length:180},(_,i)=>{const a=i/180*TAU;return new THREE.Vector3(Math.cos(a)*1.009,Math.sin(a)*1.009,0);});
    this.meridian=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(meridian),new THREE.LineBasicMaterial({color:'#c7dbe7',transparent:true,opacity:.24,depthWrite:false}));this.surface.add(this.meridian);this.meridian.visible=false;
    if (data.id === "saturn") {
      const geometry = new THREE.RingGeometry(1.26, 2.27, 512, 1),
        position = geometry.attributes.position,
        uv = geometry.attributes.uv;
      for (let i = 0; i < position.count; i++)
        uv.setXY(
          i,
          (Math.hypot(position.getX(i), position.getY(i)) - 1.26) / 1.01,
          0.5,
        );
      const ring = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          map: maps["saturn_ring_alpha.png"],
          emissiveMap: maps["saturn_ring_alpha.png"],
          emissive: "#a99674",
          emissiveIntensity: 0.035,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          roughness: 1,
          metalness: 0,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.userData.planet = data.id;
      this.tilt.add(ring);
      this.ring = ring;
    }
    this.atmosphere=createAtmosphere(data);
    if(this.atmosphere)this.tilt.add(this.atmosphere);
  }
  update(dt) {
    if (dt > 0) {
      this.rotationDays+=dt*DAYS_PER_SECOND;
      // Obliquity > 90 degrees already reverses Venus/Uranus in the ecliptic frame.
      this.surface.rotation.y=spinAngle(this.data.id,this.rotationDays)+(this.phaseOffset??(this.data.id==='moon'?-Math.PI/2:0));
      if (this.clouds) this.clouds.rotation.y=this.surface.rotation.y+this.rotationDays*.1;
    }
  }
  loadDetails(renderer) {
    return loadPlanetDetails(this,renderer);
  }

}

export class MeteorShower {
  constructor(scene, reducedMotion) {
    const random = seededRandom(1987);
    this.random = random;
    this.count = reducedMotion ? 14 : 38;
    this.segments = 7;
    this.records = [];
    this.positions = new Float32Array(this.count * this.segments * 6);
    this.colors = new Float32Array(this.positions.length);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.positions, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(this.colors, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    for (let i = 0; i < this.count; i++) this.records.push(this.spawn(true));
  }
  spawn(initial = false) {
    const r = this.random;
    return {
      x: r() * 70 - 45,
      y: 10 + r() * 22,
      z: -24 - r() * 28,
      age: initial ? r() * 6 : -r() * 3,
      life: 3 + r() * 2,
      speed: 8 + r() * 7,
    };
  }
  update(dt, enabled) {
    this.lines.visible = enabled;
    if (!enabled) return;
    for (let i = 0; i < this.count; i++) {
      let m = this.records[i];
      m.age += dt;
      if (m.age > m.life) {
        m = this.records[i] = this.spawn();
      }
      const visible = m.age >= 0,
        age = Math.max(0, m.age),
        fade = visible ? Math.sin(clamp(age / m.life) * Math.PI) : 0;
      const x = m.x + age * m.speed * 0.72,
        y = m.y - age * m.speed * 0.62,
        z = m.z + age * 1.7;
      for (let s = 0; s < this.segments; s++) {
        const start = (i * this.segments + s) * 6,
          t = s * 0.055,
          next = (s + 1) * 0.055;
        this.positions.set(
          [
            x - t * m.speed * 0.72,
            y + t * m.speed * 0.62,
            z - t * 1.7,
            x - next * m.speed * 0.72,
            y + next * m.speed * 0.62,
            z - next * 1.7,
          ],
          start,
        );
        const f = fade * Math.pow(1 - s / this.segments, 1.7),
          g = fade * Math.pow(1 - (s + 1) / this.segments, 1.7);
        this.colors.set([f * 0.77, f * 0.9, f, g * 0.4, g * 0.66, g], start);
      }
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lines.geometry.attributes.color.needsUpdate = true;
  }
}

export class WarpTunnel {
  constructor(camera) {
    const random = seededRandom(909);
    this.seeds = Array.from({ length: 210 }, () => ({
      angle: random() * TAU,
      r: 2.4 + random() * 17,
      z: random() * 70,
    }));
    this.positions = new Float32Array(this.seeds.length * 6);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.positions, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({
        color: "#b6d9fa",
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 10;
    camera.add(this.lines);
    this.lines.visible = false;
  }
  update(progress, active) {
    this.lines.visible = active;
    if (!this.lines.visible) return;
    const intensity = Math.pow(Math.sin(progress * Math.PI), 1.5);
    this.lines.material.opacity = intensity * 0.65;
    this.seeds.forEach((s, i) => {
      const z = -((s.z - progress * 110 + 140) % 70) - 2,
        x = Math.cos(s.angle) * s.r,
        y = Math.sin(s.angle) * s.r;
      this.positions.set(
        [x, y, z, x, y, z + intensity * (3 + s.r * 0.17)],
        i * 6,
      );
    });
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

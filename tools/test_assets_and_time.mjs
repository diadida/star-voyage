import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import './atlas_modules.mjs';
import * as THREE from '../assets/vendor/three.module.js';
import { PLANETS, MOON, currentBody, SATELLITES, DAYS_PER_SECOND } from '../space-bodies.js';
import { advanceOrbitDemo } from '../space-orbits.js';
const { loadSceneAssets } = await import('../space-assets.js');
const { frameDeltas } = await import('../space-scene.js');
const { Planet } = await import('../space-objects.js');

const requested = [], progress = [];
let pending = 0, peak = 0;
const root = new URL('../', import.meta.url);
const loader = {
  async loadAsync(url) {
    requested.push(url);
    peak = Math.max(peak, ++pending);
    await new Promise(resolve => setImmediate(resolve));
    pending--;
    assert.ok(existsSync(new URL(url, root)), url);
    return new THREE.Texture();
  },
};
const { maps, failures } = await loadSceneAssets({
  loader,
  fetchFile: async () => ({ ok: true, json: async () => ({ minKm: -8, maxKm: 10 }) }),
  onProgress: (n, total) => progress.push([n, total]),
});
assert.deepEqual(failures, []);
assert.equal(requested.length, new Set(requested).size);
assert.ok(peak <= 6 && peak > 1);
assert.deepEqual(progress, requested.map((_, i) => [i + 1, requested.length]));
assert.equal(maps[MOON.map], maps['moon_lro.jpg']);
assert.equal(maps['earth_daymap.jpg'], maps['../nasa/earth_bmng.jpg']);
assert.ok(maps['../sky/milky_way_eso.jpg']);
for (const name of ['moon.jpg','earth_daymap.jpg','stars_milky_way.jpg'])
  assert.ok(!requested.some(url => url.endsWith('/' + name)), 'Unneeded fallback: ' + name);
for (const {map} of [...PLANETS, ...SATELLITES]) if (map) assert.ok(maps[map], map);
assert.equal(maps['moon_height.png'].colorSpace, THREE.NoColorSpace);
assert.equal(maps['moon_lro.jpg'].colorSpace, THREE.SRGBColorSpace);
console.log('PASS: ' + requested.length + ' initial scene textures, no duplicate loads, peak concurrency ' + peak);

const degraded = await loadSceneAssets({
  loader: {
    async loadAsync(url) {
      if (/earth_bmng|milky_way_eso|moon_lro/.test(url)) throw new Error('missing primary');
      return loader.loadAsync(url);
    },
  },
  fetchFile: async () => ({ ok: false }),
});
assert.deepEqual(degraded.failures, ['moon_relief.json']);
assert.equal(degraded.maps.moonRelief, null);
assert.equal(degraded.maps[MOON.map], degraded.maps['moon.jpg']);
assert.equal(degraded.maps['moon_lro.jpg'], degraded.maps['moon.jpg']);
assert.ok(degraded.maps['earth_daymap.jpg'] && degraded.maps['stars_milky_way.jpg']);
assert.equal(degraded.maps['../sky/milky_way_eso.jpg'], undefined);
console.log('PASS: Earth, Moon and sky fallbacks, absent lunar relief metadata');

const state = { speed: 3, paused: false, index: 2, moon: false, sun: false };
const earth = new Planet(currentBody(state), maps, 1);
let orbitSeconds = 0;
for (let i = 0; i < 10; i++) {
  const { elapsed, simulation, visual } = frameDeltas(i * 100, (i + 1) * 100, state);
  assert.equal(visual, 0.045);
  earth.update(simulation);
  orbitSeconds = advanceOrbitDemo(orbitSeconds, elapsed, state);
}
assert.ok(Math.abs(earth.rotationDays / DAYS_PER_SECOND - 3) < 1e-10);
assert.ok(Math.abs(orbitSeconds - 3) < 1e-10);
state.paused = true;
const days = earth.rotationDays;
earth.update(frameDeltas(500, 600, state).simulation);
assert.equal(earth.rotationDays, days);
assert.equal(frameDeltas(null, 80000, state).elapsed, 0);
assert.equal(frameDeltas(0, 80000, state).elapsed, 0.25);
console.log('PASS: orbit and rotation at 10 FPS, pause, resume and long stalls');

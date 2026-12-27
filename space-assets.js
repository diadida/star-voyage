// Asset lifecycle for both the initial scene and on-demand close-ups.
import * as THREE from 'three';
import { PLANETS, SATELLITES, SUN, MOON } from './space-bodies.js';

export const textureRoot = './assets/planets/';
const EARTH = '../nasa/earth_bmng.jpg';
const SKY = '../sky/milky_way_eso.jpg';
const FALLBACK = {
  [EARTH]: 'earth_daymap.jpg',
  [SKY]: 'stars_milky_way.jpg',
  [MOON.map]: 'moon.jpg',
};
const satelliteFiles = SATELLITES.map(body => body.map).filter(Boolean);
const initialMaps = [...new Set([
  ...PLANETS.map(body => body.id === 'earth' ? EARTH : body.map),
  SUN.map, SKY, 'venus_surface.jpg', 'saturn_ring_alpha.png',
  'earth_nightmap.jpg', 'earth_clouds.jpg', 'earth_normal_map.png', 'earth_specular_map.png',
  ...[...satelliteFiles, 'moon_height.png', 'moon_normal.png'].map(name => '../satellites/' + name),
])];

async function readTexture(loader, file) {
  const texture = await loader.loadAsync(textureRoot + file);
  const dataMap = /normal|specular|height|clouds/.test(file);
  texture.colorSpace = dataMap ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.wrapS = file.includes('ring') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  return texture;
}

async function readRelief(fetchFile) {
  try {
    const response = await fetchFile('./assets/satellites/moon_relief.json');
    if (!response.ok) return null;
    const data = await response.json();
    if (Number.isFinite(data.minKm) && Number.isFinite(data.maxKm) && data.minKm < data.maxKm)
      return data;
  } catch {
    // A missing metadata file must not block the rest of the atlas.
  }
  return null;
}

export async function loadSceneAssets({
  loader = new THREE.TextureLoader(),
  fetchFile = fetch,
  onProgress = () => {},
} = {}) {
  const maps = {};
  const failures = [];
  const relief = readRelief(fetchFile);
  let next = 0, loaded = 0;
  async function worker() {
    while (next < initialMaps.length) {
      const key = initialMaps[next++];
      let file = key;
      try {
        let texture;
        try {
          texture = await readTexture(loader, file);
        } catch (error) {
          if (!FALLBACK[key]) throw error;
          file = FALLBACK[key];
          texture = await readTexture(loader, file);
        }
        maps[file] = texture;
        if (key === EARTH) maps['earth_daymap.jpg'] = texture;
        if (key.startsWith('../satellites/')) {
          // The Moon is shared by the satellite mesh and its close-up.
          maps[key] = texture;
          maps[key.split('/').pop()] = texture;
        }
      } catch {
        failures.push(key);
      } finally {
        onProgress(++loaded, initialMaps.length);
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  maps.moonRelief = maps['moon_height.png'] ? await relief : null;
  if (!maps.moonRelief && maps['moon_height.png']) failures.push('moon_relief.json');
  return { maps, failures };
}

const DETAIL_MAPS={
  mercury:['mercury.jpg'],venus:['venus_atmosphere.jpg'],
  earth:['earth_clouds.jpg','earth_nightmap.jpg'],mars:['mars.jpg'],
  jupiter:['jupiter.jpg'],saturn:['saturn.jpg','saturn_ring_alpha.png'],
};

// Per-planet ownership lets abandoned scenes be collected. A failed request
// evicts only that file, so successful sibling textures keep their bindings.
const detailRequests = new WeakMap();

export function loadPlanetDetails(planet, renderer, loader = new THREE.TextureLoader()) {
  const names = DETAIL_MAPS[planet.data.id] || [];
  if (!detailRequests.has(planet)) detailRequests.set(planet, new Map());
  const requests = detailRequests.get(planet);
  return Promise.allSettled(names.map(name => {
    if (!requests.has(name)) {
      const task = readTexture(loader, 'hires/' + name).then(texture => {
        texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
        applyDetail(planet, name, texture);
      }).catch(error => {
        requests.delete(name);
        throw error;
      });
      requests.set(name, task);
    }
    return requests.get(name);
  }));
}

function applyDetail(planet, name, texture) {
  const maps = planet.effects.maps;
  // The low-resolution maps belong to the shared asset pool; never dispose
  // them while satellites / another material may still reference them.
  maps[name]=texture;
  if(name==='earth_clouds.jpg'){
    planet.clouds.material.alphaMap=texture;planet.clouds.material.bumpMap=texture;planet.clouds.material.needsUpdate=true;
    planet.material.userData.planetUniforms.uCloudMap.value=texture;
  }else if(name==='earth_nightmap.jpg')planet.material.userData.planetUniforms.uNightMap.value=texture;
  else if(name==='saturn_ring_alpha.png'){
    planet.ring.material.map=texture;planet.ring.material.emissiveMap=texture;planet.ring.material.needsUpdate=true;
    planet.material.userData.planetUniforms.uShadowRingMap.value=texture;
  }else if(planet.data.id==='venus'){
    planet.material.map=maps[planet.effects.surfaceView?'venus_surface.jpg':'venus_atmosphere.jpg'];planet.material.needsUpdate=true;
  }else {
    planet.material.map=texture;
    if(planet.material.bumpMap)planet.material.bumpMap=texture;
    planet.material.needsUpdate=true;
  }
}

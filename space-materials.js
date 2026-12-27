import * as THREE from 'three';

// Geometry, reflectance and atmospheric parameters are an appearance model,
// not an instrument-calibrated radiative-transfer simulation.
export const POLAR_RADIUS={earth:.99665,mars:.9941,jupiter:.9351,saturn:.9020,uranus:.9771,neptune:.9829};
export const ATMOSPHERES={
  earth:{radius:1.018,height:.0014,beta:[34,78,185],strength:.95},
  mars:{radius:1.012,height:.0012,beta:[12,6,3],strength:.50},
  venus:{radius:1.025,height:.004,beta:[90,74,48],strength:.65},
  jupiter:{radius:1.014,height:.002,beta:[35,40,47],strength:.45},
  saturn:{radius:1.015,height:.002,beta:[43,36,24],strength:.45},
  uranus:{radius:1.018,height:.0025,beta:[23,46,54],strength:.55},
  neptune:{radius:1.016,height:.002,beta:[18,35,72],strength:.55},
};

export function createPlanetSurface(data,maps){
  const earth=data.id==='earth';
  const Material=earth?THREE.MeshPhysicalMaterial:THREE.MeshStandardMaterial;
  const material=new Material({
    map:maps[data.map],color:maps[data.map]?'#ffffff':data.color,
    roughness:earth?.9:1,metalness:0,
    ...(earth?{ior:1.333,specularIntensity:.47}:{}),
  });
  const uniforms={
    uSurfaceSun:{value:new THREE.Vector3(-7,5,12).normalize()},
    uBodySun:{value:new THREE.Vector3(-7,5,12).normalize()},
  };
  if (['mars','mercury'].includes(data.id) && material.map) {
    // Texture-derived relief is a shading cue only, unlike LOLA elevation.
    material.bumpMap=material.map;
    material.bumpScale=data.id==='mars'?.006:.011;
  }
  if(earth){
    material.normalMap=maps['earth_normal_map.png'];material.normalScale.set(.22,.22);
    Object.assign(uniforms,{
      uWaterMap:{value:maps['earth_specular_map.png']},uNightMap:{value:maps['earth_nightmap.jpg']},
      uNightStrength:{value:1},uCloudMap:{value:maps['earth_clouds.jpg']},uCloudOffset:{value:0},uCloudOn:{value:1},
    });
  }
  if(data.id==='saturn'){uniforms.uShadowRingMap={value:maps['saturn_ring_alpha.png']};uniforms.uRingShadowOn={value:1};}
  if(ATMOSPHERES[data.id]) uniforms.uAtmosphereOn={value:1};
  material.userData.planetUniforms=uniforms;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 vSurfaceNormal;varying vec3 vBodyPoint;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nvSurfaceNormal=normalize(mat3(modelMatrix)*objectNormal);');
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvBodyPoint=position;');
    shader.fragmentShader='uniform vec3 uSurfaceSun;uniform vec3 uBodySun;varying vec3 vSurfaceNormal;varying vec3 vBodyPoint;\n'+shader.fragmentShader;
    if(earth){
      shader.fragmentShader=`uniform sampler2D uWaterMap;uniform sampler2D uNightMap;uniform sampler2D uCloudMap;
        uniform float uNightStrength;uniform float uCloudOffset;uniform float uCloudOn;uniform float uAtmosphereOn;\n`+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float oceanMask=smoothstep(0.08,0.85,texture2D(uWaterMap,vMapUv).r);
        roughnessFactor=mix(0.94,0.24,oceanMask);\n        roughnessFactor+=.078*oceanMask;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        `#include <map_fragment>
        // Cloud shell is slightly above the surface. Offset the projected shadow toward the light.
        vec2 cloudUv=vec2(fract(vMapUv.x-uCloudOffset+0.0014),clamp(vMapUv.y+0.0007,0.001,0.999));
        float cloudCover=texture2D(uCloudMap,cloudUv).g*uCloudOn;
        float cloudShadow=texture2D(uCloudMap,cloudUv+vec2(0.0008,0.0004)).g*uCloudOn;
        diffuseColor.rgb*=1.0-cloudShadow*0.38;
        diffuseColor.rgb+=vec3(.004,.023,.06)*smoothstep(.08,.85,texture2D(uWaterMap,vMapUv).r);`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float solarCosine=dot(normalize(vSurfaceNormal),uSurfaceSun);
        float nightSide=1.0-smoothstep(-0.16,0.04,solarCosine);
        totalEmissiveRadiance+=texture2D(uNightMap,vMapUv).rgb*nightSide*0.95*uNightStrength*(1.0-cloudCover*0.86);`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
        `float limbHaze=pow(1.0-clamp(dot(normalize(normal),normalize(vViewPosition)),0.0,1.0),3.0);
        float hazeDay=smoothstep(-0.15,0.35,dot(normalize(vSurfaceNormal),uSurfaceSun));
        outgoingLight+=vec3(0.054,0.172,0.42)*limbHaze*hazeDay*uAtmosphereOn;
        #include <opaque_fragment>`);
    }
    if (['saturn','jupiter','neptune','uranus','venus'].includes(data.id)) {
      const edge=data.id==='saturn'?'1.,.72,.42':data.id==='venus'?'1.,.76,.48':'.44,.68,1.';
      shader.fragmentShader='uniform float uAtmosphereOn;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float viewCos=clamp(dot(normalize(normal),normalize(vViewPosition)),0.,1.);
        float sunset=dot(normalize(vSurfaceNormal),uSurfaceSun);
        float limb=pow(1.-viewCos,3.)*smoothstep(-.23,.54,sunset);
        outgoingLight+=vec3(${edge})*limb*.16*uAtmosphereOn;
        #include <opaque_fragment>`);
    }
    if(data.id==='saturn'){
      shader.fragmentShader='uniform sampler2D uShadowRingMap;uniform float uRingShadowOn;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
        `vec3 ringPoint=vBodyPoint*vec3(1.0,0.9020,1.0);
        float ringT=-ringPoint.y/(abs(uBodySun.y)>0.0001?uBodySun.y:0.0001);
        vec3 ringHit=ringPoint+uBodySun*ringT;
        float ringRadius=length(ringHit.xz);
        float ringBand=(ringRadius-1.26)/1.01;
        float ringOpacity=texture2D(uShadowRingMap,vec2(clamp(ringBand,0.001,0.999),0.5)).a;
        float ringHitMask=step(0.0,ringT)*smoothstep(0.0,0.012,ringBand)*(1.0-smoothstep(0.988,1.0,ringBand));
        outgoingLight*=1.0-ringHitMask*ringOpacity*0.84*uRingShadowOn;
        // Soft reflected light where ice brightens the unlit hemisphere.
        float bounce=exp(-3.8*abs(vBodyPoint.y))*(1.-smoothstep(-.25,.15,sunset));
        outgoingLight+=vec3(.005,.004,.003)*bounce*uRingShadowOn;
        #include <opaque_fragment>`);
    }
  };
  material.customProgramCacheKey=()=>data.id+'-physical-surface-v1';
  return material;
}

export function createCloudMaterial(map){
  return new THREE.MeshStandardMaterial({
    color:'#ffffff',alphaMap:map,transparent:true,opacity:.94,
    roughness:1,metalness:0,depthWrite:false,
    bumpMap:map,bumpScale:.0025,
  });
}

export function createAtmosphere(data){
  const settings=ATMOSPHERES[data.id];if(!settings)return null;
  const material=new THREE.ShaderMaterial({
    uniforms:{
      uCamera:{value:new THREE.Vector3()},uSun:{value:new THREE.Vector3()},
      uOuter:{value:settings.radius},uHeight:{value:settings.height},
      uBeta:{value:new THREE.Vector3(...settings.beta)},uStrength:{value:settings.strength},
    },
    vertexShader:`varying vec3 vShellPoint;
      void main(){vShellPoint=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`
      uniform vec3 uCamera;uniform vec3 uSun;uniform vec3 uBeta;
      uniform float uOuter;uniform float uHeight;uniform float uStrength;
      varying vec3 vShellPoint;
      vec2 sphereRay(vec3 p,vec3 d,float radius){
        float b=dot(p,d),c=dot(p,p)-radius*radius,disc=b*b-c;
        if(disc<0.0)return vec2(1e5,-1e5);
        float root=sqrt(disc);return vec2(-b-root,-b+root);
      }
      void main(){
        vec3 ray=normalize(vShellPoint-uCamera);
        vec2 shell=sphereRay(uCamera,ray,uOuter);
        float start=max(shell.x,0.0),finish=shell.y;
        vec2 ground=sphereRay(uCamera,ray,1.0);
        if(ground.x>0.0)finish=min(finish,ground.x);
        if(finish<=start)discard;
        float stride=(finish-start)/8.0,optical=0.0;
        vec3 scatter=vec3(0.0);
        for(int i=0;i<8;i++){
          vec3 point=uCamera+ray*(start+(float(i)+0.5)*stride);
          float altitude=max(length(point)-1.0,0.0);
          float density=exp(-altitude/uHeight);
          optical+=density*stride*0.5;
          vec2 eclipse=sphereRay(point,uSun,1.0);
          float sunlit=eclipse.x>0.0?0.0:1.0;
          float zenith=dot(normalize(point),uSun);
          float sunDepth=density*uHeight/max(0.08,zenith+0.12);
          vec3 transmit=exp(-uBeta*(optical+sunDepth));
          scatter+=transmit*uBeta*density*stride*sunlit;
          optical+=density*stride*0.5;
        }
        float mu=dot(ray,uSun),phase=0.75*(1.0+mu*mu);
        vec3 radiance=scatter*phase*uStrength;
        float alpha=clamp(max(radiance.r,max(radiance.g,radiance.b)),0.0,0.8);
        gl_FragColor=vec4(radiance/max(alpha,0.001),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side:THREE.BackSide,transparent:true,depthWrite:false,
  });
  const shell=new THREE.Mesh(new THREE.SphereGeometry(settings.radius,144,96),material);
  shell.scale.y=POLAR_RADIUS[data.id]||1;
  shell.userData.sunDirection=new THREE.Vector3(-7,5,12).normalize();
  const inverse=new THREE.Matrix4(),cameraPosition=new THREE.Vector3();
  shell.onBeforeRender=(_renderer,_scene,camera)=>{
    inverse.copy(shell.matrixWorld).invert();
    camera.getWorldPosition(cameraPosition);material.uniforms.uCamera.value.copy(cameraPosition).applyMatrix4(inverse);
    material.uniforms.uSun.value.copy(shell.userData.sunDirection).transformDirection(inverse);
  };
  return shell;
}

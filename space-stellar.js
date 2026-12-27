import * as THREE from 'three';
import { seededRandom } from './space-objects.js';

// Angular star field. All points share the camera's translation so there is
// no foreground parallax in the sky, even at the largest atlas zoom.
export function starField() {
  const random = seededRandom(2718), points=[], magnitudes=[], colors=[];
  const tints = ['#ccd9ff','#eff7ff','#a4c7fb','#ffe7cd','#f3d19a'].map(c=>new THREE.Color(c));
  for (let i=0;i<24500;i++) {
    const t = random()*Math.PI*2, y=2*random()-1, r=Math.sqrt(1-y*y);
    points.push(280*r*Math.cos(t),280*y,280*r*Math.sin(t));
    magnitudes.push(Math.pow(random(),7));
    const tint=tints[Math.floor(random()*tints.length)];
    colors.push(tint.r,tint.g,tint.b);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('aLum',new THREE.Float32BufferAttribute(magnitudes,1));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mat=new THREE.ShaderMaterial({
    uniforms:{uDensity:{value:1}},vertexColors:true,transparent:true,
    depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute float aLum;
      varying vec3 tint;
      varying float strength;
      uniform float uDensity;
      void main(){
        tint=color; strength=aLum;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        gl_PointSize=uDensity*(2.15+4.8*aLum+19.0*pow(aLum,14.0));
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float strength;
      void main() {
        vec2 p=abs(gl_PointCoord*2.0-1.0);
        float r=length(p);
        float spike=pow(strength,14.0);
        float core=exp(-r*r*(8.0+130.0*spike));
        float halo=exp(-r*5.0)*strength*.26;
        float rays=exp(-min(p.x,p.y)*49.0)*spike*(1.0-smoothstep(0.0,1.0,r));
        gl_FragColor=vec4(tint,(core+halo+rays*.32)*(.24+.71*strength));
        #include <colorspace_fragment>
      }`
  });
  const stars=new THREE.Points(geo,mat);
  stars.renderOrder=-9;
  return stars;
}

export function celestialSphere(map) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(305,64,32),new THREE.ShaderMaterial({
    uniforms:{uMap:{value:map},uLight:{value:1}},
    side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec2 skyUV;
      void main(){skyUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`
      varying vec2 skyUV;
      uniform sampler2D uMap;
      uniform float uLight;
      void main(){
        vec3 milky=texture2D(uMap,skyUV).rgb;
        float luma=dot(milky,vec3(.2126,.7152,.0722));
        vec3 grade=mix(vec3(.30,.53,1.0),vec3(.92,.84,.79),smoothstep(.035,.32,luma));
        vec3 dust=mix(vec3(luma),milky,.42)*grade;
        gl_FragColor=vec4(vec3(.0017,.0029,.0068)+dust*uLight,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  const forward=new THREE.Vector3(-.1,-.31,-.95).normalize();
  const pole=new THREE.Vector3(.78,.64,-.18);pole.addScaledVector(forward,-pole.dot(forward)).normalize();
  const vertical=new THREE.Vector3().crossVectors(forward,pole).normalize();
  sky.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward,pole,vertical));
  sky.rotateOnWorldAxis(new THREE.Vector3(0,1,0),-.185);
  sky.renderOrder=-10;
  return sky;
}

// Smooth value noise, shared by the photosphere and the corona. Evaluate
// the former on the 3D sphere so the UV seam cannot interrupt convection.
const turbulence = `
  float hash(vec3 p) {
    p=fract(p*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise3(vec3 p) {
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                   mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                   mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),f.x),f.y),f.z);
  }
`;

export function photosphere(map) {
  return new THREE.ShaderMaterial({
    uniforms:{uMap:{value:map},uTime:{value:0},uDays:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      varying vec3 vN,vP;
      void main(){
        vUv=uv; vN=normalMatrix*normal;
        vec4 mv=modelViewMatrix*vec4(position,1.);vP=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:turbulence+`
      uniform sampler2D uMap;
      uniform float uTime,uDays;
      varying vec2 vUv;
      varying vec3 vN,vP;
      void main(){
        float latitude=(vUv.y-.5)*3.14159265;
        float rotationPeriod=25.0+11.0*pow(sin(latitude),2.0);
        vec2 uv=vec2(vUv.x-uDays/rotationPeriod,vUv.y);
        float angle=uv.x*6.2831853;
        vec3 p=vec3(cos(angle)*cos(latitude),sin(latitude),sin(angle)*cos(latitude));
        float field=noise3(p*9.+uTime*.025);
        float cells=noise3(p*68.+field*4.+uTime*.15);
        float grain=noise3(p*185.+cells*2.-uTime*.2);
        vec3 source=texture2D(uMap,uv+(cells-.5)*.002).rgb;
        float heat=clamp(source.r*.56+source.g*.54+.21*field+.19*cells+.14*grain-.21,0.,1.);
        float mu=clamp(dot(normalize(vN),normalize(vP)),0.,1.);
        vec3 fire=mix(vec3(.65,.042,.001),vec3(3.9,1.52,.29),pow(heat,1.75));
        fire*=.49+.62*sqrt(mu);
        fire+=vec3(.42,.09,.012)*pow(1.-mu,7.);
        gl_FragColor=vec4(fire,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

export function solarCorona() {
  return new THREE.ShaderMaterial({
    uniforms:{uTime:{value:0},uRadius:{value:.113}},
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:turbulence+`
      varying vec2 vUv;
      uniform float uTime,uRadius;
      void main(){
        vec2 p=vUv-.5;
        float r=length(p), h=max(0.,r/uRadius-1.);
        vec2 d=p/max(.0001,r);
        float t=uTime*.07;
        float plume=noise3(vec3(d*9.,h*1.4-t));
        float wisps=noise3(vec3(d*54.+plume*2.2,h*5.-3.*t));
        float rays=pow(plume*.68+wisps*.32,2.);
        float atmosphere=.48*exp(-h*10.)+1.65*rays*exp(-h*4.)+.13*exp(-h*1.8);
        atmosphere*=1.-smoothstep(.36,.5,r);
        gl_FragColor=vec4(1.,.53,.17,atmosphere);
        #include <colorspace_fragment>
      }`
  });
}

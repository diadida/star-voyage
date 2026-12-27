import * as THREE from 'three';
import {satellitesFor,satelliteAngle,satellitePosition,satelliteDisplayRadius,PLANET_RADII,DAYS_PER_SECOND} from './space-bodies.js';
import {placeLabel,labelSize,sphereOccludes} from './space-labels.js';

// Illustrative relief for the two small Martian moons. Deform along
// continuous 3-D directions so the seam and both poles stay welded.
export function satelliteGeometry(data, radius) {
  const geo = new THREE.SphereGeometry(radius, data.irregular ? 128 : 96, 64);
  if (!data.irregular) return geo;
  const phobos=data.id==='phobos';
  const axes=phobos ? [1.21, .88, .97] : [1.26,.84,.93];
  const position=geo.attributes.position;
  const basin=new THREE.Vector3(-.38,.21,.92).normalize();
  const direction=new THREE.Vector3();
  for(let i=0;i<position.count;i++) {
    direction.fromBufferAttribute(position,i).normalize();
    const {x,y,z}=direction;
    const d=1-direction.dot(basin);
    const rock=.043*Math.sin(5*x+1.3)*Math.cos(6*z-2*y)
              +.025*Math.sin(8*y+3*x)*Math.sin(7*z+3)
              +.012*Math.sin(21*x-4*y+3)*Math.cos(19*y+13*z);
    const crater=phobos ? -.14*Math.exp(-18*d)+.028*Math.exp(-420*(d-.12)**2) : 0;
    const r=radius*(1+rock+crater);
    position.setXYZ(i,x*axes[0]*r,y*axes[1]*r,z*axes[2]*r);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Focus the default view on the best-covered portion of each local mosaic.
// These angles describe a camera composition, not a rotational ephemeris.
const studyViews={
  enceladus:[.24,-1.95,-.22], titania:[-1.46,-1.2,.03],
  oberon:[-1.43,-1.76,.02], triton:[.63,-1.7,.04],
  europa:[-.1,-1.8,.1], ganymede:[0,-.6,.03], callisto:[.16,.08,.05],
};
export const partialMaps=new Set(['titania','oberon','triton']);

function markGaps(material) {
  // The original JPEG mosaics use black for missing coverage. Render a
  // cartographic grid in those areas without modifying the source imagery.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      #ifdef USE_MAP
        float coverage=smoothstep(.0005,.006,dot(diffuseColor.rgb,vec3(.3333)));
        vec2 cells=vMapUv*vec2(36.,18.);
        vec2 d=abs(fract(cells-.5)-.5)/max(fwidth(cells),vec2(.0001));
        float grid=1.-smoothstep(.08,1.,min(d.x,d.y));
        vec3 masked=vec3(.04,.065,.1)+grid*vec3(.14,.16,.18);
        diffuseColor.rgb=mix(masked,diffuseColor.rgb,coverage);
      #endif`);
  };
}

function titanHaze(radius) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius*1.048,96,64),new THREE.ShaderMaterial({
    transparent:true,side:THREE.BackSide,depthWrite:false,
    blending:THREE.AdditiveBlending,
    vertexShader:`varying vec3 n,p;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        p=mv.xyz;n=normalMatrix*normal;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec3 n,p;
      void main(){
        float depth=abs(dot(normalize(n),normalize(p)));
        float fade=pow(smoothstep(.025,.31,depth),2.);
        gl_FragColor=vec4(.94,.58,.24,.32*fade);
        #include <colorspace_fragment>
      }`
  }));
}

// One isolated mesh at a time. Geometry and textures belong to the orbital
// system, so leaving study mode must not dispose their shared GPU buffers.
export class SatelliteStudy {
  constructor(scene) { this.scene=scene; }
  show(record, plumesOn) {
    this.clear();
    this.record=record;
    this.node=record.mesh.clone();
    this.node.visible=true;
    this.node.position.set(0,0,0);
    this.node.quaternion.identity();
    this.node.rotation.set(...(studyViews[record.data.id]||[.06,-.28,.12]));
    if (record.plume) this.node.children[record.mesh.children.indexOf(record.plume)].visible=plumesOn;
    this.scene.add(this.node);
  }
  update(mobile, progress) {
    if (!this.node) return;
    const {data,mesh}=this.record;
    const radius=(data.irregular?2.76:data.id==='enceladus'?2.92:3.45)*(mobile?.6:1);
    this.node.scale.setScalar(radius*(.65+.35*progress)/mesh.geometry.parameters.radius);
  }
  clear() {
    this.node?.removeFromParent();
    this.node=null;
    this.record=null;
  }
}

// Distances are compressed; actual radii/periods remain available in the UI.
export class SatelliteSystem {
  constructor(planet,maps){
    this.planet=planet;this.days=0;this.records=[];this.plumesOn=true;this.group=new THREE.Group();planet.root.add(this.group);
    for(const data of satellitesFor(planet.data.id)){
      const frame=new THREE.Group();if(!data.ecliptic)frame.quaternion.copy(planet.tilt.quaternion);this.group.add(frame);
      const radius=Math.max(data.irregular?.032:.055,data.radius/PLANET_RADII[data.parent]);
      const geometry=satelliteGeometry(data,radius);
      const map=maps[data.map] ?? null;
      const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
        map, color:data.id==='titan'?'#db9f54':'#f3efe7',roughness:1,
        bumpMap:data.irregular?map:null,bumpScale:.002,
      }));
      if(partialMaps.has(data.id))markGaps(mesh.material);
      mesh.userData.satellite=data.id;frame.add(mesh);
      if(data.id==='titan'){
        mesh.material.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec3 vHaze;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHaze=normalize(position);');
          shader.fragmentShader='varying vec3 vHaze;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            vec3 q=normalize(vHaze);
            float band=q.y*14.+.32*sin(q.x*5.+q.z*2.);
            float fog=.075*sin(band)+.022*sin(4.*band+.8*sin(q.z*11.));
            diffuseColor.rgb*=vec3(.92,.81,.65)+fog;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.12,.064),.66*smoothstep(.62,1.,abs(q.y)));
          `).replace('#include <opaque_fragment>',`
            float edge=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.);
            outgoingLight+=vec3(.45,.29,.10)*edge;
            #include <opaque_fragment>`);
        };
        mesh.add(titanHaze(radius));
      }
      const distance=satelliteDisplayRadius(data),points=Array.from({length:180},(_,j)=>new THREE.Vector3(...satellitePosition({...data,phase:0},j/180*data.period,distance)));
      const orbit=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#8ca9bd',transparent:true,opacity:.12,depthWrite:false}));frame.add(orbit);
      const label=document.createElement('span');label.className='satellite-label';label.textContent=data.name;label.hidden=true;document.getElementById('satelliteLabels').append(label);
      const record={data,frame,mesh,orbit,distance,label};
      if(data.id==='enceladus'){
        // A softly fading volume replaces aliasing square points at small sizes.
        const height=radius*.76;
        record.plume=new THREE.Mesh(new THREE.ConeGeometry(radius*.29,height,32,12,true),new THREE.ShaderMaterial({
          vertexShader:'varying vec2 vUv;varying vec3 vN;varying vec3 vP;void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.0);vP=p.xyz;gl_Position=projectionMatrix*p;}',
          fragmentShader:'varying vec2 vUv;varying vec3 vN;varying vec3 vP;void main(){float heightFade=smoothstep(0.0,.32,vUv.y)*(1.0-smoothstep(.8,1.0,vUv.y));float softEdge=pow(abs(dot(normalize(vN),normalize(-vP))),1.6);gl_FragColor=vec4(vec3(.72,.86,1.0),heightFade*softEdge*(.055+.12*pow(.5+.5*sin(vUv.x*43.98),3.)));}',
          transparent:true,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending
        }));record.plume.position.y=-radius-height/2;mesh.add(record.plume);
      }
      this.records.push(record);
    }
  }
  update(dt,{enabled,detail,orbits,camera,hideMoon=false,labelObstacles=[],labelPlacements=[]}){
    this.days+=dt*DAYS_PER_SECOND;this.group.visible=enabled;
    for(const r of this.records){
      const a=satelliteAngle(r.data,this.days);
      r.mesh.visible=!(hideMoon&&r.data.id==='moon');
      r.mesh.position.fromArray(satellitePosition(r.data,this.days,r.distance));
      // Texture center (+X) faces the primary throughout the orbit (tidal locking).
      r.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),r.data.inclination*Math.PI/180).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),a+Math.PI));
      r.orbit.visible=orbits&&detail;r.orbit.material.opacity=r.data.id===this.selected?.28:.10;
      if (!enabled || !detail || !r.mesh.visible) r.label.hidden=true;
      if(enabled&&detail&&r.mesh.visible){
        const world=r.mesh.getWorldPosition(new THREE.Vector3()),p=world.clone().project(camera),x=(p.x*.5+.5)*innerWidth,y=(-p.y*.5+.5)*innerHeight;
        const occluded=sphereOccludes(world,this.planet.root.getWorldPosition(new THREE.Vector3()),this.planet.root.getWorldScale(new THREE.Vector3()).x,camera.position);
        const extent = Math.max(6,r.mesh.geometry.parameters.radius*r.mesh.getWorldScale(new THREE.Vector3()).x*innerHeight/(2*Math.tan(camera.fov*Math.PI/360)*world.distanceTo(camera.position)));
        const self={x:x-extent,y:y-extent,width:2*extent,height:2*extent};
        r.label.hidden=false;
        const size=labelSize(r.label),gap=extent+8;
        const offsets=[[gap,-size.height/2],[-gap-size.width,-size.height/2],[-size.width/2,gap],[-size.width/2,-gap-size.height],[gap,-size.height-9],[-gap-size.width,9]];
        const box=p.z>-1&&p.z<1&&!occluded?placeLabel({x,y},size,[...labelObstacles,...labelPlacements,self],{left:8,top:85,right:innerWidth-8,bottom:innerHeight-80},offsets):null;
        r.label.hidden=!box;
        if(box){r.label.style.transform=`translate(${Math.round(box.x)}px,${Math.round(box.y)}px)`;labelPlacements.push(box);}
        r.label.classList.toggle('active',this.selected===r.data.id);
      }
      if(r.plume && !detail) r.plume.visible=false;
      else if(r.plume){const distance=r.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position),pixels=r.mesh.geometry.parameters.radius*r.mesh.getWorldScale(new THREE.Vector3()).x*innerHeight/(2*Math.tan(camera.fov*Math.PI/360)*distance);r.plume.visible=detail&&this.plumesOn&&pixels>5;}
    }
  }
  select(id){this.selected=id;}
}

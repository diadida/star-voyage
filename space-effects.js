import * as THREE from 'three';
import {demoOrbitPosition,advanceOrbitDemo,orbitTrack} from './space-orbits.js';
import {DAYS_PER_SECOND} from './space-bodies.js';
import {photosphere,solarCorona} from './space-stellar.js';
import {placeLabel,labelSize} from './space-labels.js';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai'});
const TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const randomSeed=(seed=42)=>()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};

export const SIGNATURES={
  mercury:['撞击地貌','无大气岩石表面','掠射光下的微表面与昼夜边界'],
  venus:['浓密云幕','高层云带流动','可切换云层与雷达地表外观'],
  earth:['蓝色生命星球','云影 · 夜间灯光 · 极光','大气边缘散射与独立月球轨道'],
  mars:['红色荒原','薄大气 · 双卫星','近距离观察极冠、峡谷与地表纹理'],
  jupiter:['流动的巨行星','差异云带 · 极光 · 尘埃环','云带以不同速度缓慢流动'],
  saturn:['冰与尘的交响','分层冰环 · 行星投影','星球与光环之间的遮挡和侧光'],
  uranus:['侧躺的冰巨星','倾斜自转轴 · 细暗环','柔和的青蓝色散射与环系轮廓'],
  neptune:['深蓝色边界','风暴云带 · 稀薄环弧','缓慢流动的大气与断续环弧'],
  moon:['月海与高地','环形山 · 月背 · 同步自转','LRO 球面测绘与真实高程细节'],
  sun:['太阳系的恒星','光球 · 差异自转 · 日冕','NASA 资料支持的等离子体现象示意'],
};

export class PlanetEffects{
  constructor(planet,maps){
    this.planet=planet;this.id=planet.data.id;this.maps=maps;this.time={value:0};this.scan={value:0};this.detail={value:0};this.sun={value:new THREE.Vector3(-7,5,12).normalize()};this.cloudOffset={value:0};this.cloudOn={value:1};this.auroras=[];this.flowTime={value:0};this.flowOn=true;this.auroraOn=true;this.ringsOn=true;
    const old=planet.material.onBeforeCompile;
    const surfaceUniforms=planet.material.userData.planetUniforms;
    if(surfaceUniforms?.uCloudOffset){surfaceUniforms.uCloudOffset=this.cloudOffset;surfaceUniforms.uCloudOn=this.cloudOn;}
    planet.material.onBeforeCompile=shader=>{
      old.call(planet.material,shader);
      if(shader.uniforms.uSunDirection)shader.uniforms.uSunDirection=this.sun;
      shader.uniforms.uFxTime=this.time;shader.uniforms.uFlowTime=this.flowTime;shader.uniforms.uFxScan=this.scan;shader.uniforms.uFxDetail=this.detail;
      shader.vertexShader='varying vec2 vFxUv;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFxUv=uv;');
      shader.fragmentShader='uniform float uFxTime; uniform float uFlowTime; uniform float uFxScan; uniform float uFxDetail; varying vec2 vFxUv;\n'+shader.fragmentShader;
      if(['jupiter','saturn','venus','neptune','uranus'].includes(this.id)){
        const speed=this.id==='venus'?.016:.004;
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          #ifdef USE_MAP
            vec2 flowUv=vMapUv;
            float belt=flowUv.y*52.;
            float zone=sin(belt)+.38*sin(belt*3.4);
            // Bounded advection keeps the cloud atlas intact on long tours.
            flowUv.x+=zone*sin(uFlowTime*.022)*${speed.toFixed(4)};
            flowUv.y+=sin(flowUv.x*18.84956+uFlowTime*.06+zone)*.00065;
            vec3 weather=texture2D(map,flowUv).rgb;
            vec3 low=texture2D(map,flowUv,2.5).rgb;
            weather=max(vec3(0.),weather+(weather-low)*.38*uFxDetail);
            diffuseColor.rgb*=weather;
          #endif`);
      }
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\nfloat lonGrid=pow(1.0-abs(sin(vFxUv.x*100.53096)),28.0);float latGrid=pow(1.0-abs(sin(vFxUv.y*50.26548)),28.0);float sweep=pow(1.0-abs(sin((vFxUv.y-uFxTime*0.035)*3.14159)),24.0);float grid=max(lonGrid,latGrid)*0.35+sweep*0.6;totalEmissiveRadiance+=vec3(0.08,0.58,0.83)*grid*uFxScan;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*0.25+vec3(0.015,0.07,0.11),uFxScan*0.72);`);
    };
    planet.material.customProgramCacheKey=()=>this.id+'-physical-observatory-v3';
    if(planet.atmosphere){
      planet.atmosphere.userData.sunDirection=this.sun.value;
    }
    if(['earth','jupiter'].includes(this.id))this.addAurora();
    if(['jupiter','uranus','neptune'].includes(this.id))this.addRings();
    if(planet.ring)this.ringShadow();
  }
  addAurora(){
    for(const sign of [-1,1]){
      const mesh=new THREE.Mesh(new THREE.SphereGeometry(1.025,96,18,0,TAU,sign>0?.10:Math.PI-.39,.29),new THREE.ShaderMaterial({uniforms:{uTime:this.time,uColor:{value:new THREE.Color(this.id==='earth'?'#37cf9f':'#739cfa')},uDetail:this.detail},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform float uTime;uniform vec3 uColor;uniform float uDetail;varying vec2 vUv;void main(){float curtains=pow(0.5+0.5*sin(vUv.x*110.0+sin(vUv.x*27.0+uTime*.3)*2.0),3.0);float band=pow(sin(vUv.y*3.14159),2.0);float a=band*curtains*(.12+.08*sin(uTime*.4+vUv.x*30.0))*uDetail;gl_FragColor=vec4(uColor*1.5,a);}',transparent:true,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
      this.planet.tilt.add(mesh);this.auroras.push(mesh);
    }
  }
  addRings(){
    const group=new THREE.Group();const radii=this.id==='uranus'?[1.4,1.48,1.57,1.7,1.82,1.9,2.04]:this.id==='neptune'?[1.35,1.5,1.62,1.87,2.08]:[1.35,1.65,2.1];
    radii.forEach((r,i)=>{
      const pts=Array.from({length:240},(_,j)=>{const a=j/240*TAU;return new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r);});
      group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:this.id==='uranus'?'#b3b6af':'#8797b4',transparent:true,opacity:this.id==='jupiter'?.09:.18+i*.009})));
    });
    if(this.id==='neptune')for(let i=0;i<4;i++){
      const pts=Array.from({length:28},(_,j)=>{const a=.3+i*.5+j/28*.18;return new THREE.Vector3(Math.cos(a)*2.08,0,Math.sin(a)*2.08);});
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:'#9facc9',transparent:true,opacity:.5})));
    }
    this.planet.tilt.add(group);this.faintRings=group;
  }
  ringShadow(){
    const mat=this.planet.ring.material,uniform={value:new THREE.Vector3(-.3,.4,.8).normalize()};this.ringSun=uniform;
    mat.forceSinglePass=true;
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uRingSun=uniform;
      shader.vertexShader='varying vec3 vRingPoint;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRingPoint=vec3(position.x,0.0,-position.y);');
      shader.fragmentShader='uniform vec3 uRingSun;varying vec3 vRingPoint;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 L=normalize(uRingSun),ellipsoid=vec3(1.0,0.9020,1.0);
        vec3 origin=vRingPoint/ellipsoid,lightRay=L/ellipsoid;
        float b=dot(origin,lightRay),a=dot(lightRay,lightRay),c=dot(origin,origin)-1.0;
        float discriminant=b*b-a*c;
        float occulted=step(0.0,-b)*smoothstep(-0.035,0.035,discriminant);
        float shade=mix(1.0,0.028,occulted);
        diffuseColor.rgb*=shade;totalEmissiveRadiance*=shade;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`// Thin ice particles transmit some sunlight to the unlit face.
        float incidence=abs(normalize(uRingSun).y);
        float grazing=1.0-abs(dot(normalize(vViewPosition),normal));
        float ice=dot(diffuseColor.rgb,vec3(.33,.45,.22));
        // Single scattering and partial transmission through the thin ring.
        vec3 reflected=mix(diffuseColor.rgb,vec3(1.06,1.0,.94)*ice,.46);
        outgoingLight=outgoingLight*.65 + reflected*(.56+1.82*sqrt(incidence)+.22*grazing);
        float radius=length(vRingPoint.xz);
        float detail=1.-smoothstep(.001,.004,fwidth(radius));
        outgoingLight*=1.+detail*(.085*sin(835.*radius)+.045*sin(1800.*radius));
        outgoingLight*=1.-.11*(1.-smoothstep(.0,.035,abs(radius-1.82)));
        diffuseColor.a=1.0-pow(max(0.0,1.0-diffuseColor.a),1.0+grazing*.82);
        #include <opaque_fragment>`);
    };
  }
  update(dt,detail,sunDirection){
    this.time.value+=dt;this.detail.value=detail;this.sun.value.copy(sunDirection);
    const uniforms=this.planet.material.userData.planetUniforms;
    if(uniforms){uniforms.uSurfaceSun.value.copy(sunDirection);uniforms.uBodySun.value.copy(sunDirection).applyQuaternion(this.planet.tilt.quaternion.clone().invert()).applyQuaternion(this.planet.surface.quaternion.clone().invert());}
    if(uniforms?.uAtmosphereOn)uniforms.uAtmosphereOn.value=this.planet.atmosphere?.visible?1:0;
    if(uniforms?.uRingShadowOn)uniforms.uRingShadowOn.value=this.ringsOn?1:0;
    if(this.flowOn)this.flowTime.value+=dt;
    this.auroras.forEach(m=>{m.visible=this.auroraOn&&detail>.1;m.scale.y=this.planet.surface.scale.y;});
    if(this.planet.ring)this.planet.ring.visible=this.ringsOn;
    if(this.planet.clouds){this.cloudOffset.value=(this.planet.clouds.rotation.y-this.planet.surface.rotation.y)/TAU;this.cloudOn.value=this.planet.clouds.visible?1:0;}
    if(this.ringSun)this.ringSun.value.copy(sunDirection).applyQuaternion(this.planet.tilt.quaternion.clone().invert());
    if(this.faintRings)this.faintRings.visible=this.ringsOn&&detail>.5;
  }
  setScan(on){this.scan.value=on?1:0;}
  toggleVenus(){if(this.id!=='venus')return;this.surfaceView=!this.surfaceView;this.planet.material.map=this.maps[this.surfaceView?'venus_surface.jpg':'venus_atmosphere.jpg'];this.planet.material.needsUpdate=true;return this.surfaceView;}
}

export class SolarSystem{
  constructor(engine,select,enter,selectSun){
    this.engine=engine;this.epoch=Date.now();this.orbitSeconds=0;this.animate=true;this.sizes=[.38,.60,.66,.48,1.52,1.28,1.02,.98];this.sunRadius=2.15;this.hoverIndex=-1;this.positions=engine.planets.map((_,i)=>demoOrbitPosition(i,this.epoch,0));this.labels=[];this.orbits=new THREE.Group();this.scene=engine.scene;this.scene.add(this.orbits);
    this.lines=[];this.connectors=[];
    this.connectorSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');this.connectorSvg.classList.add('orbital-connectors');document.getElementById('orbitalLabels').append(this.connectorSvg);
    for(let i=0;i<8;i++){
      const pts=orbitTrack(i,this.epoch).map(v=>new THREE.Vector3(...v));
      const line=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:i<4?'#717e8e':'#69808f',transparent:true,opacity:.15,depthWrite:false}));this.orbits.add(line);this.lines.push(line);
      const label=document.createElement('button');label.type='button';label.className='orbital-label';label.setAttribute('aria-label','选择'+engine.planets[i].data.name);label.innerHTML=`<i></i><span><b>${engine.planets[i].data.name}</b><small>${engine.planets[i].data.en}</small></span><em>${String(i+1).padStart(2,'0')}</em>`;
      label.title='选择'+engine.planets[i].data.name+' · 双击近距离观测';
      label.addEventListener('click',()=>select(i));label.addEventListener('dblclick',()=>{select(i);enter();});document.getElementById('orbitalLabels').append(label);this.labels.push(label);
      const connector=document.createElementNS('http://www.w3.org/2000/svg','line');this.connectorSvg.append(connector);this.connectors.push(connector);
    }
    this.sunLabel=document.createElement('button');this.sunLabel.id='sunLabel';this.sunLabel.type='button';this.sunLabel.className='sun-label';this.sunLabel.setAttribute('aria-label','选择并观测太阳');this.sunLabel.innerHTML='太阳<small>SUN / 日心 ↗</small>';this.sunLabel.addEventListener('click',selectSun);document.getElementById('orbitalLabels').append(this.sunLabel);
    this.addSun();this.addBelts();
    const circle=Array.from({length:100},(_,i)=>new THREE.Vector3(Math.cos(i/100*TAU),0,Math.sin(i/100*TAU)));
    this.selectionRing=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(circle),new THREE.LineBasicMaterial({color:'#dfbf86',transparent:true,opacity:.8,depthWrite:false}));this.scene.add(this.selectionRing);
    this.solarGlow=new THREE.PointLight('#ffddb6',3.2,0,0);this.scene.add(this.solarGlow);
  }
  addSun(){
    const e=this.engine;this.sun=new THREE.Group();this.sun.rotation.z=-7.25*Math.PI/180;this.rotationDays=0;
    this.sunMaterial=photosphere(e.maps['sun.jpg']);
    this.sun.add(new THREE.Mesh(new THREE.SphereGeometry(this.sunRadius,80,48),this.sunMaterial));
    this.corona=new THREE.Mesh(new THREE.PlaneGeometry(19,19),solarCorona());this.sun.add(this.corona);
    const random=randomSeed(13);
    for(let i=0;i<7;i++){
      const a=random()*TAU,points=[],height=.12+random()*.21;
      for(let j=0;j<=28;j++){
        const t=j/28, angle=a+(t-.5)*.28, arc=Math.sin(t*Math.PI);
        const r=this.sunRadius-.03+arc*height*(1+.07*Math.sin(17*t));
        points.push(new THREE.Vector3(Math.cos(angle)*r,Math.sin(angle)*r,arc*.18*Math.cos(5*t)));
      }
      const tube=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),40,.012,5,false),new THREE.MeshBasicMaterial({color:'#ff6a21',transparent:true,opacity:.7}));this.sun.add(tube);
    }
    this.scene.add(this.sun);
  }
  addBelts(){
    this.belts=new THREE.Group();const random=randomSeed(101);
    for(const [inner,outer,count,opacity] of [[12.2,14.8,3300,.17],[31.2,34,1700,.07]]){
      const pts=[];for(let i=0;i<count;i++){const a=random()*TAU,r=inner+random()*(outer-inner);pts.push(Math.cos(a)*r,(random()-.5)*.5,Math.sin(a)*r);}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));this.belts.add(new THREE.Points(g,new THREE.PointsMaterial({color:'#a29484',size:.045,transparent:true,opacity,depthWrite:false})));
    }
    this.scene.add(this.belts);
  }
  update(dt,state,mixValue){
    const seconds = advanceOrbitDemo(this.orbitSeconds, dt, {
      animate: this.animate, paused: state.paused, speed: state.speed,
    });
    if (!this.positions.length || seconds !== this.orbitSeconds) {
      this.orbitSeconds = seconds;
      this.positions = this.engine.planets.map((_,i) => demoOrbitPosition(i, this.epoch, seconds));
    }
    this.orbits.visible=state.orbits&&mixValue<.85;this.belts.visible=mixValue<.85;this.sun.visible=mixValue<.85;this.solarGlow.intensity=(1-mixValue)*3.2;
    if(!state.paused)this.rotationDays+=dt*state.speed*DAYS_PER_SECOND;this.sunMaterial.uniforms.uDays.value=this.rotationDays;this.sunMaterial.uniforms.uTime.value=this.engine.time;this.corona.material.uniforms.uTime.value=this.engine.time;this.corona.quaternion.copy(this.engine.camera.quaternion).premultiply(this.sun.quaternion.clone().invert());
    this.lines.forEach((line,i)=>{const selected=i===state.index&&!state.sun,hovered=i===(this.handHover??this.hoverIndex);line.material.color.set(selected?'#c8aa75':hovered?'#98dcef':'#74869e');line.material.opacity=(selected?.59:hovered?.84:.26)*THREE.MathUtils.smoothstep(1-mixValue,.15,.58);});
    const selected=this.engine.planets[state.index];this.selectionRing.visible=state.mode==='galaxy'&&!state.sun&&mixValue<.2;this.selectionRing.position.copy(selected.root.position);this.selectionRing.scale.setScalar(this.sizes[state.index]*(state.index===5?2.65:1.45)+.18);this.selectionRing.quaternion.copy(this.engine.camera.quaternion);
    this.selectionRing.rotateX(Math.PI/2);
    const write=(id,value)=>{const el=document.getElementById(id);if(el&&el.textContent!==value)el.textContent=value;};
    if (this.formattedEpoch !== this.epoch) {
      this.formattedEpoch = this.epoch;
      this.epochLabel = dateFormatter.format(this.epoch);
      write('ephemerisDate', this.epochLabel);
      write('dockClock', this.epochLabel);
    }
    const minute = Math.floor(Date.now() / 60000);
    if (this.clockMinute !== minute) {
      this.clockMinute = minute;
      this.todayLabel = dateFormatter.format(minute * 60000);
    }
    const currentDay = this.epochLabel === this.todayLabel;
    const epochCaption=currentDay?'今日星图':'日期星图';
    write('orbitSimulationState',this.orbitSeconds===0&&!this.animate?epochCaption+' · JPL 近似星历':(this.animate&&!state.paused?'公转可视化':'公转已暂停')+' · 周期压缩');
    write('viewBadge',state.satellite?'卫星近观':state.mode==='planet'?'三维近观':({top:'轨道俯视',inner:'内太阳系',focus:'目标定位'}[state.homePreset]||(this.orbitSeconds===0&&!this.animate?epochCaption:'全景星图')));
    write('selectedAU',state.sun?'日心 / 恒星':this.positions[state.index].au.toFixed(2)+' AU');write('motionScale',state.satellite?'定格近观 · 拖动旋转':state.mode==='galaxy'?'公转 '+state.speed+'× · 周期经过压缩':'自转/卫星：1 秒 ≈ '+state.speed+' 小时');
  }
  updateLabels(state,mixValue){
    if (mixValue >= .2) {
      if (!this.labelsHidden) {
        this.screen = [];
        this.sunLabel.hidden = true;
        this.labels.forEach((label, i) => {
          label.hidden = true;
          this.connectors[i].style.display = 'none';
        });
        this.labelsHidden = true;
      }
      return;
    }
    this.labelsHidden = false;
    const camera=this.engine.camera,w=innerWidth,h=innerHeight,placed=this.engine.labelPlacements||[],obstacles=this.engine.labelObstacles||[],bounds={left:8,top:85,right:w-8,bottom:h-80};camera.updateMatrixWorld();
    const order=[state.index,...this.engine.planets.map((_,i)=>i).filter(i=>i!==state.index)];
    const bodies=this.engine.planets.map((planet,i)=>{
      const projected=planet.root.position.clone().project(camera),x=(projected.x*.5+.5)*w,y=(-projected.y*.5+.5)*h;
      const radius=Math.max(6,planet.root.scale.x*(i===5?2.27:1)*h/(2*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(planet.root.position)));
      return {x,y,radius,visible:projected.z>-1&&projected.z<1};
    });
    const bodyObstacles=bodies.filter(body=>body.visible).map(body=>({x:body.x-body.radius,y:body.y-body.radius,width:body.radius*2,height:body.radius*2}));
    const sun=new THREE.Vector3().project(camera),sx=(sun.x*.5+.5)*w,sy=(-sun.y*.5+.5)*h;
    const sunRadius=Math.max(14,(this.sunRadius??2.15)*h/(2*Math.tan(camera.fov*Math.PI/360)*camera.position.length()));
    const sunBody={x:sx-sunRadius,y:sy-sunRadius,width:sunRadius*2,height:sunRadius*2};
    this.sunLabel.hidden=false;
    const sunSize=labelSize(this.sunLabel,{width:84,height:40}),sunBox=sun.z>-1&&sun.z<1?placeLabel({x:sx,y:sy},sunSize,[...obstacles,...placed,...bodyObstacles,sunBody],bounds,[[sunRadius+8,16],[-sunSize.width-sunRadius-8,16],[8,sunRadius+10],[8,-sunRadius-sunSize.height-10]]):null;
    this.sunLabel.hidden=!sunBox;
    if(sunBox){this.sunLabel.style.transform=`translate(${Math.round(sunBox.x)}px,${Math.round(sunBox.y)}px)`;placed.push(sunBox);}
    this.sunLabel.classList.toggle('selected',state.sun);this.sunLabel.setAttribute('aria-pressed',String(state.sun));
    this.screen = bodies;
    for(const i of order){
      const { x, y, radius } = bodies[i], label = this.labels[i];
      const active = i === state.index;
      const visible = bodies[i].visible && x>8 && x<w-20 && y>100 && y<h-110;
      label.hidden=!visible;if(!visible){this.connectors[i].style.display='none';continue;}
      const size=labelSize(label,{width:108,height:41});
      const side=radius+10, above=-size.height-radius-10;
      const offsets=[[side,-size.height/2],[-size.width-side,-size.height/2],[-size.width/2,above],[-size.width/2,side],
        [6,above],[-size.width-6,above],[6,side],[-size.width-6,side],
        [side,-size.height-22],[-size.width-side,22],[side,22],[-size.width-side,-size.height-22],
        [10,above-38],[-size.width-10,side+38]];
      for(const distance of [68,108,148])offsets.push([12,-size.height-radius-distance],[-size.width-12,-size.height-radius-distance],[12,radius+distance],[-size.width-12,radius+distance],[radius+distance,-size.height/2],[-size.width-radius-distance,-size.height/2]);
      const box=placeLabel({x,y},size,[...obstacles,...placed,...bodyObstacles,sunBody],bounds,offsets);
      label.hidden=!box;this.connectors[i].style.display=box?'':'none';if(!box)continue;
      label.style.transform=`translate(${Math.round(box.x)}px,${Math.round(box.y)}px)`;label.classList.toggle('selected',active&&!state.sun);label.classList.toggle('hovered',i===(this.handHover??this.hoverIndex));label.setAttribute('aria-pressed',String(active&&!state.sun));placed.push(box);
      const line=this.connectors[i];line.setAttribute('x1',x);line.setAttribute('y1',y);line.setAttribute('x2',Math.max(box.x,Math.min(x,box.x+box.width)));line.setAttribute('y2',Math.max(box.y,Math.min(y,box.y+box.height)));line.style.stroke=active?'#f6cf8caa':'#a3b7d17d';
    }
  }
  // Project the real LineLoop vertices on demand at hand-tracking frequency.
  // Work in CSS pixels so the selection tolerance is independent of pixel ratio.
  handPick(x,y,width,height,previous=null) {
    if (this.pickSun(x,y)) return 'sun';
    let nearest=null, best=Infinity;
    this.screen?.forEach((body,i)=>{
      if (!body.visible) return;
      const d=Math.hypot(x-body.x,y-body.y);
      if(d<best && d<Math.max(18,body.radius+8)) {nearest=i;best=d;}
    });
    if(nearest!==null || !this.orbits.visible) return nearest;
    const camera=this.engine.camera;
    const projection=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const point=new THREE.Vector3();
    best=width<700 ? 10 : 13;
    this.lines.forEach((line,i)=>{
      if (!line.visible) return;
      const vertices=line.geometry.attributes.position;
      const matrix=new THREE.Matrix4().multiplyMatrices(projection,line.matrixWorld);
      let ax,ay,visible=false;
      for(let j=0;j<=vertices.count;j++){
        point.fromBufferAttribute(vertices,j%vertices.count).applyMatrix4(matrix);
        const bx=(point.x+1)*width/2,by=(1-point.y)*height/2;
        const front=point.z>=-1 && point.z<=1;
        if(visible && front) {
          const dx=bx-ax,dy=by-ay;
          const t=THREE.MathUtils.clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1);
          const distance=Math.hypot(x-ax-t*dx,y-ay-t*dy)-(previous===i?3:0);
          if(distance<best){best=distance;nearest=i;}
        }
        ax=bx;ay=by;visible=front;
      }
    });
    return nearest;
  }
  pick(x,y){
    let index=-1,distance=52;
    this.screen?.forEach((p,i)=>{if(!p.visible)return;const d=Math.hypot(p.x-x,p.y-y);if(d<distance){distance=d;index=i;}});
    this.labels.forEach((label,i)=>{if(label.hidden)return;const r=label.getBoundingClientRect();if(x>=r.left-8&&x<=r.right+8&&y>=r.top-8&&y<=r.bottom+8)index=i;});
    return index;
  }
  pickSun(x,y){
    const p=new THREE.Vector3().project(this.engine.camera),sx=(p.x*.5+.5)*innerWidth,sy=(-p.y*.5+.5)*innerHeight;
    const d=this.engine.camera.position.length(),r=Math.max(14,(this.sunRadius??2.15)*innerHeight/(2*Math.tan(this.engine.camera.fov*Math.PI/360)*d));
    return p.z>-1&&p.z<1&&Math.hypot(x-sx,y-sy)<r+5;
  }
  setDate(time){
    if(!Number.isFinite(time))return false;
    this.orbitSeconds=0;this.epoch=time;this.animate=false;
    this.lines.forEach((line,i)=>{
      const geometry=new THREE.BufferGeometry().setFromPoints(orbitTrack(i,time).map(v=>new THREE.Vector3(...v)));
      line.geometry.dispose();line.geometry=geometry;
    });
    this.positions=Array.from({length:8},(_,i)=>demoOrbitPosition(i,time,0));
    return true;
  }
  resetDate(){this.setDate(Date.now());}
}

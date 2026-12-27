// Browser entry point: bind UI, navigation and gestures to one scene.
import { bindCinema } from './space-cinema.js';
import { partialMaps } from './space-satellites.js';
import { Universe } from './space-scene.js';
import { loadSceneAssets, textureRoot } from './space-assets.js';
import { SIGNATURES } from './space-effects.js';
import { GestureClient } from './gesture-client.js';
import { GestureIntent, UIHoldIntent, StarIntent, FingerPointer, ReturnIntent } from './gesture-intent.js';
import { SCIENCE, scienceSource } from './space-science.js';
import { SUN, MOON, PLANETS, ROTATION_DAYS, satellitesFor, currentBody } from './space-bodies.js';
import { SpaceAudio } from './space-audio.js';
import { AtlasExplorer } from './space-explore.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;

const state = {
  mode: "galaxy",
  homePreset: 'overview',
  index: 5,
  moon: false,
  satellite: null,
  sun:false,
  science:false,
  scienceTab:0,
  axes:false,
  layers:false,
  scatter: false,
  paused: false,
  orbits: true,
  gestureMode: "rotate",
  homeGestureMode: "select",
  scan: false,
  manualUntil: 0,
  transitionUntil: 0,
  speed: 1,
  meteors: false,
  touring: false,
  immersive: false,
};
let engine, toastTimer;
const activeBody = () => currentBody(state);

function notify(message, duration = 3200) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), duration);
}

const tabs = PLANETS.map((p, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "planet-tab";
  button.id = "tab-" + p.id;
  button.role = "tab";
  button.setAttribute("aria-label", p.name + " " + p.en);
  button.innerHTML = `<span class="planet-tab-number">${String(i + 1).padStart(2, "0")}</span><span class="planet-thumbnail ${p.id}" style="background-image:url('${textureRoot + p.map}')" aria-hidden="true"></span><span class="planet-tab-label"><strong>${p.name}</strong><small>${p.en}</small></span>`;
  button.addEventListener("click", () => selectPlanet(i));
  $("planetNav").append(button);
  return button;
});

function updatePlanet() {
  const p = activeBody(),home=state.sun?SUN:PLANETS[state.index];
  document.body.classList.toggle('studying', !!state.satellite);
  $("selectionIndex").innerHTML = state.sun?'☉ <b>/ STAR</b>':String(state.index + 1).padStart(2, "0") + " <b>/ 08</b>";
  $('homeDistanceLabel').textContent=state.sun?'太阳系的恒星':'距太阳';
  $('breadcrumbBody').textContent=p.name;$('dockTitle').textContent=p.name;
  $('viewBadge').textContent=state.mode==='planet'?'三维近观':'自由星图';
  $('closeupTab').classList.toggle('active',state.mode==='planet');
  $('orbitTab').classList.toggle('active',state.mode==='galaxy'&&state.homePreset==='top');
  $('galaxyTab').classList.toggle('active',state.mode==='galaxy'&&state.homePreset!=='top');
  for (const [id, text] of Object.entries({
    homeName: home.name,
    homeEnglish: home.en,
    homeDescription: home.short,
    detailEnglish: p.en,
    detailName: p.name,
    detailDescription: p.description,
    detailType:
      (state.sun?'STAR':state.moon?'NATURAL SATELLITE': ["mercury", "venus", "earth", "mars"].includes(p.id)
        ? "TERRESTRIAL PLANET"
        : p.type === "气态巨行星"
          ? "GAS GIANT"
          : "ICE GIANT") +
      " · " +
      p.type,
    diameter: p.diameter,
    period: p.period,
    distance: p.distance,
    detailNote: p.note,
    sceneCaptionName: p.name + " / " + p.en,
  }))
    $(id).textContent = text;
  tabs.forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === state.index&&!state.moon&&!state.sun));
    tab.tabIndex = i === state.index ? 0 : -1;
  });
  const signature=SIGNATURES[p.id];
  $('signatureTitle').textContent=signature[0];$('signatureTags').textContent=signature[1];$('signatureDescription').textContent=signature[2];
  $('venusSurface').hidden=p.id!=='venus';
  $('distanceLabel').innerHTML=state.sun?'光球温度 <span>PHOTOSPHERE</span>':state.moon?'距地球 <span>FROM EARTH</span>':'距太阳 <span>FROM THE SUN</span>';
  $('distanceUnit').textContent=state.sun?'°C':state.moon?'km':'百万 km';
  $('periodLabel').innerHTML=state.sun?'差异自转 <span>ROTATION</span>':'公转周期 <span>ORBITAL PERIOD</span>';
  $('sunNav').setAttribute('aria-pressed',String(state.sun));
  $('scanButton').hidden=$('lightButton').hidden=state.sun;
  document.body.dataset.sun=String(state.sun);
  document.body.dataset.moon=String(state.moon);
  $('moonNavigation').hidden=!state.moon;
  $('bodyMotion').textContent=state.mode==='galaxy'?'八大行星绕日公转 · 演示周期压缩':state.sun?'太阳 · 差异自转 25–36 天':p.name+' · 自转 '+Math.abs(ROTATION_DAYS[p.id]).toFixed(ROTATION_DAYS[p.id]>2?2:3)+' 天'+(['venus','uranus'].includes(p.id)?' · 逆向':state.moon?' · 同步自转':'');
  updateSystemPanel();
  renderScience();
  updateLayersPanel();
  if (state.satellite) {
    const moon=state.satellite;
    const info={
      detailName:moon.name, detailEnglish:moon.en,
      detailType:p.name+'的天然卫星',signatureTags:moon.note,
      diameter:(moon.radius*2).toLocaleString('zh-CN',{maximumFractionDigits:2}),
      period:moon.period.toLocaleString('zh-CN',{maximumFractionDigits:5}),
      distance:moon.distance.toLocaleString('zh-CN'), distanceLabel:'距'+p.name, distanceUnit:'km',
      periodLabel:'绕行周期',breadcrumbBody:moon.name,dockTitle:moon.name,
      bodyMotion:p.name+'卫星系统',motionScale:'定格近观 · 拖动旋转',
    };
    for(const [id,text] of Object.entries(info)) $(id).textContent=text;
    $('diameter').closest('div').querySelector('dt').textContent='参考直径';
    document.title=moon.name+' · 星河漫游';
    return;
  }
  $('diameter').closest('div').querySelector('dt').textContent='赤道直径';
  document.title =
    (state.mode === "planet" ? p.name + " · " : "") +
    "星河漫游 · The Celestial Atlas";
}

function setScience(open){state.science=open;$('sciencePanel').hidden=!open;document.body.classList.toggle('science-open',open);$('scienceButton').setAttribute('aria-expanded',String(open));if(open)renderScience();}
function setLayers(open){state.layers=open;$('layersPanel').hidden=!open;document.body.classList.toggle('layers-open',open);$('layersButton').setAttribute('aria-expanded',String(open));if(open)updateLayersPanel();}
function updateLayersPanel(){
  if(!engine)return;const p=engine.activePlanet(),list=$('layersList');list.replaceChildren();$('layersTitle').textContent=p.data.name+' · 观测图层';
  const row=(label,note,on,action)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed',String(on));b.innerHTML='<span>'+label+'<small>'+note+'</small></span><i>'+(on?'开启':'关闭')+'</i>';b.addEventListener('click',()=>{action();updateLayersPanel();});list.append(b);};
  if(p.clouds)row('云层','独立于地表缓慢移动的云幕',p.clouds.visible,()=>p.clouds.visible=!p.clouds.visible);
  if(p.data.id==='earth')row('国际空间站','120 秒慢速绕行 · 可定格近观',engine.station.enabled,()=>{engine.station.enabled=!engine.station.enabled;if(!engine.station.enabled&&engine.station.inspecting)engine.stationView();});
  if(p.data.id==='saturn')row('土卫二南极冰羽流','淡雾状喷流示意，靠近时显示',p.satellites.plumesOn,()=>p.satellites.plumesOn=!p.satellites.plumesOn);
  if(p.nightStrength)row('夜间灯光','只在太阳背光一侧显示',p.nightStrength.value>0,()=>p.nightStrength.value=1-p.nightStrength.value);
  if(state.sun)row('日冕辉光','太阳外层稀薄大气的示意',p.corona.visible,()=>p.corona.visible=!p.corona.visible);
  if(p.atmosphere)row('大气边缘','太阳照明下的边缘散射',p.atmosphere.visible,()=>p.atmosphere.visible=!p.atmosphere.visible);
  if(p.effects.auroras.length)row('极光','基于真实现象的动态示意',p.effects.auroraOn,()=>p.effects.auroraOn=!p.effects.auroraOn);
  if(['venus','jupiter','saturn','uranus','neptune'].includes(p.data.id))row('云带流动','纬度差异流速的视觉模型',p.effects.flowOn,()=>p.effects.flowOn=!p.effects.flowOn);
  if(p.ring||p.effects.faintRings)row('行星环','独立的环系几何与光照',p.effects.ringsOn,()=>p.effects.ringsOn=!p.effects.ringsOn);
  if(state.moon && engine.maps.moonRelief)row('真实地形起伏','LRO / LOLA 测高数据',p.material.displacementScale>0,()=>{const on=p.material.displacementScale>0;p.material.displacementScale=on?0:(engine.maps.moonRelief.maxKm-engine.maps.moonRelief.minKm)/1737.4;p.material.displacementBias=on?0:engine.maps.moonRelief.minKm/1737.4;p.material.normalScale.setScalar(on?0:1.2);});
  row('自转参考线','轴向与随球体转动的参考经线',state.axes,()=>{state.axes=!state.axes;$('axisButton').setAttribute('aria-pressed',String(state.axes));});
}
function scienceTab(index){state.scienceTab=(index+4)%4;renderScience();}
function renderScience(){
  const p=activeBody(),s=SCIENCE[p.id];if(!s)return;
  $('scienceName').textContent=p.name+'档案';$('scienceTag').textContent=s.tag;
  document.querySelectorAll('[data-science-tab]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.scienceTab)===state.scienceTab)));
  const list=$('scienceContent');list.replaceChildren();list.scrollTop=0;
  const card=(title,text)=>{const a=document.createElement('article'),h=document.createElement('h3'),body=document.createElement('p');h.textContent=title;body.textContent=text;a.append(h,body);list.append(a);};
  if(state.scienceTab===0){
    card(s.question,s.answer);
    const dl=document.createElement('dl');dl.className='science-metrics';
    const metrics=state.sun?[['直径',p.diameter+' km'],['赤道自转','约25天'],['极区自转','约36天'],['光球温度','约5,500°C']]:[['直径',p.diameter+' km'],['公转',p.period+' 地球日'],[state.moon?'平均地月距离':'平均日距',p.distance+(state.moon?' km':' 百万 km')],['恒星自转',Math.abs(ROTATION_DAYS[p.id]).toFixed(3)+' 天']];
    for(const [label,value] of metrics){const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;row.append(dt,dd);dl.append(row);}list.append(dl);
    card('边看边理解',state.sun?'打开自转轴与参考经线，或在观测图层中开关日冕；加快时间可观察不同纬度的差异自转。':'切换右侧光照、打开自转轴与参考经线，或进入卫星系统，观察数据对应的三维现象。');
  }else if(state.scienceTab===1){s.environment.forEach(x=>card(...x));}
  else if(state.scienceTab===2){
    card('自转方向与周期',(ROTATION_DAYS[p.id]<0?'金星和天王星具有逆向自转。':'此天体具有自转运动。')+'本站以实测恒星周期决定相对转速，默认 1 秒推进 1 小时，按 T 可调整倍率。');
    card(state.moon?'同步自转':'自转轴倾斜',state.moon?'在地月系统中，月球自转与公转使用相同周期，使近似同一面始终朝向地球。':'轴倾角约 '+p.tilt+'°。参考线展示轴向与随球体一起转动的经线；初始经度为演示，并非实时定向测量。');
    card('轨道与展示尺度',state.moon?'地月距离与大小经过展示调整；月球近景可以自由查看近月面、月背与极区。':'「今日星图」按日期的 JPL 近似星历定位。总览公转演示压缩各行星周期，方便看清绕日运动，并非同一真实时间尺度。天然卫星周期采用实测值；ISS 单独采用 120 秒一周的慢速演示。');
  }else{s.history.forEach(x=>card(...x));
    const observation=p.id==='jupiter'?['./assets/nasa/jupiter_cassini.jpg','卡西尼在 2000 年飞掠时采集的木星观测，制成圆柱投影拼接图。NASA / JPL / Space Science Institute。','https://science.nasa.gov/photojournal/cassinis-best-maps-of-jupiter-cylindrical-map/']:p.id==='earth'?['./assets/nasa/earth_bmng.jpg','蓝色弹珠：2004 年 12 月全球地表拼接。NASA Earth Observatory。近景使用此图，云层单独绘制；非实时天气。','https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/']:null;
    if(observation){const fig=document.createElement('figure'),a=document.createElement('a'),img=document.createElement('img'),caption=document.createElement('figcaption');img.src=observation[0];img.alt=observation[1];img.loading='lazy';a.href=observation[2];a.target='_blank';a.rel='noopener';a.append(img);caption.textContent=observation[1];fig.append(a,caption);list.append(fig);}
    card('看待这些画面','贴图来自观测拼接，部分区域可能缺测或补全；云带流动、极光和喷流是基于真实现象的演示，不是实时观测。');}
  $('sciencePage').textContent=String(state.scienceTab+1).padStart(2,'0')+' / 04';$('scienceSource').href=scienceSource(p.id);
}

function updateSystemPanel(){
  const p=activeBody(),moons=satellitesFor(p.id),panel=$('systemPanel'),list=$('systemList');
  panel.hidden=state.mode!=='planet';panel.dataset.lunar=String(state.moon);list.replaceChildren();
  $('systemTitle').textContent=state.sun?'恒星档案':state.moon?'月球观测':p.id==='earth'?'地月与空间站':'天然卫星';
  $('systemEyebrow').textContent=state.sun?'OUR STAR / NASA':state.moon?'LUNAR EXPLORER / LRO':'NATURAL SATELLITES';
  $('moonViews').hidden=!state.moon;
  $('systemView').hidden=!state.moon&&!moons.length;
  $('systemView').textContent=state.satellite?'返回'+p.name+' ↩':state.moon?'地月同步自转演示 ↗':'卫星系统全景 ↗';
  $('systemSummary').textContent=state.sun?'光球 · 日冕 · 差异自转':state.moon?'27.32 天同步自转 · 29.53 天月相周期':moons.length?'已展示 '+moons.length+' 颗代表性卫星':'没有天然卫星';
  $('systemInfo').textContent=state.sun?'核心的核聚变持续供应能量。本页不是实时太阳活动。':state.moon?'月海是古老的玄武岩平原；月背也会经历白天与黑夜。':p.id==='earth'?(engine?.station.inspecting?'ISS 已定格放大，可旋转、缩放观察；点击恢复绕行返回地球全景。':'地球旁的小型航天器是 ISS 国际空间站，已改为 120 秒慢速绕行。点击 ISS 可定格放大。'):moons.length?'点选一颗卫星，放大旋转查看。':'水星与金星均无天然卫星。';
  $('systemNote').innerHTML=state.sun?'赤道约 25 天 · 极区约 36 天<br>表面纹理与日冕为示意，非实时观测':state.moon?'LRO / LROC 球面贴图 · LOLA 高程<br>自由观察角度，非当前月相预报':'代表性卫星 · 大小和轨道距离经过调整<br>周期采用实测值，相位为演示';
  if(state.satellite){
    const s=state.satellite;
    $('systemTitle').textContent=p.name+'卫星';
    $('systemSummary').textContent=partialMaps.has(s.id)?'网格表示影像缺测区':s.name+' · '+s.note;
    $('systemInfo').textContent='半径 '+s.radius.toLocaleString('zh-CN')+' km · 绕行 '+s.period+' 天。'+(s.irregular?'形状与凹坑为示意。':s.id==='titan'?'橙色雾霾为示意。':s.id==='enceladus'?'影像部分缺测，冰羽流为示意。':'表面影像来自 NASA/JPL。');
  }
  for(const s of moons){
    const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',s.id==='moon'?'详细观测月球':'近观'+s.name);
    const selected=state.satellite?.id===s.id;
    b.setAttribute('aria-pressed',String(selected));b.classList.toggle('active',selected);
    b.innerHTML=s.name+'<small>'+s.en+(s.id==='moon'?' ↗':'')+'</small>';
    b.addEventListener('click',()=>{
      if(s.id==='moon'){enterMoon();return;}
      features.stopTour();
      setLayers(false);setScience(false);
      engine.inspectSatellite(s);
      updatePlanet();
      gestures.resetSelection();setGestureMode('rotate');
      $('detailName').focus({preventScroll:true});
    });list.append(b);
  }
  if(p.id==='earth'){
    const b=document.createElement('button');b.type='button';b.id='stationView';b.setAttribute('aria-label',engine?.station.inspecting?'恢复国际空间站绕行':'定格放大观测国际空间站');b.setAttribute('aria-pressed',String(!!engine?.station.inspecting));b.innerHTML=engine?.station.inspecting?'恢复绕行<small>ISS ↩</small>':'空间站近观<small>ISS ↗</small>';b.addEventListener('click',()=>engine?.stationView());list.append(b);
  }
}

function enterMoon(){
  if(!engine)return;
  state.satellite=null;
  engine.prepareMoonEntry();features.stopTour();state.index=2;state.sun=false;state.moon=true;
  if(state.mode==='galaxy')enterPlanet();else{engine.setMode('planet',true);updatePlanet();}
  gestures.resetSelection();setGestureMode('rotate');$('navigationHint').textContent='月球独立观测 · 可返回地球或总览';
  $('detailName').focus({preventScroll:true});
}

function selectPlanet(index) {
  state.satellite=null;
  state.sun=false;
  state.moon=false;
  state.index = (index + PLANETS.length) % PLANETS.length;
  state.manualUntil = performance.now() + 650;
  updatePlanet();
  engine?.select(state.index);
  gestures.chooseBody(state.index);
  if (state.mode === "planet") setGestureMode("rotate");
}
function selectSun(){
  if(!engine)return;
  state.satellite=null;
  const already=state.sun;state.sun=true;state.moon=false;features.stopTour();gestures.chooseBody('sun');updatePlanet();state.manualUntil=performance.now()+500;
  if(state.mode==='planet')engine.setMode('planet',true);else if(already)enterPlanet();
}

function enterPlanet(fromGesture = false) {
  if (!engine || state.mode === "planet") return;
  gestures.explicitChoice=null;
  state.mode = "planet";
  document.body.dataset.mode = "planet";
  $("homePanel").hidden = true;
  $("detailPanel").hidden = false;
  $("detailEffects").hidden=false;
  $("viewControls").hidden = false;
  $("navigationHint").textContent = "点击其他行星，可直接切换观察";
  $("galaxyTab").classList.remove("active");
  setGestureMode("rotate");
  gestures.waitRelease = fromGesture;
  gestures.resetSelection();
  engine.setMode("planet");
  updatePlanet();
  if(!state.moon&&!engine.reducedMotion.matches)$("transitionFlash").classList.add("active");
  setTimeout(() => $("transitionFlash").classList.remove("active"), 600);
  $("detailName").focus({ preventScroll: true });
}

function goHome() {
  if (state.mode === "galaxy") {engine?.homePreset('overview');return;}
  state.satellite=null;
  state.mode = "galaxy";
  setScience(false);
  setLayers(false);
  state.moon=false;
  document.body.dataset.mode = "galaxy";
  $("homePanel").hidden = false;
  $("detailPanel").hidden = true;
  $("detailEffects").hidden=true;
  $("viewControls").hidden = false;
  $("navigationHint").textContent = "按距太阳由近及远 · 点选场景标签自由探索";
  $("galaxyTab").classList.add("active");
  gestures.resetSelection();
  gestures.waitRelease = true;
  state.homeGestureMode="select";
  setGestureMode("select");
  engine.setMode("galaxy");
  updatePlanet();
  updateHint();
  $("enterPlanet").focus({ preventScroll: true });
}

function setScatter(scatter) {
  state.scatter = scatter;
  $("scatterButton").setAttribute("aria-pressed", String(scatter));
  $("scatterText").textContent = scatter ? "聚拢星河" : "散开星尘";
  $("scatterButton").setAttribute("aria-label", $("scatterText").textContent);
}

function togglePause() {
  state.paused = !state.paused;
  $("pauseButton").setAttribute("aria-pressed", String(state.paused));
  $("pauseText").textContent = state.paused ? "恢复运动" : "暂停运动";
  $("pauseButton").setAttribute("aria-label", $("pauseText").textContent);
  $("pauseIcon").innerHTML = state.paused
    ? '<path d="m6 4 10 6-10 6z"/>'
    : '<path d="M7 4v12m6-12v12"/>';
}

function setGestureMode(mode){
  gestures.cancelReturn();
  if(state.mode==='galaxy')state.homeGestureMode=mode;
  else state.gestureMode=mode==='select'?'rotate':mode;
  gestures.previous=null;gestures.zoomSmooth=null;
  if(gestures.star.locked!==null)gestures.explicitChoice=null;
  gestures.star.reset();
  $('selectMode').textContent='选星';
  gestures.highlight();
  $('aimCaption').hidden=true;
  $('enterPlanetLabel').textContent='近距离观测';
  const active=state.mode==='galaxy'?state.homeGestureMode:state.gestureMode;
  $('selectMode').hidden=state.mode!=='galaxy';
  for(const name of ['select','rotate','pan','zoom']){$(name+'Mode').classList.toggle('active',name===active);$(name+'Mode').setAttribute('aria-pressed',String(name===active));}
  $('gestureModeName').textContent={select:'指向选星',rotate:'旋转视角',pan:'自由平移',zoom:'两指缩放'}[active];
  $('gestureModeHelp').textContent=active==='select'?'指向行星、轨道或名称，锁定后捏合':active==='pan'?'张掌移动平移 · 指向按钮捏合确认':active==='rotate'?'捏合 0.24 秒或比 V 进入缩放':'两指拉开拉近、合拢拉远 · V 返回旋转';
  updateHint();
}
function updateHint(){
  const active=gestures.phase==='on',home=state.mode==='galaxy',mode=home?state.homeGestureMode:state.gestureMode;
  if(active && home && mode==='select' && gestures.star.locked!==null) {
    $('hintText').textContent='任意位置捏合 0.55 秒进入 · 握拳 0.65 秒重选';
    return;
  }
  if(state.satellite&&!active){$('hintText').textContent='定格近观 · 拖动旋转 · 滚轮缩放 · Esc 返回母星';return;}
  if(active){
    const help={select:'指向星球或轨道 0.3 秒 · 捏合 0.55 秒进入',pan:'张掌平移 · 指向按钮捏合确认',
      zoom:'两指开合缩放 · V 切换旋转',rotate:'移掌旋转视角 · 捏合或 V 进入缩放'};
    $('hintText').textContent=help[mode]+(home?'':' · 点赞 1 秒返回总览');
  }else{
    $('hintText').textContent=home?'拖动环绕 · 右键平移 · 滚轮推进 · 双击近观':'拖动旋转 · 滚轮缩放 · D 科普 · L 图层 · Esc 返回';
  }
}

class GestureController {
  constructor() {
    this.phase = "off";
    this.frame = 0;
    this.lastSeen = 0;
    this.client = new GestureClient(document.querySelector('meta[name="session-key"]').content);
    this.intent=new GestureIntent();
    this.returnIntent=new ReturnIntent();
    this.uiIntent=new UIHoldIntent();
    this.star=new StarIntent();
    this.pointer=new FingerPointer();
    this.resetSelection();
  }
  status(text, phase = this.phase) {
    $("status").textContent = text;
    $("status").dataset.state = phase;
  }
  coach(title, hint, stage='ready', fraction=0) {
    const set = (id,text) => { if ($(id).textContent!==text) $(id).textContent=text; };
    if(this.phase==='on'||this.phase==='loading')set('status',title+' · '+hint);
    set('handAction',title);
    set('handInstruction',hint);
    set('gestureModeName',title);
    set('gestureModeHelp',hint);
    const percent=Math.round(fraction*100)+'%';
    set('handPercent',fraction>0?percent:'');
    $('previewPanel').dataset.stage=stage;
    $('handFill').style.width=percent;
    this.progress(fraction);
    $('modeProgress').style.width=percent;
    $('handCursor').classList.toggle('aiming',stage==='aim');
    const caption=$('aimCaption');
    caption.hidden=!['aim','locked','confirm'].includes(stage) || $('handCursor').hidden;
    if(!caption.hidden) {
      set('aimCaption',stage==='confirm'?title+' · '+percent:title);
      caption.dataset.stage=stage;
      const x=parseFloat($('handCursor').style.left),y=parseFloat($('handCursor').style.top);
      caption.style.left=clamp(x+(x>innerWidth-210?-186:34),6,innerWidth-160)+'px';
      caption.style.top=clamp(y-15,8,innerHeight-38)+'px';
    }
  }
  highlight(id=null) {
    if(engine) engine.solar.handHover=typeof id==='number'?id:null;
    if(this.highlightId===id)return;
    this.highlightId=id;
    this.highlighted?.forEach(el=>el.classList.remove('hand-aim'));
    this.highlighted=id===null?[]:id==='sun'?[$('sunNav'),$('sunLabel')]:[tabs[id],engine.solar.labels[id]];
    this.highlighted.forEach(el=>el.classList.add('hand-aim'));
  }
  refresh() {
    const live=this.phase==='on'||this.phase==='loading';
    document.body.classList.toggle('hand-live',live);
    $('cameraButtonText').textContent = {
      off: '开启手势探索', loading: '取消开启', on: '关闭手势探索', error: '重试开启手势',
    }[this.phase];
    $('cameraButton').title=live?'关闭摄像头和手势识别':'开启本机手势识别和镜像预览';
    $('cameraButton').setAttribute('aria-pressed',String(this.phase==='on'));
    $('previewButton').hidden=!live;
    $('restorePreview').hidden=!live||!$('previewPanel').hidden;
    updateHint();
  }
  preview(show) {
    $('previewPanel').hidden = !show;
    state.handPreview=show;
    if(engine?.mobile && !engine.portrait && !engine.flight?.opening)engine.resizeProjection();
    document.body.classList.toggle('hand-preview',show);
    $('previewButton').setAttribute('aria-expanded',String(show));
    $('previewButton').textContent=show?'收起预览':'识别预览';
    $('restorePreview').hidden=show||!['on','loading'].includes(this.phase);
    if(!show) this.clearImage();
  }
  clearImage() {
    $('previewImage').hidden=true;
    $('previewImage').removeAttribute('src');
    $('previewLoading').hidden=false;
  }
  chooseBody(id) {
    this.explicitChoice=state.mode==='galaxy' && !engine?.portrait?id:null;
    const active=this.phase==='on' && this.explicitChoice!==null;
    if(active && state.homeGestureMode!=='select')setGestureMode('select');
    this.resetSelection(active?id:null);
  }
  resetSelection(locked=null) {
    this.cancelReturn();
    this.intent.reset();
    if (locked!==null) this.explicitChoice=locked;
    this.star.reset(locked);
    $('selectMode').textContent=locked===null?'选星':'重选';
    if(this.phase==='on')updateHint();
    this.highlight();
    this.zoomSmooth=null;
    this.previous=null;
    this.zoomAnchor=null;
    this.poseSince=0;
    this.lastPose='';
    $('enterPlanetLabel').textContent=locked===null?'近距离观测':'捏合进入'+activeBody().name;
    this.progress(0);
    $('modeProgress').style.width='0%';
    $('aimCaption').hidden=true;
  }
  clearTracking() {
    const retain=this.phase==='on' && state.mode==='galaxy' && state.homeGestureMode==='select';
    this.resetSelection(retain?this.star.locked:null);
    this.pointer.reset();
    this.uiIntent.reset();
    this.uiTarget?.classList.remove('gesture-target');
    this.uiTarget=null;
    this.scrollRegion=this.scrollY=null;
    this.waitRelease=true;
    if(engine)engine.gravityTarget=0;
    $('handCursor').hidden=true;
    $('previewPanel').dataset.hand='false';
    $('handPose').textContent='未检测到手';
    this.coach('请举起一只手','手掌完整入镜 · 画面仅在本机处理');
  }
  start() {
    if (!this.client.ready) {
      this.status("请运行「启动星河漫游.bat」后开启手势", "error");
      notify("请先运行「启动星河漫游.bat」，通过本地服务打开页面。", 6000);
      return;
    }
    this.phase = "loading";
    this.frame = 0;
    this.waitRelease = true;
    this.lastSeen=0;
    this.missing=false;
    this.clearTracking();
    if (state.mode==='galaxy') setGestureMode('select');
    this.preview(true);
    this.refresh();
    this.coach('正在启动镜头','画面和手部识别仅在本机处理');
    $('handPose').textContent='正在连接';
    this.status("正在准备本地手部识别…");
    return this.client.start({
      preview: () => !$("previewPanel").hidden && !document.hidden && !state.immersive,
      onPacket: (result) => this.receive(result),
      onDisconnect: (stage) => this.stop("error", stage === "start"
        ? "本地服务未连接，请确认 Python 程序仍在运行。"
        : "手势连接中断，请重试；鼠标操作仍可使用。"),
    });
  }
  stop(phase = "off", message = "鼠标与键盘已就绪", send = true) {
    const running = this.phase === "on" || this.phase === "loading";
    this.client.stop(send && running);
    this.phase = phase;
    this.preview(false);
    this.clearTracking();
    this.refresh();
    this.status(message, phase);
    if(phase==="error")notify(message,5500);
  }
  receive(result) {
    if (result.phase === "error") {
      this.stop("error", result.message, false);
      return;
    }
    if (result.phase === "off") {
      this.stop("off", "手势已关闭，鼠标与键盘仍可使用", false);
      return;
    }
    if (result.phase === "loading") {
      this.status(result.message);
      return;
    }
    if (this.phase !== "on") {
      this.phase = "on";
      if(state.mode==='galaxy' && this.explicitChoice!=null)this.resetSelection(this.explicitChoice);
      this.refresh();
    }
    if (result.frame === this.frame) return;
    this.frame = result.frame;
    if (document.hidden) return;
    this.process(result, performance.now());
  }
  cancelReturn() {
    this.returnIntent.reset();
    $('returnGesture').hidden=true;
    $('returnProgress').style.width='0%';
  }
  thumbsUp(hand,now,dialog) {
    // This pose owns the frame, even if the curled index overlaps a button.
    this.previous=this.zoomSmooth=this.scrollRegion=this.scrollY=null;
    this.intent.reset();
    this.star.reset(this.star.locked);
    this.clearButtonAim();
    this.highlight();
    $('handCursor').hidden=true;
    if(dialog || state.mode!=='planet' || now<state.manualUntil || engine.flight){
      this.cancelReturn();
      this.coach('已识别点赞',dialog?'请先关闭弹窗':state.mode==='galaxy'?'放下拇指继续选星':'等镜头停稳后再点赞');
      return;
    }
    const {progress,activate}=this.returnIntent.update(hand,now);
    if(activate){
      goHome();
      this.coach('正在返回总览','放下拇指，准备重新选星');
      notify('已返回太阳系总览',1800);
      return;
    }
    $('returnGesture').hidden=false;
    $('returnProgress').style.width=Math.floor(progress*100)+'%';
    this.coach('点赞返回总览','保持 1 秒 · 放下拇指取消','mode',progress);
  }
  process(result,now) {
    if (!$('previewPanel').hidden && result.preview) {
      $('previewImage').src='data:image/jpeg;base64,'+result.preview;
      $('previewImage').hidden=false;
      $('previewLoading').hidden=true;
    }
    const hand=result.hand,cursor=$('handCursor');
    const dialog=document.querySelector('dialog[open]');
    if (!hand) {
      if ((this.returnIntent.anchor || now-this.lastSeen>220) && !this.missing) {
        this.clearTracking();
        this.missing=true;
        this.status('请把一只手完整放入镜头','on');
      }
      return;
    }
    if(this.lastSeen && now-this.lastSeen>280 && !this.missing) this.clearTracking();
    if(!hand.thumbs_up && this.returnIntent.anchor)this.cancelReturn();
    this.missing=false;
    this.lastSeen=now;
    const point=this.pointer.update(hand,now);
    const pinch=this.pointer.pinching;
    const signal={...hand,pinched:pinch,v_sign:!pinch&&hand.v_sign};
    $('previewPanel').dataset.hand='true';
    const pose=hand.thumbs_up?'点赞':pinch?'两指捏合':signal.v_sign?'V 手势':hand.fist?'握拳':hand.open_palm?'张开手掌':hand.extended===1?'单指指向':'已识别手部';
    if($('handPose').textContent!==pose)$('handPose').textContent=pose;
    cursor.hidden=false;
    cursor.style.left=point[0]*innerWidth+'px';
    cursor.style.top=point[1]*innerHeight+'px';
    cursor.classList.toggle('pinching',pinch);
    if (state.touring) features.stopTour();
    if(now < state.transitionUntil) {
      this.cancelReturn();
      this.coach(state.mode==='planet'?'正在飞近'+(state.satellite||activeBody()).name:'正在返回总览','放松手指，等待镜头就位');
      this.waitRelease=true;
      return;
    }
    if(hand.thumbs_up){
      this.thumbsUp(signal,now,dialog);
      return;
    }
    // A modal may take a pinch of its own. Do not carry a partial hold
    // across its boundary in either direction.
    if (dialog && this.star.locked!==null) {
      this.star.reset(this.star.locked);
      this.waitRelease=true;
      this.uiHand(signal,now,point);
      return;
    }
    if (this.waitRelease) {
      if (pinch) {this.coach('请先松开手指','松开后即可继续操作');return;}
      this.waitRelease=false;
      this.previous=null;
      this.uiIntent.reset();
    }
    const selecting=state.mode==='galaxy' && state.homeGestureMode==='select' && !dialog;
    // A locked body owns the gesture before *any* hit testing. Neither
    // drifting onto controls nor pointing at another orbit can steal it.
    if(selecting && this.star.locked!==null) {
      this.clearButtonAim();
      this.homeHand(signal,now,null);
      return;
    }
    const x=point[0]*innerWidth,y=point[1]*innerHeight;
    const hit=document.elementFromPoint(x,y);
    const starButton=selecting && hit?.closest('.orbital-label,.planet-tab,#sunLabel');
    if ((!starButton || this.uiIntent.latched || (pinch && this.uiIntent.target)) &&
        this.uiHand(signal,now,point)) {
      this.star.cancelAim();
      this.highlight();
      return;
    }
    if (dialog || now<state.manualUntil) {
      this.star.cancelAim();
      this.highlight();
      return;
    }
    if (selecting && !signal.v_sign) {
      // A released V must allow the next V to switch modes again.
      this.intent.reset();
      if(starButton) this.clearButtonAim();
      const id=starButton
        ? (starButton.id==='sunNav'||starButton.id==='sunLabel'?'sun':
          starButton.classList.contains('planet-tab')?tabs.indexOf(starButton):engine.solar.labels.indexOf(starButton))
        : hit?.closest('#previewPanel,#observatoryPanel,#musicPanel,.overview-timeline')?null:
          engine.solar.handPick(x,y,innerWidth,innerHeight,this.star.candidate);
      this.homeHand(signal,now,id===-1?null:id);
    } else {
      this.highlight();
      this.star.cancelAim();
      this.planetHand(signal,now);
    }
  }
  reselect() {
    this.explicitChoice=null;
    this.resetSelection();
    this.clearButtonAim();
    this.waitRelease=true;
    this.coach('重新选星','食指指向行星、轨道或名称');
  }
  clearButtonAim() {
    this.uiTarget?.classList.remove('gesture-target');
    this.uiTarget=null;
    this.uiIntent.reset();
  }
  homeHand(hand,now,id) {
    if(this.star.locked===null)engine.attract(hand.x,hand.y,hand.open_palm?.55:0);
    else engine.gravityTarget=0;
    const action=this.star.update(id,hand.pinched,now,hand.fist);
    const name=key=>key==='sun'?SUN.name:PLANETS[key].name;
    if(action.released) {
      this.reselect();
      return;
    }
    if(action.reselecting) {
      this.coach('松开锁定 · '+name(action.locked),'保持握拳即可重新选星','mode',action.progress);
      return;
    }
    if(action.selected) {
      if (action.locked==='sun') {
        if(!state.sun)selectSun();
        else this.resetSelection('sun');
      } else if (action.locked!==state.index || state.sun) selectPlanet(action.locked);
      else this.resetSelection(action.locked);
      state.manualUntil=0;
    }
    this.highlight(action.aim);
    if(hand.fist)this.pose('fist',now,()=>setScatter(false));
    if(action.enter) {
      enterPlanet(true);
      this.coach('正在飞近'+name(action.locked),'松开手指，张掌旋转视角');
    } else if(this.star.latched && hand.pinched) {
      this.coach('请先松开手指',action.locked===null?'食指指向目标，等候锁定':'松开后再次捏合确认');
    } else if(action.aim!==null) {
      this.coach('瞄准 '+name(action.aim),'食指停稳 0.3 秒锁定','aim',action.progress);
    } else if(action.locked!==null) {
      if(hand.pinched)this.coach('进入'+name(action.locked),'保持捏合 · 松开取消','confirm',action.progress);
      else this.coach('已锁定 '+name(action.locked),'任意处捏合 0.55 秒 · 握拳重选','locked');
    } else this.coach('食指指向目标','指向星球、轨道或名称 0.3 秒');
  }
  uiHand(hand,now,point){
    const pinched=hand.pinched&&!hand.fist,x=point[0]*innerWidth,y=point[1]*innerHeight;
    const hit=document.elementFromPoint(x,y),region=hit?.closest('[data-hand-scroll]');
    let target=hit?.closest('button,a[href],input[type="range"]');
    if(region&&!target && region.scrollHeight>region.clientHeight+1){
      if(pinched&&this.scrollRegion===region&&this.scrollY!==null)region.scrollTop-=(y-this.scrollY)*1.6;
      this.scrollRegion=region;this.scrollY=pinched?y:null;this.uiIntent.update(null,pinched,now);this.previous=null;this.progress(0);
      this.uiTarget?.classList.remove('gesture-target');
      this.uiTarget=null;
      this.coach('浏览内容','捏合上下拖动可滚动');
      return true;
    }
    this.scrollRegion=null;this.scrollY=null;
    if(target?.disabled||target?.closest('[hidden]'))target=null;
    if (document.querySelector('dialog[open]') && !hit?.closest('dialog[open]')) target=null;
    const held=this.uiIntent.target;
    if(pinched&&held?.isConnected&&!held.disabled&&!held.closest('[hidden]')){const r=held.getBoundingClientRect();if(x>r.left-42&&x<r.right+42&&y>r.top-42&&y<r.bottom+42)target=held;}
    if(this.uiTarget!==target){this.uiTarget?.classList.remove('gesture-target');target?.classList.add('gesture-target');this.uiTarget=target;}
    const action=this.uiIntent.update(target,pinched,now);
    if(target?.matches('input[type="range"]')&&pinched){const r=target.getBoundingClientRect();target.value=String(Math.round(mix(Number(target.min||0),Number(target.max||100),clamp((x-r.left)/r.width))));target.dispatchEvent(new Event('input',{bubbles:true}));this.coach('拖动调节','松开手指结束','control',1);return true;}
    if(target||this.uiIntent.latched) {
      this.previous=null;
      const title=target?.getAttribute('aria-label')||target?.title||target?.textContent.trim().replace(/\s+/g,' ')||'已确认';
      this.coach(title.slice(0,13), this.uiIntent.latched?'已确认 · 请松开手指':'拇指和食指捏合约半秒确认','control',action.progress);
      if(action.activate) {
        this.intent.reset();
        if(target.id==='fullscreen')features.immersive(!state.immersive);else target.click();
      }
      return true;
    }
    return false;
  }
  pose(name, now, callback) {
    if (this.lastPose !== name) {
      this.lastPose = name;
      this.poseSince = now;
    } else if (now - this.poseSince > 260) callback();
  }
  progress(value) {
    $("cursorProgress").style.strokeDashoffset = String(157.08 * (1 - value));
    $("enterPlanet").style.setProperty("--hold", String(value));
  }
  planetHand(hand,now){
    const mode=state.mode==='galaxy'?(state.homeGestureMode==='select'?'rotate':state.homeGestureMode):state.gestureMode;
    if(mode==='pan'&&!hand.v_sign&&!hand.pinched){if(hand.open_palm){if(this.previous)engine.pan(clamp(hand.x-this.previous.x,-.07,.07),clamp(hand.y-this.previous.y,-.07,.07));this.previous={x:hand.x,y:hand.y};}else this.previous=null;this.coach('平移视角','张掌移动 · 比 V 进入缩放');return;}
    const intentMode=mode==='pan'?'rotate':mode;
    const action=this.intent.update(hand,now,intentMode,Number($('zoomSlider').value)/100);
    this.progress(action.hold);$('modeProgress').style.width=(action.hold*100)+'%';
    if(action.mode!==intentMode){
      const next=state.mode==='galaxy'&&mode==='zoom'&&action.mode==='rotate'?'select':action.mode;
      setGestureMode(next);
      this.coach({select:'指向选星',rotate:'旋转视角',zoom:'两指缩放'}[next],'请松开手指继续');
      notify(next==='zoom'?'已进入缩放，拉开两指拉近':next==='select'?'已返回选星模式':'已切换为旋转模式',1800);
      return;
    }
    if(hand.v_sign){this.previous=null;this.coach(this.intent.vLatched?'已切换 · 请放下 V':'保持 V 手势','切换操作模式','mode',action.hold);return;}
    if(mode==='zoom'){
      if(action.zoom!==null){this.zoomSmooth=mix(this.zoomSmooth??Number($('zoomSlider').value)/100,action.zoom,.42);engine.zoom(this.zoomSmooth);}
      this.coach('两指开合缩放',state.mode==='galaxy'?'拉开拉近 · 比 V 返回选星':'拉开拉近 · 比 V 返回旋转');
    }else{
      if(hand.open_palm&&!hand.pinched){if(this.previous)engine.rotate(clamp(hand.x-this.previous.x,-.075,.075),clamp(hand.y-this.previous.y,-.065,.065));this.previous={x:hand.x,y:hand.y};}
      else this.previous=null;
      if (action.hold>0) this.coach('捏合进入缩放','继续保持捏合','mode',action.hold);
      else this.coach('张掌移动旋转',state.mode==='galaxy'?'比 V 缩放 · 点选星恢复选星':'比 V 缩放 · 点赞 1 秒返回');
    }
  }
}

class Observatory {
  constructor() {
    this.elapsed = 0;
    this.capturing = false;
    $("observatoryButton").addEventListener("click", () =>
      this.panel($("observatoryPanel").hidden),
    );
    $("closeObservatory").addEventListener("click", () => this.panel(false));
    $("meteorButton").addEventListener("click", () => this.toggleMeteors());
    $("timeButton").addEventListener("click", () => this.cycleSpeed());
    $("tourButton").addEventListener("click", () =>
      state.touring ? this.stopTour() : this.startTour(),
    );
    $("stopTour").addEventListener("click", () => this.stopTour());
    $("immersiveButton").addEventListener("click", () => this.immersive(true));
    $("exitImmersive").addEventListener("click", () => this.immersive(false));
    $("captureButton").addEventListener("click", () => this.capture());
    $("immersiveCapture").addEventListener("click", () => this.capture());
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (
          state.touring &&
          event.target.closest(
            "#universe,#planetNav,#enterPlanet,#backButton,#brand,#galaxyTab,#resetView,#zoomSlider,#rotateMode,#zoomMode,#pauseButton",
          )
        )
          this.stopTour();
        if (
          !$("observatoryPanel").hidden &&
          !event.target.closest("#observatoryPanel,#observatoryButton")
        )
          this.panel(false);
      },
      true,
    );
  }
  panel(show) {
    $("observatoryPanel").hidden = !show;
    $("observatoryButton").setAttribute("aria-expanded", String(show));
  }
  toggleMeteors() {
    state.meteors = !state.meteors;
    $("meteorButton").setAttribute("aria-pressed", String(state.meteors));
    $("meteorState").textContent = state.meteors ? "已开启" : "开启";
    notify(
      state.meteors ? "流星雨已开启，抬头看看星空。" : "流星雨已收起",
      2200,
    );
  }
  cycleSpeed() {
    const steps = [1, 3, 8, 20];
    state.speed = steps[(steps.indexOf(state.speed) + 1) % steps.length];
    $("timeState").textContent = state.speed + "×";
    $('dockRate').textContent=state.speed+'×';
    notify(
      "时间流速 " +
        state.speed +
        "×" +
        (state.paused ? " · 点击恢复运动后生效" : ""),
      2200,
    );
  }
  startTour() {
    if (!engine) return;
    if(state.satellite || state.sun || state.moon) selectPlanet(state.index);
    state.touring = true;
    document.body.classList.add("touring");
    this.elapsed = 0;
    if (state.paused) togglePause();
    $("tourButton").setAttribute("aria-pressed", "true");
    $("tourState").textContent = "巡航中";
    $("tourBanner").hidden = false;
    this.panel(false);
    if (state.mode === "galaxy") enterPlanet();
    else engine.resetView(false, true);
    this.destination();
  }
  stopTour() {
    if (!state.touring) return;
    state.touring = false;
    document.body.classList.remove("touring");
    $("tourButton").setAttribute("aria-pressed", "false");
    $("tourState").textContent = "启程";
    $("tourBanner").hidden = true;
  }
  destination() {
    $("tourDestination").textContent =
      String(state.index + 1).padStart(2, "0") +
      " / 08  ·  " +
      PLANETS[state.index].name;
  }
  tick(dt) {
    if (!state.touring) return;
    this.elapsed += dt;
    $("tourProgress").style.width = clamp(this.elapsed / 11) * 100 + "%";
    if (!engine.flight) engine.rotate(dt * 0.007, 0);
    if (this.elapsed >= 11) {
      this.elapsed = 0;
      selectPlanet(state.index + 1);
      this.destination();
    }
  }
  immersive(show) {
    state.immersive = show;
    document.body.classList.toggle("immersive", show);
    $("immersiveExit").hidden = !show;
    this.panel(false);
    engine?.resize();
    if (show) engine?.renderer.domElement.focus({ preventScroll: true });
    else $("observatoryButton").focus({ preventScroll: true });
  }
  async capture() {
    if (!engine || this.capturing) return;
    this.capturing = true;
    $("captureButton").disabled = true;
    $("immersiveCapture").disabled = true;
    try {
      await engine.capture();
      notify("宇宙明信片已生成，正在保存 PNG 图片。", 3500);
    } catch {
      notify("图片暂时未能导出，请重试。", 4000);
    } finally {
      this.capturing = false;
      $("captureButton").disabled = false;
      $("immersiveCapture").disabled = false;
    }
  }
}

const features = new Observatory();
const gestures = new GestureController();
const music=new SpaceAudio(notify);
const explorer=new AtlasExplorer({
  bodies:[SUN,...PLANETS,MOON],
  stopTour:()=>features.stopTour(),
  getEpoch:()=>engine?.solar.epoch??Date.now(),
  highlightBody:id=>{
    if(!engine||state.mode!=='galaxy')return;
    if(id==='sun')selectSun();else selectPlanet(id==='moon'?2:PLANETS.findIndex(p=>p.id===id));
  },
  navigate:id=>{
    if(!engine)return;
    if(id==='moon'){enterMoon();return;}
    if(id==='sun'){if(!state.sun)selectSun();}
    else selectPlanet(PLANETS.findIndex(p=>p.id===id));
    if(state.mode==='galaxy')enterPlanet();
  },
  applyDate:time=>{
    if(!engine||!Number.isFinite(time))return;
    goHome();engine.solar.setDate(time);
    $('orbitalMotion').setAttribute('aria-pressed','false');$('orbitalMotion').textContent='公转演示';
    engine.homePreset('overview');
    notify('已定位 '+new Date(time).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})+' 的近似星图，公转已暂停。');
  },
});
$('breadcrumbHome').addEventListener('click',goHome);
$('closeupTab').addEventListener('click',()=>{if(state.mode==='galaxy')enterPlanet();else engine?.resetView();});
$('orbitTab').addEventListener('click',()=>{goHome();if(gestures.phase==='on'&&state.homeGestureMode!=='select')setGestureMode('select');engine?.homePreset('top');$('galaxyTab').classList.remove('active');$('orbitTab').classList.add('active');$('viewBadge').textContent='轨道俯视';});
$('dockTime').addEventListener('click',()=>features.cycleSpeed());
$("enterPlanet").addEventListener("click", () => enterPlanet());
$("backButton").addEventListener("click", goHome);
$("brand").addEventListener("click", goHome);
$('orbitButton').setAttribute('aria-label','隐藏轨道');
for (const id of ['pauseButton','scatterButton','orbitButton']) {
  const control = $(id);
  const refreshTitle = () => { control.title = control.getAttribute('aria-label'); };
  new MutationObserver(refreshTitle).observe(control,{attributes:true,attributeFilter:['aria-label']});
  refreshTitle();
}
$("galaxyTab").addEventListener("click", goHome);
$("scatterButton").addEventListener("click", () => {
  setScatter(!state.scatter);
  state.manualUntil = performance.now() + 2000;
});
$("orbitButton").addEventListener("click", () => {
  state.orbits = !state.orbits;
  $("orbitButton").setAttribute("aria-pressed", String(state.orbits));
  $("orbitButton").setAttribute("aria-label", state.orbits ? "隐藏轨道" : "显示轨道");
  $("orbitButton").querySelector("span").textContent = state.orbits
    ? "显示轨道"
    : "轨道已隐藏";
});
$("pauseButton").addEventListener("click", togglePause);
$("resetView").addEventListener("click", () => engine?.resetView());
$('selectMode').addEventListener('click',()=>{
  if (gestures.star.locked!==null) gestures.reselect();
  else setGestureMode('select');
});
$('rotateMode').addEventListener('click',()=>setGestureMode('rotate'));
$('panMode').addEventListener('click',()=>setGestureMode('pan'));
for(const [id,preset] of [['overviewPreset','overview'],['topPreset','top'],['innerPreset','inner'],['focusSelected','focus']])$(id).addEventListener('click',()=>engine?.homePreset(preset));
$('orbitalMotion').addEventListener('click',()=>{engine.solar.animate=!engine.solar.animate;$('orbitalMotion').setAttribute('aria-pressed',String(engine.solar.animate));$('orbitalMotion').textContent=engine.solar.animate?'暂停公转':'公转演示';});
$('orbitDate').addEventListener('click',()=>{engine.solar.resetDate();$('orbitalMotion').setAttribute('aria-pressed','false');$('orbitalMotion').textContent='公转演示';notify('已回到今日近似星图；点击公转演示可继续观看。');});
$('scanButton').addEventListener('click',()=>{state.scan=!state.scan;$('scanButton').setAttribute('aria-pressed',String(state.scan));});
$('lightButton').addEventListener('click',()=>engine?.toggleLighting());
$('venusSurface').addEventListener('click',()=>{$('venusSurface').textContent=engine.planets[1].effects.toggleVenus()?'返回云层':'穿透云层';});
$('homeMoon').addEventListener('click',enterMoon);
$('sunNav').addEventListener('click',selectSun);
$('scienceButton').addEventListener('click',()=>setScience(!state.science));
$('closeScience').addEventListener('click',()=>setScience(false));
$('layersButton').addEventListener('click',()=>setLayers(!state.layers));$('closeLayers').addEventListener('click',()=>setLayers(false));
document.querySelectorAll('[data-science-tab]').forEach(b=>b.addEventListener('click',()=>scienceTab(Number(b.dataset.scienceTab))));
$('sciencePrevious').addEventListener('click',()=>scienceTab(state.scienceTab-1));$('scienceNext').addEventListener('click',()=>scienceTab(state.scienceTab+1));
$('axisButton').addEventListener('click',()=>{state.axes=!state.axes;$('axisButton').setAttribute('aria-pressed',String(state.axes));});
$('moonHome').addEventListener('click',goHome);
$('moonEarth').addEventListener('click',()=>selectPlanet(2));
$('systemView').addEventListener('click',()=>state.satellite?selectPlanet(state.index):engine?.systemView());
for(const [id,side] of [['lunarNear','near'],['lunarFar','far'],['lunarPole','pole']])$(id).addEventListener('click',()=>engine?.lunarView(side));
$("zoomMode").addEventListener("click", () => setGestureMode("zoom"));
$("zoomSlider").addEventListener("input", (event) => {
  state.manualUntil = performance.now() + 2000;
  gestures.zoomAnchor = null;
  engine?.zoom(Number(event.target.value) / 100);
});
$("cameraButton").addEventListener("click", () => {
  if (["on", "loading"].includes(gestures.phase)) gestures.stop();
  else gestures.start();
});
$("previewButton").addEventListener("click", () =>
  gestures.preview($("previewPanel").hidden),
);
$("closePreview").addEventListener("click", () => gestures.preview(false));
$('restorePreview').addEventListener('click',()=>gestures.preview(true));
for(const id of ['showHandGuide','guideToHands']) {
  $(id).addEventListener('click',()=>{
    gestures.clearTracking();
    $('handGuide').showModal();
  });
}
$('handGuide').addEventListener('close',()=>gestures.clearTracking());
for (const [button, dialog] of [
  ["helpButton", "helpDialog"],
  ["creditsButton", "creditsDialog"],
])
  $(button).addEventListener("click", () => $(dialog).showModal());
document
  .querySelectorAll("[data-close]")
  .forEach((button) =>
    button.addEventListener("click", () => button.closest("dialog").close()),
  );
document.querySelectorAll("dialog").forEach((dialog) =>
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        dialog.close();
    }
  }),
);
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notify("当前窗口暂不支持全屏");
  }
}
$("fullscreen").addEventListener("click", fullscreen);
addEventListener("keydown", (event) => {
  if (!engine || engine.portrait) return;
  if (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    document.querySelector('dialog[open]') ||
    /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable
  )
    return;
  const key = event.key.toLowerCase();
  if (state.satellite && key==='escape') {event.preventDefault();selectPlanet(state.index);return;}
  if (state.satellite && ['d','l'].includes(key)) return;
  if(key==='d'&&state.mode==='planet'){event.preventDefault();setScience(!state.science);return;}
  if(key==='l'&&state.mode==='planet'){event.preventDefault();setLayers(!state.layers);return;}
  if (event.repeat && ["h", "p", "m", "t", "f"].includes(key)) return;
  if (
    state.touring &&
    ["arrowleft", "arrowright", "enter", "escape", " ", "r"].includes(key)
  )
    features.stopTour();
  if(key==="z"){event.preventDefault();const current=state.mode==="galaxy"?state.homeGestureMode:state.gestureMode;setGestureMode(current==="zoom"?"rotate":"zoom");return;}
  if (key === "h") {
    event.preventDefault();
    features.immersive(!state.immersive);
    return;
  }
  if (key === "p") {
    event.preventDefault();
    features.capture();
    return;
  }
  if (key === "m") {
    event.preventDefault();
    features.toggleMeteors();
    return;
  }
  if (key === "t") {
    event.preventDefault();
    features.cycleSpeed();
    return;
  }
  if (key === "escape" && !$("observatoryPanel").hidden) {
    event.preventDefault();
    features.panel(false);
    return;
  }
  if (key === "escape" && state.immersive) {
    event.preventDefault();
    features.immersive(false);
    return;
  }
  if (["arrowleft", "arrowright", "enter", "escape", " "].includes(key))
    event.preventDefault();
  if (key === "arrowleft" || key === "arrowright") {
    selectPlanet(state.index + (key === "arrowright" ? 1 : -1));
    tabs[state.index].focus({ preventScroll: true });
  } else if (key === "enter" && event.target.tagName !== "BUTTON")
    enterPlanet();
  else if (key === "enter" && event.target.classList.contains("planet-tab"))
    enterPlanet();
  else if (key === "enter") event.target.click?.();
  else if (key === "escape") goHome();
  else if (key === " " && !event.repeat) togglePause();
  else if (key === "r") engine?.resetView();
  else if (key === "f") fullscreen();
});
addEventListener("pagehide", () => gestures.stop());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { gestures.clearTracking(); gestures.clearImage(); }
});
updatePlanet();
setGestureMode("select");
updateHint();
if (state.paused) {
  state.paused = false;
  togglePause();
}

async function boot() {
  const { maps, failures } = await loadSceneAssets({
    onProgress(loaded, total) {
      $("loadingProgress").style.width = (loaded / total) * 100 + "%";
      $("loadingText").textContent = "正在唤醒星球 " + loaded + " / " + total;
    },
  });
  engine = new Universe(maps, state, {
    selectPlanet, enterPlanet, selectSun, notify, updateSystemPanel, setGestureMode,
    stopTour: () => features.stopTour(),
    tickTour: (dt) => features.tick(dt),
  });
  $('skyCredit').hidden=!maps['../sky/milky_way_eso.jpg'];
  $('orbitalMotion').setAttribute('aria-pressed','true');$('orbitalMotion').textContent='暂停公转';
  $("viewControls").hidden=false;
  bindCinema({
    engine, select:selectPlanet, music, fullscreen,
    tour:() => features.startTour(), inspect:() => enterPlanet(),
    prepare() {
      gestures.explicitChoice=null;
      features.panel(false);
      features.stopTour();
      music.panel(false);
      explorer.stopReplay();
      if (gestures.phase === 'on' || gestures.phase === 'loading') gestures.stop();
      if (state.mode === 'planet') goHome();
      if (state.sun || state.moon) selectPlanet(state.index);
      engine.study.clear();
      engine.station.inspecting = false;
      engine.modeMix = 0;
      engine.homePreset('overview',false);
      engine.homeSnapshot = null;
      $('transitionFlash').classList.remove('active');
    },
  });
  $("loadingText").textContent = "星河已就绪，欢迎启程";
  setTimeout(() => {
    $("loading").classList.add("done");
    setTimeout(() => ($("loading").hidden = true), 650);
  }, 250);
  if (failures.length)
    notify("部分贴图未能载入，请检查 assets 素材文件夹。", 7000);
}

await boot();

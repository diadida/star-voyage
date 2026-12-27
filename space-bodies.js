// Sidereal periods: JPL physical parameters and NASA satellite fact sheets.
// https://ssd.jpl.nasa.gov/planets/phys_par.html
// https://nssdc.gsfc.nasa.gov/planetary/planetfact.html
export const ROTATION_DAYS={sun:25,mercury:58.6462,venus:-243.018,earth:.99726968,mars:1.02595676,jupiter:.41354,saturn:.44401,uranus:-.71833,neptune:.67125,moon:27.3217};
export const SUN={id:'sun',name:'太阳',en:'THE SUN',map:'sun.jpg',color:'#ffd59a',tilt:7.25,diameter:'约1,400,000',period:'25–36',distance:'5,500',type:'恒星',short:'太阳系的能量源，一颗炽热的恒星。',description:'光球、活动区与稀薄日冕，构成这颗恒星的层次。它由炽热等离子体组成，赤道和极区以不同的速度自转。',note:'可见光外观与日冕为展示模型，不是实时太阳活动。'};
export const PLANET_RADII={earth:6378.1366,mars:3396.19,jupiter:71492,saturn:60268,uranus:25559,neptune:24764};
export const DAYS_PER_SECOND=1/24; // One display second = one simulated hour at 1×.
export const ISS_DISPLAY_PERIOD_SECONDS=120;
export function stationAngle(seconds){return .8+seconds/ISS_DISPLAY_PERIOD_SECONDS*Math.PI*2;}
export const SATELLITES=[
  {id:'moon',parent:'earth',name:'月球',en:'MOON',radius:1737.4,distance:384400,period:27.3217,inclination:5.145,ecliptic:true,phase:2.45,map:'moon_lro.jpg',note:'同步自转 · 同一面始终朝向地球'},
  {id:'phobos',parent:'mars',name:'火卫一',en:'PHOBOS',radius:11.08,distance:9376,period:.31891,inclination:1.08,phase:.7,map:'phobos.jpg',irregular:true,note:'内侧小卫星 · 公转比火星自转更快'},
  {id:'deimos',parent:'mars',name:'火卫二',en:'DEIMOS',radius:6.2,distance:23463,period:1.26244,inclination:1.79,phase:3.4,map:'deimos.jpg',irregular:true,note:'更小、更远的外侧卫星'},
  {id:'io',parent:'jupiter',name:'木卫一',en:'IO',radius:1821.49,distance:421800,period:1.769138,inclination:.04,phase:.2,map:'io.jpg',note:'硫黄色火山世界'},
  {id:'europa',parent:'jupiter',name:'木卫二',en:'EUROPA',radius:1560.8,distance:671100,period:3.551181,inclination:.47,phase:2.2,map:'europa.jpg',note:'冰壳遍布交错纹理'},
  {id:'ganymede',parent:'jupiter',name:'木卫三',en:'GANYMEDE',radius:2631.2,distance:1070400,period:7.154553,inclination:.20,phase:4.1,map:'ganymede.jpg',note:'太阳系最大的天然卫星'},
  {id:'callisto',parent:'jupiter',name:'木卫四',en:'CALLISTO',radius:2410.3,distance:1882700,period:16.689018,inclination:.28,phase:5.6,map:'callisto.jpg',note:'古老、密布撞击坑的表面'},
  {id:'enceladus',parent:'saturn',name:'土卫二',en:'ENCELADUS',radius:252.1,distance:238020,period:1.370218,inclination:.009,phase:3.5,map:'enceladus.jpg',note:'冰质表面 · 南极喷流示意'},
  {id:'titan',parent:'saturn',name:'土卫六',en:'TITAN',radius:2574.76,distance:1221870,period:15.945421,inclination:.33,phase:.45,note:'浓厚橙色雾霾 · 大气外观示意'},
  {id:'titania',parent:'uranus',name:'天卫三',en:'TITANIA',radius:788.9,distance:435910,period:8.705872,inclination:.079,phase:1.2,map:'titania.jpg',note:'沿倾斜的赤道面环绕'},
  {id:'oberon',parent:'uranus',name:'天卫四',en:'OBERON',radius:761.4,distance:583520,period:13.463239,inclination:.068,phase:4.1,map:'oberon.jpg',note:'更外侧的冰岩卫星'},
  {id:'triton',parent:'neptune',name:'海卫一',en:'TRITON',radius:1352.6,distance:354760,period:5.876854,inclination:157.345,phase:2.9,map:'triton.jpg',note:'逆行轨道 · 氮冰表面'},
];
export const MOON={id:'moon',name:'月球',en:'MOON',map:'../satellites/moon_lro.jpg',color:'#c6c3b9',tilt:6.68,diameter:'3,474.8',period:'27.3217',distance:'384,400',type:'天然卫星',short:'从月海到环形山，凝望离我们最近的世界。',description:'深色月海与明亮高地记录了撞击和古老火山活动。这里没有蓝色大气光晕；掠过明暗交界，LRO 测绘的环形山与地形起伏逐渐显现。',note:'同步自转不等于不自转，月背也会被太阳照亮。'};
export function satellitesFor(parent){return SATELLITES.filter(s=>s.parent===parent);}
export function spinAngle(id,days){return days*Math.PI*2/Math.abs(ROTATION_DAYS[id]);}
export function satelliteAngle(s,days){return s.phase+days*Math.PI*2/s.period;}
export function satellitePosition(s,days,radius=1){const a=satelliteAngle(s,days),i=s.inclination*Math.PI/180;return [radius*Math.cos(a),radius*Math.sin(a)*Math.sin(i),-radius*Math.sin(a)*Math.cos(i)];}
export function satelliteDisplayRadius(s){return s.id==='moon'?2.65:1.45+Math.log1p(s.distance/PLANET_RADII[s.parent])*.48;}

// The index order matches the orbital elements and the planet navigation.
export const PLANETS = [
  {
    id: "mercury",
    name: "水星",
    en: "MERCURY",
    map: "mercury.jpg",
    color: "#bcb5a9",
    size: 0.82,
    tilt: 0.034,
    diameter: "4,879",
    period: "88",
    distance: "57.9",
    type: "岩石行星",
    short: "最靠近太阳的世界，刻着漫长岁月的痕迹。",
    description:
      "灰银色的地表遍布撞击坑，在阳光与阴影之间，保存着太阳系早期的记忆。转动视角，寻找环形山投下的细微阴影。",
    note: "靠近观察，感受岩石表面与明暗交界。",
  },
  {
    id: "venus",
    name: "金星",
    en: "VENUS",
    map: "venus_atmosphere.jpg",
    color: "#e1c593",
    size: 0.97,
    tilt: 177.4,
    diameter: "12,104",
    period: "224.7",
    distance: "108.2",
    type: "岩石行星",
    short: "被金色云幕包裹，缓缓逆向转动。",
    description:
      "浓密的云层将表面藏在温暖的金色之下。这颗与地球大小相近的行星，拥有格外缓慢、方向相反的自转。",
    note: "当前展示金星的云层外观。",
  },
  {
    id: "earth",
    name: "地球",
    en: "EARTH",
    map: "earth_daymap.jpg",
    color: "#74b9e6",
    size: 1,
    tilt: 23.4,
    diameter: "12,756",
    period: "365.2",
    distance: "149.6",
    type: "岩石行星",
    short: "在深邃宇宙中，寻找我们熟悉的那一抹蓝。",
    description:
      "海洋、陆地与缓慢流动的白云，共同构成这颗蓝色星球。转向夜的一侧，城市灯火悄然亮起，月球在远处沿轨道相伴。",
    note: "试着转向背光面，寻找大陆边缘的城市灯光。",
  },
  {
    id: "mars",
    name: "火星",
    en: "MARS",
    map: "mars.jpg",
    color: "#d88a62",
    size: 0.9,
    tilt: 25.2,
    diameter: "6,792",
    period: "687",
    distance: "228.0",
    type: "岩石行星",
    short: "越过红色荒原，想象下一段人类旅程。",
    description:
      "铁锈色的荒原、深色高地与明亮极冠，让这个邻近的世界充满层次。放慢自转，在光影中观察这颗红色行星。",
    note: "拉近视角，观察赤红地貌与明亮极区。",
  },
  {
    id: "jupiter",
    name: "木星",
    en: "JUPITER",
    map: "jupiter.jpg",
    color: "#d2b28e",
    size: 1.36,
    tilt: 3.1,
    diameter: "142,984",
    period: "4,331",
    distance: "778.5",
    type: "气态巨行星",
    short: "云带横贯巨大的世界，风暴从未停歇。",
    description:
      "奶油色与赭褐色的云带环绕整颗星球。太阳系最大的行星，以快速自转和醒目的大气条纹，呈现出巨行星的气势。",
    note: "转动星球，寻找云带间的大红斑。",
  },
  {
    id: "saturn",
    name: "土星",
    en: "SATURN",
    map: "saturn.jpg",
    color: "#ddca9f",
    size: 1.05,
    tilt: 26.7,
    diameter: "120,536",
    period: "10,747",
    distance: "1432.0",
    type: "气态巨行星",
    short: "一圈冰与尘的光环，环抱温柔的金色星球。",
    description:
      "层层细密的冰粒与碎屑，组成太阳系最醒目的行星环。从侧面、上方与倾斜的角度观察，光环的轮廓随视角不断变化。",
    note: "拖动到侧面，观察光环由宽阔圆盘变为细线。",
  },
  {
    id: "uranus",
    name: "天王星",
    en: "URANUS",
    map: "uranus.jpg",
    color: "#a4d8dd",
    size: 1.08,
    tilt: 97.8,
    diameter: "51,118",
    period: "30,589",
    distance: "2867.0",
    type: "冰巨行星",
    short: "宁静的青蓝色世界，以独特的姿态自转。",
    description:
      "柔和的青蓝色来自大气中的甲烷。它的自转轴大幅倾斜，仿佛侧躺在轨道上，为遥远的太阳系增添一份安静的奇异。",
    note: "自转轴的明显倾斜，是这颗冰巨行星的特点。",
  },
  {
    id: "neptune",
    name: "海王星",
    en: "NEPTUNE",
    map: "neptune.jpg",
    color: "#658ce2",
    size: 1.07,
    tilt: 28.3,
    diameter: "49,528",
    period: "59,800",
    distance: "4515.0",
    type: "冰巨行星",
    short: "抵达深蓝边界，凝望太阳系遥远的风。",
    description:
      "深邃的蓝色包裹着太阳系最外侧的行星。淡淡的云带与暗色纹理，让这个遥远的冰巨行星在黑暗中显得格外沉静。",
    note: "慢慢拉近，观察蓝色大气中细微的色彩变化。",
  },
];

export function currentBody({sun, moon, index}) {
  return sun ? SUN : moon ? MOON : PLANETS[index];
}

// Curated historical milestones. Each item links to its primary source.
export const MISSIONS = [
  {id:'apollo11', name:'阿波罗 11 号', en:'APOLLO 11', date:'1969-07-16', body:'moon', agency:'NASA', kind:'载人登月',
    summary:'从地球出发，第一次将人类的足迹留在另一个世界。',
    detail:'1969 年 7 月 20 日，阿姆斯特朗与奥尔德林乘登月舱着陆月球静海，柯林斯留在绕月轨道。带回的月岩让我们能够在实验室研究月球的历史。',
    source:'https://www.nasa.gov/history/apollo-11-mission-overview/'},
  {id:'voyager1', name:'旅行者 1 号', en:'VOYAGER 1', date:'1977-09-05', body:'jupiter', agency:'NASA / JPL', kind:'行星飞掠',
    summary:'借助巨行星的引力，把旅程延伸到更遥远的地方。',
    detail:'旅行者 1 号于 1979 年飞掠木星、1980 年飞掠土星。它记录了木卫一的火山活动，并在 2012 年穿过日球层顶，进入星际空间。这里可以先观察旅程中的木星系统。',
    source:'https://science.nasa.gov/mission/voyager/voyager-1/'},
  {id:'galileo', name:'伽利略号', en:'GALILEO', date:'1989-10-18', body:'jupiter', agency:'NASA / JPL', kind:'绕行与大气探测',
    summary:'穿过木星的云幕，寻找冰壳之下的海洋线索。',
    detail:'1995 年，伽利略号成为首个绕木星运行的探测器，并释放探测舱进入木星大气。它的磁场观测为木卫二冰壳下可能存在咸水海洋提供了重要证据。',
    source:'https://science.nasa.gov/mission/galileo/'},
  {id:'cassini', name:'卡西尼—惠更斯号', en:'CASSINI–HUYGENS', date:'1997-10-15', body:'saturn', agency:'NASA / ESA / ASI', kind:'土星系统探测',
    summary:'穿行冰环，发现土卫二喷流中的海洋线索。',
    detail:'卡西尼号于 2004 年进入土星轨道。惠更斯探测器在 2005 年降落土卫六；卡西尼号则观测了土卫二南极喷流，并于 2017 年结束任务。打开土星卫星系统，看看这些发现发生在哪里。',
    source:'https://science.nasa.gov/mission/cassini/'},
  {id:'mro', name:'火星勘测轨道飞行器', en:'MARS RECONNAISSANCE ORBITER', date:'2005-08-12', body:'mars', agency:'NASA / JPL', kind:'火星遥感',
    summary:'从轨道读懂红色地表，寻找古老水流留下的痕迹。',
    detail:'MRO 于 2006 年进入火星轨道，利用高分辨率相机、光谱仪和雷达研究地貌、矿物与地下结构，也为着陆任务勘察地点、转发通信。它把看似荒凉的表面变成了可以阅读的地质档案。',
    source:'https://science.nasa.gov/mission/mars-reconnaissance-orbiter/'},
  {id:'juno', name:'朱诺号', en:'JUNO', date:'2011-08-05', body:'jupiter', agency:'NASA / JPL', kind:'极轨探测',
    summary:'越过木星两极，研究深藏在云层下的内部世界。',
    detail:'朱诺号于 2016 年进入木星轨道，研究其重力场、磁场和大气。与常见的赤道云带照片不同，极区的旋风群让我们看到巨行星大气的另一种秩序。',
    source:'https://science.nasa.gov/mission/juno/'},
  {id:'perseverance', name:'毅力号', en:'PERSEVERANCE', date:'2020-07-30', body:'mars', agency:'NASA / JPL', kind:'火星巡视',
    summary:'在古老三角洲中，寻找过去可能适合生命的环境。',
    detail:'毅力号于 2021 年 2 月 18 日着陆杰泽罗撞击坑，研究古老湖泊与河流沉积，并采集、封装岩芯样品。它寻找的是古代微生物生命可能留下的线索，尚不能据此宣称发现火星生命。',
    source:'https://science.nasa.gov/mission/mars-2020-perseverance/'},
  {id:'change6', name:'嫦娥六号', en:'CHANG’E 6', date:'2024-05-03', body:'moon', agency:'CNSA / 中国探月', kind:'月背采样返回',
    summary:'从月球背面带回样品，为月球的另一面补上实物证据。',
    detail:'嫦娥六号于 2024 年 5 月 3 日发射，6 月 25 日返回器着陆地球，实现世界首次月球背面采样返回。月背同样有白天与黑夜；进入月球观测后，可切换到月背视角。',
    source:'https://www.cnsa.gov.cn/n6758823/n6758844/n10518102/n10518147/c10565180/content.html'},
  {id:'clipper', name:'欧罗巴快船', en:'EUROPA CLIPPER', date:'2024-10-14', body:'jupiter', agency:'NASA / JPL', kind:'冰卫星探测',
    summary:'向木卫二启航，探索冰下海洋是否具备宜居条件。',
    detail:'欧罗巴快船于 2024 年 10 月 14 日发射。任务设计通过多次近距离飞掠，研究木卫二的冰壳、潜在海洋、成分与地质活动，评估生命所需环境条件。这是一项宜居性研究任务。',
    source:'https://science.nasa.gov/mission/europa-clipper/'},
];

export const normalizeSearch = value => String(value).normalize('NFKC').toLowerCase().replace(/[\s’'—–-]/g,'');
export function searchCatalog(catalog, query, category='all') {
  const words=String(query).trim().split(/\s+/).map(normalizeSearch).filter(Boolean);
  return catalog.filter(item => (category==='all'||item.category===category) &&
    words.every(word=>normalizeSearch([item.name,item.en,item.aliases,item.description].join(' ')).includes(word)));
}
export const diameterKm = body => Number(String(body.diameter).replace(/[^\d.]/g,''));
export function diameterRatio(body, reference) { return diameterKm(body)/diameterKm(reference); }

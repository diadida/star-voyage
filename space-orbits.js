// JPL's 1800–2050 approximate Keplerian elements, relative to J2000 ecliptic.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
export const ORBIT_SOURCE = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html';
export const ORBIT_ELEMENTS = [
  [[.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593],[.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081]],
  [[.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255],[.00000390,-.00004107,-.00078890,58517.81538729,.00268329,-.27769418]],
  [[1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0],[.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0]],
  [[1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],[.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343]],
  [[5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909],[-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106]],
  [[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448],[-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]],
  [[19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503],[-.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589]],
  [[30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],[.00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664]],
];
const RAD=Math.PI/180;
export const ORBIT_DATE_MIN='1800-01-01';
export const ORBIT_DATE_MAX='2050-01-01';
export function parseOrbitDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<ORBIT_DATE_MIN||value>ORBIT_DATE_MAX)return NaN;
  const time=Date.parse(value+'T12:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value?time:NaN;
}
// Compressed demonstration periods keep even the outer planets visibly moving.
// The starting positions and orbital planes still use the selected date's elements.
export const ORBIT_DEMO_PERIODS_SECONDS=[60,82,105,140,220,285,350,420];
export function advanceOrbitDemo(seconds,dt,{animate=true,paused=false,speed=1}={}){
  return seconds+(animate&&!paused?Math.max(0,dt)*speed:0);
}
export function demoOrbitPosition(index,dateMs,seconds){
  return orbitPosition(index,dateMs,null,seconds/ORBIT_DEMO_PERIODS_SECONDS[index]*Math.PI*2);
}
export function elementsAt(index,dateMs){const centuries=(dateMs/86400000+2440587.5-2451545)/36525;return ORBIT_ELEMENTS[index][0].map((v,i)=>v+ORBIT_ELEMENTS[index][1][i]*centuries);}
export function compressedRadius(au){return 3.2+7.2*Math.log1p(au*1.3);}
export function orbitPosition(index,dateMs,eccentricAnomaly=null,meanAnomalyOffset=0){
  const [a,e,inc,longitude,peri,node]=elementsAt(index,dateMs),M=((longitude-peri+180)%360+360)%360*RAD-Math.PI+meanAnomalyOffset;
  let E=eccentricAnomaly;
  if(E===null){E=M;for(let i=0;i<9;i++)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));}
  const xp=a*(Math.cos(E)-e),yp=a*Math.sqrt(1-e*e)*Math.sin(E),w=(peri-node)*RAD,n=node*RAD,ii=inc*RAD;
  const x=(Math.cos(w)*Math.cos(n)-Math.sin(w)*Math.sin(n)*Math.cos(ii))*xp+(-Math.sin(w)*Math.cos(n)-Math.cos(w)*Math.sin(n)*Math.cos(ii))*yp;
  const y=(Math.cos(w)*Math.sin(n)+Math.sin(w)*Math.cos(n)*Math.cos(ii))*xp+(-Math.sin(w)*Math.sin(n)+Math.cos(w)*Math.cos(n)*Math.cos(ii))*yp;
  const z=Math.sin(w)*Math.sin(ii)*xp+Math.cos(w)*Math.sin(ii)*yp;
  const au=Math.hypot(x,y,z),scale=compressedRadius(au)/au;
  return {au,vector:[x,z,-y],display:[x*scale,z*scale,-y*scale]};
}
export function orbitTrack(index,dateMs,segments=256){return Array.from({length:segments},(_,j)=>orbitPosition(index,dateMs,j/segments*Math.PI*2).display);}

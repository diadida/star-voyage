// Shared screen-space placement for orbit, satellite and spacecraft labels.
export function overlaps(a,b,gap=5){
  return a.x<b.x+b.width+gap&&a.x+a.width>b.x-gap&&a.y<b.y+b.height+gap&&a.y+a.height>b.y-gap;
}
export function placeLabel(anchor,size,occupied,bounds,offsets=null){
  if(![anchor.x,anchor.y,size.width,size.height].every(Number.isFinite))return null;
  const w=size.width,h=size.height;
  offsets??=[[14,-h-10],[14,10],[-w-14,-h-10],[-w-14,10],[14,-h-48],[-w-14,-h-48],[14,48],[-w-14,48],[14,-h-86],[-w-14,-h-86],[14,86],[-w-14,86]];
  for(const [dx,dy] of offsets){
    const rect={x:anchor.x+dx,y:anchor.y+dy,width:w,height:h};
    if(rect.x<bounds.left||rect.y<bounds.top||rect.x+w>bounds.right||rect.y+h>bounds.bottom)continue;
    if(!occupied.some(b=>overlaps(rect,b)))return rect;
  }
  return null; // A hidden redundant label is preferable to unreadable overlap.
}
export function uiLabelObstacles(){
  const selector='.header,.top-nav,.sky-credit,.atlas-breadcrumb,.planet-navigation,.home-panel,.detail-panel,.selection-card,.solar-toolbar,.ephemeris,#viewControls,.scene-tools,#detailEffects,#systemPanel,.motion-note,.science-panel,.layers-panel,.moon-navigation,.atlas-dock,.music-bar,.music-panel,.footer,.immersive-exit,.tour-banner,#timelineToggle,#overviewTimeline,#previewPanel,#restorePreview,#gestureHud';
  return [...(document.querySelectorAll?.(selector)||[])].flatMap(el=>{
    if(el.hidden||el.closest('[hidden]'))return [];
    const style=getComputedStyle(el);if(style.display==='none'||style.visibility==='hidden')return [];
    const r=el.getBoundingClientRect();return r.width>0&&r.height>0?[{x:r.left,y:r.top,width:r.width,height:r.height}]:[];
  });
}
export function labelSize(el,fallback={width:90,height:27}){
  return {width:el.offsetWidth||fallback.width,height:el.offsetHeight||fallback.height};
}
export function sphereOccludes(point,center,radius,camera){
  const dx=point.x-camera.x,dy=point.y-camera.y,dz=point.z-camera.z,length2=dx*dx+dy*dy+dz*dz;
  if(length2===0)return false;
  const cx=center.x-camera.x,cy=center.y-camera.y,cz=center.z-camera.z;
  const t=(cx*dx+cy*dy+cz*dz)/length2;if(t<=0||t>=1)return false;
  return (cx-t*dx)**2+(cy-t*dy)**2+(cz-t*dz)**2<radius*radius;
}

// Display framing only: the date-dependent planetary coordinates stay untouched.
export function overviewPose(width,height){
  const aspect=Math.max(.25,width/height),mobile=width<=700;
  const distance=mobile?Math.max(164,34/(Math.tan(21*Math.PI/180)*aspect)*1.08):Math.max(72,106/aspect);
  const elevation=(mobile?34:24)*Math.PI/180;
  return [distance*.10,distance*Math.sin(elevation),distance*Math.cos(elevation)];
}

// Fraction of the viewport reserved for the globe. Saturn needs clearance
// for the outer ring. A short screen leaves less room above the controls.
export function closeupDistance(width,height,id) {
  const narrow=width<=700, ring=id==='saturn';
  const radius=(ring?2.65:id==='sun'||id==='moon'?3.65:3.45)*(narrow?.6:1);
  const available=narrow?Math.max(63,(height-465)*.415):height*.294;
  const pixels=ring?Math.min(available*.68,width*(narrow?.19:.109)):Math.min(available,width*(narrow?.37:.194));
  return Math.min(id==='moon'?28:40,radius*Math.hypot(1,height/(2*Math.tan(21*Math.PI/180)*pixels)));
}

// Position actual dates on a linear axis and stagger nearby hit targets.
export function milestoneLayout(missions,width=1000){
  const start=Date.UTC(1965,0,1),end=Date.UTC(2026,11,31),lanes=[];
  return missions.map(mission=>{
    const fraction=Math.max(.025,Math.min(.975,(Date.parse(mission.date+'T12:00:00Z')-start)/(end-start)));
    const x=fraction*width;let lane=lanes.findIndex(previous=>x-previous>=30);
    if(lane<0)lane=lanes.length;lanes[lane]=x;
    return {id:mission.id,percent:fraction*100,lane};
  });
}

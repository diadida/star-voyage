import assert from 'node:assert/strict';
import {GestureIntent,UIHoldIntent,ReturnIntent} from '../gesture-intent.js';
const pinch={pinched:true,fist:false,v_sign:false,ratio:.4};
const intent=new GestureIntent();
assert.equal(intent.update(pinch,0,'rotate',.35).mode,'rotate');
assert.equal(intent.update(pinch,260,'rotate',.35).mode,'zoom');
const opened={...pinch,pinched:false,ratio:1.1};
assert.ok(intent.update(opened,400,'zoom',.35).zoom>.7,'Opening fingers must visibly zoom in');
assert.ok(intent.update({...pinch,ratio:.3},500,'zoom',.8).zoom<.4,'Closing fingers must zoom back out');
const v={...opened,v_sign:true};
intent.update(v,600,'zoom',.3);
assert.equal(intent.update(v,930,'zoom',.3).mode,'rotate');
assert.equal(intent.update(v,1400,'rotate',.3).mode,'rotate','A held V must toggle only once');
intent.update(opened,1500,'rotate',.3);intent.update(v,1600,'rotate',.3);
assert.equal(intent.update(v,1950,'rotate',.3).mode,'zoom');
intent.reset();
assert.equal(intent.update(pinch,2200,'rotate',.4).mode,'rotate','Losing hand clears pending holds');
console.log('PASS: pinch-to-zoom, continuous finger zoom, V toggle and release latch');
const ui=new UIHoldIntent(),a={},b={};
assert.equal(ui.update(a,true,0).activate,false);
assert.equal(ui.update(a,true,500).activate,true);
assert.equal(ui.update(a,true,1200).activate,false,'A held pinch cannot click repeatedly');
assert.equal(ui.update(b,true,1400).activate,false,'Dragging a held pinch across another button must not click it');
ui.update(null,false,1500);ui.update(a,true,1600);ui.update(b,true,1800);
assert.equal(ui.update(b,true,2100).activate,false,'Changing target restarts the hold');
assert.equal(ui.update(b,true,2300).activate,true);
console.log('PASS: UI confirmation dwell, release latch and target change protection');

ui.reset();
ui.update(a,true,2500);
ui.reset(); // tracking lost mid-hold
assert.equal(ui.update(a,true,3200).activate,false,'An interrupted hold must restart');
assert.equal(ui.update(a,true,3700).activate,true);
console.log('PASS: interrupted confirmation cannot activate on reacquisition');

const back=new ReturnIntent();
const thumb={thumbs_up:true,x:.4,y:.55};
for(const t of [0,100,300,500,680,800,999]){
  const result=back.update({...thumb,x:.4+.01*Math.sin(t),pointer_x:t/1000},t);
  assert.equal(result.activate,false);
  assert.equal(result.progress,t/1000);
}
assert.equal(back.update(thumb,1000).activate,true);
assert.equal(back.update(thumb,1100).activate,false,'One activation per thumbs-up');
for(const interrupt of [null,opened,pinch,v,{fist:true}, {...thumb,open_palm:true}, {...thumb,x:NaN}]){
  back.reset();
  for(let t=0;t<=900;t+=100)back.update(thumb,t);
  assert.equal(back.update(interrupt,950).progress,0);
  assert.equal(back.update(thumb,1010).progress,0,'Release or loss must clear a pending return');
}
back.reset();
for(let t=0;t<=800;t+=100)back.update(thumb,t);
assert.equal(back.update({...thumb,y:.7},900).progress,0,'Moving the palm restarts the timer');
assert.equal(back.update({...thumb,y:.7},1000).progress,.1);
assert.equal(back.update({...thumb,y:.7},2000).progress,0,'A frozen camera cannot finish the hold');
console.log('PASS: stationary thumbs-up, timer, single return, release, motion and camera stalls');

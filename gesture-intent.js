// Pose intent is independent of rendering so holds and toggles can be regression-tested.
export class GestureIntent {
  constructor(){ this.reset(); }
  reset(){this.pinchSince=null;this.vSince=null;this.vLatched=false;this.fistSince=null;this.anchor=null;this.lastMode=null;}
  update(hand, now, mode, zoomValue){
    const result={mode,hold:0,zoom:null};
    if(mode!==this.lastMode){this.anchor=null;this.pinchSince=null;this.fistSince=null;this.lastMode=mode;}
    if(hand.v_sign){
      if(this.vSince===null)this.vSince=now;
      result.hold=Math.min(1,(now-this.vSince)/300);
      if(!this.vLatched&&result.hold>=1){result.mode=mode==='zoom'?'rotate':'zoom';this.vLatched=true;this.anchor=null;this.lastMode=result.mode;}
      return result;
    }
    this.vSince=null;this.vLatched=false;
    if(mode==='rotate'){
      if(hand.pinched&&!hand.fist){
        if(this.pinchSince===null)this.pinchSince=now;
        result.hold=Math.min(1,(now-this.pinchSince)/240);
        if(result.hold>=1){result.mode='zoom';this.anchor={ratio:hand.ratio,value:zoomValue};this.lastMode='zoom';this.pinchSince=null;}
      }else this.pinchSince=null;
    }else{
      if(hand.fist){
        if(this.fistSince===null)this.fistSince=now;
        if(now-this.fistSince>650){result.mode='rotate';this.lastMode='rotate';this.anchor=null;}
        return result;
      }
      this.fistSince=null;
      if(!this.anchor)this.anchor={ratio:hand.ratio,value:zoomValue};
      result.zoom=Math.max(0,Math.min(1,this.anchor.value+(hand.ratio-this.anchor.ratio)*.6));
    }
    return result;
  }
}

// Require a continuous, stationary thumbs-up. Use palm coordinates so a
// drifting fingertip or a control under the pointer cannot change the action.
export const RETURN_MS = 1000;
export class ReturnIntent {
  constructor(){this.reset();}
  reset(){this.anchor=null;this.last=null;this.latched=false;}
  update(hand,now){
    if(!hand?.thumbs_up || hand.pinched || hand.open_palm || hand.v_sign || hand.fist ||
       !Number.isFinite(hand.x) || !Number.isFinite(hand.y)){
      this.reset();
      return {progress:0,activate:false};
    }
    if(this.latched)return {progress:1,activate:false};
    const {x,y}=hand;
    if(!this.anchor || now-this.last>260 || now<this.last ||
       Math.hypot(x-this.anchor.x,y-this.anchor.y)>.065){
      this.anchor={x,y,since:now};
    }
    this.last=now;
    const progress=Math.min(1,(now-this.anchor.since)/RETURN_MS);
    this.latched=progress>=1;
    return {progress,activate:this.latched};
  }
}

// A UI hold is independent of scene gestures, with one activation per release.
export class UIHoldIntent {
  constructor(){this.reset();}
  reset(){this.target=null;this.since=null;this.latched=false;}
  update(target,pinched,now){
    if(!pinched){this.reset();return {progress:0,activate:false};}
    if(this.latched)return {progress:0,activate:false};
    if(!target){this.target=null;this.since=null;return {progress:0,activate:false};}
    if(target!==this.target){this.target=target;this.since=now;}
    const progress=Math.min(1,(now-this.since)/480);
    if(progress>=1){this.latched=true;return {progress:1,activate:true};}
    return {progress,activate:false};
  }
}

// Dwell chooses a target once. After locking, pointing has no effect until
// an explicit reselect, even when a planet moves under the idle fingertip.
export const LOCK_MS = 300, ENTER_MS = 550, RESELECT_MS = 650;

export class StarIntent {
  constructor() { this.reset(); }
  reset(locked = null) {
    this.locked = locked;
    this.cancelAim();
    this.since = null;
    this.fistSince = null;
    this.latched = false;
    this.last = null;
  }
  cancelAim() {
    this.candidate = null;
    this.aimSince = null;
    this.lastHit = null;
  }
  update(id, pinched, now, fist = false) {
    // A stalled camera must never finish an old hold.
    if (this.last !== null && now-this.last > 260) {
      this.cancelAim();
      this.since = null;
      this.fistSince = null;
      this.latched = pinched;
    }
    this.last = now;
    const result = {locked:this.locked,selected:false,enter:false,aim:null,progress:0,reselecting:false,released:false};
    if (fist && !pinched && this.locked!==null) {
      this.since=null;
      this.latched=false;
      this.fistSince ??= now;
      result.reselecting=true;
      result.progress=Math.min(1,(now-this.fistSince)/RESELECT_MS);
      if(result.progress>=1) {
        this.reset();
        result.locked=null;
        result.released=true;
      }
      return result;
    }
    this.fistSince=null;
    if (pinched) {
      this.cancelAim();
      if (this.locked === null || this.latched) {
        this.latched = true;
        return result;
      }
      this.since ??= now;
      result.progress = Math.min(1,(now-this.since)/ENTER_MS);
      if (result.progress>=1) {
        result.enter = true;
        this.latched = true;
      }
      return result;
    }
    this.since = null;
    this.latched = false;
    if (this.locked !== null) return result;
    if (id === null || fist) {
      if (now-this.lastHit > 110) this.cancelAim();
      return result;
    }
    if (id !== this.candidate) {
      this.candidate = id;
      this.aimSince = now;
    }
    this.lastHit = now;
    result.aim = id;
    result.progress = Math.min(1,(now-this.aimSince)/LOCK_MS);
    if (result.progress>=1) {
      this.locked = result.locked = id;
      result.selected = true;
      result.aim = null;
      result.progress = 0;
      this.cancelAim();
    }
    return result;
  }
}

export class FingerPointer {
  reset() { this.last=null; this.pinching=false; }
  update(hand,now) {
    // Deadband around the original .52 pinch threshold prevents tiny
    // fluctuations from restarting confirmation just before completion.
    const recent = this.last && now-this.last.time < 220;
    this.pinching = !hand.fist && (hand.pinched ||
      Boolean(recent && this.pinching && hand.ratio < .62));
    const unit = n => Math.max(0,Math.min(1,n));
    let x=unit(((hand.pointer_x??hand.x)-.08)/.84);
    let y=unit(((hand.pointer_y??hand.y)-.04)/.88);
    if (recent) {
      const dx=x-this.last.x,dy=y-this.last.y;
      const speed=Math.min(1,Math.hypot(dx,dy)*12);
      const weight=1-Math.exp(-(now-this.last.time)/(95-76*speed));
      x=this.last.x+dx*weight;
      y=this.last.y+dy*weight;
    }
    this.last={x,y,time:now};
    return [x,y];
  }
}

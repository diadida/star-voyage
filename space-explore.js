import {MISSIONS,searchCatalog,diameterKm,diameterRatio} from './space-explore-data.js';
import {ORBIT_DATE_MIN,ORBIT_DATE_MAX,parseOrbitDate} from './space-orbits.js';
import {milestoneLayout} from './space-layout.js';

const $=id=>document.getElementById(id);
const el=(tag,className,text)=>{
  const node=document.createElement(tag);if(className)node.className=className;
  if(text!==undefined)node.textContent=text;return node;
};
const dateLabel=value=>value.replaceAll('-',' / ');

export class AtlasExplorer {
  constructor({bodies,navigate,stopTour,applyDate,getEpoch,highlightBody}) {
    Object.assign(this,{bodies,navigate,stopTour,applyDate,getEpoch,highlightBody});
    this.category='all';this.activeResult=0;this.missionIndex=0;
    this.catalog=[...bodies.map(body=>({id:body.id,name:body.name,en:body.en,category:'body',description:body.short,
      aliases:body.id==='moon'?'月亮 yueqiu yueliang':body.id==='sun'?'太阳 taiyang 恒星':body.id==='earth'?'地球 diqiu 蓝色星球':body.id==='mars'?'火星 huoxing':body.id==='jupiter'?'木星 muxing':body.id==='saturn'?'土星 tuxing':body.id==='venus'?'金星 jinxing':body.id==='mercury'?'水星 shuixing':body.id==='uranus'?'天王星 tianwangxing':'海王星 haiwangxing'})),
      ...MISSIONS.map(m=>({id:m.id,name:m.name,en:m.en,category:'mission',description:m.summary,aliases:m.agency+' '+m.kind+' '+m.date+' '+bodies.find(b=>b.id===m.body).name}))];
    this.buildSearch();this.buildCompare();this.buildMissions();this.buildDate();this.buildOverviewTimeline();
    $('searchButton').addEventListener('click',()=>this.open('atlasSearch'));
    $('scaleTab').addEventListener('click',()=>this.open('atlasCompare'));
    $('missionsTab').addEventListener('click',()=>this.open('atlasMissions'));
    $('epochButton').addEventListener('click',()=>this.openDate());
    $('mobileEpochButton').addEventListener('click',()=>this.openDate());
    for(const id of ['atlasSearch','atlasCompare','atlasMissions','atlasDate']) {
      const dialog=$(id);
      dialog.querySelector('[data-atlas-close]').addEventListener('click',()=>dialog.close());
      dialog.addEventListener('click',event=>{if(event.target!==dialog)return;
        const r=dialog.getBoundingClientRect();
        if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
      });
      dialog.addEventListener('close',()=>{this.stopReplay();this.syncTriggers();});
      // Keep keyboard shortcuts local to the active dialog, including Escape.
      dialog.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();dialog.close();}
        event.stopPropagation();
      });
    }
    addEventListener('keydown',event=>{
      const typing=/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)||event.target.isContentEditable;
      if(document.body.classList.contains('in-prologue')||typing||document.querySelector('dialog[open]'))return;
      if(event.key==='/'||((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k')) {
        event.preventDefault();this.open('atlasSearch');
      }
    });
    addEventListener('pagehide',()=>this.stopReplay());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stopReplay();});
    document.addEventListener('pointerdown',event=>{
      if(this.overviewReplay&&event.target.closest('#universe,#planetNav,#sunNav,#solarToolbar,#viewControls,#enterPlanet,#galaxyTab,#orbitTab'))this.stopReplay();
    },true);
  }
  dialog(id,title,kicker,className='') {
    const dialog=el('dialog','atlas-dialog '+className);dialog.id=id;
    dialog.setAttribute('aria-labelledby',id+'Title');dialog.setAttribute('data-hand-scroll','');
    const header=el('header','atlas-dialog-heading'),text=el('div');
    text.append(el('small','atlas-kicker',kicker));const h=el('h2','',title);h.id=id+'Title';text.append(h);
    const close=el('button','atlas-close','×');close.type='button';close.dataset.atlasClose='';close.setAttribute('aria-label','关闭'+title);
    header.append(text,close);dialog.append(header);document.body.append(dialog);return dialog;
  }
  syncTriggers() {
    for(const [trigger,id] of [['searchButton','atlasSearch'],['scaleTab','atlasCompare'],['missionsTab','atlasMissions'],['epochButton','atlasDate'],['mobileEpochButton','atlasDate']]) {
      $(trigger).setAttribute('aria-expanded',String($(id).open));
    }
  }
  open(id) {
    this.stopReplay();
    this.stopTour();
    document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    $(id).showModal();this.syncTriggers();
    if(id==='atlasSearch'){$('atlasQuery').value='';this.activeResult=0;this.renderResults();$('atlasQuery').focus();}
  }
  body(id){return this.bodies.find(b=>b.id===id);}
  visit(id,dialog) {$(dialog).close();this.navigate(id);}
  buildSearch() {
    const dialog=this.dialog('atlasSearch','下一站，去哪里？','FIND YOUR NEXT WORLD','atlas-search-dialog');
    const field=el('div','atlas-search-field');field.append(el('span','','⌕'));
    const input=el('input');input.id='atlasQuery';input.type='search';input.placeholder='搜索天体、航天任务，中英文均可';input.autocomplete='off';
    input.setAttribute('aria-label','搜索天体与航天任务');input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls','atlasResults');input.setAttribute('aria-expanded','true');
    field.append(input,el('kbd','','ESC'));dialog.append(field);
    const filters=el('div','atlas-filters');filters.setAttribute('aria-label','搜索范围');
    for(const [id,label] of [['all','全部'],['body','天体'],['mission','航天任务']]) {
      const button=el('button','',label);button.type='button';button.dataset.category=id;
      button.addEventListener('click',()=>{this.category=id;this.activeResult=0;this.renderResults();input.focus();});filters.append(button);
    }
    dialog.append(filters);
    const status=el('p','atlas-search-status');status.id='atlasSearchStatus';status.setAttribute('role','status');dialog.append(status);
    const results=el('div','atlas-results');results.id='atlasResults';results.setAttribute('role','listbox');results.setAttribute('aria-label','搜索结果');dialog.append(results);
    dialog.append(el('p','atlas-dialog-foot','↑ ↓ 选择目的地　Enter 出发　Esc 关闭'));
    input.addEventListener('input',()=>{this.activeResult=0;this.renderResults();});
    input.addEventListener('keydown',event=>{
      if(event.isComposing)return;
      if(['ArrowDown','ArrowUp'].includes(event.key)) {
        event.preventDefault();const length=this.results.length;if(!length)return;
        this.activeResult=(this.activeResult+(event.key==='ArrowDown'?1:-1)+length)%length;this.highlightResult(true);
      } else if(event.key==='Enter') {event.preventDefault();this.chooseResult(this.results[this.activeResult]);}
    });
  }
  renderResults() {
    const query=$('atlasQuery').value;
    this.results=searchCatalog(this.catalog,query,this.category);
    const list=$('atlasResults');list.replaceChildren();
    $('atlasSearchStatus').textContent=query?`找到 ${this.results.length} 个目的地`:'从一个世界，走向下一段旅程';
    document.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===this.category)));
    if(!this.results.length) {
      list.append(el('p','atlas-empty','还没有找到这个目的地。试试「土星」「月球」或「嫦娥」。'));
      $('atlasQuery').removeAttribute('aria-activedescendant');return;
    }
    this.results.forEach((result,index)=>{
      const button=el('button','atlas-result');button.type='button';button.id='atlasResult'+index;
      button.setAttribute('role','option');
      const body=this.body(result.category==='body'?result.id:MISSIONS.find(m=>m.id===result.id).body);
      button.append(this.thumb(body,'atlas-result-thumb'));
      const text=el('span','atlas-result-text');text.append(el('b','',result.name),el('small','',result.en));
      button.append(text,el('span','atlas-result-kind',result.category==='body'?body.type:'航天任务'));
      button.addEventListener('click',()=>this.chooseResult(result));list.append(button);
    });this.highlightResult();
  }
  highlightResult(scroll=false) {
    [...$('atlasResults').children].forEach((button,index)=>button.setAttribute('aria-selected',String(index===this.activeResult)));
    const active=$('atlasResult'+this.activeResult);
    if(active){$('atlasQuery').setAttribute('aria-activedescendant',active.id);if(scroll)active.scrollIntoView({block:'nearest'});}
  }
  chooseResult(result) {
    if(!result)return;
    if(result.category==='body')this.visit(result.id,'atlasSearch');
    else {this.missionIndex=MISSIONS.findIndex(m=>m.id===result.id);this.renderMission();this.open('atlasMissions');}
  }
  thumb(body,className) {
    const image=el('img',className);image.src='./assets/planets/'+body.map;image.alt='';image.draggable=false;return image;
  }
  select(id,label,initial) {
    const wrap=el('label','atlas-select-label',label),select=el('select');select.id=id;select.setAttribute('aria-label',label);
    for(const body of this.bodies){const option=el('option','',body.name);option.value=body.id;select.append(option);}
    select.value=initial;wrap.append(select);return wrap;
  }
  buildCompare() {
    const dialog=this.dialog('atlasCompare','把大小，放在一起看','A SENSE OF SCALE','atlas-compare-dialog');
    dialog.append(el('p','atlas-intro','总览让每颗星球都清晰可见。在这里，用同一把尺子重新认识它们。'));
    const controls=el('div','atlas-compare-controls');
    controls.append(this.select('compareA','观测天体','jupiter'),this.select('compareB','参照天体','earth'));
    const swap=el('button','atlas-secondary','交换');swap.type='button';swap.setAttribute('aria-label','交换两个对比天体');
    swap.addEventListener('click',()=>{const first=$('compareA').value;$('compareA').value=$('compareB').value;$('compareB').value=first;this.renderCompare();});controls.append(swap);dialog.append(controls);
    const stage=el('div','atlas-compare-stage');stage.id='compareStage';dialog.append(stage);
    const caption=el('p','atlas-ratio');caption.id='compareRatio';caption.setAttribute('aria-live','polite');dialog.append(caption);
    dialog.append(el('p','atlas-scale-note','圆面直径使用同一线性比例；小天体可能仅占几个像素。只比较球体，不包含光环。'));
    const heading=el('div','atlas-strip-heading');heading.append(el('h3','','八大行星 · 同尺速览'),el('small','','以木星为参照'));dialog.append(heading);
    const strip=el('div','atlas-size-strip');strip.setAttribute('aria-label','八大行星直径对比');
    const planets=this.bodies.filter(b=>!['sun','moon'].includes(b.id)),largest=Math.max(...planets.map(diameterKm));
    for(const body of planets) {
      const button=el('button','atlas-size-item');button.type='button';button.setAttribute('aria-label','对比'+body.name+'与地球');
      const circle=el('span','atlas-strip-circle');circle.style.setProperty('--ratio',diameterKm(body)/largest);circle.append(this.thumb(body,'atlas-sphere'));
      button.append(circle,el('b','',body.name),el('small','',diameterKm(body).toLocaleString('zh-CN')+' km'));
      button.addEventListener('click',()=>{$('compareA').value=body.id;$('compareB').value='earth';this.renderCompare();});strip.append(button);
    }dialog.append(strip);
    const foot=el('p','atlas-dialog-foot','行星使用赤道直径，月球使用平均直径。数值与本站天体档案一致。 '),source=el('a','','NASA 行星数据');source.href='https://nssdc.gsfc.nasa.gov/planetary/factsheet/';source.target='_blank';source.rel='noopener noreferrer';foot.append(source);dialog.append(foot);
    $('compareA').addEventListener('change',()=>this.renderCompare());$('compareB').addEventListener('change',()=>this.renderCompare());this.renderCompare();
  }
  renderCompare() {
    const a=this.body($('compareA').value),b=this.body($('compareB').value),max=Math.max(diameterKm(a),diameterKm(b));
    const stage=$('compareStage');stage.replaceChildren();
    for(const body of [a,b]) {
      const figure=el('figure','atlas-scale-body'),space=el('div','atlas-scale-space'),circle=el('div','atlas-scale-sphere');
      circle.style.setProperty('--ratio',diameterKm(body)/max);circle.append(this.thumb(body,'atlas-sphere'));space.append(circle);
      const caption=el('figcaption');caption.append(el('b','',body.name),el('span','',diameterKm(body).toLocaleString('zh-CN')+' km'));
      const visit=el('button','atlas-text-button','近距离观测');visit.type='button';visit.setAttribute('aria-label','近距离观测'+body.name);visit.addEventListener('click',()=>this.visit(body.id,'atlasCompare'));
      caption.append(visit);figure.append(space,caption);stage.append(figure);
    }
    const ratio=diameterRatio(a,b),value=ratio.toLocaleString('zh-CN',{maximumSignificantDigits:4});
    $('compareRatio').replaceChildren(document.createTextNode(a.name+'的直径约为'+b.name+'的 '),el('strong','',value+' 倍'));
  }
  buildMissions() {
    const dialog=this.dialog('atlasMissions','人类的星际足迹','JOURNEYS BEYOND HOME','atlas-mission-dialog');
    const intro=el('div','atlas-mission-intro');intro.append(el('p','atlas-intro','从一次登月，到对遥远海洋的想象。沿着时间，重访探索发生的世界。'));
    const replay=el('button','atlas-secondary','自动回放');replay.id='missionReplay';replay.type='button';replay.setAttribute('aria-pressed','false');replay.addEventListener('click',()=>this.replay?this.stopReplay():this.startReplay());intro.append(replay);dialog.append(intro);
    const timeline=el('div','atlas-mission-timeline');timeline.setAttribute('aria-label','按发射时间选择任务');
    MISSIONS.forEach((mission,index)=>{
      const button=el('button','atlas-timeline-stop');button.type='button';button.dataset.mission=mission.id;button.setAttribute('aria-label',mission.date.slice(0,4)+'年 '+mission.name);
      button.append(el('span','atlas-timeline-dot'),el('small','',mission.date.slice(0,4)),el('b','',mission.name));
      button.addEventListener('click',()=>{this.stopReplay();this.missionIndex=index;this.renderMission();});timeline.append(button);
    });dialog.append(timeline);
    const content=el('article','atlas-mission-card');content.id='missionCard';content.setAttribute('aria-live','polite');dialog.append(content);
    const transport=el('div','atlas-mission-transport');
    for(const [text,delta] of [['上一个任务',-1],['下一个任务',1]]) {
      const button=el('button','atlas-secondary',text);button.type='button';button.id=delta<0?'missionPrevious':'missionNext';
      button.addEventListener('click',()=>{this.stopReplay();this.missionIndex+=delta;this.renderMission();});transport.append(button);
    }
    const page=el('span','atlas-mission-count');page.id='missionCount';transport.insertBefore(page,transport.lastChild);dialog.append(transport);
    dialog.append(el('p','atlas-dialog-foot','精选 9 项历史任务 · 按发射日期排列 · 回放展示档案，观测按钮进入目标天体。'));this.renderMission();
  }
  renderMission() {
    this.missionIndex=Math.max(0,Math.min(MISSIONS.length-1,this.missionIndex));
    const m=MISSIONS[this.missionIndex],body=this.body(m.body),card=$('missionCard');card.replaceChildren();
    const art=el('div','atlas-mission-art');art.append(this.thumb(body,'atlas-mission-world'),el('span','',body.en));
    const copy=el('div','atlas-mission-copy');copy.append(el('small','atlas-kicker',m.agency+' · '+m.kind),el('h3','',m.name),el('span','atlas-mission-en',m.en));
    const date=el('time','atlas-mission-date','发射于 '+dateLabel(m.date));date.dateTime=m.date;copy.append(date,el('p','atlas-mission-summary',m.summary),el('p','atlas-mission-detail',m.detail));
    const actions=el('div','atlas-mission-actions'),visit=el('button','atlas-gold-button','观测'+body.name+'系统');visit.type='button';visit.addEventListener('click',()=>this.visit(m.body,'atlasMissions'));
    const epoch=el('button','atlas-secondary','发射日星图');epoch.type='button';epoch.addEventListener('click',()=>{this.applyDate(parseOrbitDate(m.date));$('atlasMissions').close();});actions.append(visit,epoch);
    const source=el('a','atlas-source',m.agency.split(' / ')[0]+' 任务资料');source.href=m.source;source.target='_blank';source.rel='noopener noreferrer';copy.append(actions,source);card.append(art,copy);
    document.querySelectorAll('[data-mission]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mission===m.id)));
    $('missionPrevious').disabled=this.missionIndex===0;$('missionNext').disabled=this.missionIndex===MISSIONS.length-1;
    $('missionCount').textContent=String(this.missionIndex+1).padStart(2,'0')+' / '+String(MISSIONS.length).padStart(2,'0');
    this.syncOverviewMission();
    if(this.overviewReplay)this.highlightBody?.(m.body);
    if($('atlasMissions').open)document.querySelector('[data-mission="'+m.id+'"]').scrollIntoView({block:'nearest',inline:'center',behavior:'instant'});
  }
  startReplay() {
    clearInterval(this.replay);
    this.overviewReplay=!$('atlasMissions').open;
    if(this.missionIndex===MISSIONS.length-1)this.missionIndex=0;
    this.renderMission();$('missionReplay').textContent='暂停回放';$('missionReplay').setAttribute('aria-pressed','true');
    this.replay=setInterval(()=>{if(this.missionIndex>=MISSIONS.length-1){this.stopReplay();return;}this.missionIndex++;this.renderMission();},6000);
    this.syncOverviewPlayback();
  }
  stopReplay() {clearInterval(this.replay);this.replay=null;this.overviewReplay=false;if($('missionReplay')){$('missionReplay').textContent='自动回放';$('missionReplay').setAttribute('aria-pressed','false');}this.syncOverviewPlayback();}
  buildOverviewTimeline(){
    const panel=el('section','overview-timeline');panel.id='overviewTimeline';panel.setAttribute('aria-label','航天探索时间线');
    const heading=el('div','overview-timeline-heading'),year=el('time','overview-mission-year');year.id='overviewMissionYear';
    const name=el('div','overview-mission-name'),title=el('b');title.id='overviewMissionName';const subtitle=el('small');subtitle.id='overviewMissionEnglish';name.append(title,subtitle);
    heading.append(year,name,el('small','','9 项精选任务'));
    const replay=el('button','overview-timeline-action','回放');replay.type='button';replay.id='overviewReplay';replay.setAttribute('aria-label','回放航天探索时间线');replay.setAttribute('aria-pressed','false');
    replay.addEventListener('click',()=>this.replay?this.stopReplay():this.startReplay());
    const epoch=el('button','overview-timeline-action','发射日星图');epoch.type='button';epoch.id='overviewMissionDate';epoch.addEventListener('click',()=>{this.stopReplay();const mission=MISSIONS[this.missionIndex];this.highlightBody?.(mission.body);this.applyDate(parseOrbitDate(mission.date));});
    const archive=el('button','overview-timeline-action','任务档案');archive.type='button';archive.id='overviewArchive';archive.addEventListener('click',()=>{this.renderMission();this.open('atlasMissions');});
    heading.append(replay,epoch,archive);panel.append(heading);
    const axis=el('div','overview-time-axis');axis.id='overviewTimeAxis';axis.setAttribute('aria-label','按发射日期选择任务');
    MISSIONS.forEach((mission,index)=>{
      const point=el('button','overview-time-point');point.type='button';point.dataset.overviewMission=mission.id;
      point.title=mission.date+' · '+mission.name;point.setAttribute('aria-label',mission.date+' '+mission.name);
      point.addEventListener('click',()=>{this.stopReplay();this.missionIndex=index;this.renderMission();this.highlightBody?.(mission.body);});axis.append(point);
    });
    const track=el('div','overview-timeline-track'),strip=el('div','overview-timeline-strip');track.setAttribute('aria-label','发射日期时间轴，可左右滑动');strip.append(axis);
    const years=el('div','overview-time-years');years.setAttribute('aria-hidden','true');for(const y of ['1965','1980','1995','2010','2026'])years.append(el('span','',y));strip.append(years);track.append(strip);panel.append(track);document.body.append(panel);
    const layout=()=>{const positions=milestoneLayout(MISSIONS,axis.clientWidth||800);positions.forEach((position,index)=>{axis.children[index].style.setProperty('--date-position',position.percent+'%');axis.children[index].style.setProperty('--lane',position.lane);});};
    const toggle=$('timelineToggle');
    toggle.addEventListener('click',()=>{
      const expanded=document.body.classList.toggle('timeline-open');
      toggle.setAttribute('aria-expanded',String(expanded));
      if(expanded)layout();else this.stopReplay();
    });
    new ResizeObserver(layout).observe(axis);
    layout();this.syncOverviewMission();
  }
  syncOverviewMission(){
    if(!$('overviewTimeline'))return;const mission=MISSIONS[this.missionIndex];
    $('overviewMissionYear').textContent=mission.date.slice(0,4);$('overviewMissionYear').dateTime=mission.date;
    $('overviewMissionName').textContent=mission.name;$('overviewMissionEnglish').textContent=mission.en+' · '+this.body(mission.body).name;
    document.querySelectorAll('[data-overview-mission]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.overviewMission===mission.id)));
  }
  syncOverviewPlayback(){
    const button=$('overviewReplay');if(!button)return;
    button.textContent=this.replay?'暂停':'回放';button.setAttribute('aria-pressed',String(!!this.replay));
  }
  buildDate() {
    const dialog=this.dialog('atlasDate','选择一日星图','A MOMENT IN THE SOLAR SYSTEM','atlas-date-dialog');
    dialog.append(el('p','atlas-intro','回到某次启航的那一天，看看行星当时在太阳的哪一侧。'));
    const form=el('form','atlas-date-form'),label=el('label','','星图日期'),input=el('input');input.id='atlasEpoch';input.type='date';input.required=true;input.min=ORBIT_DATE_MIN;input.max=ORBIT_DATE_MAX;label.htmlFor=input.id;form.append(label,input);
    const presets=el('div','atlas-date-presets');
    for(const [text,value] of [['今天',null],['J2000','2000-01-01'],['首次登月','1969-07-20']]) {
      const button=el('button','atlas-secondary',text);button.type='button';button.addEventListener('click',()=>{input.value=value||this.today();});presets.append(button);
    }form.append(presets);
    const note=el('p','atlas-date-note','选择日期后将暂停公转，按该日 12:00 UTC 重新计算行星方位。可用范围：1800-01-01 至 2050-01-01。');form.append(note);
    const error=el('p','atlas-date-error');error.id='atlasDateError';error.setAttribute('role','alert');form.append(error);
    const submit=el('button','atlas-gold-button','查看这一日');submit.type='submit';form.append(submit);dialog.append(form);
    const source=el('a','atlas-source','JPL 近似轨道要素与适用范围');source.href='https://ssd.jpl.nasa.gov/planets/approx_pos.html';source.target='_blank';source.rel='noopener noreferrer';dialog.append(source);
    dialog.append(el('p','atlas-dialog-foot','日心方位为近似计算，距离经过压缩；不用于精密观测。月球、卫星和空间站仍采用演示相位。'));
    form.addEventListener('submit',event=>{event.preventDefault();const time=parseOrbitDate(input.value);
      if(!Number.isFinite(time)){$('atlasDateError').textContent='请选择范围内的有效日期。';return;}
      this.applyDate(time);dialog.close();
    });
  }
  today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());}
  openDate() {
    $('atlasEpoch').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date(this.getEpoch()));
    $('atlasDateError').textContent='';this.open('atlasDate');
  }
}

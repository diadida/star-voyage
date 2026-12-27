export const TRACKS=[
  {id:'stellar-drift',title:'星际漂流',en:'STELLAR DRIFT',note:'温暖长音 · 稀疏星光',duration:64},
  {id:'lunar-tides',title:'月海回声',en:'LUNAR TIDES',note:'清冷钟音 · 缓慢潮汐',duration:64},
  {id:'rings-of-light',title:'光环航行',en:'RINGS OF LIGHT',note:'低频铺陈 · 环形回响',duration:64},
];
const $=id=>document.getElementById(id);
export class SpaceAudio{
  constructor(notify){
    this.notify=notify;this.index=0;this.volume=.32;this.playing=false;this.job=0;
    this.audio=$('spaceAudio');this.audio.loop=true;this.audio.volume=this.volume;this.load(0);
    for(const track of TRACKS){const b=document.createElement('button');b.type='button';b.dataset.track=track.id;b.innerHTML='<span><b>'+track.title+'</b><small>'+track.en+' · '+track.note+'</small></span><em>1:04</em>';b.addEventListener('click',()=>this.choose(TRACKS.indexOf(track),true));$('musicTracks').append(b);}
    $('musicToggle').addEventListener('click',()=>this.toggle());$('musicPlayLarge').addEventListener('click',()=>this.toggle());
    $('musicPrevious').addEventListener('click',()=>this.choose(this.index-1,true));$('musicNext').addEventListener('click',()=>this.choose(this.index+1,true));
    $('musicLibrary').addEventListener('click',()=>this.panel($('musicPanel').hidden));$('closeMusic').addEventListener('click',()=>this.panel(false));
    $('musicVolume').addEventListener('input',e=>{this.volume=Number(e.target.value)/100;this.audio.volume=this.volume;$('musicVolumeValue').textContent=Math.round(this.volume*100)+'%';});
    $('musicProgress').addEventListener('input',e=>{if(Number.isFinite(this.audio.duration))this.audio.currentTime=Number(e.target.value)/1000*this.audio.duration;});
    this.audio.addEventListener('timeupdate',()=>this.progress());this.audio.addEventListener('loadedmetadata',()=>this.progress());
    this.audio.addEventListener('playing',()=>{this.playing=true;this.refresh();});this.audio.addEventListener('pause',()=>{this.playing=false;this.refresh();});
    this.audio.addEventListener('error',()=>{this.playing=false;this.refresh();this.notify('音乐载入失败，请检查本地音频素材。');});
    document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='b'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA/.test(e.target.tagName)){e.preventDefault();this.toggle();}});
    this.refresh();
  }
  load(index){this.job++;this.index=(index+TRACKS.length)%TRACKS.length;this.audio.src='./assets/audio/'+TRACKS[this.index].id+'.wav';this.refresh();}
  async choose(index,start=false){const resume=start||this.playing;this.audio.pause();this.load(index);if(resume)await this.play();}
  async play(){const job=++this.job;try{await this.audio.play();if(job!==this.job)return;this.playing=true;}catch(e){if(job!==this.job||e.name==='AbortError')return;this.playing=false;this.notify(e.name==='NotAllowedError'?'请先点击一次音乐播放键启用音频，随后可用手势控制。':'音乐暂时无法播放，请重试。');}this.refresh();}
  toggle(){if(this.playing)this.audio.pause();else this.play();}
  panel(open){$('musicPanel').hidden=!open;$('musicLibrary').setAttribute('aria-expanded',String(open));}
  progress(){const duration=this.audio.duration||64,t=this.audio.currentTime||0;$('musicProgress').value=String(t/duration*1000);$('musicElapsed').textContent=Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');}
  refresh(){
    $('filmAudio').setAttribute('aria-pressed',String(this.playing));
    $('filmAudioText').textContent=this.playing?'音乐开':'音乐关';
    const track=TRACKS[this.index];$('musicTitle').textContent=track.title;$('musicNowPlaying').textContent=track.en;$('musicToggle').setAttribute('aria-label',this.playing?'暂停背景音乐':'播放背景音乐');$('musicToggle').setAttribute('aria-pressed',String(this.playing));$('musicToggle').textContent=this.playing?'Ⅱ':'▶';$('musicPlayLarge').textContent=this.playing?'暂停音乐':'播放音乐';document.body.classList.toggle('music-playing',this.playing);document.querySelectorAll('[data-track]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.track===track.id)));}
}

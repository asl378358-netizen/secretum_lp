/* Each film is either a sibling MP4, or a deferred offline payload. */
let releaseGallery=()=>{},releaseModal=()=>{};
function decode64(data) {
 if (typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(data);
 const s=atob(data), a=new Uint8Array(s.length);
 for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
 return a;
}
function mediaURL(key,urls){
 const payload=by('payload-'+key);
 if(!payload)return S.films[key].url;
 const url=URL.createObjectURL(new Blob([decode64(payload.textContent.trim())],{type:'video/mp4'}));
 urls.push(url);return url;
}
function mountVideo(key,screen,startTime=0,inGallery=false) {
 const f=S.films[key],urls=[];
 const v=document.createElement('video');
 let alive=true,usingData=false;
 v.controls=true;v.playsInline=true;v.preload='none';
 v.setAttribute('webkit-playsinline','');
 v.setAttribute('aria-label',f.title);
 v.poster=S.images[f.img];
 if(!inGallery)v.className='modal-video';
 const tools=document.createElement('div');
 tools.className=inGallery?'movie-error':'player-tools';
 if(inGallery)tools.hidden=true;
 const state=document.createElement('span');
 state.setAttribute('role','status');
 const retry=document.createElement('button');
 retry.type='button';retry.className='text-btn';retry.textContent='Повторить';retry.hidden=true;
 const direct=document.createElement('a');
 direct.className='text-btn';direct.textContent='Открыть видео отдельно';direct.target='_blank';direct.rel='noopener';
 const save=document.createElement('a');
 save.className='text-btn';save.textContent='Скачать MP4';save.download='Secretum-'+key+'.mp4';
 tools.append(state,retry,direct,save);
 screen.replaceChildren(v,tools);
 if(!inGallery&&f.chapters)return chapterPlayer(key,v,screen,state,retry,direct,save,startTime);
 function play(){
  const wanted=v.src;
  const task=v.play();
  if(task)task.catch(err=>{
   if(!alive || v.src!==wanted || err.name==='AbortError')return;
   if(err.name==='NotAllowedError'){notice('Нажмите кнопку воспроизведения.');return}
   if(!v.error)notice('Ролик не запустился.');
  });
 }
 function notice(label){state.textContent=label;tools.hidden=false;retry.hidden=false}
 function attach(url){
  if(!alive)return;
  state.textContent='';tools.hidden=inGallery;retry.hidden=true;
  direct.href=save.href=url;
  v.src=url;play();
 }
 v.onwaiting=()=>{if(alive&&!inGallery)state.textContent='Загружаем видео…'};
 v.onplaying=()=>{tools.hidden=inGallery;state.textContent='';retry.hidden=true};
 v.onerror=()=>{
  if(!alive)return;
  const data=by('payload-'+key);
  if(data&&!usingData){usingData=true;attach('data:video/mp4;base64,'+data.textContent.trim());return}
  notice('Не удалось воспроизвести видео.');
 };
 retry.onclick=()=>{if(v.error)attach(v.src);else play()};
 const stop=()=>{
  if(!alive)return;
  alive=false;v.onwaiting=null;v.onerror=null;v.onplaying=null;v.ontimeupdate=null;v.onloadedmetadata=null;
  v.pause();v.removeAttribute('src');v.querySelectorAll('track').forEach(t=>t.remove());v.load();
  urls.forEach(url=>URL.revokeObjectURL(url));
 };
 if(inGallery)releaseGallery=stop;else releaseModal=stop;
 let url;
 try{url=mediaURL(key,urls)}catch(e){usingData=true;url='data:video/mp4;base64,'+by('payload-'+key).textContent.trim()}
 attach(url);
 if(inGallery)v.focus({preventScroll:true});
}
function showFilm(key,time=0){
 const f=S.films[key];if(!f)return;
 showDialog(f.title,'<div id="movie-body"></div>');
 mountVideo(key,by('movie-body'),time);
}
function pauseAll(){document.querySelectorAll('video').forEach(v=>v.pause())}
window.addEventListener('pagehide',pauseAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseAll()});

// Seek only once the player is ready. Some embedded players silently rewind
// to zero when Range requests are ignored. In that case remux the tail
// from the original media samples. No new audio or video is encoded.
function chapterPlayer(key,video,screen,state,retry,direct,save,requested) {
 const film=S.films[key], chapters=film.chapters;
 const timeline=document.createElement('div');
 timeline.className='chapters';timeline.setAttribute('aria-label','Перейти к главе');
 const buttons=chapters.map(([t,label],i)=>{
  const button=document.createElement('button');
  button.type='button';button.dataset.time=t;
  button.innerHTML='<time>'+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'</time>'+esc(label);
  button.onclick=()=>jump(i);
  timeline.append(button);return button;
 });
 screen.append(timeline);
 if(key==='owner'){
  const note=document.createElement('p');note.className='owner-note';
  note.textContent='52 дБ в ролике относятся к плите заполнения. Звукоизоляцию двери с дополнительным уплотнением короба и автопорогом владелец Secretum оценивает примерно в 45 дБ.';
  screen.append(note);
 }
 const payload=by('payload-'+key),controller=new AbortController();
 const master=payload?new Blob([decode64(payload.textContent.trim())],{type:'video/mp4'}):null;
 let original=film.url,tailURL='',ccURL='',active=true,forceData=false;
 let token=0,offset=0,pending=null,watchdog,download=null,split=false,which=0;
 let rememberedMute=video.muted,subtitlesOn=false;
 const revoke=url=>{if(url&&url.startsWith('blob:'))URL.revokeObjectURL(url)};
 if(master){
  try{original=URL.createObjectURL(master)}
  catch{original='data:video/mp4;base64,'+payload.textContent.trim();forceData=true}
 }
 save.href=original;direct.href=original;
 video.preload='auto';
 function mark(i){buttons.forEach((b,j)=>b.setAttribute('aria-current',String(i===j)))}
 function refresh(){
  if(!active||pending)return;
  const t=offset+video.currentTime;
  let index=0;
  chapters.forEach(([start],i)=>{if(t+.015>=start)index=i});
  mark(index);
 }
 function captions(){
  if(!film.subtitles)return;
  const previous=video.querySelector('track');
  if(previous){subtitlesOn=previous.track.mode==='showing';previous.remove()}
  revoke(ccURL);
  const hh=t=>new Date(Math.max(0,Math.round(t*1000))).toISOString().slice(11,23);
  const sec=s=>s.split(':').reduce((n,x)=>n*60+Number(x),0);
  const blocks=film.subtitles.trim().split(/\r?\n\s*\r?\n/).slice(1);
  const shifted=blocks.flatMap(block=>{
   const m=block.match(/^(\S+) --> (\S+)([\s\S]*)/);
   if(!m||sec(m[2])<=offset)return [];
   return [hh(sec(m[1])-offset)+' --> '+hh(sec(m[2])-offset)+m[3]];
  });
  const track=document.createElement('track');
  track.kind='subtitles';track.label='Русский';track.srclang='ru';
  const content='WEBVTT\n\n'+shifted.join('\n\n')+'\n';
  try{ccURL=URL.createObjectURL(new Blob([content],{type:'text/vtt;charset=utf-8'}))}
  catch{ccURL='data:text/vtt;charset=utf-8,'+encodeURIComponent(content)}
  track.src=ccURL;track.default=subtitlesOn;video.append(track);
  if(subtitlesOn)track.track.mode='showing';
 }
 function play(){
  const job=token;
  video.play()?.catch(e=>{
   if(!active||token!==job||e.name==='AbortError')return;
   if(e.name==='NotAllowedError'){state.textContent='Нажмите ▶ в плеере.';return}
   if(!video.error&&!pending)error();
  });
 }
 function restore(){
  clearTimeout(watchdog);pending=null;
  video.style.opacity='';video.muted=rememberedMute;
  screen.removeAttribute('aria-busy');
  state.textContent=offset?'Фрагмент с '+buttons[which].querySelector('time').textContent:'';
  retry.hidden=true;
 }
 function error(){
  if(!active)return;
  video.pause();restore();retry.hidden=false;
  state.textContent='Не удалось открыть выбранную главу.';
 }
 function parts(){
  if(!download){
   const get=async(url,type)=>{
    const r=await fetch(url,{signal:controller.signal});
    if(!r.ok)throw Error('Media unavailable');
    return r[type]();
   };
   download=master?Promise.resolve([master,film.restart]):
     Promise.all([get(film.url,'blob'),get('films/'+key+'.jump.json','json')]);
  }
  return download;
 }
 function setSource(url,t){
  const old=tailURL;
  tailURL=t?url:'';
  offset=t;video.dataset.offset=String(t);
  captions();direct.href=url;
  video.src=url;
  if(old&&old!==url)revoke(old);
 }
 function remux(i,job){
  if(!active||job!==token||pending?.fallback)return;
  clearTimeout(watchdog);video.pause();split=true;
  const t=chapters[i][0];pending={fallback:true};
  state.textContent='Загружаем главу «'+chapters[i][1]+'»…';
  function ready(url){
   if(!active||job!==token){if(t)revoke(url);return}
   setSource(url,t);restore();mark(i);play();
  }
  if(!t){ready(original);return}
  parts().then(([source,index])=>{
   if(!active||job!==token)return;
   if(!index||source.size!==index.size||!index.cuts[t])throw Error('Media version mismatch');
   const chunks=index.cuts[t].map(x=>typeof x==='string'?decode64(x):source.slice(x[0],x[1]));
   const cut=new Blob(chunks,{type:'video/mp4'});
   if(!forceData){try{ready(URL.createObjectURL(cut));return}catch{forceData=true}}
   const reader=new FileReader();reader.onload=()=>ready(reader.result);
   reader.onerror=()=>{if(job===token)error()};reader.readAsDataURL(cut);
  }).catch(()=>{if(job===token){download=null;error()}});
 }
 function check(){
  const p=pending;
  if(!active||!p||p.fallback||video.readyState<1)return;
  const t=chapters[which][0];
  const job=token;
  if(!video.seeking && video.readyState>=2 && Math.abs(video.currentTime-t)<.40){
   restore();mark(which);if(video.paused)play();return;
  }
  if(video.seeking||p.scheduled)return;
  if(p.tries>=3){remux(which,job);return}
  p.tries++;p.scheduled=true;
  try{video.currentTime=t}catch{}
  clearTimeout(watchdog);
  watchdog=setTimeout(()=>{
   if(!active||job!==token||pending!==p)return;
   p.scheduled=false;
   if(video.seeking){
    watchdog=setTimeout(()=>{if(pending===p&&job===token){if(video.seeking)remux(which,job);else check()}},2400);
   }else check();
  },110);
 }
 function jump(i,fresh=false){
  if(!active)return;
  clearTimeout(watchdog);token++;which=i;
  if(!pending)rememberedMute=video.muted;
  video.pause();state.textContent='';retry.hidden=true;mark(i);
  pending={tries:0,scheduled:false};screen.setAttribute('aria-busy','true');
  if(split){remux(i,token);return}
  const t=chapters[i][0];
  if(fresh||video.error){setSource(original,0)}
  if(!t&&!video.currentTime&&!video.seeking){restore();play();return}
  video.muted=true;video.style.opacity='0';state.textContent='Переходим к главе «'+chapters[i][1]+'»…';
  check();
  if(pending&&!pending.fallback)play();
 }
 video.onloadedmetadata=video.onloadeddata=video.oncanplay=video.onseeked=video.onplaying=check;
 video.ontimeupdate=()=>{if(pending)check();else refresh()};
 video.onerror=()=>{
  if(!active)return;
  if(!forceData&&video.src.startsWith('blob:')){
   forceData=true;
   if(master){revoke(original);original='data:video/mp4;base64,'+payload.textContent.trim();save.href=original}
   jump(which,true);return;
  }
  error();
 };
 retry.onclick=()=>jump(which,true);
 releaseModal=()=>{
  active=false;token++;controller.abort();clearTimeout(watchdog);
  video.onloadedmetadata=video.onloadeddata=video.oncanplay=video.onseeked=video.onplaying=video.onerror=video.ontimeupdate=null;
  video.pause();video.removeAttribute('src');video.replaceChildren();video.load();
  revoke(original);revoke(tailURL);revoke(ccURL);
 };
 const selected=chapters.reduce((best,[t],i)=>Math.abs(t-requested)<Math.abs(chapters[best][0]-requested)?i:best,0);
 jump(selected,true);
}

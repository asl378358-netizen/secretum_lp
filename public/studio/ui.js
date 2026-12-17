(()=>{
'use strict';
const $=id=>document.getElementById(id);
const icons={corner:'M3 19V4h10v6h8v9H3ZM3 15h14v-1h-8V4',settings:'M4 5h16M4 12h16M4 19h16 M9 3v4m7 3v4M8 17v4',x:'M5 5l14 14M19 5L5 19',find:'M17 17l4 4M19 10.8a8 8 0 1 1-16 0 8 8 0 1 1 16 0',full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',mini:'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',room:'M3 18h18M5 18v2m14-2v2M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 18v-5a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v5',front:'M4 20h16M6 20V4h12v16m-3-7h-1',angle:'M3 19V6l10-3v18L3 19m10 2 8-3V5l-8-2M9 13h1',edge:'M17 17l4 4M19 10.8a8 8 0 1 1-16 0 8 8 0 1 1 16 0M11 7v8m-4-4h8',door:'M3 20h3V4h12v16h3M6 4l9 2v16l-9-2m6-7h.2',tick:'M5 12l4 4L19 6',chev:'M6 9l6 6 6-6',undo:'M4 10a8 8 0 1 1 2 8M4 4v6h6'};
const I=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const rooms=['Минимализм','Лофт','Хай-тек','Единый декор'], walls=['Молочно-белый','Светлый бежевый','Песочный','Серо-бежевый','Жемчужно-серый','Тёплый серый','Графит','Светлая венецианская штукатурка','Дымчатая венецианская штукатурка','Микроцемент','Крупный кирпич','Мелкий кирпич'], colors=['#f5f3ed','#e9dfcb','#d7bd99','#d0c6b7','#d6d6d4','#aba39b','#48494c'], edges=['Алюминий','Чёрный','Шампань'], widths=[600,700,800,900,1000], heights=[2200,2400,2700,2900,3200];
const unified=a=>a.room===3;
const defaults={code:'H1386',w:800,h:2700,room:3,wall:3,edge:1,dir:1,open:false};
let state={...defaults}, intent={...state}, viewer, catalog=[], tab='room', camera='front', counter=0, controller, loading=false, initial=true, failed=false, savedFocus, direct=false;
// Never reassign the previous room 3 (classic) to wall panels.
const draftKey='egg:matching:1';
try{
 const v=JSON.parse(sessionStorage.getItem(draftKey));
 if(v && widths.includes(v.w) && heights.includes(v.h) && Number.isInteger(v.room) && rooms[v.room] &&
    Number.isInteger(v.wall) && walls[v.wall] && Number.isInteger(v.edge) && edges[v.edge] &&
    [1,-1].includes(v.dir) && /^H\d{3,4}$/.test(v.code) && window.eggBytes?.['wood/'+v.code+'.webp'] && typeof v.open==='boolean')
   state={...v};
}catch{}
const api=window.studio={state,frame:0,shown:null};
const selected=(key,i,label)=>'<button data-'+key+'="'+i+'">'+label+'</button>';
const dim=(label,id,opts)=>'<label>'+label+', мм<span><select id="'+id+'">'+opts.map(n=>'<option>'+n+'</option>').join('')+'</select>'+I('chev')+'</span></label>';
const flame='<svg class="sfire" aria-hidden="true" viewBox="0 0 24 24" width="17" height="17"><path fill="#f35120" d="M12.6.7c2.4 4.8 7.9 6.9 7.9 12.9 0 5.3-3.8 9.1-9 9.1a8.6 8.6 0 0 1-8.6-8.6c0-3.1 1.4-5.3 3.2-7.5.4 2 .8 2.9 1.8 3.6.2-4 2.9-5.6 4.7-9.5Z"/><path fill="#ffb331" d="M11.5 22.7c-2.6-.3-4.9-2.1-4.9-5 0-2.2 1.3-3.5 2.4-4.7l1.1 2.4c1.9-1.6 3.5-4.1 3.4-6.7 2.4 2.8 4 5.4 4 8.1a5.9 5.9 0 0 1-6 5.9Z"/><path fill="#fff5c8" d="M11.5 22.7a2.8 2.8 0 0 1-2.4-2.8c0-1.8 1.5-2.1 3.4-4.6.8 1.6 2 2.7 2 4.3 0 1.8-1.4 3.1-3 3.1Z"/></svg>';
const studioPath=k=>'studio/'+k+(['scene.js','rooms/3.webp','rooms/3mask.webp'].includes(k)?'?v=5':'');
// A small front elevation of the active finish on each preset. Keep these out
// of the primary GPU context, in particular on devices that limit WebGL.
let samples;
async function drawRooms(wood,finish){
 const read=path=>{const el=new Image();el.src=studioPath('rooms/thumb/'+path+'.webp');return el.decode().then(()=>el)};
 if(!samples)samples=Promise.all(['0','1','2','3','3mask'].map(read));
 const rooms=await samples;
 if(finish!==api.shown)return;
 const W=440,H=220,mid=W*.5,bot=H*.832,px=W/10;
 rooms.slice(0,4).forEach((room,i)=>{
   const node=dlg.querySelector('[data-room="'+i+'"] canvas'),g=node.getContext('2d');
   if(node.dataset.preview===finish)return;
   node.dataset.preview=finish;
   g.drawImage(room,0,0,W,H);
   const full=i===3;
   const width=.8*px,y0=bot-2.7*px,x0=mid-width*.5;
   if(full){
    const panels=engine.lining({w:800,dir:1},{room,mask:rooms[4],tex:wood});
    g.drawImage(panels.room,0,0,W,H);
   }else{
    g.drawImage(wood,wood.width*.1,wood.height*(1-2.7/3.2),wood.width*.8,wood.height*2.7/3.2,x0,y0,width,bot-y0);
    g.fillStyle=['#3115030c','#240d0045','#08162823'][i];g.fillRect(x0,y0,width,bot-y0);
   }
   g.strokeStyle='#1f1611bd';g.lineWidth=.85;g.strokeRect(x0,y0,width,bot-y0);
   g.fillStyle='#1b1610';g.fillRect(x0+width-9,bot-px,7,1.3);g.fillRect(x0+width-3.5,bot-px-1,2.4,2.9);
 });
}
function roomButton(i){
 const featured=i===3;
 const flag=featured?'<span class="shotflag">'+flame+'В тренде</span>':'';
 return '<button type="button" data-room="'+i+'" aria-label="'+rooms[i]+(featured?' · В тренде. Дверь и стена в одном декоре':'')+'">'+
  '<canvas width="440" height="220" aria-hidden="true"></canvas>'+flag+'<span class="sroomname">'+rooms[i]+'</span><span class="sroomtick">'+I('tick')+'</span></button>';
}
const dlg=document.createElement('dialog');dlg.id='studio';if(location.hostname.endsWith('.chatgpt.site')&&window.self===window.top)dlg.classList.add('spreview');dlg.setAttribute('aria-label','Примерочная EGGER');
dlg.innerHTML=`
<div id="sbody">
<div id="sstage">
<canvas id="sscene" role="img" aria-label="Скрытая дверь в интерьере. Проведите по горизонтали для поворота камеры."></canvas>
<div id="sload" role="status"><div><button id="sloadclose" data-exit aria-label="Закрыть примерочную">${I('x')}</button><strong id="sstep">Загружаем интерьер</strong><progress max="100" value="0" id="sprog"></progress><p id="snote"></p><div id="sfail" hidden><button id="sretry">Повторить</button><button data-exit>Закрыть</button></div></div></div>
<div id="ssmall" role="status" hidden><span id="sbusy"></span><progress id="smini" max="100" value="0"></progress><div id="sactions" hidden><button id="sagain">Повторить</button><button id="scancel">Закрыть</button></div></div>
</div>
<div id="spanel" role="region" aria-label="Управление примерочной">
<div id="shead">
<div class="slogo"><img src="${studioPath('secretum.svg')}" alt="Secretum" width="147" height="17">PRO</div>
<span>Примерочная EGGER</span>
</div>
<div id="sdock" role="group" aria-label="Ракурс и открывание">
<div id="scam" role="group" aria-label="Ракурс">${['Общий вид','Под углом','Кромка','Четверть'].map((v,i)=>{const k=['front','angle','edge','corner'][i];return '<button data-camera="'+k+'" '+(i===0?'id="sreset" ':'')+'title="'+(i===0?'Вернуть исходный ракурс':i===2?'Кромка у ручки':i===3?'Четверть на верхнем углу':v)+'" aria-label="'+v+'">'+I(k)+(i<2?'<span class="long">'+v+'</span><span class="short">'+(i===0?'Общий':'Угол')+'</span>':'<span>'+v+'</span>')+'</button>'}).join('')}</div>
<button id="sfull" type="button" title="Развернуть сцену" aria-label="Развернуть сцену" aria-pressed="false">${I('full')}</button>
<div id="sdir" role="group" aria-label="Направление открывания">${selected('dir',1,'На себя')+selected('dir',-1,'От себя')}</div>
<button id="stoggle" type="button">${I('door')}<span></span></button>
<button id="sclose" title="Закрыть примерочную" aria-label="Закрыть примерочную">${I('x')}</button>
</div>
<div id="stitle" aria-live="polite"><div><div id="scode"></div><h2 id="sname"></h2></div></div>
<div id="stabs">${['Декор','Дверь','Интерьер'].map((v,i)=>selected('tab',['wood','door','room'][i],v+(i===2?flame:''))).join('')}</div>
<div id="swood" class="spane">
<div id="ssearchbox">${I('find')}<input type="search" autocapitalize="off" autocomplete="off" id="ssearch" placeholder="Код или название" aria-label="Поиск по коду или названию"><span id="scount"></span></div>
<div class="sscroll" id="slist"></div>
<p class="stip">Оттенок и фактуру уточняйте по физическому образцу</p>
</div>
<div id="sdoor" class="spane sscroll" hidden>
<div class="sdims">${dim('Ширина','swidth',widths)+dim('Высота','sheight',heights)}</div>
<div class="scaption">Кромка и фурнитура</div><div class="sopts sedges">${edges.map((e,i)=>selected('edge',i,'<i></i>'+e)).join('')}</div>

<p class="sfine">Показано полотно 59 мм с четвертью 16,5 × 10 мм. Петли слева. Размеры указаны без короба. Высота потолка 3 400 мм.</p><p class="sfine">Возможность изготовления подтвердит инженер.</p>
</div>
<div id="sroomtab" class="spane sscroll" hidden>
<div class="sopts srooms" role="group" aria-label="Стиль интерьера">${[3,0,1,2].map(roomButton).join('')}</div>
<button id="stogether" type="button" aria-label="Сменить общий декор двери и стены"><img id="ssample" alt=""><span>Дверь и стена в одном декоре<small id="smatchcode"></small></span><b>Сменить</b></button>
<div id="spaints"><div class="scaption">Стена</div><div class="swallopts">${walls.map((w,i)=>selected('wall',i,'<i style="background:'+(i<7?colors[i]:'center / cover url('+studioPath('wall/thumb/'+i+'.webp')+')')+'"></i>'+w)).join('')}</div></div>
</div>
<div id="sfoot"><button id="ssum" title="Параметры двери"></button><button id="sadd" disabled>Добавить отделку к проекту</button></div>
</div></div>`;
document.body.appendChild(dlg);
const nextFrame=()=>new Promise(res=>requestAnimationFrame(res));
function viewTab(t){
 const changed=tab!==t;
 tab=t;
 $('swood').hidden=t!=='wood';$('sdoor').hidden=t!=='door';$('sroomtab').hidden=t!=='room';
 dlg.querySelectorAll('[data-tab]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.tab===t));
 if(changed&&t==='room')$('sroomtab').scrollTop=0;
 if(changed&&t==='wood'){
   const active=$('slist').querySelector('[aria-pressed=true]');
   if(active){
    const l=$('slist'),r=active.getBoundingClientRect(),q=l.getBoundingClientRect();
    if(r.top<q.top||r.bottom>q.bottom)l.scrollTop+=r.top-q.top-5;
   }
 }
}
$('stogether').onclick=()=>{
 if(!unified(intent))return;
 $('ssearch').value='';drawList();viewTab('wood');
 $('slist').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
};
function drawList(){
 const q=$('ssearch').value.toLowerCase().replace(/н(?=\d)/g,'h').trim().split(/\s+/);
 const items=catalog.filter(o=>q.every(w=>(o.code+' '+o.st+' '+o.name).toLowerCase().includes(w)));
 $('scount').textContent=items.length;
 $('slist').innerHTML=items.map(o=>'<button data-code="'+o.code+'" aria-pressed="'+(o.code===intent.code)+'" title="'+o.code+' '+o.st+' · '+o.name+'"><span><img src="'+studioPath('wood/'+o.thumb)+'" alt="'+o.name+'"><i>'+I('tick')+'</i></span>'+o.code+' <small>'+o.st+'</small></button>').join('')||'<p>Совпадений нет. Попробуйте код без структуры.</p>';
 $('slist').scrollTop=0;
}
function mark(){
 const a=intent,d=catalog.find(x=>x.code===a.code);
 $('scode').textContent=d?'EGGER  '+d.code+' '+d.st:'EGGER';
 $('sname').textContent=d?d.name:'Выбор декора';

 $('stoggle').querySelector('span').textContent=a.open?'Закрыть':'Открыть';
 $('stoggle').setAttribute('aria-pressed',a.open);
 $('swidth').value=a.w;$('sheight').value=a.h;
 const same=unified(a);
 $('spaints').hidden=same;$('stogether').hidden=!same;
 if(same&&d){
  if($('ssample').dataset.preview!==d.code){
   $('ssample').src=studioPath('wood/'+d.thumb);$('ssample').dataset.preview=d.code;
  }
  $('smatchcode').textContent='EGGER '+d.code+' '+d.st;
 }
 const interiorSummary=same?'Джапанди · Единый декор':walls[a.wall]+' · '+rooms[a.room];
 $('ssum').innerHTML='<b>'+a.w+' × '+a.h+' мм</b> · '+edges[a.edge]+' · '+(a.dir===1?'На себя':'От себя')+'<span>'+interiorSummary+'</span>';
 for(const k of ['code','room','wall','edge','dir','camera']){
   const v=k==='camera'?camera:k==='wall'&&same?null:a[k];
   dlg.querySelectorAll('[data-'+k+']').forEach(x=>{const on=x.dataset[k]===String(v);if(x.getAttribute('aria-pressed')!==String(on))x.setAttribute('aria-pressed',on)});
 }
 viewTab(tab);
}
$('ssearch').addEventListener('input',drawList);
// Keep results above the software keyboard; restore the controls after selection.
if(window.visualViewport){
 const vv=window.visualViewport;
 function keyboard(){
  const show=dlg.open && document.activeElement===$('ssearch') && vv.scale<1.1 && innerHeight-vv.height>110;
  dlg.classList.toggle('skeyboard',show);
  if(show){dlg.style.setProperty('--kh',vv.height+'px');dlg.style.setProperty('--kt',vv.offsetTop+'px')}
 }
 vv.addEventListener('resize',keyboard);vv.addEventListener('scroll',keyboard);
 $('ssearch').addEventListener('focus',keyboard);
 $('ssearch').addEventListener('blur',()=>requestAnimationFrame(keyboard));
 $('slist').addEventListener('mousedown',e=>{if(dlg.classList.contains('skeyboard'))e.preventDefault()});
 $('ssearch').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur()});
}
const pool=new Map();
function cache(key,value){
 if(pool.has(key))pool.delete(key);pool.set(key,value);
 const max=key.startsWith('rooms/')?5:key.includes('/detail/')?2:key.startsWith('wall/')?2:9;
 const type=k=>k.startsWith('rooms/')?'r':k.includes('/detail/')?'d':k.startsWith('wall/')?'w':'t';
 const keys=[...pool.keys()].filter(k=>type(k)===type(key));if(keys.length>max)pool.delete(keys[0]);
 return value;
}
let engine=null, sizes={};
async function prepare(first=false){
 const id=++counter; controller?.abort();controller=new AbortController();
 const signal=controller.signal;
 loading=true;failed=false;$('sadd').disabled=true;
 const active=()=>id===counter&&dlg.open&&!failed;
 const bar=$(first?'sprog':'smini'),msg=$(first?'sstep':'sbusy');
 const a={...intent}, paths=['rooms/'+a.room+'.webp','rooms/'+a.room+'mask.webp','rooms/rear.webp'];
 if(!unified(a)&&a.wall>=7)paths.push('wall/'+a.wall+'.webp');
 const detail=isDetail(camera), code=a.code;
 const d=catalog.find(x=>x.code===code);
 const wood='wood/'+(detail&&d?.detail?'detail/':'')+code+'.webp';
 const queue=[...paths,wood];if(!engine)queue.push('scene.js');if(!catalog.length)queue.push('wood/catalog.json');
 let timer,timeout=false, loaded={}, total=queue.reduce((n,k)=>n+(sizes[k]||0),0),known=queue.every(k=>sizes[k]>0);
 function ping(){clearTimeout(timer);timer=setTimeout(()=>{if(active()){timeout=true;controller.abort();problem()}},15000)}
 function progress(k,n,done=false){
  if(!active()||timeout)return;
  ping();loaded[k]=done?(known?sizes[k]:1):known?Math.min(n,sizes[k]):0;
  bar.value=Math.min(92,92*Object.values(loaded).reduce((a,b)=>a+b,0)/(known?total:queue.length));
 }
 function problem(){
  if(!active())return;
  clearTimeout(timer);failed=true;controller.abort();loading=false;
  msg.textContent=timeout?'Загрузка задерживается':'Не удалось загрузить '+(first?'сцену':'материал');
  $(first?'sfail':'sactions').hidden=false;
  if(first)$('snote').textContent='Проверьте соединение и повторите загрузку.';
  else $('ssmall').hidden=false;
 }
 async function file(k){
  if(pool.has(k)){progress(k,0,true);return cache(k,pool.get(k))}
  const response=await fetch(studioPath(k),{signal});if(!response.ok)throw Error(k);
  let b;
  if(response.body?.getReader){
   let n=0, chunks=[],r=response.body.getReader();
   for(;;){let x=await r.read();if(x.done)break;chunks.push(x.value);n+=x.value.length;progress(k,n)}
   b=new Blob(chunks,{type:response.headers.get('Content-Type')||'application/octet-stream'});
  }else b=await response.blob();
  if(!active()||timeout)throw Error('cancel');
  let result;
  if(k.endsWith('.webp')){
   result=new Image();let url=URL.createObjectURL(b);
   try{result.src=url;await result.decode()}finally{URL.revokeObjectURL(url)}
   if(active())cache(k,result);
  }else result=await b.text();
  progress(k,0,true);return result;
 }
 bar.value=0;$(first?'sfail':'sactions').hidden=true;
 msg.textContent=first?'Загружаем интерьер':a.room!==state.room?'Загружаем интерьер':a.wall!==state.wall?'Загружаем покрытие':'Загружаем '+code+' '+(d?.st||'');
 if(first){$('snote').textContent='Шаг 1 из 3';$('sload').hidden=false;dlg.dataset.ready='false'}
 else $('ssmall').hidden=queue.every(k=>pool.has(k));
 ping();
 try{
  if(first){await nextFrame();await nextFrame();if(!active()||timeout)return}
  const [room,mask,rear,wall]=await Promise.all(paths.map(file));
  if(!active()||timeout)return;
  if(first){msg.textContent='Загружаем отделку';$('snote').textContent='Шаг 2 из 3'}
  const [tex,source,meta]=await Promise.all([file(wood),engine?null:file('scene.js'),catalog.length?null:file('wood/catalog.json')]);
  if(!active()||timeout)return;
  if(first){msg.textContent='Готовим 3D-сцену';$('snote').textContent='Шаг 3 из 3';bar.value=94;await nextFrame()}
  if(!active()||timeout)return;
  if(meta){catalog=JSON.parse(meta);drawList()}
  if(!engine){
    const u=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try{engine=(await import(u)).default}catch{engine=(await import('./scene.js?v=5')).default}finally{URL.revokeObjectURL(u)}
  }
  if(!active()||timeout)return;
  if(!viewer)viewer=engine($('sscene'),api,()=>{camera='free';mark()},()=>change({open:!intent.open}),()=>setCamera(camera==='edge'?'front':'edge'));
  const material=catalog.find(o=>o.code===code);
  if(!material)throw Error('catalog');
  viewer.set({...intent},{room,mask,rear,wall,tex,colors,material},camera,first);
  drawRooms(tex,code).catch(()=>{samples=null});
  if(first){bar.value=99;await nextFrame()}
  if(!active()||timeout)return;
  clearTimeout(timer);Object.assign(state,intent);loading=false;initial=false;mark();
  remember();bar.value=100;$('sload').hidden=true;$('ssmall').hidden=true;$('sadd').disabled=false;
  dlg.dataset.ready='true';
  if(first&&tab==='wood'){
    const list=$('slist'),b=list.querySelector('[aria-pressed=true]');
    if(b&&b.getBoundingClientRect().bottom>list.getBoundingClientRect().bottom){
      list.scrollTop+=b.getBoundingClientRect().top-list.getBoundingClientRect().top-5;
    }
  }
  api.readyAt=performance.now();
 }catch(e){if(active()&&!timeout){console.warn('EGGER',e);problem()}}finally{if(!active())clearTimeout(timer)}
}
function remember(){try{sessionStorage.setItem(draftKey,JSON.stringify(state))}catch{}}
function change(patch){
 if(initial)return;
 if('wall' in patch&&unified(intent))return;
 if('room' in patch)$('sroomtab').scrollTop=0;
 const need=['room','wall','code'].some(k=>k in patch);
 Object.assign(intent,patch);mark();
 if(need){prepare();return}
 Object.assign(state,patch);remember();viewer.update(state);
}
function isDetail(name){return name==='edge'||name==='corner'}
function setCamera(name){
 if(!viewer||initial)return;
 if(isDetail(name)&&!intent.open)change({open:true});
 camera=name;mark();
 if(isDetail(name) && (!viewer.detail()||loading||failed)){prepare();return}
 if(loading||failed)prepare();else viewer.camera(name);
}
function expand(v){
 dlg.classList.toggle('sexpand',v);$('sfull').setAttribute('aria-pressed',v);$('sfull').innerHTML=I(v?'mini':'full');$('sfull').title=v?'Показать настройки':'Развернуть сцену';$('sfull').setAttribute('aria-label',$('sfull').title);
}
function exit(transfer=false,navigating=false){
 if(!dlg.open)return;
 ++counter;controller?.abort();loading=false;failed=false;
 dlg.close();expand(false);$('ssmall').hidden=true;viewer?.pause();
 if(!navigating){
  if((direct||!transfer)&&!document.documentElement.hasAttribute('data-phone-preview')){
   const url=new URL(location.href);
   if(url.searchParams.get('try')==='egger')url.searchParams.delete('try');
   url.hash='egger-studio';
   if(url.href!==location.href)history.replaceState(history.state,'',url);
  }
  if(!transfer)window.eggLocate(savedFocus);
 }
 direct=false;
}
function start(auto=false){
 if(dlg.open)return;
 savedFocus=document.activeElement;direct=auto;api.startedAt=performance.now();window.eggPause();
 intent={...state};mark();dlg.tabIndex=-1;dlg.showModal();document.dispatchEvent(new Event("secretum-studio-open"));dlg.focus({preventScroll:true});
 if(viewer&&!initial){viewer.resume(state,camera);$('sadd').disabled=false;dlg.dataset.ready='true';if(isDetail(camera)&&!viewer.detail())prepare()}
 else prepare(true);
}
window.eggStart=start;
dlg.addEventListener('cancel',e=>{e.preventDefault();if(dlg.classList.contains('sexpand'))expand(false);else exit()});
$('sclose').onclick=()=>exit();
$('sfull').onclick=()=>expand(!dlg.classList.contains('sexpand'));

$('swidth').onchange=e=>change({w:+e.target.value});
$('sheight').onchange=e=>change({h:+e.target.value});
$('ssum').onclick=()=>{viewTab('door');$('sdoor').scrollTop=0};$('stoggle').onclick=()=>change({open:!intent.open});

$('sagain').onclick=()=>prepare();$('sretry').onclick=()=>prepare(true);
$('scancel').onclick=()=>{counter++;controller?.abort();intent={...state};loading=false;failed=false;$('ssmall').hidden=true;$('sadd').disabled=false;camera=viewer.mode();mark()};
$('sadd').onclick=()=>{
 if(loading||failed||initial)return;
 const d=catalog.find(o=>o.code===state.code),a=state;
 const wallText=unified(a)?'Панели EGGER '+d.code+' '+d.st+' в декоре двери · Джапанди':walls[a.wall]+' · '+rooms[a.room];
 const note='EGGER '+d.code+' '+d.st+' «'+d.name+'» · '+a.w+' × '+a.h+' мм · Кромка и фурнитура — '+edges[a.edge]+' · '+(a.dir===1?'На себя':'От себя')+' · Стена — '+wallText;
 const config={version:'2026-12-14.1',code:d.code,structure:d.st,widthMm:a.w,heightMm:a.h,
   finish:['aluminium','black','champagne'][a.edge],opening:a.dir===1?'toward':'away',wall:unified(a)?null:a.wall,room:a.room,
   ...(unified(a)?{wallMode:'match-door',wallCode:d.code,wallStructure:d.st,interior:'japandi'}:{})};
 exit(true);window.eggTransfer(note,config);
};
dlg.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const x=b.dataset;
 if('exit' in x){exit();return}
 if(initial)return;
 if(x.tab)viewTab(x.tab);
 if(x.camera)setCamera(x.camera);
 if(x.code){$('ssearch').blur();change({code:x.code})}
 for(const k of ['room','edge','wall','dir'])if(k in x)change({[k]:+x[k]});

});
sizes=window.eggBytes||{};
if(location.hash==='#egger'||(new URLSearchParams(location.search).get('try')==='egger'&&!location.hash))start(true);
window.addEventListener('hashchange',()=>{if(location.hash==='#egger')start(true);else if(dlg.open)exit(false,true)});
})();

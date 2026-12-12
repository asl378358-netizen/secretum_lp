(() => {
'use strict';
const D=window.SECRETUM_CATALOG;
const cfg=window.SECRETUM_INTEGRATION||{};
function scrollToSection(el,options={}){
 if(!el)return;
 const header=document.querySelector('.topnav')?.getBoundingClientRect().height||64;
 window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-header-16,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':options.behavior||'smooth'});
}

const catalogScript=document.querySelector('script[data-secretum-catalog]')||Array.from(document.scripts).find(s=>/catalog\.js(?:[?#]|$)/.test(s.src));
const catalogBase=new URL('.',catalogScript?.src||new URL('assets/catalog.js',document.baseURI));
function assetPath(value){if(!value?.startsWith('assets/')||catalogBase.href===new URL('assets/',document.baseURI).href)return value;return new URL(value.slice(7),catalogBase).href;}

const $=id=>document.getElementById(id);
const element=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const add=(parent,...kids)=>{kids.filter(Boolean).forEach(k=>parent.append(k));return parent;};
const wrap=(cls,...kids)=>add(element('div',cls),...kids);
const ref=c=>'Фото '+c;
const reduce=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const waitingImages=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){const im=e.target;im.src=im.dataset.src;delete im.dataset.src;waitingImages.unobserve(im);}
},{rootMargin:'180px 0px'}):null;
function image(file,alt,priority=false,nearOnly=false){const n=element('img');n.alt=alt;n.decoding='async';n.loading=priority?'eager':'lazy';if(priority)n.fetchPriority='high';if(nearOnly&&waitingImages){n.dataset.src=assetPath(file);waitingImages.observe(n);}else n.src=assetPath(file);return n;}
function button(label,act,cls='',aria=''){const b=element('button',cls,label);b.type='button';if(aria)b.setAttribute('aria-label',aria);b.addEventListener('click',act);return b;}
function toggleButtons(box,items,active,change){
 box.setAttribute('role','group');box.replaceChildren(...items.map((item,i)=>{const b=button(item,()=>change(i));b.setAttribute('aria-pressed',String(i===active));return b;}));
}
function swipe(node,action){
 let start=null;
 node.addEventListener('pointerdown', e => {
   start = null;
   if (!e.isPrimary || e.button !== 0) return;
   if (e.target.closest('button:not(.pictureOpen):not(.work-cover)')) return;
   // Leave the native seek bar and volume controls to the player.
   if (e.target.matches('video') && e.clientY > e.target.getBoundingClientRect().bottom - 72) return;
   start = [e.clientX, e.clientY];
 });
 node.addEventListener('pointercancel',()=>{start=null;});node.addEventListener('pointerup',e=>{if(!start)return;const dx=e.clientX-start[0],dy=e.clientY-start[1];start=null;if(Math.abs(dx)>44&&Math.abs(dx)>Math.abs(dy)*1.5)action(dx<0?1:-1);});node.style.touchAction='pan-y pinch-zoom';
}
function pager(i, total, move, item = 'фото') {
  const prev = button('←', () => move(-1), '', 'Предыдущее ' + item);
  const next = button('→', () => move(1), '', 'Следующее ' + item);
  return wrap('pager', prev, element('small', '', (i + 1) + ' из ' + total), next);
}
const loop=(i,n)=>(i+n)%n;
function photoFrame(c,cls='mainFrame',priority=false,nearOnly=false){const photo=D.photos[c],im=image(photo.file,photo.alt,priority,nearOnly);im.width=photo.width;im.height=photo.height;const see=button('',event=>full(c,event.currentTarget),'pictureOpen','Открыть '+ref(c)+' целиком');const z=element('span','','⤢');z.setAttribute('aria-hidden','true');see.append(z);return wrap(cls,im,see);}
const dlg=$('lightbox');let opener=null, focusOnClose=null;
function openBox(trigger,title,...content){if(!dlg.open)opener=trigger;$('modalTitle').textContent=title;$('modalContent').replaceChildren(...content);if(!dlg.open)dlg.showModal();$('modalClose').focus({preventScroll:true});}
function closeBox(){if(dlg.open)dlg.close();}
$('modalClose').onclick=closeBox;dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeBox();});
dlg.addEventListener('close', () => {
  if (focusOnClose) {
    focusOnClose.focus({ preventScroll: true });
    focusOnClose = null;
    return;
  }
  if (!opener?.isConnected) return;
  opener.focus({ preventScroll: true });
  const bounds = opener.getBoundingClientRect();
  const top = document.querySelector('.topnav').getBoundingClientRect().bottom + 8;
  const bottom = document.documentElement.clientHeight - 8;
  if (bounds.top < top || bounds.bottom > bottom) {
    opener.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
});
function fragment(c){const u=new URL(location.href);u.search='';u.searchParams.set('photo',c);u.hash='interiors';return u.href;}
function selectPhoto(c) {
  const fromDialog = dlg.open;
  const field = $('channel');
  chosen = c;
  renderChosen();
  if (fromDialog) focusOnClose = field;
  closeBox();
  const address = new URL(location.href);
  address.searchParams.set('photo', c);
  address.hash = 'request';
  if (address.href !== location.href) history.pushState(null, '', address);
  scrollToSection($('request'), { behavior: fromDialog ? 'instant' : 'smooth' });
  field.focus({ preventScroll: true });
}
function full(c,trigger=document.activeElement){const photo=D.photos[c],im=image(photo.file,photo.alt,true);im.className='dialogImg';openBox(trigger,ref(c),im,wrap('modalFoot actions',D.process.photos.includes(c)?null:button('Хочу так же',()=>selectPhoto(c),'cta'),share(c)));}
function share(c){
 const b=button('Ссылка на фото',async()=>{const url=fragment(c);try{await navigator.clipboard.writeText(url);b.textContent='Ссылка скопирована';setTimeout(()=>{b.textContent='Ссылка на фото';},2200);}catch{const input=element('input');input.value=url;input.readOnly=true;input.setAttribute('aria-label','Ссылка на '+ref(c));b.replaceWith(input);input.select();}},'textBtn');return b;
}
function bar(c,pg=null){return wrap('photoBar',wrap('metaActions',button(ref(c),event=>full(c,event.currentTarget),'ref','Открыть '+ref(c)),button('Хочу так же',()=>selectPhoto(c),'textBtn')),pg);}
function detailBox(c,d,trigger){const im=image(d.file,d.label,true);im.className='dialogImg';im.style.width='min(100%, '+d.native[0]+'px)';openBox(trigger,ref(c)+' · '+d.label,im,wrap('modalFoot actions',D.process.photos.includes(c)?null:button('Хочу так же',()=>selectPhoto(c),'cta'),share(c)));}
function detailView(c,d){const tile=button('',event=>detailBox(c,d,event.currentTarget),'detailFrame','Увеличить: '+d.label);tile.style.width='min(100%, '+Math.min(280,Math.floor(d.native[0]*.64))+'px)';const sign=element('span','','+');sign.setAttribute('aria-hidden','true');add(tile,image(d.file,d.label),sign);return wrap('detailCard',tile,element('p','detailLabel',d.label));}
let hi=0,mode=0,gi=0,oi=0,pi=0,pv=0,wi=0,point=0,fi=0,si=0,layout=0,sz=0,sv=0,group=0,unit=0,view=0,metal=0,chosen='';
function renderHero(){const c=D.hero[hi],step=d=>{hi=loop(hi+d,D.hero.length);renderHero();},f=photoFrame(c,'heroFrame',true);swipe(f,step);$('heroGallery').replaceChildren(f,bar(c,pager(hi,D.hero.length,step)));}
const galleryModes = $('galleryModes');
const gallerySets = [D.works, D.single, D.panels];
toggleButtons(galleryModes, ['Видео с объектов', 'Двери', 'Двери и панели'], mode, index => {
  if (mode === index) return;
  mode = index;
  gi = 0;
  renderGallery();
});

let activeWork = null;
function stopWorkVideo() {
  if (!activeWork) return;
  const { player, screen, cover } = activeWork;
  activeWork = null;
  player.pause();
  player.removeAttribute('src');
  player.load();
  screen.replaceChildren(cover);
}
window.addEventListener('pagehide', stopWorkVideo);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopWorkVideo(); });

function workCard(work, move) {
  const base = '/secretum-v11/works/' + work.id;
  const screen = element('div', 'work-screen');
  screen.style.setProperty('--work-ratio', work.width + ' / ' + work.height);
  const title = [work.title, work.stage].filter(Boolean).join(' · ');
  const label = 'Смотреть видео «' + title + '»';
  const cover = button('', start, 'work-cover', label);
  const poster = image(base + '.webp', '');
  poster.width = work.width;
  poster.height = work.height;
  const icon = element('span', 'work-play');
  icon.setAttribute('aria-hidden', 'true');
  add(cover, poster, icon);
  screen.append(cover);

  function start() {
    stopWorkVideo();
    cover.setAttribute('aria-label', label);
    icon.className = 'work-play';
    icon.textContent = '';
    const player = element('video');
    player.controls = true;
    player.playsInline = true;
    player.preload = 'none';
    player.poster = poster.src;
    player.tabIndex = 0;
    player.setAttribute('aria-label', title);
    activeWork = { player, screen, cover };
    function showRetry() {
      if (activeWork?.player !== player) return;
      const hadFocus = document.activeElement === player;
      stopWorkVideo();
      cover.setAttribute('aria-label', 'Повторить воспроизведение «' + title + '»');
      icon.className = 'work-retry';
      icon.textContent = 'Повторить';
      if (hadFocus) cover.focus({ preventScroll: true });
    }
    player.addEventListener('error', showRetry, { once: true });
    screen.replaceChildren(player);
    player.src = base + '.mp4';
    player.play().catch(showRetry);
    player.focus({ preventScroll: true });
  }
  const stage = wrap('work-stage', screen);
  swipe(stage, move);
  const caption = element('div', 'work-title', work.title);
  if (work.stage) caption.append(element('small', '', work.stage));
  const controls = pager(gi, D.works.length, move, 'видео');
  const card = add(element('figure', 'work-card'), stage, add(element('figcaption', 'photoBar'), caption, controls));
  card.setAttribute('aria-label', 'Видео с объектов');
  card.addEventListener('keydown', event => {
    if (event.target.matches('video') || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const position = Array.from(controls.querySelectorAll('button')).indexOf(event.target);
    move(event.key === 'ArrowLeft' ? -1 : 1);
    const target = position < 0 ? $('galleryBody').querySelector('.work-cover') :
      $('galleryBody').querySelectorAll('.pager button')[position];
    target?.focus({ preventScroll: true });
  });
  return card;
}

function renderGallery(){
 Array.from(galleryModes.children).forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === mode)));
 stopWorkVideo();
 const set = gallerySets[mode];
 const step = delta => {
   gi = loop(gi + delta, set.length);
   renderGallery();
 };
 if (set === D.works) {
   $('galleryBody').replaceChildren(workCard(set[gi], step));
   return;
 }
 const c = set[gi], f = photoFrame(c);
 swipe(f, step);
 const side=wrap('side',detailView(c,D.details[c][0]));
 const pair=D.pairs.findIndex(v=>v.views.some(s=>s.code===c));if(pair>=0){const actual=button('Посмотреть открытой и закрытой',()=>{pi=pair;pv=D.pairs[pair].views.findIndex(s=>s.code===c);renderOpening(true);scrollToSection($('pairModes'),{block:'start',behavior:reduce()?'instant':'smooth'});$('pairModes').querySelector('[aria-pressed=true]').focus({preventScroll:true});},'textBtn');side.append(actual);}
 $('galleryBody').replaceChildren(wrap('galleryGrid',wrap('mainSide',f,bar(c,pager(gi,set.length,step))),side));
}
function renderOpening(requested=false){
 toggleButtons($('openModes'),D.opening.map(x=>x.label),oi,i=>{oi=i;renderOpening(true);});const state=D.opening[oi],frame=photoFrame(state.code,'sizeFrame',false,!requested);$('openBody').replaceChildren(frame,bar(state.code));
 toggleButtons($('pairModes'),D.pairs.map(x=>x.label),pi,i=>{pi=i;pv=0;renderOpening(true);});const pair=D.pairs[pi],stateTabs=element('div','tabs minor');stateTabs.setAttribute('aria-label','Открыто или закрыто');toggleButtons(stateTabs,pair.views.map(x=>x.label),pv,i=>{pv=i;renderOpening(true);});$('pairBody').replaceChildren(stateTabs,photoFrame(pair.views[pv].code,'sizeFrame',false,!requested),bar(pair.views[pv].code));
}
function renderWalls(){
 toggleButtons($('wallModes'),D.walls.map(c=>c===D.entry?'Облицовка входной двери · '+ref(c):ref(c)),wi,i=>{wi=i;point=0;renderWalls();});const c=D.walls[wi],photo=D.photos[c],spots=D.details[c];const scene=element('div','scenePhoto');const im=image(photo.file,photo.alt);im.width=photo.width;im.height=photo.height;scene.append(im);
 spots.forEach((d,i)=>{const p=button('',()=>{point=i;renderWalls();},'point',d.label);p.style.left=d.x+'%';p.style.top=d.y+'%';p.setAttribute('aria-pressed',String(point===i));p.append(element('span','',String(i+1)));scene.append(p);});
 const list=element('div','tabs minor detailChoices');list.setAttribute('aria-label','Детали на фото');toggleButtons(list,spots.map(s=>s.label),point,i=>{point=i;renderWalls();});
 const panel=wrap('wallSide',detailView(c,spots[point]),list);
 $('wallBody').replaceChildren(wrap('wallGrid',wrap('mainSide',wrap('sceneFrame',scene),bar(c)),panel));
}
const layoutIds=['vertical','horizontal','complex'],layoutNames=['Вдоль','Поперёк','Ёлочкой'];
function revealSample(){if(matchMedia('(max-width:650px)').matches)scrollToSection($('finishBody').querySelector('.materialFrame'),{behavior:reduce()?'instant':'smooth',block:'start'});}
function renderFinishes(){
 toggleButtons($('finishModes'),D.finishes.map(x=>x.label),fi,i=>{if(fi===i)return;fi=i;si=layout=0;renderFinishes();});const f=D.finishes[fi],s=f.samples[si],src=s.layouts?s.layouts[layoutIds[layout]]:s.file;
 const surface=wrap('materialFrame',image(src,s.label+(s.layouts?' · '+layoutNames[layout]:'')));const controls=element('div','finishCopy');
 add(controls,element('h3','',f.id==='primer'?'Грунт под отделку':s.label),element('p','',f.text));
 if(f.samples.length>1){const swatches=element('div','samples');swatches.setAttribute('role','group');swatches.setAttribute('aria-label','Образцы');f.samples.forEach((a,i)=>{const b=button('',()=>{si=i;renderFinishes();revealSample();});b.setAttribute('aria-pressed',String(si===i));add(b,image(a.chip,''),element('span','',a.label),a.code?element('small','',a.code):null);swatches.append(b);});controls.append(swatches);}
 if(s.layouts){const t=element('div','tabs minor');t.setAttribute('aria-label','Направление шпона');toggleButtons(t,layoutNames,layout,i=>{layout=i;renderFinishes();revealSample();});controls.append(t);}
 if(f.id!=='primer')controls.append(element('p','smallText',f.id==='veneer'?'Оттенок и рисунок выбираем по физическому образцу.':'Оттенок сверяем с физическим образцом.'));
 $('finishBody').replaceChildren(wrap('finishGrid',surface,controls));
}
function renderSizes(){toggleButtons($('sizeModes'),D.sizes.map(x=>x.label),sz,i=>{sz=i;sv=0;renderSizes();});const group=D.sizes[sz],q=group.views[sv],t=element('div','tabs minor');t.setAttribute('aria-label','Варианты '+group.label);toggleButtons(t,group.views.map(x=>x.label),sv,i=>{sv=i;renderSizes();});const step=d=>{sv=loop(sv+d,group.views.length);renderSizes();};const f=photoFrame(q.code,'sizeFrame');swipe(f,step);$('sizeBody').replaceChildren(t,f,bar(q.code,pager(sv,group.views.length,step)));}
const groups=[['rebate','frame'],['infill','drop'],['handles','hinge','lock','stop','edge','client']];
function movie(id){
 const clip=D.videos[id],fig=element('figure','film');fig.dataset.clip=id;
 const playButton=()=>{
  const b=button('',()=>{document.querySelectorAll('video').forEach(el=>el.pause());const v=element('video');v.controls=true;v.playsInline=true;v.muted=true;v.preload='none';v.poster=assetPath(clip.poster);v.setAttribute('aria-label',clip.label);v.src=assetPath(clip.file);v.addEventListener('play',()=>document.querySelectorAll('video').forEach(other=>{if(other!==v)other.pause();}));
  const retryView=(previous)=>{const retry=button('Повторить воспроизведение',()=>{const play=playButton();retry.parentElement.replaceWith(play);play.click();},'tagBtn');const notice=wrap('filmError',element('p','','Не удалось загрузить ролик.'),retry);notice.setAttribute('role','status');previous.replaceWith(notice);retry.focus({preventScroll:true});};
  const fail=()=>{if(!v.isConnected)return;if(clip.gif){const anim=image(clip.gif,clip.label,true);const stop=button('Остановить',()=>{const b=playButton();box.replaceWith(b);b.focus({preventScroll:true});});const box=wrap('gifHolder',anim,stop);anim.addEventListener('error',()=>retryView(box),{once:true});v.replaceWith(box);stop.focus({preventScroll:true});}else retryView(v);};v.addEventListener('error',fail,{once:true});b.replaceWith(v);v.focus({preventScroll:true});v.play().catch(err=>{if(err.name==='NotSupportedError')fail();});},'film-button','Воспроизвести: '+clip.label);const ico=element('span','play','▶');ico.setAttribute('aria-hidden','true');add(b,image(clip.poster,''),ico);return b;};
 add(fig,playButton(),element('figcaption','',clip.label+' · '+clip.seconds+' с'));return fig;
}
function renderTech(){
 document.querySelectorAll('#techBody video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});
 toggleButtons($('techGroups'),['Четверть и короб','Звукоизоляция','Фурнитура'],group,i=>{group=i;unit=view=0;renderTech();});
 const items=groups[group].map(id=>D.construction.find(q=>q.id===id));toggleButtons($('techModes'),items.map(x=>x.label),unit,i=>{unit=i;view=0;renderTech();});const u=items[unit],q=u.views[view];const copy=wrap('techCopy',element('h3','',u.label),element('p','',u.text));
 if(u.views.length>1){const t=element('div','tabs minor');t.setAttribute('aria-label','Виды и модели');toggleButtons(t,u.views.map(x=>x.label),view,i=>{view=i;renderTech();});copy.append(t);}
 if(q.subtitle)copy.append(element('p','smallText',q.subtitle));if(u.video||u.motion)copy.append(movie(u.video||u.motion));
 $('techBody').replaceChildren(wrap('techGrid',wrap('techFrame',image(q.file,q.label)),copy));
 if(u.id==='edge'||u.id==='handles'){const t=element('div','tabs minor');t.setAttribute('aria-label','Цвет кромки и короба');toggleButtons(t,D.metals.map(x=>x.label),metal,i=>{metal=i;renderTech();});$('metalBody').replaceChildren(wrap('metalBox',element('h4','','Цвет кромки и короба'),t,image(D.metals[metal].file,D.metals[metal].label)));}else $('metalBody').replaceChildren();
}
function renderFactory(){
 D.process.stages.forEach(s=>add($('stages'),add(element('li'),image(s.icon,''),element('span','',s.label))));
 D.process.photos.forEach(c=>{const fig=element('figure');add(fig,image(D.photos[c].file,D.photos[c].alt),wrap('photoBar',element('figcaption','',c===D.process.photos[0]?'Подготовка комплекта':'Полотна на верстаках'),button(ref(c),event=>full(c,event.currentTarget),'ref')));$('factoryPhotos').append(fig);});D.process.videos.forEach(id=>$('factoryFilms').append(movie(id)));
}
function renderFaq(){D.faq.forEach(([q,a],i)=>{const d=element('details');const s=element('summary','',q);add(d,s,element('p','',a));$('faq').append(d);});}
window.addEventListener('hashchange', () => {
  if (location.hash !== '#interiors') stopWorkVideo();
  routePhoto();
});
function routePhoto() {
  const url = new URL(location.href);
  const raw = url.searchParams.get('photo') || '';
  const c = /^\d{1,2}$/.test(raw) ? raw.padStart(2, '0') : '';
  if (!D.photos[c] || (url.hash && url.hash !== '#interiors')) {
    if (url.hash === '#request' && D.photos[c]) {
      chosen = c;
      renderChosen();
      if (dlg.open) focusOnClose = $('channel');
    }
    closeBox();
    return;
  }
  for (const collection of [D.single, D.panels]) {
    const position = collection.indexOf(c);
    if (position < 0) continue;
    mode = gallerySets.indexOf(collection);
    gi = position;
    renderGallery();
    break;
  }
  const photoButton = $('galleryBody').querySelector('.ref');
  scrollToSection($('interiors'), { behavior: 'instant' });
  full(c, photoButton?.textContent === ref(c) ? photoButton : document.activeElement);
}
function renderChosen(){const box=$('chosen');box.hidden=!chosen;box.replaceChildren();if(chosen)add(box,element('span','reference','В заявке · '+ref(chosen)),button('Убрать',()=>{chosen='';const u=new URL(location.href);u.searchParams.delete('photo');history.replaceState(null,'',u.href);renderChosen();},'fileRemove'));}
const fields={phone:{name:'Имя · по желанию',phone:'Телефон'},telegram:{name:'Имя пользователя в Telegram',phone:'Телефон · по желанию'},max:{name:'Имя пользователя или ссылка в MAX',phone:'Телефон · по желанию'}};const values={phone:'',telegram:'',max:''};let prev='phone';
function channel(){const val=$('channel').value;values[prev]=$('contactName').value;prev=val;const m=fields[val];$('nameLabel').textContent=m.name;$('phoneLabel').textContent=m.phone;$('phone').required=val==='phone';$('contactName').name=val==='phone'?'name':'messenger';$('contactName').autocomplete=val==='phone'?'given-name':'off';$('contactName').placeholder=val==='telegram'?'@username':val==='max'?'Имя или ссылка на профиль':'';$('contactName').value=values[val];['phone','contactName'].forEach(k=>$(k).setCustomValidity(''));}
$('channel').addEventListener('change',channel);[$('phone'),$('contactName')].forEach(el=>el.addEventListener('input',()=>{['phone','contactName'].forEach(k=>$(k).setCustomValidity(''));}));
let picked=[];
function fileList(){const l=$('fileList');l.replaceChildren(...picked.map((f,i)=>button('Удалить '+f.name,()=>{picked.splice(i,1);fileList();},'fileRemove')));}
$('files').addEventListener('change',()=>{for(const f of $('files').files)if(!picked.some(g=>g.name===f.name&&g.size===f.size&&g.lastModified===f.lastModified))picked.push(f);$('files').value='';fileList();});
$('lead').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,ch=$('channel').value,ph=$('phone').value.trim(),handle=$('contactName').value.trim(),status=$('formStatus');
 if((ph||ch==='phone')&&!/^\+?[\d\s()\-]{7,26}$/.test(ph)||ph&&!(ph.replace(/\D/g,'').length>=7&&ph.replace(/\D/g,'').length<=15)){$('phone').setCustomValidity('Введите номер телефона с кодом города или страны.');$('phone').reportValidity();return;}
 if(ch!=='phone'&&!ph&&!handle){$('contactName').setCustomValidity('Укажите имя пользователя, ссылку на профиль или телефон.');$('contactName').reportValidity();return;}if(!form.reportValidity())return;
 if(!cfg.endpoint||!cfg.documents?.privacy||!cfg.documents?.consent){status.textContent='Отправка в этой копии отключена. Связаться с Secretum можно по телефону +7 958 111-45-85.';return;}
 const send=form.querySelector('[type=submit]');if(send.disabled)return;send.disabled=true;status.textContent='Отправляем…';
 const data=new FormData(form);data.delete('files');picked.forEach(f=>data.append('files',f,f.name));if(chosen){data.set('photo',ref(chosen));data.set('photoId',chosen);}data.set('consent','yes');data.set('consentRevision',cfg.consentRevision||'');data.set('attribution',JSON.stringify(window.secretumAttribution()));
 try{const url=new URL(cfg.endpoint,location.href);if(url.origin!==location.origin)throw Error('endpoint');const result=await fetch(url,{method:'POST',body:data,credentials:'same-origin'});const receipt=await result.json();const denied=receipt?.accepted===false||receipt?.success===false||!!receipt?.error||(Array.isArray(receipt?.errors)&&receipt.errors.length>0);const confirmed=receipt?.accepted===true||receipt?.success===true;if(!result.ok||denied||!confirmed)throw Error('delivery');status.textContent='Заявка отправлена. Ответим выбранным способом.';form.reset();picked=[];fileList();chosen='';const address=new URL(location.href);address.searchParams.delete('photo');history.replaceState(null,'',address.href);renderChosen();Object.keys(values).forEach(k=>values[k]='');prev='phone';channel();}catch{status.textContent='Отправить не получилось. Можно попробовать ещё раз или позвонить по номеру +7 958 111-45-85.';}finally{send.disabled=false;}
});
const legal={privacy:['Политика обработки персональных данных','В автономной копии формы контакты и файлы остаются в вашем браузере.'],consent:['Согласие на обработку персональных данных','Отметка относится к данным, которые вы указали для ответа на запрос. В автономной копии формы они остаются в браузере.'],seller:['Реквизиты продавца','В автономной копии реквизиты продавца не подключены.']};
document.querySelectorAll('[data-doc]').forEach(a=>{const k=a.dataset.doc;if(cfg.documents?.[k]){a.href=cfg.documents[k];a.target='_blank';a.rel='noopener';return;}a.addEventListener('click',e=>{e.preventDefault();const box=wrap('legalnote',element('p','','Действующий документ Secretum пока не подключён к этому предпросмотру. Запросите его у Secretum по телефону +7 958 111-45-85.'));openBox(a,legal[k][0],box);});});
/* Preserve the focus of a keyboard-operated control when its gallery redraws. */
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||e.detail!==0||dlg.open||!b.parentElement)return;const scope=b.closest('[id]');if(!scope?.id)return;const aria=b.getAttribute('aria-label'),label=b.textContent;setTimeout(()=>{if(b.isConnected||dlg.open||document.activeElement!==document.body)return;const fresh=Array.from($(scope.id)?.querySelectorAll('button')||[]).find(n=>n.getAttribute('aria-label')===aria&&n.textContent===label);fresh?.focus({preventScroll:true});});},true);
renderHero();renderGallery();renderOpening();renderWalls();renderFinishes();renderSizes();renderTech();renderFactory();renderFaq();
if (location.hash === '#interiors' && new URL(location.href).searchParams.has('photo') && document.readyState !== 'complete') {
  // Let the browser finish focusing the initial fragment before opening its photo.
  window.addEventListener('pageshow', () => requestAnimationFrame(routePhoto), { once: true });
} else {
  routePhoto();
}
$('lead').querySelector('[type=submit]').disabled=false;
})();

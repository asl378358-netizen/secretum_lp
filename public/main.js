'use strict';
const by=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const cycle=(n,length)=>(n%length+length)%length;
const modal=by('modal'),viewer=by('viewer'),access=by('access');
function showDialog(title,html,variant=''){
 pauseAll();releaseModal();
 by('modalHeading').textContent=title; by('dialog-body').innerHTML=html;modal.className=variant;
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function closeDialog(){if(modal.open)modal.close()}
for(const d of [viewer,modal,access]){
 d.addEventListener('click',e=>{if(e.target.closest('[data-close]'))d.close();
 if(e.target!==d)return;const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()})
 d.addEventListener('close',()=>{if(d.open)return;if(d===modal){releaseModal();by('dialog-body').replaceChildren()}if(d===viewer)by('viewBody').replaceChildren()})
}
function showPhoto(key,title){
 if(!S.images[key])return;pauseAll();by('viewerHeading').textContent=title;
 by('viewBody').className='';by('viewBody').innerHTML=`<img src="${S.images[key]}" alt="${esc(title)}">`;
 by('zoom').textContent='Увеличить';viewer.showModal();
}
by('zoom').onclick=()=>{let on=by('viewBody').classList.toggle('zoomed');by('zoom').textContent=on?'Целиком':'Увеличить'};
by('viewBody').onclick=()=>by('zoom').click();
const photo=(k,alt)=>`<button class="image" data-image="${k}" data-caption="${esc(alt)}" aria-label="Увеличить фото. ${esc(alt)}"><img src="${S.images[k]}" alt="${esc(alt)}" loading="lazy" decoding="async"></button>`;
const clock=sec=>Math.floor(sec/60)+':'+String(Math.floor(sec%60)).padStart(2,'0');
const movie=(id,label=S.films[id].title,time=0)=>`<button class="textplay" data-film="${id}" data-time="${time}">${esc(label)} <time>${clock(time||S.films[id].sec)}</time></button>`;
const poster=(k,g=false)=>`<button class="poster" ${g?'data-watch':'data-film'}="${k}" aria-label="Смотреть. ${esc(S.films[k].title)}"><img src="${S.images[S.films[k].img]}" alt="${esc(S.films[k].title)}" loading="lazy"><i class="play"></i><time>${clock(S.films[k].sec)}</time></button>`;
function pager(group,i,n){return `<div class="pager"><button data-pager="${group}" data-dir="-1" aria-label="Назад"></button><span aria-live="polite">${i+1} / ${n}</span><button data-pager="${group}" data-dir="1" aria-label="Вперёд"></button></div>`}
function tabs(group,pairs,value){return pairs.map(([key,title])=>`<button data-group="${group}" data-value="${key}" aria-pressed="${String(key)===String(value)}">${esc(title)}</button>`).join('')}
const choices=(group,items,key)=>`<div class="choices">${tabs(group,items.map((v,i)=>[i,v[1]]),key)}</div>`;
function activate(id,key){
 const el=by(id+'Tabs'); for(let b of el.children)b.setAttribute('aria-pressed',String(b.dataset.value===String(key)));
 let active=el.querySelector('[aria-pressed=true]');if(!active)return;
 
 if(active.offsetLeft+active.offsetWidth>el.scrollLeft+el.clientWidth||active.offsetLeft<el.scrollLeft)
 el.scrollLeft=active.offsetLeft-Math.max((el.clientWidth-active.offsetWidth)/2,0);
}
function initTabs(id,items,key){by(id+'Tabs').innerHTML=tabs(id,items,key)}
function menu(open){
 by('burger').setAttribute('aria-expanded',String(open));by('mobile-nav').hidden=!open;
 document.body.classList.toggle('menu',open);
}
by('burger').onclick=()=>menu(by('mobile-nav').hidden);
addEventListener('keydown',e=>{if(e.key==='Escape'&&!by('mobile-nav').hidden){menu(false);by('burger').focus()}});
matchMedia('(min-width:1100px)').addEventListener('change',()=>menu(false));
const heroSlides=['msk','01','20','06','18','22'],firstSlide=by('heroMedia').innerHTML;
const heroNames=['Квартира в Москве','Ореховые панели','Шпон ёлочкой','Светлый шпон','Горизонтальный шпон','Графитовые панели'];
let heroIndex=0;
function renderHero(){
 const n=heroIndex,k=heroSlides[n];
 if(!n)by('heroMedia').innerHTML=firstSlide;
 else{
  const v=S.photos[k],d=S.details[k][0],two=v.ratio<1;
  by('heroMedia').innerHTML=`<div class="heroStill ${two?'two':''}">${photo(v.img,v.alt)}${two?'<div class="heroDetails">'+S.details[k].map(dt=>photo(dt.img,dt.label)).join('')+'</div>':''}</div>`;
 }
 by('heroCaption').textContent=n?`Фото ${k} · ${heroNames[n]}`:heroNames[0];
 by('heroPager').innerHTML=pager('hero',n,heroSlides.length);
}
by('heroPager').innerHTML=pager('hero',0,heroSlides.length);
const prep=[
 ['До перегородок','Разметьте проёмы','Сверьте размеры полотна, направление открывания и толщину готовой стены. Для двери в пенал оставьте место под карман.','s1','Проём под скрытую дверь с верхней перекладиной'],
 ['До отделки','Отметьте уровень чистого пола','Учтите толщину напольного покрытия. Мы поставим короб, примерим полотно и проверим зазоры. Перед покраской снимем полотно.','s11','Монтажные зазоры для полотна 700 × 2000 мм'],
 ['После отделки','Проверьте ход двери','Когда стены высохнут, вернём полотно на петли. Вместе проверим зазоры, ход двери и работу замка.','moscow-finish','Квартира в Москве. Визуализация отделки']];
initTabs('prep',prep.map((v,i)=>[i,v[0]]),1);
const s1View=Array.from(by('prepBody').children);
function renderPrep(i){
 activate('prep',i);
 if(i===1){
  if(!s1View[0].isConnected)by('prepBody').replaceChildren(...s1View);
  by('prepBody').querySelector('[data-sizes]').hidden=false;
  return;
 }
const [,title,txt,key,caption]=prep[i];
 by('prepBody').innerHTML=`<div class="media sheet">${i===2?poster(key):photo(key,caption)}</div><div class="info"><h3>${title}</h3><p>${txt}</p>${i===2?'<p class="muted">Квартира в Москве. Визуализация отделки.</p>':`<div class="example"><small>Полотно 700 × 2000 мм</small><strong>Проём 803 × 2060 мм</strong><small>Скрытая дверь с верхней перекладиной. Высота от чистого пола.</small></div>`}<button class="btn" data-sizes>Сверить размер проёма</button></div>`;
}
renderPrep(1);
builders.trim={label:'Доборы и наличники',headline:'Доборы и наличники',text:'На двух образцах показываем стык добора с алюминиевым коробом и ход полотна при прямом и обратном открывании.',video:'trim',views:[['trim','Стык с коробом']]};
builders.frame.headline='Усиленный алюминиевый короб';
const insideOrder=['frame','infill','rebate','trim','drop','hardware','model'];
initTabs('inside',insideOrder.map(k=>[k,builders[k].label]),'frame');
initTabs('opening',Object.entries(assemblies).map(([k,v])=>[k,v.label]),'swing');
const current={inside:'frame',opening:'swing'},sub={inside:0,opening:0};
function renderProduct(group,k,i=0){
 current[group]=k;sub[group]=i;activate(group,k);
 const inside=group==='inside',el=by(group+'Body'),p=(inside?builders:assemblies)[k];
 if(k==='model'){
  window.secretumEvent?.('model_view');
  el.classList.add('model');el.innerHTML='<iframe title="Устройство дверного полотна в 3D" src="model.html"></iframe><a class="line" href="model.html" target="_blank" rel="noopener">Открыть на весь экран ↗</a>';return
 }
 el.classList.remove('model');
 const [img,caption]=p.views[i],v=k==='hardware'&&i===5?'fantom':p.video;
 const films=k==='trim'?movie('trim','Прямое открывание',12.09)+movie('trim','Обратное открывание',57.33):v?movie(v,k==='frame'?'Профиль короба':k==='infill'?'Каркас до обшивки':k==='drop'?'Автопорог в работе':k==='rebate'?'Четверть вблизи':undefined)+(k==='rebate'?movie('edge-detail','Притвор и кромка на объекте'):''):'';
 el.innerHTML=`<div class="media" data-slide="${group}">${k==='trim'?poster('trim'):photo(img,caption)}</div><div class="info"><h3>${p.headline||p.title}</h3><p>${p.text}</p>${k==='frame'?'<h4>Цвет кромки и короба</h4>':''}${p.views.length>1?choices(group+'Sub',p.views,i):k==='plinth'?'<p class="muted">Визуализация одного из проектов</p>':''}${films}${k==='swing'?'<p class="muted">Вид из комнаты. Слева обратное открывание, справа прямое.</p>':''}</div>`;
}
renderProduct('inside','frame');renderProduct('opening','swing');
const workTitles={'02':'Дверь под обои','11':'Дверь в кирпичной стене','12':'Шпон ореха. Раскладка ёлочкой','13':'Дверь в ванную','14':'Белая дверь с утопленной ручкой','09':'Скрытая дверь в гостиной','15':'Две скрытые двери под камень','07':'Шпон с диагональной раскладкой','08':'Коридор со скрытыми дверями','16':'Белые двери с длинными ручками','01':'Дверь в ореховых панелях','06':'Прихожая в светлом шпоне','04':'Холл со стеклянной перегородкой','05':'Двери по обе стороны панно','17':'Стеновые панели в зоне приёмной','18':'Дверь в панелях с горизонтальным шпоном','19':'Дверь с вертикальной вставкой','20':'Стеновые панели с раскладкой ёлочкой','21':'Дверь и панели под орех','22':'Скрытая дверь в графитовых панелях'};
const workKeys={video:S.works,single:S.single,panels:S.panels};
let workType='video',workAt={video:0,single:0,panels:0},detailIndex=0,selectedPhoto='';
initTabs('work',[['video','Видео с объектов'],['single','Двери'],['panels','Двери и панели']],'video');
function renderWorks(){
 releaseGallery();activate('work',workType);
 const arr=workKeys[workType],i=workAt[workType],id=arr[i],video=workType==='video';
 const title=video?S.films[id].title:workTitles[id];
 const details=video?[]:[[S.photos[id].img,'Общий вид'],...S.details[id].map(o=>[o.img,o.label])];
 const still=video?poster(id,true):photo(details[detailIndex][0],detailIndex?details[detailIndex][1]:title);
 const more=video?(i<2?`<p>${i?'Визуализация по фотографиям с объекта. Посмотрите, как будет выглядеть стена после отделки.':'Квартира в Москве. Сразу после монтажа вокруг коробов виден монтажный шов.'}</p><button class="line" data-compare>${i?'Сразу после монтажа':'Визуализация отделки той же квартиры'}</button>`:''):`${details.length>1?choices('detail',details,detailIndex):''}<button class="btn prime go" data-pick="${id}">Добавить в расчёт</button>`;
 by('works-sizes').hidden=false;
 const initial=by('workBody').querySelector('[data-initial]');
 if(initial?.dataset.initial===id)initial.removeAttribute('data-initial');
 else by('workBody').innerHTML=`<div class="workplayer" data-slide="works"><div class="media" id="workMedia">${still}</div><div class="gallerybar"><span>${video?'Видео · '+clock(S.films[id].sec):'Фото '+id}</span>${pager('works',i,arr.length)}</div></div><div class="info"><h3 aria-live="polite">${esc(title)}</h3>${more}</div>`;
}
renderWorks();
function shift(group,d){
 if(group==='hero'){heroIndex=cycle(heroIndex+d,heroSlides.length);renderHero()}
 else if(group==='works'){workAt[workType]=cycle(workAt[workType]+d,workKeys[workType].length);detailIndex=0;renderWorks()}
 else {const k=current[group],views=(group==='inside'?builders:assemblies)[k].views;if(views.length>1)renderProduct(group,k,cycle(sub[group]+d,views.length))}
}
function groupSelect(group,v){
 if(group==='prep')renderPrep(+v);
 if(group==='inside'||group==='opening'){renderProduct(group,v);if(v==='model'&&innerWidth<760)by('insideBody').scrollIntoView({block:'start'})}
 if(group.endsWith('Sub')){let g=group.slice(0,-3);renderProduct(g,current[g],+v)}
 if(group==='work'){workType=v;detailIndex=0;renderWorks()}
 if(group==='detail'){detailIndex=+v;renderWorks()}
}
function deepLink(){
 const m=location.hash.match(/^#foto-(\d{2})$/);if(!m)return;
 const k=['single','panels'].find(g=>workKeys[g].includes(m[1]));if(!k)return;
 workType=k;workAt[k]=workKeys[k].indexOf(m[1]);detailIndex=0;renderWorks();by('works').scrollIntoView();
}
addEventListener('hashchange',deepLink);if(location.hash.startsWith('#foto-'))requestAnimationFrame(deepLink);
by('steps').innerHTML=[
 ['ruler','Замер','Инженер замеряет проёмы и передаёт бригаде лист с размерами.'],
 ['blueprint','Смета','Согласуем состав заказа, стоимость и даты поставки и монтажа.'],
 ['factory','Изготовление','Делаем короба, полотна и стеновые панели. Готовим места под фурнитуру.'],
 ['truck','Доставка и монтаж','Сверяем комплект и состояние изделий. Выставляем короба по отметке пола.'],
 ['seal-check','Приёмка','Вместе проверяем зазоры, ход полотна и работу замка.']
].map(([img,name,txt],i)=>`<li><div><span>0${i+1}</span><img src="icons/${img}.svg" alt="" loading="lazy" width="56" height="56"></div><h4>${name}</h4><p>${txt}</p></li>`).join('');

// Только строки опубликованных листов V4. Не экстраполируем за пределы размерного ряда.
const series=(start,end,step)=>Array.from({length:Math.floor((end-start)/step)+1},(_,i)=>start+step*i);
const specs={
 s1:['Скрытая дверь','Swing',1,2000,1,103,60,'С верхней перекладиной короба. Высота от чистого пола. Боковые швы под пену от 5 до 25 мм, обычно по 10 мм.'],
 s2:['Деревянный короб','Swing',3,2100,1,100,60,'Одна створка с верхней перекладиной. Высота от чистого пола.'],
 s3:['Раздвижная вдоль стены','Sliding',1,2100,1,-50,-5,'Только для крепления направляющей на стену. Меряйте между готовыми откосами. Для крепления в проём высота зависит от трека и подвесов.'],
 s4:['Одна дверь в пенал','Sliding',2,2000,2,120,95,'В ширину входят и проход, и карман. Высота от чистого пола.'],
 s41:['Две двери в пенал','Sliding',3,2000,4,160,95,'Две одинаковые створки. Измерьте всю нишу вместе с двумя карманами. Высота от чистого пола.'],
 d1:['Доборы','Extensions',1,2000,0,0,0,'Глубина короба 60 мм. Толщина стены с отделкой. Длина боковой заготовки на 70 мм больше высоты полотна.']
};
let spec='s1',reverse=false,baseW=700,baseH=2000,wall=200;
const opts=(values,sel)=>values.map(n=>`<option value="${n}" ${n===sel?'selected':''}>${n}</option>`).join('');
function sizeState(){
 const [name,pdf,page,start,m,b,z,note]=specs[spec],trim=spec==='d1',rev=!trim&&reverse,double=spec==='s41';
 const widths=trim?series(60,490,10):series(600,900,100).map(w=>rev?w*m+b:w);
 const heights=series(start,2900,100).map(h=>rev?h+z:h);
 // S3 uses regular leaf sizes, S5 uses regular openings. Use both axes, with 1:1 reversible mapping.
 if(spec==='s3'){
  for(let n of series(600,900,100)) if(!widths.includes(rev?n:n+50))widths.push(rev?n:n+50);
  for(let n of series(2100,2900,100)) if(!heights.includes(rev?n:n+5))heights.push(rev?n:n+5);
  widths.sort((a,b)=>a-b);heights.sort((a,b)=>a-b);
 }
 if(!heights.includes(baseH))baseH=heights[0];if(!widths.includes(baseW))baseW=widths[1];
 const w=trim?wall-60:rev?(baseW-b)/m:baseW*m+b, h=trim?baseH+70:rev?baseH-z:baseH+z;
 return {name,pdf,page:rev&&['s3','s4'].includes(spec)?4:page,note,trim,rev,double,widths,heights,w,h};
}
function sizes(open=false){
 if(open)window.secretumEvent?.('sizes_open');
 const {name,pdf,page,note,trim,rev,double,widths,heights,w,h}=sizeState();
 const doc=`docs/Secretum_${pdf}_v4.pdf`;
 const title=trim?'Подбор доборов':rev?'Проём, мм':double?'Каждое полотно, мм':'Полотно, мм';
 const result=trim?(w?`Ширина ${w} мм · длина ${h} мм`:'Добор не нужен'):`${rev?(double?'Два полотна по':'Полотно'):spec==='s3'?'Готовый проём':'Проём'} ${w} × ${h} мм`;
 const diagrams=[[spec,name],...(spec==='s1'?[['s11','Зазоры для полотна 700 × 2000 мм']]:spec==='s3'||spec==='s4'?[['s5','По существующему проёму']]:[])];
 const body=`<div class="dimensions"><label>Конструкция<select id="typeSelect">${Object.entries(specs).map(([v,f])=>`<option value="${v}" ${spec===v?'selected':''}>${f[0]}</option>`).join('')}</select></label>
 ${trim?'':`<div class="choices direction"><button data-rev="0" aria-pressed="${!rev}">По полотну</button><button data-rev="1" aria-pressed="${rev}">По проёму</button></div>`}
 <h4>${title}</h4><div class="twocol"><label>${trim?'Толщина стены':'Ширина'}<select id="sizeW">${opts(widths,trim?wall:baseW)}</select></label><label>${trim?'Высота полотна':'Высота'}<select id="sizeH">${opts(heights,baseH)}</select></label></div>
 <output aria-live="polite" id="sizeResult">${result}</output><p>${note}</p>
 <div class="doclinks"><a class="line" href="${doc}#page=${page}" target="_blank" rel="noopener">Открыть таблицы PDF ↗</a><a class="line" href="${doc}" download>Скачать PDF ↓</a></div><a href="#request" class="line go" data-size-request>Запросить расчёт по объекту</a>
 </div><div class="diagrams">${diagrams.map(([key,label])=>`<figure>${photo(key,label)}<figcaption>${label}</figcaption></figure>`).join('')}</div>`;
 if(open)showDialog('Сверить размер проёма',body,'sizebox');
 else {const active=document.activeElement,focusId=active.id,dir=active.dataset.rev,top=modal.scrollTop;by('dialog-body').innerHTML=body;
 (by(focusId)||modal.querySelector('[data-rev="'+dir+'"]'))?.focus({preventScroll:true});modal.scrollTop=top;}
}
modal.addEventListener('change',e=>{
 const id=e.target.id,v=e.target.value;
 if(id==='typeSelect'){spec=v;reverse=false;baseW=700;baseH=2000}
 else if(id==='sizeW'){if(spec==='d1')wall=+v;else baseW=+v}
 else if(id==='sizeH')baseH=+v;else return;sizes()
});
const resources=[
 ['measure','Требования к проёмам','Правила замера и бланк на шесть проёмов в одном PDF'],
 ['spec','Техническая документация','Размеры дверей, пеналов и доборов. Открыто без входа'],
 ['install','Инструкции по монтажу','Алюминиевый и деревянный короба, дверь вдоль стены и дверь в пенал'],
 ['models','3D-модели изделий','Файлы для скачивания скоро появятся. Посмотреть модель двери'],
 ['terms','Условия сотрудничества','Обсудить сотрудничество с Secretum']];

function requestWindow(kind,subject,dest){
 closeDialog();const f=by('accessForm');f.dataset.interest=subject;f.dataset.dest=dest;
 by('accessReason').textContent=dest==='index'?'Один запрос на все материалы. Если вы уже получили доступ, используйте вход в кабинет.':subject+'. Один запрос на все материалы.';
 if(!access.open)access.showModal(); f._lead?.check();
}
function createForm(accessMode){
 const f=by(accessMode?'accessForm':'quoteForm'),id=f.id;
 let files=[];
 f.innerHTML=`<div class="fields">
 <label>Как к вам обращаться?<input name="name" autocomplete="name" placeholder="Имя" required maxlength="100"></label>
 <label>Как с вами связаться?<select name="channel" required><option value="">Выберите способ</option><option value="phone">Телефон</option><option value="telegram">Telegram</option><option value="max">MAX</option></select></label></div>
 <label>Номер телефона<input type="tel" name="phone" placeholder="+7" inputmode="tel" autocomplete="tel" required maxlength="32"></label>
 ${accessMode?'':`<div id="picked" hidden></div><div class="uploads"><span>Проект или фото проёмов <small>до 6 файлов по 2 МБ или ссылка</small></span><div class="choices"><button type="button" id="attach">Прикрепить файлы</button><button type="button" id="urlBtn" aria-controls="urlField" aria-expanded="false">Добавить ссылку</button></div><input hidden type="file" id="files" multiple><div id="fileList"></div><label id="urlField" hidden>Ссылка на проект<input type="url" name="link" inputmode="url" placeholder="https://"></label></div>`}
 <details class="other"><summary>${accessMode?'Электронная почта':'Комментарий и почта'} <small>по желанию</small></summary>${accessMode?'':'<label>Комментарий<textarea name="comment" rows="3" placeholder="Например, 8 дверей под покраску"></textarea></label>'}<label>Электронная почта<input type="email" name="email" inputmode="email" autocomplete="email"></label></details>
 <div class="consent"><input type="checkbox" name="consent" id="${id}Consent" required><label for="${id}Consent">Даю согласие на обработку персональных данных</label></div><p data-note></p>
 <button class="btn prime go" type="submit" disabled>${accessMode?'Запросить доступ':'Получить расчёт'}</button><div role="status" data-status></div>`;
 if(accessMode){
  SecretumLead.mount(f,'access',{extra:()=>({section:f.dataset.interest,sectionCode:f.dataset.dest}),accepted:id=>partners.accepted(id,f)});return
 }
 const list=()=>{by('fileList').innerHTML=files.map((file,i)=>`<div><span>${esc(file.name)}</span><button type="button" aria-label="Удалить файл ${esc(file.name)}" data-remove="${i}">Убрать</button></div>`).join(''); f._lead?.activity()};
 by('attach').onclick=()=>by('files').click();
 by('files').onchange=e=>{for(let file of e.target.files)files.push(file);e.target.value='';list()};
 by('fileList').onclick=e=>{const b=e.target.closest('[data-remove]');if(!b)return;files.splice(+b.dataset.remove,1);list()};
 by('urlBtn').onclick=()=>{const l=by('urlField'),b=by('urlBtn');l.hidden=!l.hidden;b.setAttribute('aria-expanded',!l.hidden);b.textContent=l.hidden?'Добавить ссылку':'Убрать ссылку';if(l.hidden)f.elements.link.value='';else f.elements.link.focus()};
 SecretumLead.mount(f,'project',{files:()=>files,extra:()=>({photoId:selectedPhoto}),clear:()=>{delete f.dataset.topic;files=[];list();pickPhoto('');if(!by('urlField').hidden)by('urlBtn').click()}});
}
function pickPhoto(id){
 selectedPhoto=id;const el=by('picked');el.hidden=!id;
 el.innerHTML=id?`<img src="${S.images['p'+id]}" alt=""><span>Фото ${id} · ${esc(workTitles[id])}</span><button type="button" data-unpick>Убрать</button>`:'';
 try{if(id)sessionStorage.setItem('build-photo',id);else sessionStorage.removeItem('build-photo')}catch{}
 by('quoteForm')._lead?.activity()
}
createForm(false);createForm(true);
try{const id=sessionStorage.getItem('build-photo');if([...S.single,...S.panels].includes(id))pickPhoto(id)}catch{}
const goTo=id=>{if(location.hash==='#'+id)by(id).scrollIntoView();else location.hash=id};
document.addEventListener('click',e=>{
 const b=e.target.closest('button,a');if(!b)return;const d=b.dataset;
 if('sizeRequest'in d)closeDialog();
 if(b.matches('a.go[href="#request"]')&&innerWidth<760){e.preventDefault();goTo('quoteForm')}
 if(b.closest('#mobile-nav')||b.matches('header a'))menu(false);
 if(d.image)showPhoto(d.image,d.caption||'Secretum');
 if(d.film)showFilm(d.film,Number(d.time||0));
 if(d.watch){pauseAll();mountVideo(d.watch,by('workMedia'),0,true)}
 if(d.pager){shift(d.pager,+d.dir);if(e.detail===0)document.querySelector(`[data-pager="${d.pager}"][data-dir="${d.dir}"]`)?.focus({preventScroll:true})}
 if(d.group){groupSelect(d.group,d.value);if(!b.isConnected)document.querySelector(`[data-group="${d.group}"][data-value="${d.value}"]`)?.focus({preventScroll:true})}
 if('compare'in d){workAt.video=workAt.video?0:1;renderWorks()}
 if('pick'in d){pickPhoto(d.pick);goTo(innerWidth<760?'quoteForm':'request')}
 if('unpick'in d)pickPhoto('');
 if('sizes'in d)sizes(true);
 if('rev'in d&&reverse!==!!+d.rev){reverse=!!+d.rev;const [,pdf,page,start,m,b,z]=specs[spec];
 {baseW=reverse?baseW*m+b:(baseW-b)/m;baseH+=reverse?z:-z}sizes()}
 if('access'in d){closeDialog();partners.enter('access','index')}
 if('business'in d){closeDialog();const f=by('quoteForm');f.dataset.topic='cooperation';f.querySelector('details').open=true;const c=f.elements.comment;if(!c.disabled&&!c.value.includes('Сотрудничество со строительной компанией')){c.value='Сотрудничество со строительной компанией'+(c.value?'\n'+c.value:'');c.dispatchEvent(new Event('input',{bubbles:true}))}goTo(innerWidth<760?'quoteForm':'request')}
 if('login'in d)partners.enter('login','index');
 if(d.resource==='spec')sizes(true);
 else if(d.resource==='models'){renderProduct('inside','model');goTo('inside')}
 else if(d.resource==='terms')showDialog('Условия сотрудничества','<p>Расскажите, на каком этапе ваш объект. Обсудим комплектацию, график поставки и монтаж.</p><div class="actions"><button data-business class="btn prime">Обсудить объект</button><a class="btn" href="tel:+79581114585">+7 958 111-45-85</a></div>');
 else if(d.resource)partners.enter('access',d.resource);
});
function businessLink(){
 if(location.hash!=='#cooperation')return;
 by('resources').querySelector('[data-resource="terms"]').click();
 by('dialog-body').querySelector('[data-business]').click();
}
addEventListener('hashchange',businessLink);
if(location.hash==='#cooperation')requestAnimationFrame(businessLink);
by('loadMap').onclick=()=>{const m=document.createElement('iframe');m.title='Производство Secretum';m.referrerPolicy='no-referrer';m.src='https://yandex.ru/map-widget/v1/?ll=37.060968%2C55.550682&z=15&pt=37.060968,55.550682,pm2grm';by('map').replaceChildren(m)};
let gesture=null,skipClick=0;
document.addEventListener('pointerdown',e=>{
 if(e.target.closest('video,input,select,textarea,[contenteditable]')){gesture=null;return}
 const zone=e.target.closest('[data-slide]');gesture=zone&&e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY,group:zone.dataset.slide}:null
},{passive:true});
document.addEventListener('pointercancel',()=>gesture=null);
document.addEventListener('pointerup',e=>{const g=gesture;gesture=null;if(!g||g.id!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;
 if(Math.abs(dx)>45&&Math.abs(dx)>1.6*Math.abs(dy)){skipClick=Date.now()+320;shift(g.group,dx<0?1:-1)}
});
document.addEventListener('click',e=>{if(e.detail&&Date.now()<skipClick&&e.target.closest('[data-slide]')){e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('dragstart',e=>{if(e.target.closest('[data-slide]'))e.preventDefault()});
document.addEventListener('keydown',e=>{if(e.target.closest('video,input,select,textarea,[contenteditable]')||e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;const b=e.target.closest('[data-pager],[data-slide]');if(b){e.preventDefault();const g=b.dataset.pager||b.dataset.slide;shift(g,e.key==='ArrowRight'?1:-1);document.querySelector('[data-pager="'+g+'"]')?.focus({preventScroll:true})}});


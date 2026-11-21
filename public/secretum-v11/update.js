/* Secretum V11. Load with defer after the retail V10 client. */
(() => {
  'use strict';
  const moduleBase = new URL('.', document.currentScript.src);
  const local = name => new URL(name, moduleBase).href;
  const byId = id => document.getElementById(id);
  const catalogElement = document.querySelector('script[data-secretum-catalog]') ||
    Array.from(document.scripts).find(script => /\/catalog\.js(?:[?#]|$)/.test(script.src));
  const archiveBase = catalogElement && new URL('.', catalogElement.src);
  const archive = file => new URL(file.replace(/^assets\//, ''), archiveBase).href;
  const mechanisms = [
    { title: 'Скрытый доводчик', model: 'GEZE Boxer', photo: 'closer', alt: 'Корпус скрытого доводчика GEZE Boxer, рычаг и направляющая.',
      text: 'Доводчик плавно притягивает дверь. При закрытом полотне корпус и рычаг скрыты.' },
    { title: 'Доступ по карте', model: 'ASSA ABLOY Aperio C100', photo: 'access', alt: 'Электронный цилиндр Aperio C100 со считывателем карты на торце.',
      text: 'Чтобы открыть дверь, приложите карту к считывателю. Права доступа задаются в вашей системе.' },
    { title: 'Замок с отпечатком пальца', model: 'Aqara A100 Zigbee', photo: 'biometric', alt: 'Наружная и внутренняя панели замка Aqara A100 с клавиатурой и сканером отпечатка.',
      text: 'Дверь отпирается по отпечатку пальца. Гостю можно дать одноразовый код.' },
    { title: 'Встроенный электропривод', model: 'GEZE ECturn Inside', photo: 'drive', alt: 'Электропривод распашной двери GEZE ECturn Inside с направляющей.',
      text: 'В режиме Push & Go дверь открывается от лёгкого толчка. Для этой модели нужно полотно толщиной от 55 мм.' }
  ];
  const videos = {
    stop: { brand: 'Fantom Hardware', file: 'fantom', duration: '14 с', shortLabel:'крупно, ½ скорости · 2,2 с', moment: 'Показать фиксацию', alt: 'Дверь над напольным штифтом Fantom.',
      title: 'Магнитный стопор', copy: 'У Fantom магнит в двери поднимает штифт из пола и удерживает дверь открытой. Когда вы закрываете дверь, штифт уходит обратно.',
      site: 'https://www.fantomdoorstop.com/cdn/shop/videos/c/vp/fc398e09e2e4433da10ca651c2489aab/fc398e09e2e4433da10ca651c2489aab.HD-1080p-7.2Mbps-42553213.mp4?v=0' },
    drop: { brand: 'Athmer', file: 'athmer', duration: '15 с', shortLabel:'ход уплотнителя · 5,3 с', moment: 'Показать ход уплотнителя', alt: 'Уплотнитель автоматического порога Athmer в разрезе.',
      title: 'Автоматический порог', copy: 'Закрываете дверь — уплотнитель опускается и закрывает щель у пола. При открывании он снова уходит в полотно.',
      site: 'https://athmer.com/media/17/6e/4e/1737027305/athmer_function_dropseal.mp4?ts=1792734191' }
  };
  const stages = [
    ['ruler', 'Замер', 'Измеряем проёмы и отмечаем уровень чистого пола.'],
    ['blueprint', 'Проект и смета', 'Считаем двери, фурнитуру и монтаж по вашему проекту.'],
    ['factory', 'Изготовление', 'Делаем полотна, короба и панели в своём цехе.'],
    ['truck', 'Доставка и монтаж', 'Привозим заказ, ставим двери и регулируем петли.'],
    ['seal-check', 'Приёмка', 'Вместе с вами проверяем ход дверей и зазоры.']
  ];

  function el(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function btn(text, callback, label = '') {
    const node = el('button', 'sv11-button', text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', callback);
    return node;
  }
  function picture(url, alt, className = '') {
    const img = el('img', className);
    img.src = url; img.alt = alt; img.decoding = 'async'; img.loading = 'lazy';
    return img;
  }
  function link(text, url) {
    const a = el('a', 'sv11-link', text);
    a.href = url;
    if (url.startsWith('https:')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  }
  function grouped(node, label) {
    node.setAttribute('role', 'group'); node.setAttribute('aria-label', label);
    return node;
  }
  function pressed(buttons, active) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
  }
  function techSection(id, label) {
    const node = el('div', 'sv11-panel');
    node.dataset.sv11 = id; node.setAttribute('role','region'); node.setAttribute('aria-label',label);
    return node;
  }

  function videoPlayer(info) {
    const figure = el('figure', 'sv11-film');
    const surface = el('div', 'sv11-screen');
    const caption = el('figcaption','sv11-caption');
    const captionText = el('span','', [info.brand, info.duration].filter(Boolean).join(' · '));
    caption.append(captionText);
    if (info.site) caption.append(link('Оригинал', info.site));
    let video = null;
    let fragment = false, momentButton;
    function play(short = false) {
      if (video?.isConnected && fragment === short) {
        video.play().catch(() => {});
        video.focus({preventScroll:true});
        return;
      }
      document.querySelectorAll('video').forEach(other => other.pause());
      fragment = short;
      if(momentButton) momentButton.textContent=short?'Смотреть целиком':info.moment;
      captionText.textContent=[info.brand,short?info.shortLabel:info.duration].filter(Boolean).join(' · ');
      const player = el('video','sv11-player'); video=player;
      video.controls = true; video.muted = true; video.playsInline = true; video.preload = 'none';
      video.tabIndex = 0; video.poster = info.poster; video.setAttribute('aria-label', info.title);
      video.addEventListener('play', () => document.querySelectorAll('video').forEach(other => { if(other !== player) other.pause(); }));
      video.addEventListener('error', () => {
        if (!player.isConnected || video!==player) return;
        video = null;
        const retry = btn('Повторить', () => play(short));
        const failed = el('div','sv11-failed');
        failed.setAttribute('role','status'); failed.append(el('p','','Видео не загрузилось.'), retry);
        if (info.site) failed.append(link('Посмотреть у производителя', info.site));
        surface.replaceChildren(failed); retry.focus({preventScroll:true});
      }, {once:true});
      surface.replaceChildren(video); video.src = short ? info.shortSrc : info.src;
      video.play().catch(() => {}); video.focus({preventScroll:true});
    }
    const cover = btn('', () => play(), 'Воспроизвести видео. ' + info.title);
    cover.className = 'sv11-poster';
    const glyph=el('span','sv11-play'); glyph.setAttribute('aria-hidden','true');
    cover.append(picture(info.poster, info.alt||''), glyph);
    surface.append(cover);
    if (info.moment) {
      momentButton = btn(info.moment, () => play(!fragment));
      momentButton.classList.add('sv11-moment');
      caption.insertBefore(momentButton, caption.firstChild);
    }
    figure.append(surface, caption);
    return figure;
  }
  function displayMotion(id, catalog) {
    const m = videos[id], node = techSection(id,m.title);
    const heading = el('h3','',m.title);
    const copy = el('div','sv11-description');
    copy.append(heading, el('p','',m.copy));
    const card = catalog.construction.find(item => item.id === id)?.views[0];
    const movie = videoPlayer({...m, src:local('media/'+m.file+'.mp4'),shortSrc:local('media/'+m.file+'-moment.mp4'),poster:local('media/'+m.file+'.webp')});
    const grid=el('div','sv11-editorial sv11-motion'); grid.append(copy,movie);
    if (card) {
      const disclosure = el('details','sv11-details');
      disclosure.append(el('summary','','Узел на двери Secretum'), picture(archive(card.file),card.label));
      grid.append(disclosure);
    }
    node.append(grid);
    return node;
  }

  function clientCarousel() {
    const node = techSection('client','Фурнитура заказчика');
    const header = el('div','sv11-intro');
    header.append(el('h3','','Фурнитура заказчика'), el('p','','Пришлите модель или монтажную схему. Проверим, подойдёт ли механизм к вашему полотну и коробу.'));
    const arrangement = el('div','sv11-editorial sv11-carousel');
    const canvas = el('div','sv11-product');
    const img = picture(local('media/closer.webp'), mechanisms[0].alt);
    canvas.append(img);
    const info = el('div','sv11-product-info');
    const announcement = el('div','sv11-announcement');
    announcement.setAttribute('aria-live','polite'); announcement.setAttribute('aria-atomic','true');
    const model = el('span','sv11-model'), title=el('h4'), description=el('p');
    announcement.append(model,title,description);
    const controls = grouped(el('div','sv11-controls'),'Выбор механизма');
    let index = 0;
    const prev=btn('←',()=>select(index-1),'Предыдущий механизм'), next=btn('→',()=>select(index+1),'Следующий механизм'), count=el('span','sv11-count');
    controls.append(prev,count,next);
    const discuss=link('Обсудить установку', '#request');
    discuss.addEventListener('click',e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      const field=byId('comment');
      if(!field)return;
      const item=mechanisms[index], line='Интересует '+item.model+' — '+item.title.toLowerCase()+'.';
      const lines=field.value.split('\n').filter(t=>t!==field.dataset.sv11Mechanism && t!==line);
      const base=lines.join('\n');
      const combined=base+(base&&!base.endsWith('\n')?'\n':'')+line;
      if(field.maxLength<0||combined.length<=field.maxLength){
        field.value=combined;field.dataset.sv11Mechanism=line;
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
    info.append(controls,announcement,discuss);
    arrangement.append(canvas,info); node.append(header,arrangement);
    function select(i) {
      index=(i+mechanisms.length)%mechanisms.length; const item=mechanisms[index];
      img.alt=item.alt; img.src=local('media/'+item.photo+'.webp');
      model.textContent=item.model; title.textContent=item.title; description.textContent=item.text;
      count.textContent=(index+1)+' / '+mechanisms.length;
    }
    let start=null;
    canvas.addEventListener('pointerdown', e=>{
      if (!e.isPrimary || e.button!==0) return;
      start=[e.clientX,e.clientY]; canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointercancel',()=>{start=null;});
    canvas.addEventListener('pointerup',e=>{
      if(!start)return;
      const dx=e.clientX-start[0],dy=e.clientY-start[1];start=null;
      if(Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.5) select(index+(dx<0?1:-1));
    });
    controls.addEventListener('keydown',e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(index+(e.key==='ArrowRight'?1:-1));}
    });
    select(0); return node;
  }

  function edgeSection(catalog) {
    const node=techSection('edge','Цвет кромки и короба');
    const grid=el('div','sv11-editorial sv11-edge');
    const intro=el('div','sv11-description');
    intro.append(el('h3','','Цвет кромки и короба'),el('p','','Так выглядит алюминий на торце полотна и по краю проёма.'));
    const picks=grouped(el('div','sv11-choices'),'Цвет алюминия');
    const options=catalog.metals;
    const frame=el('figure','sv11-finish');const img=picture(archive(options[0].file),'');
    const cap=el('figcaption','sv11-metal-name');cap.setAttribute('aria-live','polite');
    frame.append(img,cap);
    const buttons=options.map((o,i)=>{
      const b=btn(o.label,()=>choose(i)); const swatch=picture(archive(o.file),'','sv11-swatch');swatch.dataset.finish=String(i);swatch.setAttribute('aria-hidden','true');b.prepend(swatch);return b;
    });
    function choose(i){const variant=options[i];img.src=archive(variant.file);img.alt='Кромка полотна и короб — '+variant.label.toLowerCase();cap.textContent=variant.label;pressed(buttons,i);}
    picks.append(...buttons); intro.append(picks); choose(0);
    const edge=catalog.construction.find(item=>item.id==='edge');
    if(edge?.video && catalog.videos[edge.video]){
      const clip=catalog.videos[edge.video];
      intro.append(videoPlayer({src:archive(clip.file),poster:archive(clip.poster),duration:clip.seconds+' с',brand:'Secretum',title:clip.label}));
    }
    grid.append(intro,frame);node.append(grid);
    if(edge?.views?.length) {
      const details=el('details','sv11-details');details.append(el('summary','','Кромка на установленных дверях'));
      const examples=el('div','sv11-examples');
      for(const view of edge.views){const f=el('figure');f.append(picture(archive(view.file),view.label),el('figcaption','',view.label));examples.append(f);}
      details.append(examples);node.append(details);
    }
    return node;
  }

  function init() {
    const catalog=window.SECRETUM_CATALOG;
    const groups=byId('techGroups'), modes=byId('techModes'), body=byId('techBody'), metal=byId('metalBody'), timeline=byId('stages');
    if(!groups||!modes||!body||!metal||!timeline||!catalog||!archiveBase)return false;
    if(timeline.dataset.revision==='11')return true;
    if(!groups.querySelector('button')||!modes.querySelector('button')||!timeline.querySelector('li'))return false;
    timeline.dataset.revision='11';timeline.setAttribute('role','list');timeline.setAttribute('aria-label','Пять этапов от замера до приёмки');
    timeline.replaceChildren(...stages.map(([icon,title,copy],i)=>{
      const li=el('li','sv11-stage'), index=el('span','sv11-index',String(i+1).padStart(2,'0'));
      index.setAttribute('aria-hidden','true');
      const symbol=picture(local('icons/'+icon+'.svg'),'','sv11-symbol');
      const word=el('div','sv11-stage-copy');word.append(el('strong','',title),el('p','',copy));
      li.append(el('span','sv11-sr','Шаг '+(i+1)+' из 5.'),index,symbol,word);return li;
    }));
    // V10 rebuilds the native subnavigation on every selection. Reapply only the revised cards.
    // Legacy controls keep their original callbacks for all other construction nodes.
    const observe=()=>observer.observe(modes,{childList:true});
    const selected=(box)=>box.querySelector('button[aria-pressed="true"]')?.textContent.trim();
    function show(part){body.querySelectorAll('video').forEach(v=>v.pause());body.replaceChildren(part);}
    function decorate(){
      observer.disconnect();
      const group=selected(groups), item=selected(modes);
      metal.replaceChildren();
      if(group==='Четверть и короб'){
        const edge=btn('Цвет кромки и короба',()=>{
          modes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===edge)));
          show(edgeSection(catalog));
        });
        edge.className='';edge.dataset.sv11Edge='';edge.setAttribute('aria-pressed','false');
        if(!modes.querySelector('[data-sv11-edge]'))modes.append(edge);
      }else if(group==='Фурнитура'){
        for(const b of modes.querySelectorAll('button'))if(b.textContent.trim()==='Алюминиевая кромка и короб')b.remove();
        if(item==='Фурнитура заказчика')show(clientCarousel());
        else if(item==='Магнитный стопор')show(displayMotion('stop',catalog));
      }else if(group==='Звукоизоляция'&&item==='Автоматический порог')show(displayMotion('drop',catalog));
      observe();
    }
    // Give native V10 a valid still during the same tick in which it builds its card.
    for(const [id,v] of Object.entries(videos)) if(catalog.videos[id]){
      Object.assign(catalog.videos[id],{file:local('media/'+v.file+'.mp4'),poster:local('media/'+v.file+'.webp'),gif:null});
    }
    const client=catalog.construction.find(k=>k.id==='client');
    if(client?.views[0])Object.assign(client.views[0],{file:local('media/closer.webp'),label:'Скрытый доводчик'});
    const observer=new MutationObserver(decorate);
    decorate();
    return true;
  }
  function connectPreview() {
    if(window.parent===window||document.documentElement.dataset.secretumReviewBridge)return;
    document.documentElement.dataset.secretumReviewBridge='11';
    const sameOrigin=location.protocol==='file:'?'null':location.origin;
    const receiver=sameOrigin==='null'?'*':sameOrigin;
    const sections=new Set(['home','interiors','opening','whole-wall','finishes','sizes','construction','team','questions','request','contacts']);
    let connected=false;
    function send(){
      const current=new URL(location.href), hash=current.hash.slice(1);
      const raw=current.searchParams.get('photo')||'';
      parent.postMessage({type:'secretum-view-state',hash:sections.has(hash)?hash:'home',photo:/^\d{1,2}$/.test(raw)?raw:''},receiver);
    }
    window.addEventListener('message',event=>{
      if(event.source!==parent||event.origin!==sameOrigin)return;
      if(event.data?.type==='secretum-view-init'){
        if(!connected){
          connected=true;
          for(const method of ['replaceState','pushState']){
            const original=history[method].bind(history);
            history[method]=(...args)=>{ const result=original(...args);send();return result; };
          }
          window.addEventListener('hashchange',send);window.addEventListener('popstate',send);
        }
        send();
      }else if(connected&&event.data?.type==='secretum-view-go'){
        const {hash,photo}=event.data;
        if(!sections.has(hash)||!/^\d{0,2}$/.test(photo))return;
        const dest=new URL(location.href);
        if(photo)dest.searchParams.set('photo',photo);else dest.searchParams.delete('photo');
        dest.hash=hash;
        if(dest.href!==location.href)location.assign(dest.href);
      }
    });
    parent.postMessage({type:'secretum-view-ready'},receiver);
  }
  connectPreview();
  function mountAfterV10(){
    if(init())return;
    const target=byId('main')||document.body;
    if(!target)return;
    const onMount=new MutationObserver(()=>{if(init())onMount.disconnect();});
    onMount.observe(target,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountAfterV10,{once:true});
  else mountAfterV10();
})();

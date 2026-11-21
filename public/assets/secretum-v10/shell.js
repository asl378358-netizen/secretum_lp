(() => {
 const $=s=>document.querySelector(s);
 const nav=$('#navigation'),menu=$('#menu-button');
 const close=()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Открыть меню');};
 menu.addEventListener('click',()=>{const opened=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(opened));menu.setAttribute('aria-label',opened?'Закрыть меню':'Открыть меню');if(opened)nav.querySelector('a').focus();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){close();menu.focus();}});
 const go=(id,focus=true,instant=false)=>{const el=$(id);if(!el)return;const header=$('.topnav').getBoundingClientRect().height;window.scrollTo({top:el.getBoundingClientRect().top+scrollY-header-16,behavior:instant||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});const u=new URL(location.href);u.hash=id;history.replaceState(null,'',u);if(focus){const h=el.querySelector('h1,h2')||el;h.tabIndex=-1;h.focus({preventScroll:true});}};
 document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a||a.dataset.doc)return;const id=a.getAttribute('href');if(id.length<2||!$(id))return;e.preventDefault();close();go(id);});
 if(location.hash&&!new URL(location.href).searchParams.has('photo'))document.fonts.ready.then(()=>requestAnimationFrame(()=>go(location.hash,true,true)));
 const raw=Object.fromEntries([...new URLSearchParams(location.search)].filter(([k])=>k==='v'||k.startsWith('utm_')));
 let first;try{first=JSON.parse(sessionStorage.getItem('secretum-v10-first')||'null');if(!first){first={path:location.pathname,raw};sessionStorage.setItem('secretum-v10-first',JSON.stringify(first));}}catch{first={path:location.pathname,raw};}
 let currentCTA='direct';document.addEventListener('click',e=>{const a=e.target.closest('a[href="#request"],.metaActions button,.modalFoot .cta');if(a)currentCTA=a.textContent.trim();});
 window.secretumAttribution=()=>({first,raw,currentCTA});
 $('#load-map').addEventListener('click',()=>{const preview=$('#map-preview'),iframe=document.createElement('iframe');iframe.id='production-map';iframe.title='Производство Secretum — точка на карте';iframe.referrerPolicy='no-referrer';const route=document.createElement('a');route.className='map-route';route.href=$('#map-external').href;route.target='_blank';route.rel='noopener noreferrer';route.textContent='Маршрут ↗';preview.classList.add('map-loaded');preview.replaceChildren(iframe,route);iframe.src='https://yandex.ru/map-widget/v1/?ll=37.060968%2C55.550682&z=15&pt=37.060968,55.550682,pm2grm';});
 const cfg=window.SECRETUM_INTEGRATION||{};
 if(cfg.endpoint&&cfg.documents?.privacy&&cfg.documents?.consent)$('#integration-note').hidden=true;
})();

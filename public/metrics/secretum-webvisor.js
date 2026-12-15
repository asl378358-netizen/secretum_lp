/* Secretum / 2026-12-15 / v2. Подключать только к публичному лендингу.
   Устанавливает API. Решение посетителя и разметка динамических форм остаются у сайта. */
(function(w,d){
  'use strict';
  if(w.SecretumMetrics)return;
  const counters=new Map([['secretum.top',115106456],['pro.secretum.top',115106457],['www.secretum.top',115106456]]);
  const id=counters.get(w.location.hostname);
  if(!id)return;
  let state='idle', ownTag, stub;
  const publicRoute=()=>{
    const l=w.location;
    if(l.protocol!=='https:'||l.port||!['/','/index.html'].includes(l.pathname))return false;
    if(!/^#?[A-Za-z0-9_-]{0,60}$/.test(l.hash)||/token|password|auth|cabinet|login|magic|reset|invite/i.test(l.hash))return false;
    // Допускаются только заранее проверенные сайтом неперсональные рекламные метки.
    for(const [name,value] of new URLSearchParams(l.search)){
      if(name==='photo'&&/^[0-9]{2}$/.test(value))continue;
      if(!/^(utm_(source|medium|campaign|content|term)|yclid|ym_debug|_ym_debug)$/.test(name))return false;
      if(!/^[\p{L}\p{N}_. ~-]{1,120}$/u.test(value)||/(?:\d[\s-]*){10,}/.test(value)&&name!=='yclid')return false;
    }
    return true;
  };
  function masks(root){
    root.querySelectorAll('input,textarea').forEach(n=>n.classList.add('ym-disable-keys'));
    root.querySelectorAll('[data-ym-private],input[type=file],[contenteditable=true]').forEach(n=>n.classList.add('ym-hide-content'));
    root.querySelectorAll('a[data-ym-private]').forEach(n=>n.classList.add('ym-disable-tracklink'));
  }
  function stop(){
    w.secretumAnalyticsAllowed=false;
    const before=state;
    state='stopped';
    if(before==='pending'||before==='active'){
      // Загрузчик может ещё ожидать сеть. Не воспроизводить очередь при поздней загрузке.
      if(before==='pending'&&w.ym===stub&&Array.isArray(stub.a))stub.a.length=0;
      if(typeof w.ym==='function'){try{w.ym(id,'destruct')}catch{}}
      if(before==='pending'&&ownTag)ownTag.remove();
    }
  }
  function start({publicPage=false,consent=false,viewer=false}={}){
    if(consent!==true||publicPage!==true||!publicRoute())return false;
    if(state==='active'||state==='pending')return true;
    if(state!=='idle')return false;
    // Не удваивать старую установку. Перед интеграцией убрать конкурирующие загрузчики.
    if(typeof w.ym!=='undefined'||d.querySelector('script[src*="/metrika/tag.js"]'))return false;
    try{
      masks(d);
      state='pending';
      stub=function(){if(state==='pending'||state==='active'||arguments[1]==='destruct')stub.a.push(arguments)};
      stub.a=[];stub.l=Date.now();w.ym=stub;
      ownTag=d.createElement('script');
      ownTag.async=true;
      ownTag.src='https://mc.yandex.ru/metrika/tag.js?id='+id;
      ownTag.referrerPolicy='strict-origin';
      ownTag.onload=()=>{if(state==='pending')state='active'};
      ownTag.onerror=()=>{if(state==='pending')stop()};
      w.ym(id,'init',viewer?{defer:true,webvisor:false,clickmap:false,trackLinks:false,
        accurateTrackBounce:false,trackHash:false,childIframe:false,ecommerce:false,referrer:'',url:w.location.origin+w.location.pathname}:
        {webvisor:true,clickmap:true,trackLinks:true,accurateTrackBounce:true,
        trackHash:false,childIframe:false,ecommerce:false,referrer:d.referrer||'',url:w.location.href});
      w.secretumAnalyticsAllowed=!viewer;
      d.head.appendChild(ownTag);
      return viewer||w.secretumAnalyticsAllowed===true;
    }catch{stop();return false}
  }
  w.secretumAnalyticsAllowed=false;
  w.SecretumMetrics=Object.freeze({
    start,stop,masks,id,
    allowed:()=>w.secretumAnalyticsAllowed===true&&(state==='active'||state==='pending')&&publicRoute()
  });
})(window,document);

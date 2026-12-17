/* Secretum – explicit, versioned choice. No form values leave through this module. */
(() => {
  'use strict';
  const api=window.SecretumMetrics;
  const root=document;
  // An analyst opens a separate, sandboxed copy of the public URL in Maps.
  // Never reuse a visitor's consent or enable analytics in arbitrary embeds.
  const viewer=(()=>{
    if(window.top===window||window.parent!==window.top||new URLSearchParams(location.search).get('_ym_debug')!=='1')return false;
    try {
      const parentOrigin=location.ancestorOrigins?.[0]||new URL(document.referrer).origin;
      return ['https://metrika.yandex.ru','https://metrica.yandex.com'].includes(parentOrigin);
    } catch {return false;}
  })();
  const pref=viewer?'secretum-map-viewer-v1':'secretum-metrics-v3';
  const version='2026-12-15.2.707b38afbf90bd57a3dcd04114f1693e7b568474cd7c219d6d2a6895e2c52bf4';
  const publicPage=(window.top===window||viewer) && ['secretum.top','pro.secretum.top'].includes(location.hostname)
    && location.protocol==='https:' && ['/', '/index.html'].includes(location.pathname);
  let privateView=false, started=false, stopped=false, resume=false, choice, expires;
  const opaque=()=>crypto.randomUUID().replace(/-/g,'');
  function safeReferrer(){
    if(!document.referrer)return true;
    try{
      const u=new URL(document.referrer);
      return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash
        && !/login|invite|reset|cabinet|secret|private|access|auth|token|magic|personal|[\d]{8,}|@|%40/i.test(u.pathname);
    }catch{return false;}
  }
  function decorate(el){
    if(!el?.querySelectorAll)return;
    for(const n of el.querySelectorAll('input,textarea'))n.classList.add('ym-disable-keys');
    for(const n of el.querySelectorAll('[data-ym-private], input[type=file],.lead-error,.lead-detail,.file-list,#fileList,[data-status],.auth [role=status],.selected-refs,#chosen,.fileRemove,.ref-chip'))n.classList.add('ym-hide-content');
    for(const n of el.querySelectorAll('a[data-ym-private],a[href^="mailto:"],a[href^="tel:"]'))n.classList.add('ym-disable-tracklink');
  }
  window.secretumMask=decorate;
  function read(){
    try{
      const r=JSON.parse(localStorage.getItem(pref));
      if(r?.version===version&&typeof r.allow==='boolean'&&r.expiry>Date.now()&&r.at<=Date.now()&&r.expiry-r.at<=366*864e5)return r;
    } catch{}
    return null;
  }
  function clearCookies(){
    for(const entry of document.cookie.split(';')){
      const name=entry.trim().split('=')[0];
      if(!/^(_ym_|_ym$|yabs-sid$|_yasc$|yandexuid$)/.test(name))continue;
      for(const domain of ['', ';Domain='+location.hostname,';Domain=secretum.top']){
        document.cookie=name+'=;Max-Age=0;Path=/;SameSite=Lax;Secure'+domain;
      }
    }
  }
  function halt(){
    window.SecretumEntry?.links(false);
    if(started){api?.stop();started=false;stopped=true;}
    clearCookies();
  }
  window.secretumPrivate=()=>{privateView=true;window.SecretumEntry?.block();halt();};
  function timer(){
    clearTimeout(expires);
    if(!choice)return;
    expires=setTimeout(()=>{if(choice.expiry<=Date.now()){choice=null;halt();show();}else timer();},Math.min(2147483000,Math.max(1,choice.expiry-Date.now())));
  }
  function apply(){
    timer();
    if(!choice?.allow){halt();return;}
    if(choice.expiry<=Date.now()){choice=null;halt();show();return;}
    if(!api||privateView||!publicPage||(!viewer&&!safeReferrer())||started)return;
    if(stopped){
      const draft=[...root.querySelectorAll('form')].some(f=>[...f.elements].some(e=>e.checked||e.value&&e.type!=='submit'))||root.querySelector('.fileRemove,.file-list li, .ref-chip, #chosen:not([hidden])');
      if(draft||root.querySelector('dialog[open]')){resume=true;return;}
      location.reload();return;
    }
    decorate(root);
    started=api.start({publicPage,consent:choice.allow,viewer});
    window.SecretumEntry?.links(started&&!viewer);
    if(started&&root.querySelector('#studio[open]'))queueMicrotask(()=>root.dispatchEvent(new Event('secretum-studio-open')));
  }
  function show(){
    const b=root.getElementById('analytics-choice');if(b)b.hidden=false;
  }
  function set(allow){
    const t=new Date(),expiry=new Date(t);expiry.setFullYear(t.getFullYear()+1);
    choice={version,allow,at:+t,expiry:+expiry};
    try{localStorage.setItem(pref,JSON.stringify(choice));}catch{}
    root.getElementById('analytics-choice').hidden=true;
    apply();
    if(resume&&allow){const s=root.getElementById('analytics-status');s.textContent='Выбор сохранён. Аналитика заработает при следующем открытии страницы.';}
  }
  const fire=(event,key=opaque())=>{if(!privateView&&choice?.allow&&choice.expiry>Date.now())window.secretumGoal?.(event,key);};
  window.secretumEvent=fire;
  function mount(){
    decorate(root);
    new MutationObserver(list=>{
      for(const row of list)for(const el of row.addedNodes)if(el.nodeType===1){
        if(el.matches('input,textarea'))el.classList.add('ym-disable-keys');
        if(el.matches('[data-ym-private],input[type=file],.lead-error,.lead-detail,.ref-chip,.fileRemove'))el.classList.add('ym-hide-content');
        decorate(el);
      }
    }).observe(root.body,{subtree:true,childList:true});
    const panel=root.getElementById('analytics-choice');
    root.querySelectorAll('[data-analytics-settings]').forEach(x=>x.addEventListener('click',()=>{show();panel.querySelector('button').focus({preventScroll:true});}));
    panel.querySelector('[data-yes]').onclick=()=>set(true);
    panel.querySelector('[data-no]').onclick=()=>set(false);
    if(window.top!==window&&!viewer)return;
    choice=read();
    if(choice)apply();else show();
    window.addEventListener('storage',e=>{if(e.key!==pref&&e.key!==null)return;choice=read();apply();panel.hidden=!!choice;});
    window.addEventListener('pageshow',e=>{if(e.persisted){choice=read();apply();panel.hidden=!!choice;}});
    let egger=false;
    const startStudio=()=>{if(!egger&&api?.allowed()&&root.querySelector('#studio[open]')){egger=true;fire('egger_start')}};
    startStudio();
    root.addEventListener('secretum-studio-open',startStudio);
    const visited=new WeakSet();
    root.addEventListener('click',e=>{
      if(!e.isTrusted)return;
      if(e.target.closest('[data-partner=login]'))window.secretumPrivate();
      if(e.target.closest('a[href^="tel:"]'))fire('phone_click');
      if(!egger&&e.target.closest('#studio')&&!e.target.closest('[data-close],.sclose')){egger=true;fire('egger_start');}
    },true);
    root.addEventListener('input',e=>{if(e.isTrusted&&!egger&&e.target.closest('#studio')){egger=true;fire('egger_start');}},true);
    root.addEventListener('playing',e=>{
      const v=e.target;
      if(v.tagName!=='VIDEO'||v.autoplay||visited.has(v)||!e.isTrusted)return;
      visited.add(v);fire('video_view');
    },true);
  }
  if(root.readyState==='loading')root.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();

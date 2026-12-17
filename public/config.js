/* First script. Never recover a private entry by rewriting the address. */
(() => {
  const sources=['chatgpt.com','perplexity.ai','google.com','google.ru','ya.ru','yandex.ru','alice.yandex.ru','bing.com'];
  const roots=['https://secretum.top','https://pro.secretum.top','https://build.secretum.top'];
  const host=location.hostname, build=host==='build.secretum.top', pro=host==='pro.secretum.top';
  const fragment=/^#(?:foto-\d{2}|photo-\d{2}|quoteForm|home|interiors|whole-wall|questions|construction|team|preparation|inside|opening|works|production|partner|request|cooperation|finishes|sizes|contacts|egger|egger-studio)$/;
  const valid=(k,v)=>/^utm_(source|medium|campaign|content|term)$/.test(k)
    && /^[\p{L}\d._~-]{1,72}$/u.test(v) && !/(?:\d[._~-]*){7}|www\.|https?|(?:^|[-_.])(token|pin|code|login|invite|password|reset|auth)(?:$|[-_.])/i.test(v);
  let blocked=false;
  const campaign={};
  function block(){
    blocked=true;
    for(const k of Object.keys(campaign))delete campaign[k];
    if(build)try{sessionStorage.removeItem('secretum-build-entry')}catch{}
  }
  function parse(u,initial=false){
    if(u.origin!==location.origin||!['/','/index.html'].includes(u.pathname)||u.username||u.password||u.hash&&!fragment.test(u.hash))return false;
    const seen=new Set(),tags={};
    for(const [k,value] of u.searchParams){
      if(seen.has(k))return false;
      seen.add(k);
      const v=value.trim().replace(/ +/g,'-');
      if(valid(k,v)){tags[k]=v;continue}
      if(k==='photo'&&/^[0-9]{2}$/.test(value)||pro&&k==='try'&&value==='egger'||k==='_ym_debug'&&value==='1')continue;
      if(initial&&(k==='yclid'&&/^\d{11,32}$/.test(value)||k==='gclid'&&/^[a-zA-Z0-9_-]{6,120}$/.test(value)&&/[a-zA-Z]/.test(value)))continue;
      return false;
    }
    return tags;
  }
  function init(){
    const u=new URL(location.href),tags=parse(u,true);
    if(!tags){block();return}
    const q=u.searchParams;
    q.delete('gclid');q.delete('yclid');
    for(const [k,v] of Object.entries(tags))q.set(k,v);
    if(u.href!==location.href)try{history.replaceState(history.state,'',u.href)}catch{block();return}
    Object.assign(campaign,tags);
    if(!campaign.utm_source&&document.referrer){
      try{
        const r=new URL(document.referrer);
        const source=sources.find(h=>r.hostname===h||r.hostname.endsWith('.'+h));
        if(source&&['http:','https:'].includes(r.protocol)&&!r.username&&!r.password)campaign.utm_source=source;
      }catch{}
    }
    if(build){
      let saved=null;
      try{saved=JSON.parse(sessionStorage.getItem('secretum-build-entry'))}catch{}
      if(!Object.keys(campaign).length&&saved?.campaign&&Object.entries(saved.campaign).every(([k,v])=>typeof v==='string'&&valid(k,v)))
        Object.assign(campaign,saved.campaign);
    }
  }
  init();
  if(build){
    const entry=fragment.test(location.hash)?location.hash:'';
    window.SecretumBuild={campaign,entry:blocked?'':entry};
    if(!blocked)try{sessionStorage.setItem('secretum-build-entry',JSON.stringify({campaign,entry}))}catch{}
  }
  function allowed(){
    return !blocked&&roots.includes(location.origin)&&!!parse(new URL(location.href));
  }
  const clean=new Map();
  function links(on){
    for(const [a,href] of clean)a.setAttribute('href',href);
    clean.clear();
    if(!on||!allowed()||!Object.keys(campaign).length)return;
    for(const a of document.querySelectorAll('a[href^="https://"]')){
      const u=new URL(a.href);
      if(!roots.includes(u.origin)||u.origin===location.origin||u.pathname!=='/'||u.search||u.username||u.password||u.hash&&!fragment.test(u.hash))continue;
      clean.set(a,a.getAttribute('href'));
      for(const [k,v] of Object.entries(campaign))u.searchParams.set(k,v);
      a.href=u.href;
    }
  }
  window.SecretumEntry=Object.freeze({campaign,block,links,allowed,
    measured:()=>{const u=new URL(location.href);u.searchParams.delete('try');return u.href}
  });
  function check(){
    if(!parse(new URL(location.href))){block();window.secretumPrivate?.()}
  }
  for(const name of ['popstate','hashchange','pageshow'])addEventListener(name,check,true);
  for(const name of ['pushState','replaceState']){
    const original=history[name];
    history[name]=function(...args){
      if(args[2]!=null&&!parse(new URL(args[2],location.href))){block();window.secretumPrivate?.()}
      const result=original.apply(this,args);check();return result;
    };
  }
})();

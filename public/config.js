(() => {
  const clean=v=>typeof v==='string'&&/^[\p{L}\d._~ -]{1,72}$/u.test(v)&&!/(?:\d[\s._~-]*){7}/u.test(v);
  const known=/^utm_(source|medium|campaign|content|term)$/;
  const q=new URLSearchParams(location.search);
  const good=([k,v])=>known.test(k)&&clean(v);
  const hasTags=[...q.keys()].some(k=>known.test(k));
  let saved={};
  try{saved=JSON.parse(sessionStorage.getItem('secretum-build-entry'))||{}}catch{}
  const campaign=Object.fromEntries((hasTags?[...q]:Object.entries(saved.campaign||{})).filter(good));
  const allow=/^#(foto-[0-9]{2}|home|preparation|inside|opening|works|production|partner|request|cooperation)$/;
  const hash=allow.test(location.hash)?location.hash:'';
  const entry=hasTags||!allow.test(saved.entry)?hash:saved.entry;
  window.SecretumBuild={campaign,entry};
  try{sessionStorage.setItem('secretum-build-entry',JSON.stringify({campaign,entry}))}catch{}
  for(const [k,v] of [...q])if(!good([k,v])&&!(k==='_ym_debug'&&v==='1')&&!(k==='yclid'&&/^\d{11,32}$/.test(v)))q.delete(k);
  if(location.search||hash!==location.hash)history.replaceState(null,'',location.pathname+(q.size?'?'+q:'')+hash);
})();

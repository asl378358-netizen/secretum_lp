/* Secretum – same-origin forms. A draft belongs to the mounted form. */
(() => {
'use strict';
const endpoint = '/api/leads/index.php';
// The same-origin 390 px preview uses about:srcdoc, whose location.origin is "null".
const url = new URL(endpoint, window.origin);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('');
const offline = 'Онлайн-приём пока закрыт. Чтобы обсудить запрос, позвоните в Secretum.';
const config = fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'})
  .then(async r=>{const c=await r.json();return r.ok && c.active===true && c.token && c.policy && c.consent && c.rev ? c : {};})
  .catch(()=>({}));
const reminder = import('./lead-reminder.js').catch(()=>null);
function node(tag,text,cls) {
  const el=document.createElement(tag); if (text) el.textContent=text; if (cls) el.className=cls; if(['input','textarea'].includes(tag))el.classList.add('ym-disable-keys');if(['lead-error','lead-detail'].includes(cls))el.classList.add('ym-hide-content');return el;
}
function action(text,fn) {
  const b=node('button',text,'lead-action'); b.type='button'; b.addEventListener('click',fn); return b;
}
function notice(el,text) {el.textContent=text;el.hidden=!text;}
function phone(raw) {
  if(!/^\+?[\d ()-]{7,32}$/.test(raw.trim()))return '';
  const n=raw.replace(/\D/g,'');
  if(!/^[1-9]\d{6,14}$/.test(n)||/^(\d)\1+$/.test(n))return '';
  if(raw.trim().startsWith('+'))return n[0]==='7'&&n.length!==11?'':'+'+n;
  if(/^8\d{10}$/.test(n))return '+7'+n.slice(1);
  return /^7\d{10}$/.test(n)?'+'+n:n;
}
const campaign={};
for(const [k,v] of new URLSearchParams(location.search))
  if(/^utm_(source|medium|campaign|content|term)$/.test(k)&&/^[\p{L}\d._~-]{1,72}$/u.test(v)&&!/\d{7}/.test(v))campaign[k]=v;
function mount(form,kind,options={}) {
  if (form._lead) return form._lead;
  const field=k=>form.elements.namedItem(k);
  const channel=field('channel'), tel=field('phone'), name=field('name'), consent=field('consent');
  const status=form.querySelector('[data-status]'), note=form.querySelector('[data-note]');
  const send=form.querySelector('[type=submit]'), consentBox=consent.closest('.consent');
  const files=()=>[...(options.files?.()||[])], extra=()=>options.extra?.()||{};
  const docs=node('span','','lead-docs'), aid=node('div','','lead-aid'), help=node('input'), helpMsg=node('div','','lead-detail');
  const helpConsent=node('input'),helpLabel=node('label');helpConsent.type='checkbox';helpConsent.name='helpConsent';helpLabel.append(helpConsent,'Даю согласие на обработку данных для помощи с незавершённой заявкой.');
  const label=node('label'), details=node('div','После двух отметок сразу сохраним номер и способ связи. Если вы прервётесь на 10 минут, передадим их менеджеру для одной попытки связи. ','lead-detail');
  const retryCancel=action('Повторить отмену',()=>cancelHelp(true));
  const trap=node('input');trap.name='address2';trap.tabIndex=-1;trap.autocomplete='off';trap.hidden=true;
  const errors=new Map(), required={name,channel,phone:tel,consent};
  let cfg={},id=uid(),goalKey=uid(),rev=0,api=null,finished=false,busy=false,resetting=false,activeNumber='',keepalive=0,lastBeat=0,pendingCancel=false,unconfirmed=false;
  let attached=new Set(),pending=false,chosen=false;
  const docKey=kind==='access'||kind==='video'?kind:'consent';
  const newRequest=action('Новая заявка',()=>reset(''));
  form.noValidate=true;form.classList.add('lead-form');form.append(trap);
  consentBox.append(docs);consentBox.querySelector('label').textContent='Даю согласие на обработку персональных данных '+({access:'для запроса доступа к материалам партнёра',video:'для получения видео',retail:'для расчёта стоимости',project:'для расчёта стоимости'})[kind]+'.';send.disabled=true;
  help.type='checkbox';help.name='help';label.append(help,'Свяжитесь со мной, если я не закончу заявку');
  helpMsg.setAttribute('role','status');aid.append(details,label,helpLabel);aid.hidden=retryCancel.hidden=newRequest.hidden=true;
  consentBox.after(aid,helpMsg,retryCancel);status.after(newRequest);
  for(const [key,input] of Object.entries(required)){
    const msg=node('span','','lead-error');msg.hidden=true;msg.id=form.id+'-'+key+'-error';msg.setAttribute('role','alert');
    (input===consent?consentBox:input).after(msg);input.setAttribute('aria-describedby',msg.id);errors.set(input,msg);
    input.addEventListener('input',()=>error(input,''));
  }
  function error(input,text){notice(errors.get(input),text);input.setAttribute('aria-invalid',String(!!text));}
  const proof=kind==='access'?form.querySelector('#partner-error'):null;
  let portfolio='',proofNote='';
  function readProof(){
    portfolio='';
    if(!proof)return true;
    const comment=field('comment'),input=field('files'),file=input.files[0];
    const raw=comment.value.trim();
    proofNote=raw;
    const tokens=raw.split(/\s+/);
    for(const word of tokens){
      const token=word.replace(/^[«(<]+|[»>,.;!]+$/gu,'');
      if(!/^(?:https?:\/\/|(?:[\p{L}0-9-]+\.)+[\p{L}]{2,}(?:[/?#]|$))/iu.test(token))continue;
      try{
        const u=new URL(/^https?:\/\//i.test(token)?token:'https://'+token);
        if(!u.hostname.includes('.')||u.username||u.password||u.href.length>2048||!/^https?:$/.test(u.protocol))continue;
        portfolio=u.href;
        proofNote=raw.replace(word,'').trim().replace(/[:—–-]\s*$/u,'').trim();
        break;
      }catch{}
    }
    const fail=(target,msg)=>{
      notice(proof,msg);target.setAttribute('aria-invalid','true');
      target.focus({preventScroll:true});proof.scrollIntoView({block:'center'});return false;
    };
    if(file&&(!file.size||file.size>cfg.max))return fail(input,'Выберите непустой файл до 2 МБ или укажите ссылку на портфолио.');
    if(file&&!/\.(?:pdf|jpe?g|png|webp|docx|pptx)$/i.test(file.name))return fail(input,'Этот формат не поддерживается. Замените файл или уберите его и добавьте ссылку.');
    notice(proof,'');return true;
  }
  if(proof)for(const input of [field('comment'),field('files')]){
    for(const event of ['change','input'])input.addEventListener(event,()=>{
      notice(proof,'');input.removeAttribute('aria-invalid');
    });
  }
  function validate(){
    const checks=[[name,name.value.trim(),'Укажите имя.'],[channel,['phone','telegram','max'].includes(channel.value),'Выберите способ связи.'],[tel,phone(tel.value),'Проверьте номер с кодом страны или города.'],[consent,consent.checked,'Для отправки нужно согласие.']];
    let bad=null;for(const [el,ok,msg] of checks){error(el,ok?'':msg);if(!ok) bad??=el;}
    if(bad){bad.focus();bad.scrollIntoView({block:'center'});}return !bad&&readProof();
  }
  function docLink(parent,path,text){
    const href=new URL(path,url.origin);if(href.origin!==url.origin)return;
    const a=node('a',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
  }
  function refresh(){aid.hidden=!cfg.assist||!phone(tel.value)||pending;retryCancel.hidden=!pendingCancel;}
  config.then(c=>{
    cfg=c;
    if(!cfg.active){notice(note,offline);consent.disabled=true;return;}
    docLink(docs,c.policy,'Политика');docLink(docs,c[docKey],'Текст согласия');
    if(c.assist)docLink(details,c.assist,'Текст согласия на помощь');
    notice(note,'');send.disabled=false;refresh();
    document.querySelectorAll('a[data-doc]').forEach(a=>{if(c[a.dataset.doc]){a.href=c[a.dataset.doc];a.target='_blank';a.rel='noopener noreferrer';}});
  });
  const hasDraft=()=>!finished&&!!(name.value.trim()||tel.value.trim()||field('comment')?.value.trim()||field('link')?.value.trim()||field('email')?.value.trim()||files().length||chosen&&(extra().photoId||extra().finish)||channel.value);
  const isActive=()=>form.isConnected&&!form.closest('[hidden],[inert],dialog:not([open])')&&![...document.querySelectorAll('dialog[open]')].some(d=>!d.contains(form))&&!!form.getClientRects().length;
  const tip=node('div','','lead-tip');tip.hidden=true;tip.dataset.reminderUi='';tip.setAttribute('role','status');
  const short=kind==='access'||kind==='video';
  const actions=node('div');
  actions.append(action('Продолжить',()=>{api?.dismiss();const first=[name,channel,tel].find(x=>!x.value.trim())||(!consent.checked&&!consent.disabled?consent:tel);first.scrollIntoView({block:'center'});first.focus({preventScroll:true});}),action('Закрыть',()=>api?.dismiss()));
  tip.append(node('p',short?'Вы ещё не отправили запрос. Продолжить?':'Заявка ещё не отправлена. Можно отправить без файла и комментария'),actions);
  (form.closest('dialog')?form:document.body).append(tip);
  reminder.then(m=>{
    if(!m||!form._lead)return;
    api=m.bindReminder(form,{hasDraft,isActive,show:()=>{tip.hidden=false;},hide:()=>{tip.hidden=true;}});
    if(hasDraft()&&!busy)api.activity();
  });
  const observer=new MutationObserver(()=>{tip.classList.toggle('obscured',!isActive());api?.check();});
  for(const d of document.querySelectorAll('dialog'))observer.observe(d,{attributes:true,attributeFilter:['open'],childList:true,subtree:true});
  async function post(data,file) {
    const payload={...data,id,kind,rev:cfg.revs[kind],policyRev:cfg.policyRev,seq:++rev,address2:trap.value};
    const headers={'X-Secretum':cfg.token};let body;
    if(file){body=new FormData();body.set('data',JSON.stringify(payload));body.set('file',file,file.name);}
    else {body=JSON.stringify(payload);headers['Content-Type']='application/json';}
    const res=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(file?60000:28000),headers,body});
    const result=await res.json();
    if(!res.ok||result?.ok!==true||result.error)throw Object.assign(new Error('receipt'),{status:res.status});
    return result;
  }
  function stopBeat(){clearTimeout(keepalive);keepalive=0;}
  function cancelHelp(force=false) {
    stopBeat();help.checked=false;helpConsent.checked=false;
    if(!activeNumber&&!pendingCancel&&!force){notice(helpMsg,'');return;}
    activeNumber='';const current=id;pendingCancel=false;refresh();
    notice(helpMsg,'Отменяем просьбу…');
    const req=post({op:'cancel'}),version=rev;
    req.then(r=>{if(!r.cancelled)throw Error();if(id===current&&version===rev)notice(helpMsg,'Просьба отозвана.');})
      .catch(()=>{if(id===current&&version===rev){pendingCancel=true;refresh();notice(helpMsg,'Отмена не подтверждена. Повторите отмену или отправьте заявку.');}});
  }
  function remember(){
    if(!cfg.assist||busy||!help.checked||!helpConsent.checked)return;
    const number=phone(tel.value);
    if(!number||!channel.value){
      if(activeNumber)cancelHelp();else notice(helpMsg,'Выберите способ связи, чтобы сохранить просьбу.');return;
    }
    activeNumber=number;lastBeat=Date.now();stopBeat();pendingCancel=false;unconfirmed=true;refresh();
    notice(helpMsg,'Сохраняем просьбу…');
    const req=post({op:'help',phone:number,channel:channel.value,consent:true,helpConsent:true,help:true,helpRev:cfg.helpRev}), version=rev, current=id;
    req.then(r=>{if(id!==current||version!==rev)return;if(!r.saved)throw Error();unconfirmed=false;notice(helpMsg,'Просьба сохранена. Отменить её можно, сняв отметку.');})
      .catch(()=>{if(id!==current||version!==rev)return;help.checked=false;pendingCancel=true;refresh();notice(helpMsg,'Не удалось подтвердить сохранение просьбы. Основная заявка доступна.');});
  }
  function beat(){
    // The one-shot request can already be in the manager's queue. A late full
    // submission keeps its ID. Never try to postpone or reopen a due request.
    if(!activeNumber||unconfirmed||busy||!help.checked||keepalive||Date.now()-lastBeat>=600000)return;
    const current=id;
    keepalive=setTimeout(async()=>{
      keepalive=0;if(!activeNumber||!help.checked||busy||current!==id)return;
      lastBeat=Date.now();
      try{const r=await post({op:'activity'});if(!r.saved)throw Error();}
      catch{if(current===id&&help.checked&&!busy)notice(helpMsg,'Не удалось продлить срок. Проверьте просьбу о связи.');}
    },Math.max(0,lastBeat+5000-Date.now()));
  }
  function activity(){chosen=true;api?.activity();beat();}
  function change(e){
    if(resetting||busy)return;
    refresh();
    if(activeNumber&&phone(tel.value)!==activeNumber){cancelHelp();return;}
    if(!phone(tel.value)){help.checked=helpConsent.checked=false;}
    if((e.target===helpConsent||e.target===help)&&!e.target.checked){cancelHelp();return;}
    if((e.target===helpConsent||e.target===help||e.target===channel)&&help.checked&&helpConsent.checked){remember();return;}
    beat();
  }
  form.addEventListener('input',e=>{if(![consent,channel,help,helpConsent].includes(e.target))change(e);});
  form.addEventListener('change',change);
  form.addEventListener('reset',()=>{if(!resetting){cancelHelp();options.clear?.();queueMicrotask(refresh);}});
  function reset(msg){
    resetting=true;stopBeat();activeNumber='';unconfirmed=pendingCancel=pending=finished=false;
    id=uid();goalKey=uid();chosen=false;rev=0;attached.clear();help.checked=helpConsent.checked=false;notice(helpMsg,'');newRequest.hidden=true;
    for(const input of Object.values(required)){input.disabled=false;error(input,'');}
    form.reset();options.clear?.();send.textContent=send.dataset.original;notice(status,msg);api?.accepted();resetting=false;refresh();
  }
  send.dataset.original=send.textContent.trim();
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!cfg.active||!validate())return;
    if(activeNumber&&phone(tel.value)!==activeNumber)cancelHelp();
    busy=true;send.disabled=newRequest.disabled=true;stopBeat();api?.beginSubmit();notice(status,'Сохраняем…');
    const first=!pending,selection=files(), selected=extra();
    const optional={...selected,link:field('link')?.value||'',email:field('email')?.value||''};
    const payload=pending?{op:'amend',...optional}:{op:'submit',...optional,name:name.value.trim(),phone:tel.value.trim(),channel:channel.value,comment:field('comment')?.value||'',consent:true,utm:campaign};
    const controls=[...form.elements].filter(el=>!el.disabled);controls.forEach(el=>el.disabled=true);
    let ok=false;
    try {
      if(kind==='access'&&first)await window.secretumPrepare?.(id);
      if(proof){
        payload.portfolio=portfolio;
        payload.comment=proofNote;
        payload.proofFile=selection.length>0;
        if(selection.length)notice(status,'Сохраняем запрос и файл…');
      }
      const result=await post(payload,proof?selection[0]:undefined);
      if(result.accepted!==true)throw Error('not confirmed');
      ok=true;pending=finished=true;api?.accepted();activeNumber='';pendingCancel=false;help.checked=helpConsent.checked=false;notice(helpMsg,'');refresh();
      const issues=[...(result.warnings||[])];notice(status,'Заявка принята.'+(!proof&&selection.length?' Прикрепляем файлы…':''));
      for(const file of (proof?[]:selection)) {
        if(attached.has(file))continue;
        if(!file.size||file.size>cfg.max){issues.push(file.name+' — пустой файл или превышен лимит '+Math.floor(cfg.max/1024)+' КБ.');continue;}
        try { const r=await post({op:'file'},file); if(!r.attached)throw Error();attached.add(file); }
        catch{issues.push(file.name+' — не прикреплён. Проверьте формат и размер.');}
      }
      if(first){
        const full=attached.size>0||(!!optional.link.trim()&&!issues.some(m=>m.startsWith('Ссылка')));
        const goal={retail:'quote_retail',project:full?'quote_project':'quote_short',video:'video_request',access:'partner_request'}[kind];
        window.secretumEvent?.(goal,goalKey);
      }
      if(kind==='access'&&first&&options.accepted){
        options.accepted(id);return;
      }
      if(issues.length){
        notice(status,'Заявка принята. '+issues.join(' ')+' Исправьте или уберите вложение и повторите без новой заявки.');
        newRequest.hidden=false;send.textContent='Повторить прикрепление';
      }else reset('Заявка принята.'+(selection.length?' Файлы сохранены.':''));
    } catch (err) {
      api?.submitFailed();
      if(proof&&[413,422].includes(err.status)){
        notice(status,'');
        notice(proof,selection.length?'Файл не принят. Проверьте формат и размер до 2 МБ, замените файл или укажите ссылку.':'Проверьте ссылку на портфолио или прикрепите файл.');
        proof.scrollIntoView({block:'center'});return;
      }
      notice(status,pending?'Заявка принята. Не удалось обновить вложения. Повторите прикрепление.':'Приём не подтверждён. Данные остались в форме. Повторите отправку.');
    } finally {
      controls.forEach(el=>el.disabled=false);busy=false;send.disabled=newRequest.disabled=false;
      if(pending)for(const el of [...Object.values(required),field('comment')])if(el)el.disabled=true;
      if(!ok&&activeNumber)beat();
    }
  });
  window.secretumMask?.(form);
  return form._lead={activity,check:()=>api?.check(),dispose(){observer.disconnect();stopBeat();api?.dispose();tip.remove();delete form._lead;}};
}
window.SecretumLead={mount};
})();

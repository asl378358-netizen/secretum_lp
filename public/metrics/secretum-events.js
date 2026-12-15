/* Подключить после secretum-webvisor.js. Содержимое полей не передаётся. */
(function(w){
  'use strict';
  const site={
    'secretum.top':[115106456,['quote_retail']],
    'www.secretum.top':[115106456,['quote_retail']],
    'pro.secretum.top':[115106457,['quote_project','quote_short','partner_request','egger_start','finish_added']]
  }[w.location.hostname];
  if(!site||w.secretumGoal)return;
  const [counter,specific]=site;
  const allowed=new Set(['phone_click','video_view','video_request','video_delivered',...specific]);
  const sent=new Set();
  w.secretumGoal=function(event,actionKey){
    if(!w.SecretumMetrics?.allowed()||w.SecretumMetrics.id!==counter||!allowed.has(event)||typeof w.ym!=='function'||w.secretumAnalyticsAllowed!==true)return false;
    // The local key must be opaque. Never pass its value to Metrica.
    if(typeof actionKey!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(actionKey))return false;
    const k='s:'+counter+':'+event+':'+actionKey;
    if(sent.has(k))return false;
    try{if(w.sessionStorage.getItem(k))return false}catch{}
    try{w.ym(counter,'reachGoal',event)}catch{return false}
    sent.add(k);
    try{w.sessionStorage.setItem(k,'1')}catch{}
    return true;
  };
})(window);

// Put before init() in a COPY of the page: takes orders from a local server
// (orders.py), runs them in the page's own scope, and posts back the answer.
window.__ev = (s)=> eval(s);
window.__auditMute = true;
(async function auditOrders(){
  const B = 'http://127.0.0.1:8899';
  for(;;){
    let o = null;
    try{ o = await (await fetch(B + '/next')).json(); }catch(e){ await new Promise(r=> setTimeout(r, 1000)); continue; }
    if(!o || !o.id) continue;
    (async ()=>{
      let a; try{ const v = await window.__ev('(async()=>{' + o.code + '\n})()'); a = {id: o.id, ok: true, v: v === undefined ? null : v}; }
      catch(e){ a = {id: o.id, ok: false, v: String(e && (e.stack || e.message) || e)}; }
      try{ await fetch(B + '/done', {method: 'POST', body: JSON.stringify(a)}); }catch(e){}
    })();
  }
})();

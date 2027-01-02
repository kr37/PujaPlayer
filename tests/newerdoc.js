// A shared library whose list is in a newer form than this page knows is
// not synced (2.17.019; desktop/AUDIT-data-safety.md, F2 and fix 5). The
// list has said its form from the start (SYNC_DOC_FORMAT) and no page read
// it, so when 2.17.005 changed what a recording's listed size means, older
// pages went on syncing and read it the old way. From this page on, a
// higher number than its own stops the round: nothing is merged here,
// nothing is saved there, and the status says to update PujaPlayer.
// Two devices on sync.php. A changes a title; to B the list is answered
// as form 2 (the tests' __stateFormat):
//  - B's round ends in an error that says to update; the title doesn't
//    come, and a change made on B meanwhile isn't sent;
//  - the next round says so again (the refused list isn't kept);
//  - with the list in form 1 again, B syncs: both changes are on both.
//   node newerdoc.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };
async function start(b){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.accept(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(250); }
  await closeModal(p); await sleep(800);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
  return p;
}
const names = p=> p.evaluate(()=> window.__dbg.getRoot().library.map(t=> t.id + '=' + t.name).sort().join(', '));
const rename = (p, id, name)=> p.evaluate(async (id, name)=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id); t.name = name; t.changedAt = Date.now(); await window.__dbg.saveState(); }, id, name);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer})); if(s.st !== 'syncing' && !s.tr) return; await sleep(200); } };
const sync = async p=>{ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); return p.evaluate(()=>{ const s = window.__dbg3.status(); return {state: s.state, message: s.message || '', version: s.version}; }); };
const round = async (...ps)=>{ for(let k = 0; k < 2; k++) for(const p of ps) await sync(p); };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  const A = await start(b);
  await A.evaluate(async()=>{ const R = window.__dbg.getRoot(); for(const id of ['one', 'two']) R.library.push({id, name: id, artist: 'Sangha', addedAt: Date.now(), duration: 6}); R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}]; await window.__dbg.saveState(); });
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  ok(await names(B) === 'one=one, two=two', 'to begin with: both devices have the two tracks (' + await names(B) + ')');
  await rename(A, 'one', 'One, renamed on the laptop'); const a1 = await sync(A);
  // To B the list now says it is in form 2; B changes something too.
  await B.evaluate(()=> window.__stateFormat(2));
  await rename(B, 'two', 'Two, renamed on the phone');
  const b1 = await sync(B);
  ok(b1.state === 'error' && /newer version of PujaPlayer/.test(b1.message) && /Update PujaPlayer on this device/.test(b1.message), 'a list in a newer form: the round ends in an error that says to update (' + JSON.stringify(b1) + ')');
  ok(await names(B) === 'one=one, two=Two, renamed on the phone', 'nothing of it was brought here (' + await names(B) + ')');
  const a2 = await sync(A);
  // (Not "the shared library's version is as it was": in Firefox A's own
  // jobs after the start saved once more just here, 2 to 3, every run of
  // 2 Jan 2027, and that was taken for B's. What B sent is asked of B.)
  const bSaved = await B.evaluate(()=> window.__sharedLog().filter(l=> /saved version/.test(l)).length);
  ok(bSaved === 0 && await names(A) === 'one=One, renamed on the laptop, two=two', 'and nothing of B\'s was sent: B saved ' + bSaved + ' versions, and A has ' + await names(A) + ' (the shared library at version ' + a1.version + ', then ' + a2.version + ')');
  const b2 = await sync(B);
  ok(b2.state === 'error' && /Update PujaPlayer/.test(b2.message), 'the next round says so again');
  const logged = await B.evaluate(()=> window.__sharedLog().filter(l=> /in form 2, newer than this version of PujaPlayer knows \(1\): nothing synced/.test(l)).length);
  ok(logged >= 1, 'and the sync log has why (' + logged + ')');
  // In form 1 again (as if this page had been updated).
  await B.evaluate(()=> window.__stateFormat(0));
  await round(B, A);
  const want = 'one=One, renamed on the laptop, two=Two, renamed on the phone';
  ok(await names(A) === want && await names(B) === want, 'with a list this page knows, B syncs and both changes are on both (' + await names(A) + ')');
  ok((await sync(B)).state !== 'error', 'and the error is gone');
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

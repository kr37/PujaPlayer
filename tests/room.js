// Free up space on this device (2.14.022; kr37, 17 and 26 Dec 2026): what
// Undo keeps aside goes at once, in the open library and in others.
// - Settings → Library → Free up space… lists each library with what can go;
// - a track deleted and put back by Undo isn't counted; its files stay;
// - Cancel frees nothing; a library not ticked keeps its files and its Undo;
// - freed: the files and marks are gone, the library's own tracks still have
//   theirs, the steps that needed them (and those before) are gone, a later
//   step still undoes; the same after a reload;
// - another library is freed without being opened; one with a PIN isn't;
// - the full device's dialog offers it, and only when it's full.
//   node room.js    (needs only the http server; also with STORE=opfs, STORE=desktop)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const settle = async p=>{ for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(250); } await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(200); };
async function reloading(p, fn, arg){ const nav = p.waitForNavigation({waitUntil: 'networkidle0', timeout: 20000}); p.evaluate(fn, arg).catch(()=>{}); await nav; await sleep(1200); }
const MB = 1048576;
const fill = (p, pre)=> p.evaluate(async (pre, MB)=>{
  const R = window.__dbg.getRoot(); R.tree = []; delete R.settings.starterPlaylistId; R.library = [];
  for(const n of [1, 2, 3]){
    const id = pre + n, blob = new Blob([new Uint8Array(n * MB).fill(n)], {type: 'audio/mpeg'});
    R.library.push({id, name: pre + ' ' + n, artist: 'A', album: 'B', trackNo: n, duration: 60, filename: id + '.mp3', fileSize: n * MB});
    await window.__undo.put('audio', {id, blob});
  }
  await window.__dbg.saveState();
}, pre, MB);
const has = (p, id)=> p.evaluate(async id=>{ const r = await window.__undo.get('audio', id); return r && r.blob ? r.blob.size : 0; }, id);
const trash = p=> p.evaluate(async()=> (await window.__undo.trash()).length);
const undoN = p=> p.evaluate(()=> window.__undo.stacks().undo);
const open = async p=>{
  await p.evaluate(()=>{ window.__dbg.setMode('library'); window.__dbg4.settings(); window.__dbg4.section('info'); }); await sleep(900);
  await p.evaluate(()=> document.getElementById('freeRoom').click());
  for(let i = 0; i < 40; i++){ await sleep(150); if(await p.evaluate(()=> !/Checking/.test((document.getElementById('roomMsg') || {}).textContent || 'Checking'))) break; }
  return look(p);
};
const look = p=> p.evaluate(()=> ({rows: [...document.querySelectorAll('#roomList label')].map(r=> ({name: r.querySelector('b').textContent, note: r.querySelector('.settings-note').textContent, on: r.querySelector('input').checked, off: r.querySelector('input').disabled})), go: document.getElementById('roomGo').textContent, disabled: document.getElementById('roomGo').disabled, msg: document.getElementById('roomMsg').textContent}));
const free = async p=>{ await p.evaluate(()=> document.getElementById('roomGo').click()); await sleep(1500); };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean)]});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  p.on('dialog', d=>{ console.log('DIALOG:', d.message()); d.accept().catch(()=>{}); });
  await p.evaluateOnNewDocument(()=>{ window.__playableCheckMs = 600000; window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(800); await settle(p);
  await fill(p, 'a'); await sleep(1500);
  const main = await p.evaluate(()=> window.__lib.id());

  // The second library: a2 deleted there, then left closed.
  await reloading(p, ()=> window.__lib.create('Two')); await settle(p);
  const two = await p.evaluate(()=> window.__lib.id());
  await fill(p, 'b'); await sleep(1500);
  await p.evaluate(()=> window.__undo.del(['b2'])); await sleep(1800);
  ok(await has(p, 'b2') === 2 * MB && await trash(p) === 1, 'Two: a deleted track\'s recording is kept for Undo');
  await reloading(p, id=> window.__lib.switchTo(id), main);

  // The first: a1 deleted and undone, a3's recording replaced, a2 deleted, then a1 renamed.
  await p.evaluate(()=> window.__undo.del(['a1'])); await sleep(1600);
  await p.evaluate(()=> window.__undo.undo()); await sleep(1200);
  await p.evaluate(async MB=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === 'a3'); await window.__undo.keepFile('a3', 'audio'); await window.__undo.put('audio', {id: 'a3', blob: new Blob([new Uint8Array(MB)], {type: 'audio/mpeg'})}); t.fileSize = MB; await window.__dbg.saveState(); }, MB); await sleep(1600);
  await p.evaluate(()=> window.__undo.del(['a2'])); await sleep(1600);
  await p.evaluate(async()=>{ window.__dbg.getRoot().library.find(x=> x.id === 'a1').name = 'Renamed'; await window.__dbg.saveState(); }); await sleep(1600);

  let v = await open(p);
  if(process.env.SHOT) await p.screenshot({path: process.env.SHOT});
  ok(v.rows.length === 2 && v.rows[1].name === 'Two', 'both libraries are listed, the open one first (' + v.rows.map(r=> r.name).join(', ') + ')');
  ok(/can go: 5 MB/.test(v.rows[0].note) && /here: 2 MB/.test(v.rows[0].note), 'the open one: the deleted recording and the replaced one, not the track Undo put back (' + v.rows[0].note + ')');
  ok(/can go: 2 MB/.test(v.rows[1].note) && /here: 4 MB/.test(v.rows[1].note), 'Two, not opened: its deleted recording (' + v.rows[1].note + ')');
  ok(v.go === 'Free up 7 MB' && !v.disabled && /can't be undone/.test(v.msg), 'the button says how much, and the page that it can\'t be undone (' + v.go + ')');
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click()); await sleep(400);
  ok(await has(p, 'a2') === 2 * MB && await trash(p) === 2, 'Cancel frees nothing');

  v = await open(p);
  await p.evaluate(()=> document.querySelectorAll('#roomList input')[1].click()); await sleep(100);
  ok((await look(p)).go === 'Free up 5 MB', 'with Two not ticked, only the open one\'s');
  await free(p);
  ok(await has(p, 'a2') === 0 && await trash(p) === 0, 'freed: the deleted recording and the marks are gone');
  ok(await has(p, 'a1') === MB && await has(p, 'a3') === MB, 'the library\'s own recordings are still here');
  ok(await undoN(p) === 1, 'the steps that needed the files are gone, the later one is left (' + await undoN(p) + ')');
  await reloading(p, ()=> location.reload());
  ok(await undoN(p) === 1 && await has(p, 'a1') === MB, 'the same after a reload');
  // (Settings comes back with the page, sooner or later; Undo waits while it's open.)
  for(let i = 0; i < 20; i++){ await clickText(p, 'button', '^(× |✕ )?Close$'); await sleep(300); if(i > 2 && await p.evaluate(()=> !document.getElementById('btnUndo').disabled)) break; }
  await p.evaluate(()=> window.__undo.undo()); await sleep(900);
  ok(await p.evaluate(()=> window.__dbg.getRoot().library.find(x=> x.id === 'a1').name) === 'a 1' && await p.evaluate(()=> window.__dbg.getRoot().library.length) === 2, 'and that step still undoes (' + await p.evaluate(()=> JSON.stringify([window.__dbg.getRoot().library.map(x=> x.name), window.__undo.stacks().undo, document.getElementById('btnUndo').disabled])) + ')');

  v = await open(p);
  ok(/No old files/.test(v.rows[0].note) && v.rows[0].off && /can go: 2 MB/.test(v.rows[1].note), 'again: nothing here, Two\'s still waiting');
  await free(p);
  v = await open(p);
  ok(v.rows.every(r=> /No old files/.test(r.note)) && v.disabled && /remove a library/.test(v.msg), 'Two freed without being opened; nothing left, and what else helps is said');
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click());
  await reloading(p, id=> window.__lib.switchTo(id), two);
  ok(await has(p, 'b2') === 0 && await trash(p) === 0 && await has(p, 'b1') === MB && await has(p, 'b3') === 3 * MB, 'Two, opened: its own recordings are all here, the deleted one gone');
  ok(await undoN(p) === 0 && await p.evaluate(()=> window.__dbg.getRoot().library.length) === 2, 'and no step left that would bring back a track with no recording');

  // A PIN on Two: listed, not freed from here.
  await p.evaluate(()=> window.__undo.del(['b1'])); await sleep(1600);
  await p.evaluate(async()=>{ window.__dbg.getRoot().settings.pin = '4321'; await window.__dbg.saveState(); }); await sleep(1500);
  await reloading(p, id=> window.__lib.switchTo(id), main);
  v = await open(p);
  ok(v.rows[1].off && /PIN/.test(v.rows[1].note) && v.disabled, 'a library with a PIN is listed but not freed from here (' + v.rows[1].note + ')');
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click()); await sleep(300);

  // The full device's dialog.
  const dlg = await p.evaluate(async()=>{
    const out = {};
    window.__shf.dialog(new DOMException('x', 'QuotaExceededError')); out.full = !!document.getElementById('notSavingRoom');
    document.getElementById('notSavingRoom').click(); await new Promise(r=> setTimeout(r, 600)); out.opened = !!document.getElementById('roomList');
    document.querySelectorAll('.modal [data-close]').forEach(x=> x.click());
    window.__shf.dialog(new Error('other')); out.other = !!document.getElementById('notSavingRoom');
    document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()); window.__shf.unfail();
    return out;
  });
  ok(dlg.full && dlg.opened && !dlg.other, 'the full device\'s dialog opens it; another reason for not saving doesn\'t offer it');
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

// One import at a time in the desktop app (2.14.042; report
// 2026-12-11-055454-6676a4), through the stand-in shell (fake-shell.js): a
// second import is told one is under way while the first's folder is being
// listed (a preliminary look-through), before any chooser, and Copy or Move
// isn't touched; Show it brings back the listing; at the review Copy is the
// first's own, and Cancel ends the import and clears it; a chooser closed
// with nothing chosen leaves nothing under way.
//   node oneimportdesk.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
const TONE = fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3')).toString('base64');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const waitFor = async (p, fn, arg, ms)=>{ for(let i = 0; i < (ms || 30000) / 200; i++){ if(await p.evaluate(fn, arg).catch(()=> false)) return true; await sleep(200); } return false; };
const putFile = (p, at, b64, extra)=> p.evaluate(async (at, b64, extra)=>{
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('fake-shell', {create: true});
  const parts = at.split('/'), name = parts.pop();
  for(const x of parts) d = await d.getDirectoryHandle(x, {create: true});
  const bytes = Uint8Array.from(atob(b64), c=> c.charCodeAt(0));
  const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(bytes); if(extra) await w.write(new Uint8Array(extra)); await w.close();
}, at, b64, extra || 0);
const roots = (p)=> p.evaluate(async()=>{ try{ return JSON.parse(await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('fake-shell')).getFileHandle('roots.json')).getFile()).text()); }catch(e){ return {}; } });
// What's on screen: the look-through's dialog, the status bar, any other dialog.
const now = p=> p.evaluate(()=>{ const open = document.getElementById('modalBackdrop').classList.contains('show'), body = document.getElementById('modalBody');
  const pathEl = document.getElementById('placeLookingPath');
  return {dialog: open && !!body.querySelector('#placeLookingCount'), title: open ? (body.querySelector('h3') || {}).textContent || '' : '', path: open && pathEl ? pathEl.textContent : '', wraps: open && pathEl ? pathEl.scrollWidth <= pathEl.clientWidth + 1 : null,
    count: open && body.querySelector('#placeLookingCount') ? body.querySelector('#placeLookingCount').textContent : '', stop: open && !!body.querySelector('#placeLookingStop'),
    bar: [...document.querySelectorAll('#globalOperationBar .op-text')].map(x=> x.textContent).join(' | '), barStop: !!document.querySelector('#globalOperationBar .op-part button'),
    toast: (document.querySelector('#toast.show') || {}).textContent || '', tracks: window.__dbg.getRoot().library.length, review: !!document.getElementById('folderImportGo')}; });
const startImport = async (p, pick, mode)=>{
  await p.evaluate((pick)=>{ window.__fakeShellPick = pick; window.__disk.openImportChoice(); }, pick);
  await sleep(400);
  await clickText(p, '.modal button', '^Choose a folder');
  await waitFor(p, ()=> /How should PujaPlayer take these recordings/.test(document.getElementById('modalBody').textContent));
  await clickText(p, '.modal button', '^' + mode + '$');
};
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', async d=>{ console.log('ALERT:', d.message()); await d.accept(); });
  await p.evaluateOnNewDocument((shell)=>{ window.__noAutoConverter = true; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
  const T = 'Users/Me/Music/Talks';
  for(let i = 1; i <= 6; i++) await putFile(p, T + '/Set ' + i + '/0' + i + ' Tone.mp3', TONE, i * 100);
  await p.evaluate(()=>{ window.__fakeListDelay = 400; });
  const modal = ()=> p.evaluate(()=> document.querySelector('.modal-backdrop.show .modal')?.innerText || '');
  const one = s=> s.replace(/\n+/g, ' | ').slice(0, 160);

  // The folder being listed, clicked away: a second import is told, before any chooser.
  await startImport(p, T, 'Copy into the library');
  await waitFor(p, ()=> !!document.getElementById('placeLookingCount'));
  await p.keyboard.press('Escape'); await sleep(300);
  const st = await p.evaluate(()=> window.__imp.on());
  ok(st && st.stage === 'listing', 'the desktop app\'s import is under way, its folder being listed (' + JSON.stringify(st) + ')');
  await p.evaluate(()=>{ window.__fakeShellPick = 'Users/Me/Music/Other'; window.__disk.openImportChoice(); });
  await sleep(500);
  let m = await modal();
  ok(/An import is under way/.test(m) && /preliminary look-through: listing the folder's files/i.test(m) && /Looking through “Talks”/.test(m), 'Import says one is under way, listing the folder (' + one(m) + ')');
  const place = await p.evaluate(()=> window.__imp.place());
  ok(!place, 'and Copy or Move isn\'t set yet by either (' + JSON.stringify(place) + ')');
  await clickText(p, '.modal button', '^Show it$'); await sleep(400);
  ok(await p.evaluate(()=> !!document.querySelector('.modal-backdrop.show #placeLookingCount')), 'Show it brings back the folder\'s listing');

  // Its review: Copy is set, for this import only; Cancel ends it and clears it.
  await waitFor(p, ()=> !!document.getElementById('folderImportGo'), null, 30000);
  const atReview = await p.evaluate(()=> ({on: window.__imp.on(), place: window.__imp.place()}));
  ok(atReview.on && atReview.on.stage === 'review' && atReview.place && atReview.place.mode === 'copy', 'at its review: under way, with its own Copy (' + JSON.stringify(atReview) + ')');
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click()); await sleep(500);
  const after = await p.evaluate(()=> ({on: window.__imp.on(), place: window.__imp.place(), n: window.__dbg.getRoot().library.length}));
  ok(!after.on && !after.place && after.n === 0, 'Cancel ends it: nothing imported, Copy cleared (' + JSON.stringify(after) + ')');

  // The chooser cancelled: the import ends there too.
  await p.evaluate(()=>{ window.__fakeShellPick = null; window.__disk.openImportChoice(); });
  await sleep(400);
  await clickText(p, '.modal button', '^Choose a folder');
  await sleep(800);
  const none = await p.evaluate(()=> ({on: window.__imp.on(), modal: document.querySelector('.modal-backdrop.show .modal')?.innerText || ''}));
  ok(!none.on, 'a chooser closed with nothing chosen: nothing under way (' + JSON.stringify(none).slice(0, 120) + ')');

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

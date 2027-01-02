// A folder library's search for a track's recording never offers a file
// another track's record points at (2.17.017; desktop/AUDIT-data-safety.md,
// F8 and fix 10). Two tracks of one name, artist, album and number keep
// their recordings as "X.mp3" and "X (2).mp3". Since 2.17.004 the search
// leaves out a file some record points at, but it knew the records only
// if something else had read the list already; where nothing had, a track
// with no recording was offered the other track's file as well, and both
// records could end on one file (removing either then took it from the
// other). Now the search reads the list itself.
// Through the tests' stand-in shell: two recordings named alike, one
// track's record gone (its file stays, as after a loss):
//  - with the list of records not read yet, the search offers that track
//    its own file and not the other track's; the same once it is read;
//  - the other track's record points where it did.
//   node foundonce.js
const puppeteer = require('puppeteer-core'); const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = p=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
const waitFor = async (p, fn, ms)=>{ for(let t = 0; t < ms; t += 250){ if(await p.evaluate(fn).catch(()=> false)) return true; await sleep(250); } return false; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.accept());
  await p.evaluateOnNewDocument(shell=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 32 * 1048576; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1000);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = [{id: 'pl1', kind: 'playlist', name: 'P', items: []}]; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; await window.__dbg.saveState(); });
  await p.evaluate(async()=>{
    const whole = await (await fetch('/ten.mp3')).arrayBuffer();
    const files = [['Migtsema.mp3', 1100000], ['Migtsema.mp3', 1300000]].map(([n, len])=> new File([whole.slice(0, len)], n));
    window.__impDone = false; window.__conv.importFiles(files, window.__dbg.getRoot().tree[0], null, true).then(()=> window.__impDone = true);
  });
  await waitFor(p, ()=> window.__impDone === true, 90000);
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await sleep(4500); // the library's readable names (2.5 s after a save)
  const at = await p.evaluate(async()=>{ const out = []; for(const t of window.__dbg.getRoot().library){ const raw = await window.__shr.raw(t.id); out.push({id: t.id, size: t.fileSize, path: raw && raw.blob && raw.blob.$path}); } return out; });
  ok(at.length === 2 && at.every(x=> /Migtsema( \(2\))?\.mp3$/.test(x.path || '')) && at[0].path !== at[1].path, 'two recordings of one name, each at its own path (' + at.map(x=> x.path).join(' and ') + ')');
  const [one, other] = at;
  // The first track's record goes, its file stays (as after a loss: relink.js).
  await p.evaluate(async id=>{ await window.__shr.dropKept([id]); }, one.id);
  const raw = await p.evaluate(id=> window.__shr.raw(id).catch(()=> null), one.id);
  ok(!raw, 'one track has no record now; its file is still in the folder');
  const cold = await p.evaluate((id, size)=> window.__findRecording(id, size, '.mp3', true), one.id, one.size);
  ok(cold.length === 1 && cold[0] === one.path, 'with the list of records not read yet: the search offers it its own file, and not the other track\'s (' + JSON.stringify(cold) + ')');
  const warm = await p.evaluate((id, size)=> window.__findRecording(id, size, '.mp3', false), one.id, one.size);
  ok(JSON.stringify(warm) === JSON.stringify(cold), 'and the same once the list is read (' + JSON.stringify(warm) + ')');
  const stillOwn = await p.evaluate(async id=>{ const r = await window.__shr.raw(id); return r && r.blob && r.blob.$path; }, other.id);
  ok(stillOwn === other.path, 'the other track\'s record points where it did (' + stillOwn + ')');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

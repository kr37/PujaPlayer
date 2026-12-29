// One import at a time (2.14.042; report 2026-12-11-055454-6676a4, kr37,
// 28 Dec 2026). Two imports at once shared the looking-through's dialog,
// the videos to offer and, in the desktop app, Copy or Move. While one is
// under way, Import (before any picker), a drop on the Library and
// bulkImportFolder itself (Open with, a paste) say "An import is under way",
// where it has reached, and Show it, which brings back its dialog. It ends
// at a Stop, a Cancel at the review, or the end of bringing it in, and what
// it left set goes with it. An import that ended without saying so (its
// review replaced) is cleared at the next try, and a late callback of it
// can't end a newer one. Fixture tests/www/stopimp (make-fixtures.sh).
//   node oneimport.js
const puppeteer = require('puppeteer-core'); const path = require('path'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails=0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const DIR = path.join(__dirname, 'www', 'stopimp', 'Set');
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await b.newPage(); p.on('pageerror', e=>console.log('PAGE ERROR:', e.message));
  await p.goto('http://localhost:8861/37-player.html',{waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300);
  await p.evaluate(()=>{ window.__dbg.setMode('library'); });
  await sleep(300);
  const pick = async (slow)=>{
    await p.evaluate((ms)=>{ window.__p37SlowAnalyze = ms; }, slow);
    const cdp = await p.target().createCDPSession();
    const {root} = await cdp.send('DOM.getDocument');
    const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector: '#bulkFolderInput'});
    await cdp.send('DOM.setFileInputFiles', {nodeId, files: [DIR]});
    for(let i=0; i<80; i++){ await sleep(100); if(await p.$('#analyzingFolderFile') || /Review before importing/i.test(await modal())) return true; }
    return false;
  };
  const modal = ()=> p.evaluate(()=> document.querySelector('.modal-backdrop.show .modal')?.innerText || '');
  const on = ()=> p.evaluate(()=> window.__imp.on());
  const askImport = async ()=>{ await p.evaluate(()=> window.openImportExportForTest()); await sleep(300); await p.evaluate(()=> document.getElementById('ieImport').click()); await sleep(500); return modal(); };
  const waitReview = async ()=>{ for(let i=0; i<120; i++){ await sleep(150); const m = await modal(); if(/Review before importing/i.test(m)) return m; } return ''; };
  const one = s=> s.replace(/\n+/g, ' | ').slice(0, 150);

  // 1. Looking through, clicked away: Import says so before any picker, with where it is, and Show it brings it back.
  ok(await pick(150), 'an import starts, looking through 25 files');
  await sleep(500);
  await p.keyboard.press('Escape'); await sleep(300);
  ok(((await on()) || {}).stage === 'looking', 'it is the one under way, looking through (' + JSON.stringify(await on()) + ')');
  let m = await askImport();
  ok(/An import is under way/.test(m) && /preliminary look-through/i.test(m) && /Checking what to import: \d+ of 25/.test(m) && /When it's done, you can start the next one/.test(m), 'Import says one is under way, a preliminary look-through, where it has reached (' + one(m) + ')');
  ok(!/A \.zip|Choose/i.test(m), 'and no picker or choice of what to import is offered');
  await clickText(p, '.modal button', '^Show it$'); await sleep(400);
  m = await modal();
  ok(!!(await p.$('.modal-backdrop.show #analyzingFolderFile')) && /Checked \d+ of 25/.test(m), 'Show it brings back the looking-through, still counting (' + one(m) + ')');

  // 2. A drop on the Library, and bulkImportFolder itself (Open with, a paste): the same.
  await p.keyboard.press('Escape'); await sleep(300);
  const libBefore = await p.evaluate(()=> window.__dbg.getRoot().library.length);
  await p.evaluate(()=>{
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(100)], 'Dropped.mp3', {type: 'audio/mpeg'}));
    document.getElementById('libraryScreen').dispatchEvent(new DragEvent('drop', {dataTransfer: dt, bubbles: true, cancelable: true}));
  });
  await sleep(500);
  m = await modal();
  ok(/An import is under way/.test(m), 'a drop on the Library is told the same (' + one(m) + ')');
  await clickText(p, '.modal button', '^OK$'); await sleep(300);
  await p.evaluate(()=> window.__dbg.bulkImportFolder([new File([new Uint8Array(100)], 'Opened.mp3', {type: 'audio/mpeg'})]));
  await sleep(400);
  m = await modal();
  ok(/An import is under way/.test(m), 'and so is an import from Open with or a paste (' + one(m) + ')');
  await clickText(p, '.modal button', '^OK$'); await sleep(300);
  const first = await on();
  ok(first && /^(looking|review)$/.test(first.stage), 'the first import is still the one under way (' + JSON.stringify(first) + ')');

  // 3. At its review: Cancel ends it, and what it left set goes with it.
  m = await waitReview();
  ok(/Review before importing/i.test(m), 'its review comes');
  ok(((await on()) || {}).stage === 'review', 'under way, at its review');
  await p.evaluate(()=>{ window.__imp.setPlace({root: 'in-test', label: '/a folder', mode: 'move'}); window.__imp.setVideos(2); }); // as the desktop app's import would have
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click()); await sleep(400);
  const after = await p.evaluate(()=> ({on: window.__imp.on(), place: window.__imp.place(), videos: window.__imp.videos(), n: window.__dbg.getRoot().library.length}));
  ok(!after.on && !after.place && !after.videos && after.n === libBefore, 'Cancel at the review ends it: nothing imported, Copy or Move and the videos cleared (' + JSON.stringify(after) + ')');
  m = await askImport();
  ok(!/An import is under way/.test(m) && /Choose|folder|files/i.test(m), 'Import offers its choices again (' + one(m) + ')');
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await p.keyboard.press('Escape'); await sleep(300);

  // 4. A Stop ends it too.
  ok(await pick(150), 'another import starts');
  await sleep(400);
  await p.evaluate(()=> document.getElementById('analyzingFolderStop').click());
  await sleep(2500);
  ok(!(await on()), 'Stop in the looking-through ends it (' + JSON.stringify(await on()) + ')');

  // 5. A review replaced by another dialog, never closed: the next try clears it (and logs it);
  //    the old review's callback, run later, doesn't end the newer import.
  ok(await pick(0), 'another import starts');
  m = await waitReview();
  ok(/Review before importing/i.test(m), 'its review comes');
  const oldId = ((await on()) || {}).id;
  await p.evaluate(()=> window.openImportExportForTest()); await sleep(300); // replaces the review (openModal), its close callback left waiting
  const cleared = await p.evaluate(()=> ({busy: window.__imp.busy(), on: window.__imp.on(), log: window.__bglog().filter(l=> /ended without saying so/.test(l)).length}));
  ok(!cleared.busy && !cleared.on && cleared.log >= 1, 'an import whose review was replaced is cleared at the next try, and the log says so (' + JSON.stringify(cleared) + ')');
  // A new import by a drop (no dialog closed on the way, so the old review's callback is still waiting).
  await p.evaluate(async ()=>{
    window.__p37SlowAnalyze = 150;
    const names = ['a1.mp3', 'a2.mp3', 'a3.mp3'], dt = new DataTransfer();
    for(const n of names){ const r = await fetch('/stopimp/Set/A/' + n); dt.items.add(new File([await r.blob()], 'Again ' + n, {type: 'audio/mpeg'})); }
    document.getElementById('libraryScreen').dispatchEvent(new DragEvent('drop', {dataTransfer: dt, bubbles: true, cancelable: true}));
  });
  let started = false;
  for(let i=0; i<40; i++){ await sleep(100); if(await p.$('.modal-backdrop.show #analyzingFolderFile')){ started = true; break; } }
  ok(started, 'and a new import can start (a drop, replacing Import / Export)');
  const newId = ((await on()) || {}).id;
  await p.keyboard.press('Escape'); await sleep(400); // closes its dialog: the old review's callback runs now
  const still = await on();
  ok(newId && newId !== oldId && still && still.id === newId && /^(looking|review)$/.test(still.stage), 'the old review\'s callback doesn\'t end the newer import (' + JSON.stringify({oldId, newId, still}) + ')');

  // 6. Brought in: under way while it's brought in, ended once it's done.
  await p.evaluate(()=>{ window.__p37SlowAnalyze = 0; });
  m = await waitReview();
  ok(/Review before importing/i.test(m), 'its review comes');
  await p.evaluate(()=> document.getElementById('folderImportGo').click());
  await sleep(50);
  ok(((await on()) || {}).stage === 'bringing', 'Import: under way while it is brought in');
  let done = false;
  for(let i=0; i<200; i++){ await sleep(150); if(!(await on())){ done = true; break; } }
  const n2 = await p.evaluate(()=> window.__dbg.getRoot().library.length);
  ok(done && n2 === libBefore + 3, 'brought in: 3 tracks, and nothing under way after (' + JSON.stringify({done, n: n2}) + ')');

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

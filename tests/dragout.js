// Tracks dragged out of Library → Browse as files, in the computers' apps
// (2.16.000, the shell's fs_drag_out; kr37, 30 Dec 2026). Through the
// stand-in shell, which keeps what was asked: the drag itself is the
// system's, and can only be tried in a built app.
//   node dragout.js
const puppeteer = require('puppeteer-core'); const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el) el.click(); }, sel, src);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-dragout-')); process.on('exit', ()=> fs.rmSync(tmp, {recursive: true, force: true}));
const at = path.join(tmp, 'a.mp3'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=400:d=4', '-b:a', '64k', at]); const MP3 = fs.readFileSync(at).toString('base64');

async function open(b, shellDrags){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
  await p.evaluateOnNewDocument((shell, on)=>{ window.__noAutoConverter = true; window.__fakeShellDragOut = on; (0, eval)(shell); }, SHELL, shellDrags);
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  for(const x of ['^Use this place$', '^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(async data=>{
    document.querySelectorAll('.modal [data-close]').forEach(x=> x.click());
    const R = window.__dbg.getRoot(); R.tree = []; R.library = []; delete R.settings.starterPlaylistId;
    const bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
    for(const [i, n] of ['One', 'Ōṃ #2 50%', 'Three', 'Away', 'Gone'].entries()){
      if(n !== 'Away') await window.__disk.idbPut('audio', {id: 't' + i, blob: new File([bytes], n + '.mp3', {type: 'audio/mpeg'})}); // (Away: not received yet)
      R.library.push({id: 't' + i, name: n, artist: 'Sangha', album: 'Album', trackNo: i + 1, filename: n + '.mp3', duration: 4, addedAt: Date.now(), loudness: {i: -20}});
    }
    await window.__dbg.saveState(); window.__dbg.setMode('library');
  }, MP3);
  return p;
}
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  let p = await open(b, true);
  // A dragstart as the browser sends it; true if the page stopped it.
  const drag = id=> p.evaluate(async id=>{ const e = new DragEvent('dragstart', {bubbles: true, cancelable: true, dataTransfer: new DataTransfer()}); document.querySelector('#libColTracks .lib-row[data-id="' + id + '"]').dispatchEvent(e); await new Promise(r=> setTimeout(r, 300)); return e.defaultPrevented; }, id);
  const asked = ()=> p.evaluate(()=> (window.__fakeDragged || []).splice(0));
  const end = async taken=>{ await p.evaluate(t=> window.__fakeDragEnd(t), taken); await sleep(100); };
  const click = async (id, mod)=>{ if(mod) await p.keyboard.down(mod); const r = await (await p.$('#libColTracks .lib-row[data-id="' + id + '"] .ln')).boundingBox(); await p.mouse.click(r.x + 10, r.y + 5); if(mod) await p.keyboard.up(mod); await sleep(500); };
  const toast = ()=> p.evaluate(()=>{ const t = document.getElementById('toast'); const s = t && t.classList.contains('show') ? t.textContent : ''; if(t) t.classList.remove('show'); return s; });
  const tracks = ()=> p.evaluate(()=> window.__dbg.getRoot().library.length);
  // A file dragged over the window and let go there.
  const dropOn = ()=> p.evaluate(async data=>{
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], 'New.mp3', {type: 'audio/mpeg'}));
    const el = document.getElementById('libColTracks'); let lit = false;
    for(const type of ['dragenter', 'dragover', 'drop']){ el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: dt})); lit = lit || document.getElementById('libraryScreen').classList.contains('file-drop-hover'); }
    await new Promise(r=> setTimeout(r, 1500)); return {lit, dialog: [...document.querySelectorAll('.modal')].some(m=> m.offsetParent !== null)};
  }, MP3);

  const lies = ()=> p.evaluate(async()=>{ const o = {}; for(const id of ['t0', 't1', 't2']){ const x = (await window.__disk.libStore().get('audio', id, {whereItLies: true})).blob; const w = x.p37root ? {root: x.p37root, path: x.p37path} : x.p37at; o[id] = w.root + '/' + w.path; } return o; });
  let where = await lies(); await sleep(400);
  await drag('t0'); let a = await asked(); ok(/own files\/audio\/t0\./.test(where.t0) && a.length === 1 && a[0].join() === where.t0, 'one just imported, not under its readable name yet: its file (' + where.t0 + ')'); await end(false);
  for(let i = 0; i < 60 && !/\/music\//.test(where.t2); i++){ await sleep(500); where = await lies(); }
  await sleep(700);
  ok(/\/music\/Sangha\/Album\/02 Ōṃ #2 50%\.mp3$/.test(where.t1), 'the recordings lie under readable names (' + where.t1 + ')');

  ok(await drag('t1') === true, 'the page\'s own drag is stopped, and the shell asked for one');
  a = await asked(); ok(a.length === 1 && a[0].join() === where.t1, 'one track not selected: that one, where its file lies');
  await drag('t0'); ok(!(await asked()).length, 'a second one isn\'t begun while the first goes on');
  let d = await dropOn(); ok(!d.lit && !d.dialog && await tracks() === 5, 'let go over PujaPlayer itself: nothing is brought in, nor lit up');
  await end(false); await sleep(600); ok(!(await toast()), 'dropped nowhere: nothing said');

  await click('t2'); await click('t0', 'Control'); await drag('t2');
  a = await asked(); ok(a.length === 1 && a[0].join('|') === [where.t0, where.t2].join('|'), 'one of the selected dragged: all of them, in the list\'s order');
  await end(true); await sleep(600);
  await drag('t1'); a = await asked(); ok(a.length === 1 && a[0].join() === where.t1, 'one outside the selection: only that one'); await end(true); await sleep(600);

  // The list of files read afresh: the same answer without it.
  await p.evaluate(()=>{ window.__disk.libStore().recordings = null; });
  await drag('t0'); a = await asked(); ok(a.length === 1 && a[0].join('|') === [where.t0, where.t2].join('|'), 'the same with each record read'); await end(true); await sleep(600);

  // One without a recording here, one whose file has gone.
  await drag('t3'); ok(!(await asked()).length && /isn't on this device/.test(await toast()), 'a recording that isn\'t on this device: said, and no drag');
  const gone = await p.evaluate(async()=>{ const x = (await window.__disk.libStore().get('audio', 't4', {whereItLies: true})).blob; const w = x.p37root ? {root: x.p37root, path: x.p37path} : x.p37at; await window.__TAURI_INTERNALS__.invoke('fs_remove', w); return w.path; });
  await click('t0'); await click('t4', 'Shift'); await drag('t0');
  a = await asked(); ok(a.length === 1 && a[0].length === 3 && !a[0].join().includes(gone), 'five selected: the three that are here go');
  await end(true); let s = await toast(); ok(/Left out.*: 2\.$/.test(s), 'and the two left out are counted (' + s + ')'); await sleep(600);

  // The button let go before the shell could begin: nothing said, and the next one works.
  await p.evaluate(()=>{ window.__fakeDragLetGo = true; }); await drag('t0'); ok(!(await toast()), 'let go too soon: nothing said');
  await p.evaluate(()=>{ window.__fakeDragLetGo = false; }); await drag('t1'); ok(((await asked())[0] || []).length === 3, 'and the next drag begins');
  // An answer that never comes: the mouse moving with no button down ends it.
  await sleep(1000); await p.mouse.move(600, 500); await p.mouse.move(610, 510); await sleep(200);
  d = await dropOn(); ok(d.dialog || await tracks() > 5, 'with the drag over, a file dropped on Library is taken as ever');

  // An app whose shell can't: as before.
  p = await open(b, false); ok(await drag('t0') === false && !(await asked()).length, 'an older app: the drag is the page\'s own, as before');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error(e); process.exit(1); });

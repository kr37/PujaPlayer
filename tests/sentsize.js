// The copy sent under a new revision's name is the size the document lists
// (2.17.014; desktop/AUDIT-data-safety.md, F2 and fix 4). Since 2.17.005 a
// details write is no new revision: the file on this device changes and
// its size is this device's own (sizeHere). When that happened on the
// device that made a revision before it had sent it, the copy that went
// up was another size than the document said, and a device still on an
// older page takes such a copy for damaged. Now the device that made the
// revision, finding its file not yet in the shared library and not as
// listed, makes its copy the revision first (the same mark, its size and
// details as they are), and sends it once the document says so.
//  - A makes a recording and its details are written into it before a
//    round has run: what B receives is the size the document lists, on A
//    and on B, and neither has a size of its own to say;
//  - a details write after the recording has gone up stays A's own: the
//    document and B keep the size as sent, and nothing is sent again.
//   node sentsize.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-sentsize-')), T = f=> path.join(tmp, f);
const ff = (f, ...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=6', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', ...a]);
ff(300, '-metadata', 'title=One', T('one.mp3')); ff(330, '-metadata', 'title=Two', T('two.mp3'));
const b64 = f=> fs.readFileSync(T(f)).toString('base64'), sizeOf = f=> fs.statSync(T(f)).size;
async function start(b){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.accept(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(250); }
  await closeModal(p); await sleep(800);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); });
  return p;
}
// A recording put into the library as an import does; with `title`, its
// details are changed and written into its file before anything else runs.
const make = (p, id, file, title)=> p.evaluate(async (id, file, data, title)=>{
  const D = window.__disk, R = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
  R.library.push({id, name: id, artist: 'Sangha', album: 'Evening', trackNo: 2, filename: file, fileSize: bytes.length, duration: 6, addedAt: Date.now(), channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)});
  await D.idbPut('audio', {id, blob: new File([bytes], file, {type: 'audio/mpeg'})});
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  let wrote = null;
  if(title){ R.library.find(t=> t.id === id).name = title; wrote = await window.__retag(id); }
  await window.__dbg.saveState();
  return wrote;
}, id, file, b64(file), title || '');
const retitle = (p, id, title)=> p.evaluate(async (id, title)=>{ window.__dbg.getRoot().library.find(t=> t.id === id).name = title; await window.__dbg.saveState(); return window.__retag(id); }, id, title);
const track = (p, id)=> p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id), r = await window.__disk.idbGet('audio', id); return t && {rev: t.audioRev, from: t.audioFrom, name: t.name, fileSize: t.fileSize, sizeHere: t.sizeHere === undefined ? null : t.sizeHere, stored: r && r.blob ? r.blob.size : null}; }, id);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
const round = async (...ps)=>{ for(let k = 0; k < 3; k++) for(const p of ps){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const sent = p=> p.evaluate(()=> window.__bglog().filter(l=> /\bsending “/.test(l) && !/artwork/.test(l)).map(l=> l.replace(/^.*?sending /, '')));
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  const ONE = sizeOf('one.mp3'), TWO = sizeOf('two.mp3');
  const A = await start(b); await make(A, 'two', 'two.mp3');
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  const b2 = await track(B, 'two');
  ok(b2 && b2.stored === TWO && b2.fileSize === TWO && b2.sizeHere === null, 'to begin with: the second device has a recording as it was made (' + JSON.stringify(b2) + ')');

  // A recording made on A, and its details written into its file at once, before a round.
  const wrote = await make(A, 'one', 'one.mp3', 'One, with a much longer title that this device wrote into its file before it was sent');
  const a0 = await track(A, 'one');
  ok(wrote === true && a0.stored !== ONE && a0.from === 'Laptop' && !!a0.rev, 'A made a recording, and its details were written into its file before it was sent: ' + ONE + ' bytes as made, ' + a0.stored + ' now (' + JSON.stringify(a0) + ')');
  await round(A, B); await round(A, B);
  const a1 = await track(A, 'one'), b1 = await track(B, 'one');
  ok(a1.rev === a0.rev, 'the same revision: nothing new was made of it (' + a1.rev + ')');
  ok(a1.fileSize === a1.stored && a1.sizeHere === null, 'on A the listed size is the file\'s, with no size of its own beside it (' + JSON.stringify(a1) + ')');
  ok(b1 && b1.stored === a1.stored, 'B received A\'s file (' + (b1 && b1.stored) + ' bytes)');
  ok(b1 && b1.fileSize === b1.stored && b1.sizeHere === null, 'and the size the document lists is the size of the copy that was sent (' + JSON.stringify(b1) + ')');
  const s1 = await sent(A);
  ok(s1.filter(l=> /One, with/.test(l)).length === 1, 'sent once: ' + JSON.stringify(s1));
  const said = await A.evaluate(()=> window.__bglog().filter(l=> /listed as it is now on this device/.test(l)).length);
  ok(said === 1, 'and the log says the copy here became the one listed');

  // After it has gone up, a details write stays this device's own.
  const wrote2 = await retitle(A, 'one', 'One');
  await round(A, B);
  const a2 = await track(A, 'one'), b3 = await track(B, 'one');
  ok(wrote2 === true && a2.stored !== a1.stored && a2.fileSize === a1.fileSize && a2.sizeHere === a2.stored && a2.rev === a1.rev, 'a details write after it was sent is A\'s own: the listed size stays (' + JSON.stringify(a2) + ')');
  ok(b3.name === 'One' && b3.stored === b1.stored && b3.fileSize === b1.fileSize && b3.rev === b1.rev, 'B has the new title and the recording as sent (' + JSON.stringify(b3) + ')');
  ok((await sent(A)).length === s1.length, 'and nothing was sent again');
  await b.close();
  try{ fs.rmSync(tmp, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

// An import that fills a track whose recording isn't here knows the
// recording as joining does (2.17.018; desktop/AUDIT-data-safety.md, F11
// and fix 16): in a shared library that holds the track's revision, by
// comparing the file with the copy there. Until now a file of exactly the
// listed size was taken as the revision with no look, and the same sound
// with other details in the file (what a file taken from another device's
// folder is since 2.17.005) went up whole as a new revision.
// Two devices on sync.php. B has lost two recordings; a folder is imported
// there with a file for each, named and of the album as the tracks are:
//  - "one.mp3": the same sound, other details in the file, another size.
//    Taken as the track's recording: no new revision, nothing sent, the
//    file's size B's own, and the log says it was known by its sound;
//  - "two.mp3": another sound, of exactly the listed size. Not taken for
//    the revision: it replaces the recording as the review says (Replace),
//    a new revision, and A receives it.
//   node importfill.js CODE      (servers from serve.sh; needs ffmpeg)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-importfill-')), T = f=> path.join(tmp, f);
fs.mkdirSync(T('folder'));
const ff = (f, title, out, ...more)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=6', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', '-metadata', 'title=' + title, '-metadata', 'album=Evening', ...more, out]);
ff(300, 'One', T('one.mp3')); ff(330, 'Two', T('two.mp3'));
// The same sound as one.mp3 with other details in the file; another sound of two.mp3's size.
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', T('one.mp3'), '-c', 'copy', '-write_xing', '0', '-metadata', 'title=One', '-metadata', 'album=Evening', '-metadata', 'artist=Somebody else entirely, written by another program', T('folder/one.mp3')]);
ff(500, 'Two', T('folder/two.mp3'));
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
const make = (p, id, file, name)=> p.evaluate(async (id, file, data, name)=>{
  const D = window.__disk, R = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
  R.library.push({id, name, artist: 'Sangha', album: 'Evening', filename: file, fileSize: bytes.length, duration: 6, addedAt: Date.now(), channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)});
  await D.idbPut('audio', {id, blob: new File([bytes], file, {type: 'audio/mpeg'})});
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  await window.__dbg.saveState();
}, id, file, b64(file), name);
const track = (p, id)=> p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id), r = await window.__disk.idbGet('audio', id); return t && {rev: t.audioRev, name: t.name, artist: t.artist, fileSize: t.fileSize, sizeHere: t.sizeHere === undefined ? null : t.sizeHere, stored: r && r.blob ? r.blob.size : null}; }, id);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
const round = async (...ps)=>{ for(let k = 0; k < 3; k++) for(const p of ps){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const sent = p=> p.evaluate(()=> window.__bglog().filter(l=> /\bsending “/.test(l) && !/artwork/.test(l)).map(l=> l.replace(/^.*?sending /, '')));
const pick = async (p, dir)=>{
  const cdp = await p.target().createCDPSession();
  const {root} = await cdp.send('DOM.getDocument');
  const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector: '#bulkFolderInput'});
  await cdp.send('DOM.setFileInputFiles', {nodeId, files: [dir]});
  for(let i = 0; i < 120; i++){ await sleep(250); if(await p.$('#folderImportGo')) return true; }
  return false;
};
const go = async p=>{
  await p.click('#folderImportGo');
  for(let i = 0; i < 240; i++){ await sleep(250); const done = await p.evaluate(()=> [...document.querySelectorAll('.modal h3')].some(h=> /import/i.test(h.textContent) && !document.getElementById('bulkImportStatus'))); if(done) break; }
  await sleep(800); await closeModal(p);
};
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 120000});
  ok(sizeOf('folder/one.mp3') !== sizeOf('one.mp3') && sizeOf('folder/two.mp3') === sizeOf('two.mp3'), 'the files: one\'s sound with other details (' + sizeOf('folder/one.mp3') + ' bytes for ' + sizeOf('one.mp3') + '), and another sound of two\'s size (' + sizeOf('two.mp3') + ')');
  const A = await start(b); await make(A, 'one', 'one.mp3', 'One'); await make(A, 'two', 'two.mp3', 'Two');
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  const o0 = await track(B, 'one'), t0 = await track(B, 'two');
  ok(o0 && t0 && o0.stored === sizeOf('one.mp3') && t0.stored === sizeOf('two.mp3'), 'to begin with: B has both recordings (' + JSON.stringify([o0, t0]) + ')');
  // B loses both recordings; the tracks stay.
  await B.evaluate(async()=>{ await window.__idbDel('audio', 'one'); await window.__idbDel('audio', 'two'); });
  ok(await pick(B, T('folder')), 'a folder with a file for each, imported on B: the review appears');
  const rows = await B.evaluate(()=> [...document.querySelectorAll('#folderImportCollisionsList > div')].map(r=> ({file: r.querySelector('.collision-name').textContent, said: (r.querySelector('.cmp-noaudio') || {}).textContent || '', on: [...r.querySelectorAll('.replace-choice-btn.active')].map(x=> x.dataset.choice).join()})));
  ok(rows.length === 2 && rows.every(r=> r.on === 'overwrite' && /isn't on this device/.test(r.said)), 'both are said to have no recording here, and start at Replace (' + JSON.stringify(rows) + ')');
  const before = (await sent(B)).length;
  await go(B);
  const o1 = await track(B, 'one'), t1 = await track(B, 'two');
  ok(o1.rev === o0.rev && o1.stored === sizeOf('folder/one.mp3'), 'the same sound with other details: taken as the track\'s recording, no new revision (' + JSON.stringify(o1) + ')');
  ok(o1.fileSize === o0.fileSize && o1.sizeHere === o1.stored && o1.artist === 'Sangha', 'the listed size and the library\'s details stay; the file\'s size is B\'s own');
  const said = await B.evaluate(()=> window.__bglog().filter(l=> /“One”: its recording was missing here and came from an import .*the same recording as the shared library's by its sound/.test(l)).length);
  ok(said === 1, 'and the log says it was known by its sound');
  ok(t1.rev !== t0.rev && t1.stored === sizeOf('folder/two.mp3'), 'another sound of exactly the listed size: not taken for the revision; it replaces the recording, a new revision (' + t0.rev + ' then ' + t1.rev + ')');
  await round(B, A); await round(B, A);
  const oA = await track(A, 'one'), tA = await track(A, 'two'), s = (await sent(B)).slice(before);
  ok(oA.rev === o0.rev && oA.stored === sizeOf('one.mp3') && !s.some(l=> /One/.test(l)), 'A keeps "One" as it was, and B sent no recording of it (' + JSON.stringify(s) + ')');
  ok(tA.rev === t1.rev && s.filter(l=> /Two/.test(l)).length === 1, 'and A has B\'s new "Two", sent once (' + JSON.stringify(tA) + ')');
  const same = await A.evaluate(async data=>{ const r = await window.__disk.idbGet('audio', 'two'), a = new Uint8Array(await r.blob.arrayBuffer()), want = Uint8Array.from(atob(data), c=> c.charCodeAt(0)); return a.length === want.length && a.every((x, i)=> x === want[i]); }, b64('folder/two.mp3'));
  ok(same, 'the file A holds is the one imported on B');
  await b.close();
  try{ fs.rmSync(tmp, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

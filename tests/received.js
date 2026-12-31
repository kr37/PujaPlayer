// A file that syncing received is stored with a mark that says so, and the
// mark is up for that one call only (2.17.015; desktop/AUDIT-data-safety.md,
// F3 and fix 8). A file the person puts into the library is a new revision
// (audioRev, artRev), which is what sends it to a shared library; one that
// syncing receives is not (syncWritingFiles). Receiving held that mark
// while the file was typed and stored, so any other file put in that time,
// for any track, got no revision either and was never sent; and of two
// receives that overlapped, the second's file was stored as this device's
// own and sent round again.
//  - The page raises the mark in one place (idbPutReceived);
//  - while a 40 MB recording arrives for one track, a picture and a
//    recording put on another are new revisions; two arrivals that overlap
//    are both arrivals;
//  - two devices on sync.php: while B receives a recording from A (the
//    typing of it made slow), a picture chosen on B for another track is a
//    new revision, and A gets it.
// It began as tests/safety/arrivewindow.js, which showed the fault.
//   node received.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-received-')), T = f=> path.join(tmp, f);
const ff = (f, d, out)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=' + d, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', out]);
ff(300, 6, T('one.mp3')); ff(330, 6, T('two.mp3')); ff(360, 9, T('three.mp3'));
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
const make = (p, id, file)=> p.evaluate(async (id, file, data)=>{
  const D = window.__disk, R = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
  R.library.push({id, name: id, artist: 'Sangha', album: 'Evening', filename: file, fileSize: bytes.length, duration: 6, addedAt: Date.now(), channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)});
  await D.idbPut('audio', {id, blob: new File([bytes], file, {type: 'audio/mpeg'})});
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  await window.__dbg.saveState();
}, id, file, b64(file));
const picture = (p, id, n)=> p.evaluate(async (id, n)=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id); await window.__disk.idbPut('artwork', {id, blob: new Blob([new Uint8Array(n).fill(n & 255)], {type: 'image/png'})}); t.hasArtwork = true; await window.__dbg.saveState(); return t.artRev; }, id, n);
const track = (p, id)=> p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id), r = await window.__disk.idbGet('audio', id), a = await window.__disk.idbGet('artwork', id); return t && {rev: t.audioRev, art: t.artRev, stored: r && r.blob ? r.blob.size : null, picture: a && a.blob ? a.blob.size : null}; }, id);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
const round = async (...ps)=>{ for(let k = 0; k < 3; k++) for(const p of ps){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const sent = p=> p.evaluate(()=> window.__bglog().filter(l=> /\bsending “/.test(l) && !/artwork/.test(l)).length);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  // The page itself.
  const src = fs.readFileSync(path.join(__dirname, '..', '37-player.html'), 'utf8');
  const raised = (src.match(/syncWritingFiles\s*=\s*true/g) || []).length;
  ok(raised === 1 && /function idbPutReceived\(store, value\)\{ syncWritingFiles = true; try\{ return idbPut\(store, value\); \} finally \{ syncWritingFiles = false; \} \}/.test(src), 'the page raises the mark in one place, around the one call (found ' + raised + ')');

  // One device: what is put here while a recording arrives.
  const S = await start(b);
  const r = await S.evaluate(async()=>{
    const D = window.__disk, R = window.__dbg.getRoot();
    const sound = n=> new File([new Uint8Array(n)], 'x.wav', {type: 'audio/wav'}), pic = n=> new Blob([new Uint8Array(n).fill(n & 255)], {type: 'image/png'});
    for(const id of ['arriving', 'arriving2', 'mine']) R.library.push({id, name: id, filename: id + '.wav', addedAt: Date.now(), audioRev: 'theirs-' + id});
    await D.idbPut('audio', {id: 'mine', blob: sound(1000)});
    await window.__dbg.saveState();
    const tr = R.library.find(t=> t.id === 'mine'), out = {};
    let a = tr.artRev, s = tr.audioRev;
    await D.idbPut('artwork', {id: 'mine', blob: pic(2000)}); out.quietArt = tr.artRev !== a;
    await D.idbPut('audio', {id: 'mine', blob: sound(1100)}); out.quietSound = tr.audioRev !== s;
    a = tr.artRev; s = tr.audioRev;
    const t0 = performance.now();
    const arriving = window.__arrive('arriving', sound(40 * 1048576)), arriving2 = window.__arrive('arriving2', sound(20 * 1048576));
    await D.idbPut('artwork', {id: 'mine', blob: pic(3000)}); out.busyArt = tr.artRev !== a;
    await D.idbPut('audio', {id: 'mine', blob: sound(1200)}); out.busySound = tr.audioRev !== s;
    await arriving2; await arriving; out.ms = Math.round(performance.now() - t0);
    out.arrived = ['arriving', 'arriving2'].map(id=> R.library.find(t=> t.id === id).audioRev).join(' ');
    return out;
  });
  ok(r.quietArt && r.quietSound, 'with nothing arriving: a picture and a recording put here are new revisions (they will be sent)');
  ok(r.busyArt, 'while another track\'s recording is being stored (' + r.ms + ' ms here): a picture put here is a new revision');
  ok(r.busySound, 'while another track\'s recording is being stored: a recording put here is a new revision');
  ok(r.arrived === 'theirs-arriving theirs-arriving2', 'two arrivals that overlap are both arrivals: neither is a new revision of this device\'s (' + r.arrived + ')');
  await S.close();

  // Two devices: a picture chosen on B while B receives a recording from A.
  const A = await start(b); await make(A, 'one', 'one.mp3'); await make(A, 'two', 'two.mp3'); await picture(A, 'two', 2000);
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  const b0 = await track(B, 'two'), b1 = await track(B, 'one');
  ok(b0 && b0.picture === 2000 && b1 && b1.stored === sizeOf('one.mp3'), 'to begin with: B has both recordings and the picture (' + JSON.stringify([b0, b1]) + ')');
  // B's typing of a received recording takes 3 s.
  await B.evaluate(()=> window.__slowTyping(3000));
  // A replaces "one" with another recording.
  await A.evaluate(async data=>{ const R = window.__dbg.getRoot(), t = R.library.find(x=> x.id === 'one'), bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0)); await window.__disk.idbPut('audio', {id: 'one', blob: new File([bytes], 'one.mp3', {type: 'audio/mpeg'})}); t.fileSize = bytes.length; t.duration = 9; await window.__dbg.saveState(); }, b64('three.mp3'));
  await round(A);
  const before = await sent(B);
  B.evaluate(()=> window.__dbg3.sync()).catch(()=>{});
  let inside = false; for(let k = 0; k < 150 && !inside; k++){ inside = await B.evaluate(()=> window.__typing > 0); if(!inside) await sleep(100); }
  ok(inside, 'B is receiving A\'s new recording (its file is being typed)');
  const art0 = b0.art, art1 = await picture(B, 'two', 3000);
  ok(art1 && art1 !== art0, 'a picture chosen on B meanwhile, for another track, is a new revision (' + art0 + ' then ' + art1 + ')');
  await sleep(3500); await idle(B);
  await B.evaluate(()=> window.__slowTyping(0));
  await round(B, A); await round(B, A);
  const b2 = await track(B, 'one'), a2 = await track(A, 'two');
  ok(b2.stored === sizeOf('three.mp3'), 'B has the recording A sent (' + b2.stored + ' bytes)');
  ok(a2.picture === 3000 && a2.art === art1, 'and A got B\'s picture (' + JSON.stringify(a2) + ')');
  ok((await sent(B)) === before, 'B sent no recording: the one it received is not its own');
  await b.close();
  try{ fs.rmSync(tmp, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

// This device's own size of a recording (2.17.003; desktop/PLAN-details-alone.md,
// step 3). In a shared library a track's recorded size travels with its
// recording and every device compares by it, so Check library's size step,
// giving a track its file's size on one device, made the others fetch the
// recording again. Now what this device's file is, where it differs, is
// this device's own (sizeHere, never sent). Two devices in a shared library:
// - a copy of another size arriving as sync stores one is noted as this
//   device's own size; the recorded size and the revision stay;
// - Check library's size step does the same where it finds the difference,
//   the other device fetches nothing, and the Library's Size is the file's;
// - it's kept through later rounds, and goes when another revision comes;
// - Undo of a replaced file puts it back with the file;
// - in a library that isn't shared the recorded size itself is set, as ever.
//   node sizehere.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const waitModal = async (p, re, n)=>{ let x = ''; for(let k = 0; k < (n || 100); k++){ x = await modal(p); if(re.test(x)) return x; await sleep(200); } return x; };
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-sizehere-')), T = f=> path.join(tmp, f);
const ff = (f, ...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=6', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', ...a]);
ff(300, '-metadata', 'title=Refuge one', T('one.mp3'));
ff(330, '-metadata', 'title=Refuge two', T('two.mp3'));
ff(360, '-metadata', 'title=Another recording', T('other.mp3'));
// The same sound as one.mp3 with other details: another size.
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', T('one.mp3'), '-c', 'copy', '-write_xing', '0', '-metadata', 'title=Refuge one, with a longer title written in on this device', '-metadata', 'comment=' + 'x'.repeat(900), T('one-here.mp3')]);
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
const put = (p, list)=> p.evaluate(async list=>{
  const D = window.__disk, R = window.__dbg.getRoot(), un = b=> Uint8Array.from(atob(b), c=> c.charCodeAt(0));
  for(const x of list){
    const bytes = un(x.data);
    await D.idbPut('audio', {id: x.id, blob: new File([bytes], x.file, {type: 'audio/mpeg'})});
    R.library.push({id: x.id, name: 'Refuge ' + x.id, artist: 'Sangha', album: 'Evening', trackNo: 2, filename: x.file, fileSize: bytes.length, duration: 6, addedAt: Date.now(), channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)});
  }
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  await window.__dbg.saveState();
}, list.map(x=> Object.assign({}, x, {data: b64(x.file)})));
const track = (p, id)=> p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id), r = await window.__disk.idbGet('audio', id); return t && {rev: t.audioRev, fileSize: t.fileSize, sizeHere: t.sizeHere === undefined ? null : t.sizeHere, own: window.__here.size(t), stored: r && r.blob ? r.blob.size : null, peaks: (t.peaks || []).length}; }, id);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
const round = async (...ps)=>{ for(let k = 0; k < 3; k++) for(const p of ps){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const received = p=> p.evaluate(()=> window.__bglog().filter(l=> /^.*\breceiv(ed|ing)\b/.test(l)).length);
const arrive = (p, id, file)=> p.evaluate(async (id, data)=>{ await window.__arrive(id, new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], id + '.mp3', {type: 'audio/mpeg'})); await window.__dbg.saveState(); }, id, b64(file));
const sizesStep = async p=>{ await p.evaluate(()=>{ window.__check.runSteps(['sizes']); }); const x = await waitModal(p, /Library checked/); await closeModal(p); return x; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  const ONE = sizeOf('one.mp3'), HERE = sizeOf('one-here.mp3');
  ok(HERE > ONE + 900, 'the test\'s two copies of one sound differ by their details: ' + ONE + ' and ' + HERE + ' bytes');

  // ---- Not shared: the recorded size itself, as ever.
  const S = await start(b); await put(S, [{id: 'one', file: 'one.mp3'}]);
  await arrive(S, 'one', 'one-here.mp3');
  let s = await track(S, 'one');
  ok(s.fileSize === HERE && s.sizeHere === null, '[not shared] a file of another size stored as sync stores one: the recorded size is its size (' + JSON.stringify(s) + ')');
  await S.evaluate(async()=>{ window.__dbg.getRoot().library[0].fileSize = 5; await window.__dbg.saveState(); });
  let x = await sizesStep(S); s = await track(S, 'one');
  ok(s.fileSize === HERE && s.sizeHere === null && s.own === HERE, '[not shared] Check library sets the recorded size itself, and keeps nothing apart (' + JSON.stringify(s) + ')');
  ok(await S.evaluate(()=> window.__here.sourced()) === false, '[not shared] the library has no source');
  await S.close();

  // ---- A shared library, two devices.
  const A = await start(b); await put(A, [{id: 'one', file: 'one.mp3'}, {id: 'two', file: 'two.mp3'}]);
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  const a0 = await track(A, 'one'), b0 = await track(B, 'one');
  ok(b0 && b0.stored === ONE && b0.fileSize === ONE && b0.sizeHere === null && b0.rev === a0.rev, 'the second device has the recording as it was sent, and nothing of its own to say (' + JSON.stringify(b0) + ')');

  // A copy of another size, stored as sync stores one.
  await arrive(B, 'one', 'one-here.mp3');
  let b1 = await track(B, 'one');
  ok(b1.stored === HERE && b1.sizeHere === HERE && b1.fileSize === ONE && b1.rev === b0.rev, 'a copy of another size arriving: its size is this device\'s own; the recorded size and the revision stay (' + JSON.stringify(b1) + ')');

  // Check library's size step, where nothing says so yet (a file written before this).
  await B.evaluate(async()=>{ delete window.__dbg.getRoot().library.find(t=> t.id === 'one').sizeHere; await window.__dbg.saveState(); });
  const recvA = await received(A);
  x = await sizesStep(B); b1 = await track(B, 'one');
  ok(b1.sizeHere === HERE && b1.fileSize === ONE && b1.own === HERE && b1.rev === b0.rev, 'Check library\'s size step: this device\'s own size, the recorded one left (' + JSON.stringify(b1) + ')');
  ok(/recorded size[^\n]*: 1\b/.test(x), '   and its summary counts the track');
  await round(B, A);
  const a1 = await track(A, 'one');
  ok(a1.fileSize === ONE && a1.sizeHere === null && a1.rev === a0.rev && a1.stored === ONE && await received(A) === recvA, 'the other device fetches nothing, and hears nothing of it (' + JSON.stringify(a1) + ')');
  b1 = await track(B, 'one');
  ok(b1.sizeHere === HERE && b1.peaks === 720, 'it is kept through later rounds, as the waveform is (' + JSON.stringify(b1) + ')');
  x = await sizesStep(B);
  ok((await track(B, 'one')).sizeHere === HERE && !/recorded size/.test(x), 'a second run of the step finds nothing to set');

  // The Library's Size is the file's.
  const shown = await B.evaluate(()=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === 'one'); return {own: window.__here.size(t), other: window.__here.size(window.__dbg.getRoot().library.find(x=> x.id === 'two'))}; });
  ok(shown.own === HERE && shown.other === sizeOf('two.mp3'), 'what the Library shows goes by the file here (' + shown.own + '), and by the recorded size where nothing differs (' + shown.other + ')');

  // Another revision from the other device: what was said of the old copy goes.
  await A.evaluate(async data=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === 'one'); const f = new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], 'other.mp3', {type: 'audio/mpeg'}); await window.__disk.idbPut('audio', {id: 'one', blob: f}); t.fileSize = f.size; await window.__dbg.saveState(); }, b64('other.mp3'));
  await round(A, B); await sleep(1500); await round(A, B);
  const a2 = await track(A, 'one'), b2 = await track(B, 'one');
  ok(a2.rev !== a0.rev && b2.rev === a2.rev && b2.stored === sizeOf('other.mp3') && b2.sizeHere === null && b2.fileSize === sizeOf('other.mp3'), 'another revision arrives: this device\'s own size of the old copy is gone (' + JSON.stringify(b2) + ')');

  // The shared document never carries it.
  const doc = await B.evaluate(()=> JSON.stringify(window.__shr.doc()));
  ok(/"fileSize"/.test(doc) && !/sizeHere|tagsHere/.test(doc), 'what this device would send as the shared document has no such field');
  await b.close(); fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('ERR', e, '\n1 FAILED'); process.exit(1); });

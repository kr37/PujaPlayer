// Details travel alone (2.17.006; desktop/PLAN-details-alone.md, step 4;
// kr37, 30 Dec 2026: "Build it as recommended"). A title, an artist, an
// album, a number or a picture changed on one device reaches the others in
// the library's document, and no recording is sent for it (2.17.005). A
// device whose library is a folder (here the tests' stand-in shell) writes
// what came into its own file, so a file taken from the folder says what
// the library says; a device with a browser's storage leaves its file.
//   - a title: no recording sent or received; the folder's file gets it,
//     its revision as it was; the browser's file doesn't; nothing goes back;
//   - a picture: the picture comes, and goes into the folder's file;
//   - not while anything plays there, where that device's switch says so
//     (2.17.007): written once it has stopped; with the switch the other
//     way, written while another track plays;
//   - closed before it could: written after the next start;
//   - two devices each change something of one track: both files get both;
//   - Undo on the folder's device: its file follows the library back;
//   - a device that joins later gets the recordings as they were made, and
//     writes what the library says into them as they arrive.
//   node detailscame.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(300); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-detailscame-')), T = f=> path.join(tmp, f);
const ff = (d, ...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=' + d, '-ac', '2', '-fflags', '+bitexact', ...a]);
const meta = n=> ['-metadata', 'title=' + n, '-metadata', 'artist=Sangha', '-metadata', 'album=Evening', '-metadata', 'track=2'];
ff(8, '-c:a', 'libmp3lame', '-b:a', '128k', ...meta('One'), T('one.mp3'));
ff(8, '-c:a', 'aac', ...meta('Two'), T('two.m4a'));
ff(8, '-c:a', 'libmp3lame', '-b:a', '128k', ...meta('Three'), T('three.mp3'));
ff(40, '-c:a', 'libmp3lame', '-b:a', '128k', ...meta('Long'), T('long.mp3'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:d=1', '-frames:v', '1', T('art.jpg')]);
const b64 = f=> fs.readFileSync(T(f)).toString('base64');
const probe = f=>{ const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags:stream_tags:stream=codec_type', '-of', 'json', f])); const tags = {}; for(const o of [j.format.tags, ...j.streams.map(s=> s.tags)]) for(const k in o || {}) if(!(k.toLowerCase() in tags)) tags[k.toLowerCase()] = o[k]; return {tags, art: j.streams.some(s=> s.codec_type === 'video')}; };
const TYPE = {mp3: 'audio/mpeg', m4a: 'audio/mp4'};

// What each page sends and fetches: whole recordings only (a read of 64 KB
// or so is a comparison, not a download).
const traffic = new Map();
async function start(b, how){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.accept());
  const seen = {up: [], down: [], art: []}; traffic.set(p, seen);
  p.on('request', r=>{
    const u = r.url(); if(!/op=file/.test(u)) return;
    const name = decodeURIComponent((/name=([^&]+)/.exec(u) || [])[1] || ''), m = /bytes=(\d+)-(\d+)/.exec(r.headers().range || '');
    if(/kind=audio/.test(u) && r.method() === 'PUT') seen.up.push(name);
    if(/kind=audio/.test(u) && r.method() === 'GET' && !(m && m[2] - m[1] < 70000)) seen.down.push(name);
    if(/kind=artwork/.test(u) && r.method() === 'GET') seen.art.push(name);
  });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__detailsCameMs = 400; });
  if(how === 'disk') await p.evaluateOnNewDocument(shell=>{ window.__fakeShellNoPlace = true; window.__diskBlobMin = 20000; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  if(how === 'disk'){ await clickText(p, '.modal button', '^Use this place$'); await sleep(1500); }
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(250); }
  await closeModal(p); await sleep(800);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); });
  return p;
}
const put = (p, list)=> p.evaluate(async list=>{
  const D = window.__disk, R = window.__dbg.getRoot(), un = b=> Uint8Array.from(atob(b), c=> c.charCodeAt(0));
  for(const x of list){
    const bytes = un(x.data), t = {id: x.id, name: x.name, artist: 'Sangha', album: 'Evening', trackNo: 2, filename: x.file, fileSize: bytes.length, duration: x.dur || 8, addedAt: Date.now(), hasArtwork: false, channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)};
    t.fileTags = {name: x.name, artist: 'Sangha', album: 'Evening', trackNo: 2, art: null};
    await D.idbPut('audio', {id: x.id, blob: new File([bytes], x.file, {type: x.type})});
    R.library.push(t);
  }
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  await window.__dbg.saveState();
}, list.map(x=> Object.assign({}, x, {data: b64(x.file), type: TYPE[x.file.split('.').pop()]})));
const get = async (p, id)=>{
  const s = await p.evaluate(async id=>{ const r = await window.__disk.idbGet('audio', id); if(!r || !r.blob) return null; const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }, id);
  return s && Buffer.from(s, 'base64');
};
let nProbe = 0;
const tagsOf = async (p, id, ext)=>{ const got = await get(p, id); if(!got) return {tags: {}, art: false, none: true}; const f = T('got-' + (nProbe++) + '.' + ext); fs.writeFileSync(f, got); return probe(f); };
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})).catch(()=> ({st: 'syncing'})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
const round = async (...pages)=>{ for(let k = 0; k < 2; k++) for(const p of pages){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const track = (p, id)=> p.evaluate(id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id); return t ? {name: t.name, artist: t.artist, album: t.album, rev: t.audioRev, hasArtwork: !!t.hasArtwork, size: t.fileSize, sizeHere: t.sizeHere || null, tagsHere: t.tagsHere || null} : null; }, id);
// An edit as the details dialog makes it: the library, then this device's own file.
const edit = (p, id, change)=> p.evaluate(async (id, change)=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id); Object.assign(t, change); await window.__dbg.saveState(); await window.__disk.rewriteFileTagsIfPossible(id); }, id, change);
const until = async (fn, ms)=>{ for(let t = 0; t < (ms || 15000); t += 300){ if(await fn()) return true; await sleep(300); } return false; };
const logHas = (p, re)=> p.evaluate(src=> window.__bglog().filter(l=> new RegExp(src).test(l)).length, re.source);
const reset = ()=> traffic.forEach(s=>{ s.up.length = 0; s.down.length = 0; s.art.length = 0; });

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  // A: a browser's storage, where the edits are made. B: a library in a folder. C: a browser's storage.
  const A = await start(b);
  await put(A, [{id: 'one', file: 'one.mp3', name: 'One'}, {id: 'two', file: 'two.m4a', name: 'Two'}, {id: 'three', file: 'three.mp3', name: 'Three'}, {id: 'long', file: 'long.mp3', name: 'Long', dur: 40}]);
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  await round(A);
  const B = await start(b, 'disk'); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Mac'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  const C = await start(b); await C.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(C); await closeModal(C);
  await round(A, B, C);
  ok((await B.evaluate(()=> window.__disk.kind())) === 'desktop' && (await tagsOf(B, 'one', 'mp3')).tags.title === 'One' && (await tagsOf(C, 'one', 'mp3')).tags.title === 'One', 'three devices in one library: a browser\'s storage, a folder (' + await B.evaluate(()=> window.__disk.kind()) + '), a browser\'s storage; each has the recordings');
  const rev0 = (await track(A, 'one')).rev;
  await sleep(1500); ok(!(await logHas(B, /details that came from another device/)), 'joining wrote nothing into the folder\'s files: they say what the library says');

  // ---- A title
  reset();
  await edit(A, 'one', {name: 'One, renamed'});
  await round(A, B, C);
  await until(async ()=> (await tagsOf(B, 'one', 'mp3')).tags.title === 'One, renamed');
  const a1 = await track(A, 'one'), b1 = await track(B, 'one'), c1 = await track(C, 'one');
  ok((await tagsOf(A, 'one', 'mp3')).tags.title === 'One, renamed' && a1.rev === rev0, 'a title changed: the device that changed it wrote its own file, with no new revision');
  ok(!traffic.get(A).up.length && !traffic.get(B).down.length && !traffic.get(C).down.length, 'no recording is sent or received for it (sent ' + JSON.stringify(traffic.get(A).up) + ', received ' + JSON.stringify(traffic.get(B).down.concat(traffic.get(C).down)) + ')');
  ok(b1.name === 'One, renamed' && c1.name === 'One, renamed', 'the others\' libraries have the new title');
  const tb = await tagsOf(B, 'one', 'mp3');
  ok(tb.tags.title === 'One, renamed' && tb.tags.artist === 'Sangha' && b1.rev === rev0, 'the folder\'s file has it too, written there, its revision as it was (' + JSON.stringify(tb.tags) + ')');
  ok(b1.size === a1.size && b1.tagsHere && b1.tagsHere.name === 'One, renamed', 'and its record says so as this device\'s own: the recorded size as it was (' + b1.size + '), its own ' + b1.sizeHere);
  ok(await logHas(B, /details that came from another device: written into 1 file here/) === 1, 'one line in its log');
  ok((await tagsOf(C, 'one', 'mp3')).tags.title === 'One', 'in a browser\'s storage the file is left as it was');
  reset(); await round(B, A, C); await sleep(1500);
  ok(!traffic.get(B).up.length && !traffic.get(A).down.length && (await track(A, 'one')).rev === rev0 && await logHas(B, /details that came from another device/) === 1, 'nothing of that goes back, and nothing is written twice');

  // ---- A picture
  reset();
  await A.evaluate(async art=>{ const un = Uint8Array.from(atob(art), c=> c.charCodeAt(0)); const t = window.__dbg.getRoot().library.find(x=> x.id === 'two'); await window.__dbg3.put('artwork', {id: 'two', blob: new Blob([un], {type: 'image/jpeg'})}); t.hasArtwork = true; await window.__dbg.saveState(); await window.__disk.rewriteFileTagsIfPossible('two'); }, b64('art.jpg'));
  await round(A, B, C);
  await until(async ()=> (await tagsOf(B, 'two', 'm4a')).art);
  const pb = await tagsOf(B, 'two', 'm4a');
  ok((await tagsOf(A, 'two', 'm4a')).art && pb.art && pb.tags.title === 'Two', 'a picture: it goes into the folder\'s file once it has come');
  ok(!traffic.get(A).up.length && !traffic.get(B).down.length && traffic.get(B).art.length === 1, 'only the picture travels (pictures received: ' + traffic.get(B).art.length + ', recordings: ' + traffic.get(B).down.length + ')');
  ok(!(await tagsOf(C, 'two', 'm4a')).art && (await track(C, 'two')).hasArtwork, 'in a browser\'s storage the library has the picture, the file not');

  // ---- Not while anything plays there, where the device's switch says so
  // ("Allow background processes during playing": Not when playing)
  await B.evaluate(async()=>{ window.__dbg.getRoot().settings.standardizeOnlyWhenIdle = true; await window.__dbg.saveState(); });
  await B.evaluate(()=>{ window.__dbg.setMode('playing'); window.__play('i3'); }); // "Long", 40 s
  await until(()=> B.evaluate(()=> !window.__aud().paused && window.__aud().t > 0.5), 15000);
  const n0 = await logHas(B, /details that came from another device/);
  await edit(A, 'three', {artist: 'The assembly'});
  await round(A, B);
  await until(async ()=> (await track(B, 'three')).artist === 'The assembly');
  await sleep(2500);
  ok(await B.evaluate(()=> !window.__aud().paused) && (await track(B, 'three')).artist === 'The assembly' && (await tagsOf(B, 'three', 'mp3')).tags.artist === 'Sangha', 'while something plays in the folder\'s device, the library has the change and the file waits');
  await B.evaluate(()=> window.__pause());
  await until(()=> B.evaluate(()=> window.__aud().paused), 5000);
  // (The log's line comes after the save that follows the write, so it is
  // waited for too: looked at in the same instant as the file, it wasn't
  // there yet about every other run in a slow sandbox, on 2.17.009 as well.)
  ok(await until(async ()=> (await tagsOf(B, 'three', 'mp3')).tags.artist === 'The assembly', 20000) && await until(async ()=> (await logHas(B, /details that came from another device/)) === n0 + 1, 5000), 'once it has stopped, the file is written');

  // ---- Closed before it could be written: after the next start
  await B.evaluate(()=>{ window.__play('i3'); });
  await until(()=> B.evaluate(()=> !window.__aud().paused), 10000);
  await edit(A, 'three', {album: 'Morning'});
  await round(A, B);
  await until(async ()=> (await track(B, 'three')).album === 'Morning');
  await sleep(1500);
  ok((await tagsOf(B, 'three', 'mp3')).tags.album === 'Evening' && (await B.evaluate(()=> window.__came.list())).includes('three'), 'another change comes while it plays: on the list, not written');
  await B.reload({waitUntil: 'domcontentloaded'}); await sleep(3000); await closeModal(B);
  ok(await until(async ()=> (await tagsOf(B, 'three', 'mp3')).tags.album === 'Morning', 90000), 'closed meanwhile: written after the next start');
  ok(!(await B.evaluate(()=> window.__came.list())).length, 'and off the list');

  // ---- The switch the other way: written while another track plays
  await B.evaluate(async()=>{ window.__dbg.getRoot().settings.standardizeOnlyWhenIdle = false; await window.__dbg.saveState(); window.__dbg.setMode('playing'); window.__play('i3'); });
  await until(()=> B.evaluate(()=> !window.__aud().paused), 10000);
  await edit(A, 'three', {name: 'Three, renamed'});
  await round(A, B);
  ok(await until(async ()=> (await tagsOf(B, 'three', 'mp3')).tags.title === 'Three, renamed', 20000) && await B.evaluate(()=> !window.__aud().paused), 'with "Allow when playing" chosen there, it is written while another track plays');
  await B.evaluate(async()=>{ window.__pause(); window.__dbg.getRoot().settings.standardizeOnlyWhenIdle = true; await window.__dbg.saveState(); });
  await until(()=> B.evaluate(()=> window.__aud().paused), 5000);

  // ---- Two devices each change something of one track
  reset();
  const revT = (await track(A, 'two')).rev;
  await edit(A, 'two', {name: 'Two, renamed'});
  await edit(B, 'two', {trackNo: 9});
  await round(A, B, A, B);
  await until(async ()=> (await tagsOf(B, 'two', 'm4a')).tags.title === 'Two, renamed');
  const ta = await tagsOf(A, 'two', 'm4a'), t2 = await tagsOf(B, 'two', 'm4a');
  ok(t2.tags.title === 'Two, renamed' && /^9\b/.test(t2.tags.track || '') && t2.art, 'two devices each change something of one track: the folder\'s file has both, and its picture still (' + JSON.stringify(t2.tags) + ')');
  ok((await track(A, 'two')).rev === revT && (await track(B, 'two')).rev === revT && !traffic.get(A).up.length && !traffic.get(B).up.length && !traffic.get(A).down.length && !traffic.get(B).down.length, 'with no new revision and no recording sent either way');
  ok(ta.tags.title === 'Two, renamed' && !/^9\b/.test(ta.tags.track || '') && (await track(A, 'two')) && (await A.evaluate(()=> window.__dbg.getRoot().library.find(x=> x.id === 'two').trackNo)) === 9, 'the browser\'s device has the other\'s change in its library, and leaves its file (' + JSON.stringify(ta.tags.track) + ')');

  // ---- Undo on the folder's device: its file follows the library back
  await edit(B, 'one', {name: 'One, once more'});
  await sleep(800);
  ok((await tagsOf(B, 'one', 'mp3')).tags.title === 'One, once more', 'an edit on the folder\'s device is in its file');
  const steps = await B.evaluate(()=> window.__undo.stacks().undo);
  await B.evaluate(()=> window.__undo.undo()); await sleep(500);
  ok(steps > 0 && (await track(B, 'one')).name === 'One, renamed' && await until(async ()=> (await tagsOf(B, 'one', 'mp3')).tags.title === 'One, renamed', 15000), 'Undo there: the library has the title as it was, and so has the file (steps to undo: ' + steps + ')');
  await round(B, A);

  // ---- A device that joins later: the recordings as they were made, written as they arrive
  const D = await start(b, 'disk'); await D.evaluate((c, u)=> window.__dbg3.join(u, c, 'Mini'), CODE, URL_SYNC); await sleep(4000); await idle(D); await closeModal(D);
  await round(D);
  ok(await until(async ()=> (await tagsOf(D, 'one', 'mp3')).tags.title === 'One, renamed' && (await tagsOf(D, 'three', 'mp3')).tags.album === 'Morning' && (await tagsOf(D, 'two', 'm4a')).art, 30000), 'a folder\'s device that joins later writes what the library says into the recordings as they arrive');
  const dl = await tagsOf(D, 'long', 'mp3');
  ok(dl.tags.title === 'Long' && (await track(D, 'long')).sizeHere === null, 'one whose details are as they were made is left as it came');
  ok((await track(D, 'one')).rev === rev0, 'at the revisions the library has');
  await b.close(); fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('ERR', e, '\n1 FAILED'); process.exit(1); });

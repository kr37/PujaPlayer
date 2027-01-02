// Check library's last step, "ownfiles" ("details" until 2.17.040; 2.15.020; kr37, 30 Dec 2026): details the
// library has and a track's own file lacks are written into the file, so one
// taken from the library's folder into another player says what it is. By
// ffprobe, in every kind with a writer. What isn't touched: a file that has
// them, one whose value only differs from the library's (no edit of it was
// ever made here), a kind that can't hold details, a very big one, one used
// in place. In a shared library the other devices receive the files written.
//   node chkdetails.js CODE      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const waitModal = async (p, re, n)=>{ let x = ''; for(let k = 0; k < (n || 100); k++){ x = await modal(p); if(re.test(x)) return x; await sleep(200); } return x; };
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-chkdetails-')), T = f=> path.join(tmp, f);
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=6', '-ac', '2', '-fflags', '+bitexact', ...a]);
const NONE = ['-map_metadata', '-1'];
ff('-c:a', 'libmp3lame', '-b:a', '128k', ...NONE, '-id3v2_version', '0', '-write_xing', '0', T('bare.mp3'));
ff('-c:a', 'aac', ...NONE, T('bare.m4a'));
ff('-c:a', 'flac', ...NONE, T('bare.flac'));
ff('-c:a', 'pcm_s16le', ...NONE, T('bare.wav'));
ff('-c:a', 'pcm_s16be', ...NONE, T('bare.aiff'));
ff('-c:a', 'libopus', ...NONE, T('bare.opus'));
ff('-c:a', 'libopus', ...NONE, '-f', 'webm', T('bare.webm'));
ff('-c:a', 'aac', '-f', 'adts', T('raw.aac'));
ff('-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Whole', '-metadata', 'artist=Sangha', '-metadata', 'album=Evening', '-metadata', 'track=2', T('whole.mp3'));
ff('-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Old title', '-metadata', 'artist=Sangha', '-metadata', 'album=Evening', '-metadata', 'track=2', T('edited.mp3'));
ff('-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Differs in the file', '-metadata', 'artist=Sangha', '-metadata', 'album=Evening', '-metadata', 'track=2', T('differs.mp3'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:d=1', '-frames:v', '1', T('art.jpg')]);
const b64 = f=> fs.readFileSync(T(f)).toString('base64');
const probe = f=>{ const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags:stream_tags:stream=codec_type', '-of', 'json', f])); const tags = {}; for(const o of [j.format.tags, ...j.streams.map(s=> s.tags)]) for(const k in o || {}) if(!(k.toLowerCase() in tags)) tags[k.toLowerCase()] = o[k]; return {tags, dur: +j.format.duration, art: j.streams.some(s=> s.codec_type === 'video')}; };
const TYPE = {mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac', wav: 'audio/wav', aiff: 'audio/aiff', opus: 'audio/ogg', webm: 'audio/webm', aac: 'audio/aac'};

async function start(b, how){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.accept(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__bigRewriteBytes = 3 * 1048576; });
  if(how === 'disk') await p.evaluateOnNewDocument(shell=>{ window.__fakeShellNoPlace = true; window.__diskBlobMin = 20000; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  if(how === 'disk'){ await clickText(p, '.modal button', '^Use this place$'); await sleep(1500); }
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(250); }
  await closeModal(p); await sleep(800);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); });
  return p;
}
// The files as tracks. fileTags: what the library thinks the file holds.
const put = (p, list)=> p.evaluate(async (list, art)=>{
  const D = window.__disk, R = window.__dbg.getRoot(), un = b=> Uint8Array.from(atob(b), c=> c.charCodeAt(0));
  for(const x of list){
    const bytes = un(x.data), t = Object.assign({id: x.id, name: 'Refuge ' + x.id, artist: 'Sangha', album: 'Evening', trackNo: 2, filename: x.file, fileSize: bytes.length, duration: 6, addedAt: Date.now(), hasArtwork: !!x.art, channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)}, x.track || {});
    await D.idbPut('audio', {id: x.id, blob: new File([bytes], x.file, {type: x.type})});
    if(x.art) await D.idbPut('artwork', {id: x.id, blob: new Blob([un(art)], {type: 'image/jpeg'})});
    R.library.push(t);
  }
  R.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: R.library.map((t, k)=> ({id: 'i' + k, kind: 'track', refId: t.id, order: k}))}];
  await window.__dbg.saveState();
}, list.map(x=> Object.assign({}, x, {data: b64(x.file), type: TYPE[x.file.split('.').pop()]})), b64('art.jpg'));
const get = async (p, id)=>{
  const s = await p.evaluate(async id=>{ const r = await window.__disk.idbGet('audio', id); if(!r || !r.blob) return null; const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }, id);
  return s && Buffer.from(s, 'base64');
};
const tagsOf = async (p, id, ext)=>{ const f = T('got-' + id + '.' + ext); fs.writeFileSync(f, await get(p, id)); return probe(f); };
const watch = p=> p.evaluate(()=>{ window.__stored = []; if(!window.__unwatch) window.__unwatch = window.__storePutWatch(r=> window.__stored.push(r.id)); });
const stored = p=> p.evaluate(()=> window.__stored);
const runStep = async p=>{ await p.evaluate(()=>{ window.__check.runSteps(['ownfiles']); }); const x = await waitModal(p, /Library checked/); return x; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  const kinds = ['mp3', 'm4a', 'flac', 'wav', 'aiff', 'opus', 'webm'];
  const LIST = [...kinds.map(k=> ({id: k, file: 'bare.' + k, art: true})),
    {id: 'aac', file: 'raw.aac'},
    {id: 'whole', file: 'whole.mp3', track: {name: 'Whole'}},
    {id: 'edited', file: 'edited.mp3', track: {name: 'New title', fileTags: {name: 'Old title', artist: 'Sangha', album: 'Evening', trackNo: 2, art: null}}},
    {id: 'differs', file: 'differs.mp3', track: {name: 'As the library has it'}}];

  // ---- A library of one's own, in the browser
  let p = await start(b); await put(p, LIST); await watch(p);
  let x = await runStep(p), wrote = await stored(p);
  ok(/Files made complete: 8\b/.test(x), 'the summary: eight files given their details (' + x.replace(/\s+/g, ' ').slice(0, 330) + ')');
  ok(/left as they are: 1\b/.test(x), 'and one left: raw AAC can\'t hold any');
  ok(/different from the library: 1\b/.test(x) && /Name: “Differs in the file” in the file, “As the library has it” in the library/.test(x), 'the one that says something else is named, with both (2.17.040)');
  ok(wrote.slice().sort().join() === [...kinds, 'edited'].sort().join(), 'only those were written, each once (' + wrote.join(', ') + ')');
  for(const k of kinds){
    const q = await tagsOf(p, k, k), g = q.tags;
    ok(g.title === 'Refuge ' + k && g.artist === 'Sangha' && (g.album === 'Evening' || k === 'aiff') && parseInt(g.track || g.tracknumber || g.part_number, 10) === 2, k + ': its file says what it is (' + JSON.stringify(g) + ')');
    if(k !== 'webm' && k !== 'opus') ok(q.art, k + ': with its picture');
    ok(Math.abs(q.dur - 6) < 0.15, k + ': and its sound is all there (' + q.dur.toFixed(2) + ' s)');
  }
  ok((await tagsOf(p, 'edited', 'mp3')).tags.title === 'New title', 'one edited but never written now has the edit');
  ok((await tagsOf(p, 'differs', 'mp3')).tags.title === 'Differs in the file', 'one whose title only differs is as it was');
  const lib = await p.evaluate(async()=>{ const out = []; for(const tr of window.__dbg.getRoot().library) out.push([tr.id, tr.name, window.__here.size(tr) === (await window.__disk.idbGet('audio', tr.id)).blob.size]); return out; });
  ok(lib.every(l=> l[2]) && lib.find(l=> l[0] === 'mp3')[1] === 'Refuge mp3', 'the library\'s details are unchanged, and it has each file\'s new size (as this device\'s own: trackSizeHere)');
  await closeModal(p); await watch(p);
  x = await runStep(p);
  ok(!(await stored(p)).length && !/made complete/.test(x), 'run again, nothing is written (' + x.replace(/\s+/g, ' ').slice(0, 120) + ')');
  await closeModal(p);

  // Stop: what's written stays, and is saved.
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = []; await window.__dbg.saveState(); });
  await put(p, Array.from({length: 12}, (_, i)=> ({id: 's' + i, file: 'bare.mp3'})));
  await p.evaluate(()=>{ window.__stored = []; window.__check.runSteps(['ownfiles']); });
  for(let k = 0; k < 400 && (await stored(p)).length < 3; k++) await sleep(5);
  const pressed = await p.evaluate(()=>{ const b = [...document.querySelectorAll('button')].find(e=> e.offsetParent !== null && /^Stop$/.test(e.textContent.trim())); if(b) b.click(); return !!b; });
  await sleep(1500);
  const n = (await stored(p)).length;
  const kept = await p.evaluate(async()=> (await window.__idbGet('state', 'root')).value.library.filter(t=> (t.tagsHere || t.fileTags || {}).name).length);
  ok(!pressed || n < 12, 'Stop stops it (' + n + ' of 12 written' + (pressed ? '' : '; it was done before Stop could be pressed') + ')');
  ok(kept === n, 'and the library is saved with those it wrote (' + kept + ')');
  await p.close();

  // ---- The desktop app's folder: recommended while a file is known to lack them
  p = await start(b, 'disk');
  const big = T('big.mp3'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=200', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', '-id3v2_version', '0', big]);
  await put(p, [{id: 'piece', file: 'bare.mp3', art: true, track: {fileTags: {name: null, artist: null, album: null, trackNo: null, art: null}}}, {id: 'm4a', file: 'bare.m4a', art: true}, {id: 'big', file: 'big.mp3', track: {duration: 200, fileTags: {name: null, artist: null, album: null, trackNo: null, art: null}}}]);
  const how = await p.evaluate(async()=>{ const r = await window.__disk.idbGet('audio', 'piece'), tr = window.__dbg.getRoot().library.find(t=> t.id === 'piece'); const own = await window.__check.lacking(tr, r.blob), c = r.blob.slice(0, r.blob.size, r.blob.type); c.inPlace = true; return {disk: r.blob instanceof window.__disk.DiskBlob, own, place: await window.__check.lacking(tr, c)}; });
  ok(how.disk && how.own.how === 'lacks' && how.place.how === 'left', '[desktop] a file of the library\'s own is one to write, the same used in place is left');
  ok((await p.evaluate(()=> window.__check.recommended())).includes('ownfiles'), '[desktop] the step is recommended');
  // With an app from before 2.5.3, which can't copy the sound on the disk, the big one is left.
  await p.evaluate(()=>{ window.__disk.shell().append_range = false; });
  await watch(p); x = await runStep(p);
  ok(/made complete: 2\b/.test(x) && /left as they are: 1\b/.test(x), '[desktop] two written, the very big one left by an older app');
  const g = await tagsOf(p, 'piece', 'mp3');
  ok(g.tags.title === 'Refuge piece' && g.art, '[desktop] a piece from an older split now says what it is');
  ok(!(await p.evaluate(()=> window.__check.recommended())).includes('ownfiles'), '[desktop] and the step isn\'t recommended any more, the big one notwithstanding');
  await closeModal(p); await p.evaluate(()=>{ window.__disk.shell().append_range = true; });
  x = await runStep(p);
  const bg = await tagsOf(p, 'big', 'mp3');
  ok(/made complete: 1\b/.test(x) && !/left as they are/.test(x) && bg.tags.title === 'Refuge big' && Math.abs(bg.dur - 200) < 1, '[desktop] by an app that can, the big one is written too (2.15.026; ' + JSON.stringify(bg.tags) + ', ' + bg.dur.toFixed(1) + ' s)');
  await closeModal(p); await p.close();

  // ---- A shared library: written there too, on each device for itself
  const A = await start(b); await put(A, [{id: 'one', file: 'bare.mp3', art: true}, {id: 'two', file: 'bare.m4a'}, {id: 'whole', file: 'whole.mp3', track: {name: 'Whole'}}]);
  const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(200); } };
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(5000); await idle(B); await closeModal(B);
  ok(!!(await get(B, 'one')) && !(await tagsOf(B, 'one', 'mp3')).tags.title, '[shared] the other device has the recording, with no details in it');
  await watch(A); x = await runStep(A);
  ok(/made complete: 2\b/.test(x) && (await stored(A)).slice().sort().join() === 'one,two', '[shared] the two that lack them are written, with nothing asked (kr37: "just write them")');
  await closeModal(A);
  // Nothing written is sent (2.17.005: a recording's revision means its
  // sound). The other device's files are its own to write: its own check.
  const revOf = p=> p.evaluate(()=> window.__dbg.getRoot().library.map(t=> t.id + ':' + t.audioRev).sort().join());
  const revA = await revOf(A);
  for(let k = 0; k < 4; k++){ await A.evaluate(()=> window.__dbg3.sync && window.__dbg3.sync()).catch(()=>{}); await B.evaluate(()=> window.__dbg3.sync && window.__dbg3.sync()).catch(()=>{}); await sleep(1000); }
  await idle(A); await idle(B);
  let q = await tagsOf(B, 'one', 'mp3');
  ok(!q.tags.title && await revOf(B) === revA && (await tagsOf(A, 'one', 'mp3')).tags.title === 'Refuge one', '[shared] nothing is sent: the other device\'s file is as it was, and the revisions are the same on both');
  await watch(B); await watch(A); x = await runStep(B);
  q = await tagsOf(B, 'one', 'mp3');
  ok(/made complete: 2\b/.test(x) && (await stored(B)).slice().sort().join() === 'one,two' && q.tags.title === 'Refuge one' && q.art, '[shared] the other device\'s own check writes its own files (' + JSON.stringify(q.tags) + ', art ' + q.art + ', stored ' + (await stored(B)).join() + ', B has the picture: ' + await B.evaluate(async()=>{ const r = await window.__disk.idbGet('artwork', 'one'); return !!(r && r.blob) + ' pending ' + JSON.stringify(window.__dbg3.pending()); }) + ', ' + x.replace(/\s+/g, ' ').slice(0, 200) + ')');
  await closeModal(B);
  for(let k = 0; k < 4; k++){ await B.evaluate(()=> window.__dbg3.sync && window.__dbg3.sync()).catch(()=>{}); await A.evaluate(()=> window.__dbg3.sync && window.__dbg3.sync()).catch(()=>{}); await sleep(1000); }
  await idle(A); await idle(B);
  ok(!(await stored(A)).length && await revOf(A) === revA && await revOf(B) === revA, '[shared] and nothing of that reaches the first device');
  x = await runStep(B);
  ok(!/made complete/.test(x) && !/lack details/.test(x), '[shared] where a second run finds nothing to do');
  await b.close(); fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('ERR', e, '\n1 FAILED'); process.exit(1); });

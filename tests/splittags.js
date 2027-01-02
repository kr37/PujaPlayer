// A split's pieces say what they are (2.15.018): the name, artist, album,
// track number and picture given in the splitter are inside each piece's
// file from the start (kr37, 30 Dec 2026: someone splitting recordings for
// iTunes would have dragged in files with no details). Checked with ffprobe,
// not PujaPlayer's own reader: WAV (16-bit; 24-bit mono, whose pieces can be
// of odd length), MP3, M4A, FLAC, a WAV the settings convert, and one cut by
// decoding; the same on WebKit's path and in the desktop app's folder. Each
// piece is stored once, already with its details, before its track is in the
// library, and plays. A writer that fails doesn't lose the piece, and what
// an export or the next edit writes is then the library's details.
//   node splittags.js      (servers from serve.sh; www/ffmpeg/ from make-fixtures.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync, spawnSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-splittags-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
const T = f=> path.join(tmp, f), SINE = ['-f', 'lavfi', '-i', 'sine=f=300:d=20'];
const old = ['-metadata', 'title=The whole evening', '-metadata', 'artist=Old Artist', '-metadata', 'album=Old Album'];
ff(...SINE, '-ac', '2', '-c:a', 'pcm_s16le', ...old, T('w16.wav'));
ff(...SINE, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s24le', ...old, T('w24.wav'));
ff(...SINE, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', ...old, T('m.mp3'));
ff(...SINE, '-ac', '2', '-c:a', 'aac', '-b:a', '128k', ...old, T('a.m4a'));
ff(...SINE, '-ac', '2', '-c:a', 'flac', ...old, T('f.flac'));
ff('-f', 'lavfi', '-i', 'testsrc=size=64x64:d=1', '-frames:v', '1', T('art.jpg'));
const b64 = f=> fs.readFileSync(T(f)).toString('base64');
const probe = f=>{ const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags:stream=codec_type,codec_name', '-of', 'json', f])); const tags = {}; for(const k in j.format.tags || {}) tags[k.toLowerCase()] = j.format.tags[k]; return {tags, dur: +j.format.duration, art: j.streams.some(s=> s.codec_type === 'video'), codec: (j.streams.find(s=> s.codec_type === 'audio') || {}).codec_name}; };
// (ffmpeg says what's wrong on standard error, and still ends with 0: until
// 2.17.018 this read standard output, where it writes nothing, so a file
// full of decode errors passed. desktop/AUDIT-data-safety.md, F10 and fix 11.)
const decodes = f=>{ const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-f', 'null', '-'], {encoding: 'utf8'}); return r.status === 0 && String(r.stderr || '').trim() === ''; };

async function start(b, how){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.accept());
  if(how === 'webkit') await p.evaluateOnNewDocument(()=>{ window.__p37WebKit = true; window.__pieceBytes = 256 * 1024; });
  if(how === 'disk') await p.evaluateOnNewDocument(shell=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 262144; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  if(how === 'disk'){ await clickText(p, '.modal button', '^Use this place$'); await sleep(1500); }
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(1200);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); });
  return p;
}
// Puts a recording in the library, with a picture, and splits it at 7.00003 s
// (an odd number of samples in); gives back each piece as it was stored.
const split = (p, file, o)=> p.evaluate(async (file, data, art, o)=>{
  const D = window.__disk, R = window.__dbg.getRoot(), un = b=> Uint8Array.from(atob(b), c=> c.charCodeAt(0)), bytes = un(data), id = 'src-' + file.replace(/\W/g, '') + (o.tag || '');
  const type = {wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac'}[file.split('.').pop()];
  R.library.push({id, name: 'The whole evening', artist: 'Old Artist', album: 'Old Album', trackNo: null, filename: file, fileSize: bytes.length, duration: 20, addedAt: Date.now(), hasArtwork: true, channels: /24/.test(file) ? 1 : 2, sampleRate: 44100, fileTags: {name: 'The whole evening', artist: 'Old Artist', album: 'Old Album', trackNo: null, art: null}});
  await D.idbPut('audio', {id, blob: new File([bytes], file, {type})});
  await D.idbPut('artwork', {id, blob: new Blob([un(art)], {type: 'image/jpeg'})});
  await window.__dbg.saveState();
  const src = await D.idbGet('audio', id), out = {onDisk: src.blob instanceof D.DiskBlob, pieces: []};
  const before = window.__dbg.getRoot().library.length;
  window.__puts = []; // every recording stored while it splits
  const S = window.__storePutWatch;
  const stop = S(rec=> window.__puts.push({id: rec.id, inLibrary: window.__dbg.getRoot().library.some(t=> t.id === rec.id)}));
  let r;
  try{
    r = await window.__splitter.into(R.library.find(t=> t.id === id), [7.00003], [
      {name: 'Refuge – Ōṃ', artist: 'Sangha', album: 'Evening', trackNo: 3}, {name: 'Dedication', artist: 'Sangha', album: '', trackNo: null}], {noConverter: !!o.noConverter});
  } finally { stop(); }
  out.added = window.__dbg.getRoot().library.length - before;
  for(const tr of r){
    const rec = await D.idbGet('audio', tr.id), u = new Uint8Array(await rec.blob.arrayBuffer());
    let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    out.pieces.push({b64: btoa(s), name: tr.name, filename: tr.filename, size: u.length, fileSize: tr.fileSize, fileTags: tr.fileTags, puts: window.__puts.filter(x=> x.id === tr.id), id: tr.id});
  }
  return out;
}, file, b64(file), b64('art.jpg'), o || {});
const same = (a, b)=> (a || '') === b;
function check(label, r, ext, codec, albumTag){
  ok(r.added === 2 && r.pieces.length === 2, label + ': two pieces');
  const want = [{t: 'Refuge – Ōṃ', al: 'Evening', n: '3', d: 7}, {t: 'Dedication', al: '', n: '', d: 13}];
  r.pieces.forEach((x, i)=>{
    const f = T(label.replace(/\W+/g, '-') + '-' + i + ext), w = want[i];
    fs.writeFileSync(f, Buffer.from(x.b64, 'base64'));
    const q = probe(f);
    ok(same(q.tags.title, w.t) && same(q.tags.artist, 'Sangha') && same(q.tags.album, w.al) && same((q.tags.track || '').replace(/\/.*/, ''), w.n),
      label + ', piece ' + (i + 1) + ': its file has its own details, none of the original\'s (' + JSON.stringify(q.tags) + ')');
    ok(q.art, label + ', piece ' + (i + 1) + ': and the picture');
    ok(q.codec === codec && Math.abs(q.dur - w.d) < 0.1 && decodes(f), label + ', piece ' + (i + 1) + ': it plays, ' + q.dur.toFixed(2) + ' s of ' + q.codec);
    ok(x.puts.length === 1 && !x.puts[0].inLibrary, label + ', piece ' + (i + 1) + ': stored once, before its track is in the library (' + JSON.stringify(x.puts) + ')');
    ok(x.fileSize === x.size && x.fileTags && x.fileTags.name === w.t && x.fileTags.art > 0, label + ', piece ' + (i + 1) + ': the library has its size and knows its file is in step');
  });
}

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  for(const how of ['', 'webkit']){
    const p = await start(b, how), tag = how ? '[' + how + '] ' : '';
    await p.evaluate(()=> window.__splitter.ensure());
    check(tag + 'WAV', await split(p, 'w16.wav'), '.wav', 'pcm_s16le');
    const odd = await split(p, 'w24.wav');
    check(tag + 'WAV 24-bit mono', odd, '.wav', 'pcm_s24le');
    const h = Buffer.from(odd.pieces[0].b64, 'base64'), n = h.readUInt32LE(h.indexOf('data') + 4);
    ok(n % 2 === 1 && h.readUInt32LE(4) === h.length - 8, tag + 'WAV 24-bit mono: that piece\'s sound is of odd length (' + n + ' bytes), and its header has the file\'s true size');
    check(tag + 'MP3', await split(p, 'm.mp3'), '.mp3', 'mp3');
    check(tag + 'M4A', await split(p, 'a.m4a'), '.m4a', 'aac');
    check(tag + 'FLAC', await split(p, 'f.flac'), '.flac', 'flac');
    check(tag + 'FLAC cut by decoding', await split(p, 'f.flac', {noConverter: true, tag: 'd'}), '.wav', 'pcm_s16le');
    await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'reduce', preset: 'standard'}); await window.__dbg.saveState(); });
    check(tag + 'WAV to MP3', await split(p, 'w16.wav', {tag: 'c'}), '.mp3', 'mp3');
    if(!how){
      // A writer that fails: the piece is kept, and the next edit writes its details.
      await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); window.__failTags(true); });
      const bad = await split(p, 'm.mp3', {tag: 'x'});
      await p.evaluate(()=> window.__failTags(false));
      ok(bad.added === 2 && bad.pieces.every(x=> x.size > 50000 && x.fileTags && x.fileTags.name === null), 'a writer that fails: both pieces are there, marked as having no details of their own');
      ok(/just made by Split or Stitch: its details couldn't be written/.test(await p.evaluate(()=> window.__bglog().join('\n'))), 'and the background log says so');
      const again = await p.evaluate(async id=>{ const done = await window.__disk.rewriteFileTagsIfPossible(id); const u = new Uint8Array(await (await window.__disk.idbGet('audio', id)).blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return {done, b64: btoa(s)}; }, bad.pieces[0].id);
      fs.writeFileSync(T('again.mp3'), Buffer.from(again.b64, 'base64'));
      ok(again.done && probe(T('again.mp3')).tags.title === 'Refuge – Ōṃ', 'the next edit writes them');
      const quiet = await p.evaluate(id=> window.__disk.rewriteFileTagsIfPossible(id), bad.pieces[0].id);
      ok(quiet === false, 'and a file that has them isn\'t written again');
    }
    await p.close();
  }
  // The desktop app's folder: the source read where it lies, the sound copied on disk.
  const p = await start(b, 'disk');
  for(const [label, f, ext, codec] of [['WAV', 'w16.wav', '.wav', 'pcm_s16le'], ['WAV 24-bit mono', 'w24.wav', '.wav', 'pcm_s24le'], ['MP3', 'm.mp3', '.mp3', 'mp3']]){
    const r = await split(p, f);
    ok(r.onDisk, '[desktop] ' + label + ': the original is read where it lies');
    check('[desktop] ' + label, r, ext, codec);
  }
  await b.close(); fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

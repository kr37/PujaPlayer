// A converted file that came out shorter than its source is not used
// (2.17.016; desktop/AUDIT-data-safety.md, F5 and fix 9). The converter's
// result was taken when ffmpeg ended with 0 and gave a file that can be
// decoded; its length was never compared with the source's. A conversion
// is the one step that puts another sound in a recording's place by
// itself, on every device of a shared library.
// The file here is real: an M4A of 40 s cut off after a fifth of its
// bytes. Its header still says 40 s; ffmpeg converts what is there, says
// "Invalid data found" and ends with 0 and an MP3 of 7 s.
//  - a WAV of 8 s the library knows as 8 s is converted as ever;
//  - the cut M4A under a track the library knows as 40 s is refused: the
//    track keeps its file, its revision and its length, no original is
//    kept beside it, the summary and the log say why;
//  - the same file under a track with no length yet (one that couldn't
//    be played here) is converted whatever comes, and the log says that
//    its file says it is longer.
//   node convshort.js     (servers from serve.sh running; needs www/ffmpeg, and ffmpeg here)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const waitFor = async (p, fn, ms, ...a)=>{ for(let t = 0; t < ms; t += 250){ if(await p.evaluate(fn, ...a).catch(()=> false)) return true; await sleep(250); } return false; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-convshort-')), T = f=> path.join(tmp, f);
const wav = (f, d, out)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=' + d, '-ac', '1', '-ar', '22050', '-c:a', 'pcm_s16le', out]);
wav(300, 8, T('whole.wav'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=360:d=40', '-ac', '1', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', T('long.m4a')]);
{ const d = fs.readFileSync(T('long.m4a')); fs.writeFileSync(T('cut.m4a'), d.subarray(0, Math.floor(d.length / 5))); }
const b64 = f=> fs.readFileSync(T(f)).toString('base64');
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 180000});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.dismiss());
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(process.env.APP || 'http://localhost:8861/37-player.html', {waitUntil: 'domcontentloaded'}); await sleep(2500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = [{id: 'pl1', kind: 'playlist', name: 'P', order: 0, items: []}]; delete r.settings.starterPlaylistId; r.formatPolicy = {preset: 'standard', when: 'reduce'}; await window.__dbg.saveState(); });
  // A recording in the library, known to it as `secs` long (0: not known).
  const make = (id, file, secs)=> p.evaluate(async (id, data, secs, ext)=>{
    const R = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
    R.library.push({id, name: id, filename: id + '.' + ext, fileType: ext, fileSize: bytes.length, duration: secs, addedAt: Date.now(), channels: 1, sampleRate: 22050, peaks: Array.from({length: 720}, ()=> 0.4)});
    await window.__disk.idbPut('audio', {id, blob: new File([bytes], id + '.' + ext, {type: ext === 'wav' ? 'audio/wav' : 'audio/mp4'})});
    R.tree[0].items.push({id: 'i' + id, kind: 'track', refId: id, order: R.tree[0].items.length});
    await window.__dbg.saveState();
  }, id, b64(file), secs, file.split('.').pop());
  const track = id=> p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id), r = await window.__disk.idbGet('audio', id), o = await window.__disk.idbGet('audio', 'orig:' + id).catch(()=> null); return {file: t.filename, rev: t.audioRev, secs: Math.round(t.duration), stored: r && r.blob ? r.blob.size : null, original: !!(o && o.blob), kept: !!t.original}; }, id);
  const convert = async id=>{
    await p.evaluate(id=>{ window.__convertAsked([id]); }, id);
    const done = await waitFor(p, ()=> !window.__conv.state().running && !window.__conv.state().queue.length && /Keep the originals\?|couldn.t be converted/.test(document.querySelector('.modal')?.innerText || ''), 90000);
    const said = await p.evaluate(()=> document.querySelector('.modal')?.innerText || '');
    if(!(await clickText(p, '.modal button', '^Keep$'))) await clickText(p, '.modal button', '^OK$');
    await sleep(600); await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300);
    return done ? said : 'no end: ' + said;
  };
  const log = re=> p.evaluate(src=> window.__bglog().filter(l=> new RegExp(src).test(l)), re.source);

  await make('whole', 'whole.wav', 8);
  const w0 = await track('whole'), saidW = await convert('whole'), w1 = await track('whole');
  ok(/Keep the originals\?/.test(saidW) && w1.file === 'whole.mp3' && w1.rev !== w0.rev && w1.kept && w1.secs === 8, 'a WAV of 8 s the library knows as 8 s is converted as ever (' + JSON.stringify(w1) + ')');

  await make('short', 'cut.m4a', 40);
  const s0 = await track('short'), saidS = await convert('short'), s1 = await track('short');
  ok(/couldn.t be converted/.test(saidS) && /shorter than the original \(0:07 instead of 0:40\)/.test(saidS), 'a cut-off M4A the library knows as 40 s, converted to 7 s: the summary says it couldn\'t be converted, and why (' + JSON.stringify(saidS.replace(/\s+/g, ' ').slice(0, 220)) + ')');
  ok(s1.file === 'short.m4a' && s1.rev === s0.rev && s1.stored === s0.stored && s1.secs === 40, 'the track keeps its file, its revision and its length (' + JSON.stringify(s1) + ')');
  ok(!s1.original && !s1.kept, 'and no original was put beside it');
  ok((await log(/“short”: the converted file came out shorter than the original .*it stays as it was/)).length === 1, 'the log says so too');

  await make('cut', 'cut.m4a', 0);
  const c0 = await track('cut'), saidC = await convert('cut'), c1 = await track('cut');
  ok(/Keep the originals\?/.test(saidC) && c1.file === 'cut.mp3' && c1.rev !== c0.rev && c1.secs === 7, 'a track with no length yet is converted whatever comes (' + JSON.stringify(c1) + ')');
  const noted = await log(/“cut” was converted and is 0:07 long, where its file says 0:40/);
  ok(noted.length === 1, 'and the log says its file says it is longer (' + JSON.stringify(noted) + ')');
  ok((await log(/“whole”/)).length === 0, 'nothing is said of the one that came out whole');
  await b.close();
  try{ fs.rmSync(tmp, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

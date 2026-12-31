// A measurement for desktop/AUDIT-data-safety.md (finding F1), not a guard:
// it shows what the code does today, and FAILs while the fault is there.
//
// In the desktop and mobile apps a long recording is read where it lies
// (a DiskBlob: a path and offsets, not the bytes). A details rewrite builds
// "the new tag, then the old file from byte N on", and the app copies that
// stretch on disk when the write runs. Nothing keeps two rewrites of one
// track apart. When a second one starts before the first has finished, and
// the file keeps its path (a picture came or changed; the name didn't), the
// second copies its stretch out of the FIRST one's result: the offsets are
// the old file's. The size comes out as expected, so every check passes.
//
// Here: an MP3 of about 3 MB (read where it lies from 1 MB in this test)
// gets a picture, and its details are written twice at once. Then the same
// with the two writes one after the other, which is sound.
//   cd tests/safety; node rewritetwice.js   (with tests/serve.sh running, and CHROME set)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, '..', 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-rewritetwice-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
ff('-f', 'lavfi', '-i', 'sine=f=300:d=95', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=Long', '-metadata', 'artist=Someone', path.join(tmp, 'long.mp3'));
ff('-f', 'lavfi', '-i', 'sine=f=300:d=95', '-ac', '2', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-metadata', 'title=Long', '-metadata', 'artist=Someone', path.join(tmp, 'long.m4a'));
const decodeErrors = f=>{ const r = require('child_process').spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-'], {encoding: 'utf8'}); return String(r.stderr || '').trim().split('\n').filter(Boolean).length + (r.status ? 1 : 0); }; // (ffmpeg says what's wrong on stderr, and still ends with 0)
// A picture of about 300 KB (noise doesn't compress).
ff('-f', 'lavfi', '-i', 'nullsrc=s=640x640,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '2', path.join(tmp, 'cover.jpg'));
const duration = f=> Number(JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', f])).format.duration);
const id3End = b=> b.slice(0, 3).toString('latin1') === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + ((b[5] & 0x10) ? 10 : 0) : 0;

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', async d=> d.accept());
  await p.evaluateOnNewDocument((shell)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 1048576; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1500);

  const mp3 = fs.readFileSync(path.join(tmp, 'long.mp3')), jpg = fs.readFileSync(path.join(tmp, 'cover.jpg'));
  const run = (id, together, src, file, type)=> p.evaluate(async(mp3, jpg, id, together, file, type)=>{
    const D = window.__disk, R = window.__dbg.getRoot();
    const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
    const bytes = un(mp3);
    R.library.push({id, name: 'Long ' + id, artist: 'Someone', filename: file, fileSize: bytes.length, addedAt: Date.now(), fileTags: {name: 'Long ' + id, artist: 'Someone', album: null, trackNo: null, art: null}});
    await D.idbPut('audio', {id, blob: new File([bytes], file, {type})});
    await window.__dbg.saveState();
    const out = {diskBlob: ((await D.idbGet('audio', id)) || {}).blob instanceof D.DiskBlob};
    // A picture for it: as when one is chosen here, or comes from another device.
    await D.idbPut('artwork', {id, blob: new Blob([un(jpg)], {type: 'image/jpeg'})});
    R.library.find(t=> t.id === id).hasArtwork = true;
    if(together){ const a = D.rewriteFileTagsIfPossible(id), c = D.rewriteFileTagsIfPossible(id); out.first = await a; out.second = await c; }
    else { out.first = await D.rewriteFileTagsIfPossible(id); out.second = await D.rewriteFileTagsIfPossible(id); }
    const after = await D.idbGet('audio', id);
    out.size = after.blob.size; const tr = R.library.find(t=> t.id === id); out.sizeHere = window.__here ? window.__here.size(tr) : tr.fileSize; // (trackSizeHere from 2.17.005; before it, fileSize)
    const u = new Uint8Array(await after.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    out.b64 = btoa(s);
    return out;
  }, (src || mp3).toString('base64'), jpg.toString('base64'), id, together, file || 'long.mp3', type || 'audio/mpeg');

  const sound = mp3.subarray(id3End(mp3));
  const look = (label, r)=>{
    const got = Buffer.from(r.b64, 'base64'), f = path.join(tmp, label + '.mp3'); fs.writeFileSync(f, got);
    const after = got.subarray(id3End(got)), same = after.equals(sound);
    let lost = 0; if(!same){ const at = after.indexOf(sound.subarray(0, 4096)); lost = at < 0 ? -1 : at; }
    return {got, same, lost, dur: duration(f)};
  };
  const d0 = duration(path.join(tmp, 'long.mp3'));

  let r = await run('one', false), x = look('one-after-the-other', r);
  ok(r.diskBlob && r.first && !r.second, 'one after the other: the file is read where it lies; the first write puts the picture in, the second finds nothing to do');
  ok(x.same, 'one after the other: the sound after the tag is the old file\'s, byte for byte (' + x.dur.toFixed(1) + ' s of ' + d0.toFixed(1) + ' s)');

  r = await run('two', true); x = look('both-at-once', r);
  console.log('     both at once: first ' + r.first + ', second ' + r.second + '; the file is ' + r.size + ' bytes, the library says ' + r.sizeHere + '; picture ' + jpg.length + ' bytes');
  ok(r.size === r.sizeHere, 'both at once: the size is the one expected, so the size check passes (' + r.size + ')');
  ok(x.same, 'both at once: the sound after the tag is the old file\'s, byte for byte'
    + (x.same ? '' : ' [it is not: ' + (x.lost > 0 ? x.lost + ' bytes that are not sound come first, and as many are missing from the end' : 'the old sound\'s beginning isn\'t found after the tag') + '; ffprobe: ' + x.dur.toFixed(1) + ' s of ' + d0.toFixed(1) + ' s]'));

  // The same with an M4A, whose index (before the sound here) says where each piece of sound lies.
  const m4a = fs.readFileSync(path.join(tmp, 'long.m4a'));
  r = await run('m4a-one', false, m4a, 'long.m4a', 'audio/mp4'); fs.writeFileSync(path.join(tmp, 'm1.m4a'), Buffer.from(r.b64, 'base64'));
  ok(r.diskBlob && r.first && decodeErrors(path.join(tmp, 'm1.m4a')) === 0, 'M4A, one after the other: written, and it decodes with no error');
  r = await run('m4a-two', true, m4a, 'long.m4a', 'audio/mp4'); fs.writeFileSync(path.join(tmp, 'm2.m4a'), Buffer.from(r.b64, 'base64'));
  const bad = decodeErrors(path.join(tmp, 'm2.m4a'));
  console.log('     M4A, both at once: first ' + r.first + ', second ' + r.second + '; the file is ' + r.size + ' bytes, the library says ' + r.sizeHere);
  ok(bad === 0, 'M4A, both at once: it decodes with no error' + (bad ? ' [it does not: ffmpeg reports ' + bad + ' lines of errors decoding it]' : ''));

  if(process.env.KEEP) console.log('kept: ' + tmp); else fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

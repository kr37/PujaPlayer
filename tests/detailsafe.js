// A details write keeps a recording's sound, whatever else goes on at the
// same time (2.17.010 to .012; desktop/AUDIT-data-safety.md, F1 and its
// fixes 1 to 3). Through the stand-in shell, with recordings read where they
// lie from 1 MB:
//  A. two writes of one track begun together (MP3, M4A): the second waits,
//     and the sound is the old file's;
//  B. the library's renaming of its files asked for while a write waits:
//     an album renamed, and two tracks of one title exchanging numbers;
//  C. the same exchange with the rename asked for first, the writes a
//     little after it;
//  D. a file read where it lies refuses a read of a megabyte or more once
//     its file was replaced;
//  E. a copy on the disk that goes wrong (the shell's, made to here): the
//     write notices by the sound, puts the old file back where it can, and
//     says so in the log.
// It began as tests/safety/rewritetwice.js and renamequeued.js, which showed
// A and B failing before the fixes.
//   node detailsafe.js   (with tests/serve.sh running, and CHROME set)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync, spawnSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-detailsafe-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
// Two recordings of one title and length, told apart by ear: 300 Hz and 900 Hz.
for(const [n, hz] of [['a', 300], ['b', 900]]) ff('-f', 'lavfi', '-i', 'sine=f=' + hz + ':d=95', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=Dedication', '-metadata', 'artist=Someone', path.join(tmp, n + '.mp3'));
ff('-f', 'lavfi', '-i', 'sine=f=300:d=95', '-ac', '2', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-metadata', 'title=Dedication', '-metadata', 'artist=Someone', path.join(tmp, 'a.m4a'));
// A picture of about 300 KB (noise doesn't compress).
ff('-f', 'lavfi', '-i', 'nullsrc=s=640x640,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '2', path.join(tmp, 'cover.jpg'));
// (ffmpeg says what's wrong on stderr, and still ends with 0.)
const decodeErrors = f=>{ const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-'], {encoding: 'utf8'}); return String(r.stderr || '').trim().split('\n').filter(Boolean).length + (r.status ? 1 : 0); };
const id3End = b=> b.slice(0, 3).toString('latin1') === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + ((b[5] & 0x10) ? 10 : 0) : 0;
const tagsOf = (b64, ext)=>{ const f = path.join(tmp, 'o.' + (ext || 'mp3')); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return (JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=title,album,track', '-of', 'json', f])).format.tags) || {}; };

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
  const A = fs.readFileSync(path.join(tmp, 'a.mp3')), B = fs.readFileSync(path.join(tmp, 'b.mp3')), M = fs.readFileSync(path.join(tmp, 'a.m4a')), J = fs.readFileSync(path.join(tmp, 'cover.jpg'));
  const snd = buf=> buf.subarray(id3End(buf));
  const whose = b64=>{ const s = snd(Buffer.from(b64, 'base64')); return s.equals(snd(A)) ? 'A' : s.equals(snd(B)) ? 'B' : 'neither'; };

  // The helpers every part uses, kept in the page.
  await p.evaluate((a64, b64, m64, j64)=>{
    const D = window.__disk, R = window.__dbg.getRoot();
    const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
    const T = window.__t = {D, R, S: D.libStore(), a: un(a64), b: un(b64), m: un(m64), j: un(j64)};
    T.add = async (id, no, bytes, album, file, type)=>{
      R.library.push({id, name: 'Dedication', artist: 'Someone', album, trackNo: no, filename: file || 'x.mp3', fileSize: bytes.length, addedAt: Date.now(), fileTags: {name: 'Dedication', artist: 'Someone', album: null, trackNo: null, art: null}});
      await D.idbPut('audio', {id, blob: new File([bytes], file || 'x.mp3', {type: type || 'audio/mpeg'})});
    };
    T.settle = async ()=>{ await window.__dbg.saveState(); await T.S.renameRecordings(); };
    T.enc = u=>{ let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    T.fileOf = async id=> T.enc(new Uint8Array(await (await D.idbGet('audio', id)).blob.arrayBuffer()));
    T.tr = id=> R.library.find(t=> t.id === id);
    T.picture = async id=>{ await D.idbPut('artwork', {id, blob: new Blob([T.j], {type: 'image/jpeg'})}); T.tr(id).hasArtwork = true; };
    T.wait = ms=> new Promise(r=> setTimeout(r, ms));
    T.log = ()=> JSON.stringify(window.__dlogs.bg());
  }, A.toString('base64'), B.toString('base64'), M.toString('base64'), J.toString('base64'));

  // ---- A. Two writes of one track at once.
  let r = await p.evaluate(async()=>{
    const T = window.__t, D = T.D, out = {};
    await T.add('a1', 1, T.a, 'Twice'); await T.add('a2', 2, T.m, 'Twice', 'x.m4a', 'audio/mp4'); await T.settle();
    out.disk = (await D.idbGet('audio', 'a1')).blob instanceof D.DiskBlob;
    for(const id of ['a1', 'a2']){
      await T.picture(id);
      const calls = {}; const real = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = (cmd, ...rest)=>{ calls[cmd] = (calls[cmd] || 0) + 1; return real(cmd, ...rest); };
      const w1 = D.rewriteFileTagsIfPossible(id), w2 = D.rewriteFileTagsIfPossible(id);
      out[id] = [await w1, await w2]; window.__TAURI_INTERNALS__.invoke = real;
      out[id + 'calls'] = calls; out[id + 'file'] = await T.fileOf(id);
    }
    return out;
  });
  ok(r.disk, 'A. the recordings are read where they lie');
  ok(r.a1[0] === true && r.a1[1] === false && whose(r.a1file) === 'A', 'A. MP3, two writes at once: the first writes the picture in, the second waits and finds it there; the sound is the old file\'s, byte for byte [' + r.a1 + ', ' + whose(r.a1file) + ']');
  fs.writeFileSync(path.join(tmp, 'a2.m4a'), Buffer.from(r.a2file, 'base64'));
  const bad = decodeErrors(path.join(tmp, 'a2.m4a'));
  ok(r.a2[0] === true && r.a2[1] === false && bad === 0, 'A. M4A, two writes at once: written once, and it decodes with no error [' + r.a2 + '; ' + bad + ' lines of errors]');
  console.log('     the shell\'s calls for the two (one write, one look): MP3 ' + JSON.stringify(r.a1calls) + '; M4A ' + JSON.stringify(r.a2calls));

  // ---- B. The rename asked for while a write waits its turn.
  r = await p.evaluate(async()=>{
    const T = window.__t, D = T.D, S = T.S, out = {};
    await T.add('solo', 1, T.a, 'Prayers'); await T.settle();
    out.soloPath0 = (await S.recordingPaths()).solo;
    T.tr('solo').album = 'Prayers for peace';
    const w1 = D.rewriteFileTagsIfPossible('solo'), mv1 = S.renameRecordings();
    out.soloWrote = await w1; await mv1;
    out.soloPath1 = (await S.recordingPaths()).solo; out.solo = await T.fileOf('solo');
    await T.add('one', 1, T.a, 'Evening'); await T.add('two', 2, T.b, 'Evening'); await T.settle();
    T.tr('one').trackNo = 2; T.tr('two').trackNo = 1;
    const w2 = D.rewriteFileTagsIfPossible('one'), mv2 = S.renameRecordings();
    out.oneWrote = await w2; await mv2;
    out.one = await T.fileOf('one'); out.two = await T.fileOf('two');
    out.paths = await S.recordingPaths();
    return out;
  });
  ok(r.soloWrote === true && tagsOf(r.solo).album === 'Prayers for peace' && whose(r.solo) === 'A' && /Prayers for peace\//.test(r.soloPath1), 'B. an album renamed, the rename asked for at once: the write gives the file its new details and its new folder; the sound is its own [' + r.soloPath0 + ' -> ' + r.soloPath1 + ']');
  ok(r.oneWrote === true && whose(r.one) === 'A' && whose(r.two) === 'B', 'B. two tracks of one title exchange numbers: each still holds its own sound [one: ' + whose(r.one) + ', two: ' + whose(r.two) + ']');
  ok(tagsOf(r.one).track === '2' && /\/02 Dedication/.test(r.paths.one), 'B. and the one written says its new number, under its new name [' + r.paths.one + ']');

  // ---- C. The rename first, the writes a little after it.
  for(const g of [0, 3, 10, 30]){
    r = await p.evaluate(async(g)=>{
      const T = window.__t, D = T.D, S = T.S, out = {}, x = 'c' + g + 'x', y = 'c' + g + 'y';
      await T.add(x, 1, T.a, 'Later ' + g); await T.add(y, 2, T.b, 'Later ' + g); await T.settle();
      T.tr(x).trackNo = 2; T.tr(y).trackNo = 1;
      const mv = S.renameRecordings(); await T.wait(g);
      const wx = D.rewriteFileTagsIfPossible(x), wy = D.rewriteFileTagsIfPossible(y);
      out.wrote = [await wx, await wy]; await mv; await S.renameRecordings();
      out.x = await T.fileOf(x); out.y = await T.fileOf(y);
      return out;
    }, g);
    ok(r.wrote[0] === true && r.wrote[1] === true && whose(r.x) === 'A' && whose(r.y) === 'B' && tagsOf(r.x).track === '2' && tagsOf(r.y).track === '1',
      'C. the rename asked for ' + g + ' ms before the two writes: both written, each its own sound and its new number [' + r.wrote + '; ' + whose(r.x) + ' ' + tagsOf(r.x).track + ', ' + whose(r.y) + ' ' + tagsOf(r.y).track + ']');
  }

  // ---- D. A file read where it lies knows its file.
  r = await p.evaluate(async()=>{
    const T = window.__t, D = T.D, out = {};
    await T.add('d', 1, T.a, 'Knows'); await T.settle();
    const old = (await D.idbGet('audio', 'd')).blob; out.disk = old instanceof D.DiskBlob;
    out.first = (await old.slice(0, 3).arrayBuffer()).byteLength;
    await T.picture('d'); out.wrote = await D.rewriteFileTagsIfPossible('d'); // the same name: the file is replaced where it lies
    try{ await old.slice(0, 1048576).arrayBuffer(); out.read = 'read'; }catch(e){ out.read = e.message; out.flag = !!e.fileChanged; }
    try{ await old.arrayBuffer(); out.whole = 'read'; }catch(e){ out.whole = e.message; }
    out.small = (await old.slice(0, 100).arrayBuffer()).byteLength; // (a few bytes: not asked, DISK_STILL_MIN)
    const now = (await D.idbGet('audio', 'd')).blob; out.now = (await now.slice(0, 3).arrayBuffer()).byteLength;
    // The same size, written again (other bytes): the disk's time says so.
    await T.wait(50);
    const bytes = new Uint8Array(await now.arrayBuffer()); bytes.reverse();
    await window.__TAURI_INTERNALS__.invoke('fs_write', bytes, {headers: {'p37-root': encodeURIComponent(now.p37root), 'p37-path': encodeURIComponent(now.p37path)}});
    try{ await now.slice(0, 2097152).arrayBuffer(); out.same = 'read'; }catch(e){ out.same = e.message; }
    return out;
  });
  ok(r.disk && r.first === 3 && r.wrote === true, 'D. a recording read where it lies; then its details are written, and the file replaced');
  ok(/the file changed while it was read/.test(r.read) && r.flag && /the file changed while it was read/.test(r.whole), 'D. what was held from before refuses to read, a megabyte or the whole [' + r.read + ']');
  ok(r.now === 3, 'D. read afresh, it reads');
  ok(/written since/.test(r.same), 'D. a file of the same size written again: refused by the disk\'s time [' + r.same + ']');

  // ---- E. A copy on the disk that goes wrong.
  r = await p.evaluate(async()=>{
    const T = window.__t, D = T.D, S = T.S, out = {};
    await T.add('e1', 1, T.a, 'Wrong'); await T.add('e2', 2, T.a, 'Wrong'); await T.add('e3', 3, T.b, 'Wrong'); await T.settle();
    // The shell's next copy of a long stretch takes it from another file of the same length: the size is right, the sound isn't.
    const other = (await S.recordingPaths()).e3;
    const real = window.__TAURI_INTERNALS__.invoke; let armed = false;
    window.__TAURI_INTERNALS__.invoke = (cmd, args, ...rest)=>{
      if(armed && cmd === 'fs_append_range' && args.end - args.start > 500000){ armed = false; args = Object.assign({}, args, {from: other}); }
      return real(cmd, args, ...rest);
    };
    // A new title: the new file gets a new name, and the old one still lies under its own.
    T.tr('e1').name = 'Dedication prayer'; armed = true;
    out.e1 = await D.rewriteFileTagsIfPossible('e1'); out.e1armed = armed;
    out.e1file = await T.fileOf('e1'); out.e1path = (await S.recordingPaths()).e1;
    // A picture: the same name, so the old file is gone once the new one is in.
    await T.picture('e2'); armed = true;
    out.e2 = await D.rewriteFileTagsIfPossible('e2'); out.e2armed = armed;
    window.__TAURI_INTERNALS__.invoke = real;
    out.damaged = window.__dmg.ids(); out.log = T.log();
    return out;
  });
  ok(r.e1 === false && r.e1armed === false, 'E. a new title, and the copy went wrong: the write says it wasn\'t written');
  ok(whose(r.e1file) === 'A' && tagsOf(r.e1file).title === 'Dedication', 'E. the old file was put back: its own sound, its old title inside [' + whose(r.e1file) + ', "' + tagsOf(r.e1file).title + '", ' + r.e1path + ']');
  ok(/weren't written into its file: the file written doesn't hold the same sound as before; the old file was put back/.test(r.log), 'E. and the log says so');
  ok(r.e2 === false && r.e2armed === false && r.damaged.includes('e2') && !r.damaged.includes('e1'), 'E. a picture (the same name, the old file gone): not written, and the recording is noted as damaged [' + r.damaged + ']');
  ok(/the old file is gone, so this recording is to be imported or downloaded again/.test(r.log), 'E. and the log says that too');

  if(process.env.KEEP) console.log('kept: ' + tmp); else fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

// A measurement for desktop/AUDIT-data-safety.md (F1, "and a rename"), not a
// guard: it shows what the code does today, and FAILs while the fault is there.
//
// A folder library renames its files to follow the details, 2.5 s after a
// save (scheduleRecordingRenames), under the same lock a details write waits
// for. A details write of a recording read where it lies has by then read
// where its sound lies, as a path and offsets. When the rename pass runs
// between that reading and the write (many long recordings changed at once,
// or a slow disk), the write copies from the old path:
//  - nothing there any more: the write fails, and the file keeps its old
//    details (said only in the console);
//  - another track's file there by now (two tracks of one title whose numbers
//    were exchanged): that track's sound is copied into this one's file.
// GAP is the time in ms between the write's beginning and the rename being
// asked for: 0 by default (the fault shows, here up to about 100); with
// GAP=300 the write has the lock first, and all is sound.
//   cd tests/safety; node renamequeued.js   (with tests/serve.sh running, and CHROME set)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, '..', 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-renamequeued-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
// Two recordings of one title and length, told apart by ear: 300 Hz and 900 Hz.
for(const [n, hz] of [['a', 300], ['b', 900]]) ff('-f', 'lavfi', '-i', 'sine=f=' + hz + ':d=95', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=Dedication', '-metadata', 'artist=Someone', '-metadata', 'album=Prayers', path.join(tmp, n + '.mp3'));
const id3End = b=> b.slice(0, 3).toString('latin1') === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + ((b[5] & 0x10) ? 10 : 0) : 0;
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  const warned = []; p.on('console', m=>{ if(/Could not rewrite tags/.test(m.text())) warned.push(m.text()); });
  p.on('dialog', async d=> d.accept());
  await p.evaluateOnNewDocument((shell, gapMs)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 1048576; window.__gap = gapMs; (0, eval)(shell); }, SHELL, Number(process.env.GAP || 0));
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1500);
  const A = fs.readFileSync(path.join(tmp, 'a.mp3')), B = fs.readFileSync(path.join(tmp, 'b.mp3'));
  const r = await p.evaluate(async(a64, b64)=>{
    const D = window.__disk, R = window.__dbg.getRoot(), S = D.libStore();
    const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
    const out = {};
    const add = async (id, no, bytes, album)=>{
      R.library.push({id, name: 'Dedication', artist: 'Someone', album, trackNo: no, filename: 'x.mp3', fileSize: bytes.length, addedAt: Date.now(), fileTags: {name: 'Dedication', artist: 'Someone', album, trackNo: null, art: null}});
      await D.idbPut('audio', {id, blob: new File([bytes], 'x.mp3', {type: 'audio/mpeg'})});
    };
    const enc = u=>{ let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const fileOf = async id=> enc(new Uint8Array(await (await D.idbGet('audio', id)).blob.arrayBuffer()));
    const tr = id=> R.library.find(t=> t.id === id);
    const gap = ()=> new Promise(r=> setTimeout(r, window.__gap));
    // 1. An album's name changed: the rename pass runs before the queued write.
    await add('solo', 1, un(a64), 'Prayers');
    await window.__dbg.saveState(); await S.renameRecordings();
    out.soloPath0 = (await S.recordingPaths()).solo;
    tr('solo').album = 'Prayers for peace';
    const w1 = D.rewriteFileTagsIfPossible('solo'); await gap(); // the rename is asked for while the write is still reading the file
    const moved1 = S.renameRecordings();
    out.soloWrote = await w1; await moved1;
    out.soloPath1 = (await S.recordingPaths()).solo;
    out.solo = await fileOf('solo');
    // 2. Two tracks of one title exchange their numbers.
    await add('one', 1, un(a64), 'Evening'); await add('two', 2, un(b64), 'Evening');
    await window.__dbg.saveState(); await S.renameRecordings();
    out.paths0 = await S.recordingPaths();
    tr('one').trackNo = 2; tr('two').trackNo = 1;
    const w2 = D.rewriteFileTagsIfPossible('one'); await gap();
    const moved2 = S.renameRecordings();
    out.oneWrote = await w2; await moved2;
    out.paths1 = await S.recordingPaths();
    out.one = await fileOf('one'); out.two = await fileOf('two');
    return out;
  }, A.toString('base64'), B.toString('base64'));
  const snd = buf=> buf.subarray(id3End(buf));
  const whose = b64=>{ const s = snd(Buffer.from(b64, 'base64')); const k = s.subarray(0, 200000); return k.equals(snd(A).subarray(0, 200000)) ? 'its own (300 Hz)' : k.equals(snd(B).subarray(0, 200000)) ? "the OTHER track's (900 Hz)" : 'neither'; };
  const title = b64=>{ const f = path.join(tmp, 'o.mp3'); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=album,track', '-of', 'json', f])).format.tags; };
  console.log('     1. album changed: ' + r.soloPath0 + ' -> ' + r.soloPath1 + '; written: ' + r.soloWrote + '; the file says ' + JSON.stringify(title(r.solo)));
  ok(r.soloWrote && title(r.solo).album === 'Prayers for peace', '1. the file moved to its new album\'s folder says the new album' + (r.soloWrote ? '' : ' [it does not: the write failed (' + (warned[0] || '').slice(0, 140) + '), and only the console says so]'));
  ok(whose(r.solo) === 'its own (300 Hz)', '1. and its sound is its own');
  console.log('     2. numbers exchanged: one ' + r.paths0.one + ' -> ' + r.paths1.one + ', two ' + r.paths0.two + ' -> ' + r.paths1.two + '; written: ' + r.oneWrote);
  ok(whose(r.one) === 'its own (300 Hz)', '2. track "one" still holds its own sound [it holds ' + whose(r.one) + ']');
  ok(whose(r.two) === "the OTHER track's (900 Hz)" , '2. track "two" still holds its own sound (the 900 Hz one)');
  if(process.env.KEEP) console.log('kept: ' + tmp); else fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

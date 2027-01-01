// A measurement for desktop/AUDIT-data-safety.md ("After reading the
// conversation that built it"), not a guard: it has no pass or fail.
//
// Since 2.17.003 each device writes a change of details into its own copy of
// a recording. kr37 asked (31 Dec 2026) whether the devices' files then end
// up the same, byte for byte. Here five "devices" start from one file and
// reach the same details by different roads: at once (twice, some seconds
// apart), with the album first wrong, with a long title put right again, and
// with the picture before the rest. It prints each file's size and a hash.
// As measured: the writer gives the same bytes for the same road; another
// road can give other bytes (the fields in another order; a field that never
// changed kept as its first writer wrote it). The sound is the same in all.
//   cd tests/safety; node samebytes.js   (with tests/serve.sh running, and CHROME set; about 2 minutes)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, '..', 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };


const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-samebytes-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
ff('-f', 'lavfi', '-i', 'sine=f=300:d=95', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '256k', '-metadata', 'title=Long', '-metadata', 'artist=Someone', path.join(tmp, 'long.mp3'));
ff('-f', 'lavfi', '-i', 'sine=f=300:d=95', '-ac', '2', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-metadata', 'title=Long', '-metadata', 'artist=Someone', path.join(tmp, 'long.m4a'));
ff('-f', 'lavfi', '-i', 'sine=f=300:d=40', '-ac', '2', '-c:a', 'flac', '-metadata', 'title=Long', '-metadata', 'artist=Someone', path.join(tmp, 'long.flac'));
ff('-f', 'lavfi', '-i', 'nullsrc=s=640x640,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '2', path.join(tmp, 'cover.jpg'));
const sha = b=> require('crypto').createHash('sha1').update(b).digest('hex').slice(0, 12);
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


  const jpg = fs.readFileSync(path.join(tmp, 'cover.jpg')).toString('base64');
  // steps: a list of changes, each followed by one details write. {album, name, art}
  const device = (id, src, file, type, steps)=> p.evaluate(async(src, jpg, id, file, type, steps)=>{
    const D = window.__disk, R = window.__dbg.getRoot();
    const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
    const wait = ms=> new Promise(r=> setTimeout(r, ms));
    const bytes = un(src);
    R.library.push({id, name: 'Long', artist: 'Someone', filename: file, fileSize: bytes.length, addedAt: Date.now(), fileTags: {name: 'Long', artist: 'Someone', album: null, trackNo: null, art: null}});
    await D.idbPut('audio', {id, blob: new File([bytes], file, {type})});
    await window.__dbg.saveState();
    const wrote = [];
    for(const st of steps){
      const tr = R.library.find(t=> t.id === id);
      if(st.album !== undefined) tr.album = st.album;
      if(st.name !== undefined) tr.name = st.name;
      if(st.art){ await D.idbPut('artwork', {id, blob: new Blob([un(jpg)], {type: 'image/jpeg'})}); tr.hasArtwork = true; }
      wrote.push(await D.rewriteFileTagsIfPossible(id));
      await wait(3200); // the rename that follows a save is over before the next write
    }
    const after = await D.idbGet('audio', id);
    const u = new Uint8Array(await after.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return {wrote, b64: btoa(s), disk: after.blob instanceof D.DiskBlob};
  }, src.toString('base64'), jpg, id, file, type, steps);

  const END = {album: 'Teachings 2026', name: 'Long'};
  for(const [file, type] of [['long.mp3', 'audio/mpeg'], ['long.m4a', 'audio/mp4'], ['long.flac', 'audio/flac']]){
    const src = fs.readFileSync(path.join(tmp, file)), k = file.split('.')[1];
    const cases = [
      ['once',                 [Object.assign({art: true}, END)]],
      ['once, later',          [Object.assign({art: true}, END)]],
      ['album first wrong',    [{album: 'Teachings'}, Object.assign({art: true}, END)]],
      ['long title, then back',[{album: 'Teachings 2026', name: 'Long, with a much longer title that was typed by mistake and then put right again'}, Object.assign({art: true}, END)]],
      ['picture, then details',[{art: true}, END]],
    ];
    const got = [];
    for(let i = 0; i < cases.length; i++){
      const r = await device(k + i, src, file, type, cases[i][1]);
      const bytes = Buffer.from(r.b64, 'base64'); fs.writeFileSync(path.join(tmp, k + i + '.' + k), bytes);
      got.push({label: cases[i][0], bytes, wrote: r.wrote, disk: r.disk});
    }
    console.log(k.toUpperCase() + ' (original ' + src.length + ' bytes, read where it lies: ' + got[0].disk + ')');
    for(const g of got) console.log('   ' + g.label.padEnd(24) + String(g.bytes.length).padStart(9) + ' bytes  ' + sha(g.bytes) + '  writes: ' + JSON.stringify(g.wrote) + (g.bytes.equals(got[0].bytes) ? '  = the first' : '  DIFFERS from the first'));
  }
  if(process.env.KEEP) console.log('kept: ' + tmp); else fs.rmSync(tmp, {recursive: true, force: true});
  await b.close();
})();

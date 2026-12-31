// Sending a big recording in pieces (1.4.187): Safari on the Mac mini
// couldn't send 1.35 GB in one request. Pieces are made small here
// (window.__pieceUpMin / __pieceUpBytes) so a 1.3 MB track goes in 21.
// Checks: it goes up in pieces (PUT …&at=N&total=T), the server puts them
// together byte for byte with nothing left behind; one piece lost on the way
// is sent again and the upload carries on; small files still go whole.
// Whose part it is (2.17.005: two devices' copies of one revision are no
// longer the same bytes): this device's pieces never join a part begun
// from another copy, with a server that keeps the copy's mark and with an
// older one that doesn't.
//   node piecesup.js "<join code>"
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php';
const LIB = CODE.split(' ')[0], DATA = path.join(__dirname, 'syncdata', LIB);
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const STARTER = fs.readFileSync(path.join(__dirname, 'fixtures', 'starter.mp3'));
const TONE = fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3'));
const waitIdle = async (p)=>{ for(let k=0;k<400;k++){ const s = await p.evaluate(()=>({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending()||{audio:{}}).audio).length})); if(s.st!=='syncing' && !s.tr) return s; await sleep(250); } return 'timeout'; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.dismiss(); });
  await p.evaluateOnNewDocument(()=>{ window.__pieceUpMin = 300000; window.__pieceUpBytes = 65536; window.__noAutoConverter = true; });
  // Watch the uploads; lose the 6th piece once (the connection drops).
  const puts = [], marks = []; let dropped = false;
  await p.setRequestInterception(true);
  p.on('request', r=>{
    const u = r.url();
    if(!(u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1'))) return r.abort();
    if(r.method() === 'PUT' && /op=file/.test(u) && /kind=audio/.test(u)){
      const at = (u.match(/[?&]at=(\d+)/) || [])[1];
      puts.push(at === undefined ? 'whole' : Number(at)); if(at !== undefined) marks.push((u.match(/[?&]mark=([a-f0-9]+)/) || [])[1] || '');
      if(at !== undefined && Number(at) === 5 * 65536 && !dropped){ dropped = true; return r.abort('connectionreset'); }
      // Each piece takes a moment, as on a real connection: this Mac sent all 21
      // faster than the bar's words are looked at (28 Dec 2026).
      if(at !== undefined){ setTimeout(()=> r.continue(), 150); return; }
    }
    r.continue();
  });
  await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
  await p.evaluate((a, c)=>{
    const mk = (b64, name)=>{ const f = new File([Uint8Array.from(atob(b64), x=>x.charCodeAt(0))], name, {type:'audio/mpeg'}); Object.defineProperty(f, 'webkitRelativePath', {value: 'Set/' + name}); return f; };
    window.__dbg.bulkImportFolder([mk(a, 'big.mp3'), mk(c, 'small.mp3')]);
  }, STARTER.toString('base64'), TONE.toString('base64'));
  for(let i=0; i<60; i++){ await sleep(250); if(await p.$('#folderImportGo')) break; }
  await p.click('#folderImportGo').catch(()=>{});
  for(let i=0; i<120; i++){ await sleep(250); if(await p.evaluate(()=> window.__dbg.getRoot().library.length === 2 && !document.getElementById('bulkImportStatus'))) break; }
  await sleep(1200); await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  // The status bar while sending, sampled (2.9.003: what's left to send).
  await p.evaluate(()=>{ window.__barTexts = []; setInterval(()=>{ const el = document.getElementById('globalOperationBar'); const tx = el && el.innerText.replace(/\s+/g, ' ').trim(); if(tx && /sending/.test(tx) && window.__barTexts[window.__barTexts.length - 1] !== tx) window.__barTexts.push(tx); }, 50); });
  await p.evaluate((c, u)=> window.__dbg3.join(u, c, 'Mac mini'), CODE, URL_SYNC);
  await waitIdle(p); await sleep(1500); await waitIdle(p);
  const bars = await p.evaluate(()=> window.__barTexts);
  const toGo = bars.map(x=> (x.match(/(\d+) KB to go\./) || [])[1]).filter(Boolean).map(Number);
  ok(toGo.length >= 3 && toGo[1] < toGo[0] && bars.some(x=> /until it finishes\. 1 MB to go\./.test(x)), 'the status bar says how much is left to send, counting down as pieces go (up again for the piece sent twice) (' + toGo.slice(0, 4).join(', ') + ' … ' + toGo.slice(-2).join(', ') + ' KB; e.g. "' + (bars.find(x=> /to go/.test(x)) || bars[0] || '') + '")');
  // What the page stored, and what the server now has.
  const tracks = await p.evaluate(async()=> Promise.all(window.__dbg.getRoot().library.map(async t=>{
    const blob = await window.__dmg.get(t.id);
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b=> b.toString(16).padStart(2, '0')).join('');
    return {id: t.id, rev: t.audioRev, name: t.filename, size: blob.size, sha};
  })));
  const big = tracks.find(t=> t.size > 300000), small = tracks.find(t=> t.size <= 300000);
  const pieces = puts.filter(x=> typeof x === 'number');
  ok(big && pieces.length >= Math.ceil(big.size / 65536) && pieces[0] === 0, 'the big one went up in pieces (' + pieces.length + ' requests for ' + (big && Math.ceil(big.size / 65536)) + ' pieces)');
  ok(dropped && pieces.filter(x=> x === 5 * 65536).length === 2, 'the lost piece was sent again, and it carried on');
  ok(puts.includes('whole'), 'a small one still goes whole');
  const onServer = (t)=>{ const f = path.join(DATA, 'audio', t.id + '.' + (t.rev || '0')); return fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null; };
  ok(big && onServer(big) === big.sha, 'the server put it together byte for byte');
  ok(small && onServer(small) === small.sha, 'and the small one too');
  const leftNow = ()=> fs.readdirSync(path.join(DATA, 'audio')).filter(n=> /\.(part|partlock|partmark|tmp)$/.test(n));
  const left = leftNow();
  ok(left.length === 0, 'nothing left half-sent on the server (' + left.join(', ') + ')');

  // ---- Whose part it is (2.17.005).
  const bgLog = ()=> p.evaluate(()=> JSON.parse(localStorage.getItem('37player.backgroundLog') || '[]').map(e=> e.l || e).join('\n'));
  const syncNow = async ()=>{ await p.evaluate(()=> window.__dbg3.sync()); await sleep(1500); await waitIdle(p); await sleep(1000); await waitIdle(p); };
  // The big recording replaced (a new revision to send), n junk bytes more each time.
  const replace = async n=>{
    const bytes = Buffer.concat([STARTER, Buffer.alloc(n, 7)]);
    const rev = await p.evaluate(async(id, b64)=>{ const blob = new Blob([Uint8Array.from(atob(b64), c=> c.charCodeAt(0))], {type: 'audio/mpeg'}); await window.__dmg.put(id, blob); const t = window.__dbg.getRoot().library.find(t=> t.id === id); t.fileSize = blob.size; await window.__dbg.saveState(); return t.audioRev; }, big.id, bytes.toString('base64'));
    return {bytes, rev, file: path.join(DATA, 'audio', big.id + '.' + rev), sha: crypto.createHash('sha256').update(bytes).digest('hex')};
  };
  const shaFile = f=> fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null;
  ok(marks.length > 0 && marks.every(m=> /^[a-f0-9]{16}$/.test(m)) && new Set(marks).size === 1, 'every piece names this device\'s copy by its mark (' + marks[0] + ')');
  // Another copy's part, still being added to: this device's waits.
  let r2 = await replace(1000);
  fs.writeFileSync(r2.file + '.part', Buffer.alloc(100000, 9)); fs.writeFileSync(r2.file + '.partmark', 'deadbeefdeadbeef');
  await syncNow();
  ok(!fs.existsSync(r2.file) && fs.statSync(r2.file + '.part').size === 100000 && /another copy of it is part-way up to the shared library; this device's waits for that one/.test(await bgLog()), 'another copy\'s part, still being added to: nothing of this device\'s joins it, and the log says it waits');
  // Left lying (its last piece long ago): begun afresh from this device's copy.
  const old = new Date(Date.now() - 3600e3); fs.utimesSync(r2.file + '.part', old, old);
  await syncNow();
  ok(shaFile(r2.file) === r2.sha && !leftNow().length, 'a part left lying is begun afresh: the server has this device\'s copy, byte for byte, and nothing half-sent');
  // A server from before 2.17.005 keeps no mark: a part there that this device didn't begin is left alone.
  await p.evaluate(()=>{ window.__noUploadMarks = true; });
  let r3 = await replace(2000);
  fs.writeFileSync(r3.file + '.part', Buffer.alloc(100000, 9));
  marks.length = 0; await syncNow();
  ok(!fs.existsSync(r3.file) && fs.statSync(r3.file + '.part').size === 100000 && marks.every(m=> m === '') && /older than 2\.17\.005, can't tell the copies apart/.test(await bgLog()), '[an older server] a part this device didn\'t begin is never added to, and the log says why');
  // One it began itself, from this very file, is carried on.
  fs.writeFileSync(r3.file + '.part', r3.bytes.slice(0, 2 * 65536));
  await p.evaluate(async(name, b64)=>{ await window.__upmark.note(name, await window.__upmark.mark(new Blob([Uint8Array.from(atob(b64), c=> c.charCodeAt(0))]))); }, big.id + '.' + r3.rev, r3.bytes.toString('base64'));
  puts.length = 0; await syncNow();
  const went = puts.filter(x=> typeof x === 'number');
  ok(shaFile(r3.file) === r3.sha && went[0] === 0 && went[1] === 2 * 65536 && !leftNow().length, '[an older server] a part this device began from this very file is carried on from where it stopped (' + went.slice(0, 3).join(', ') + ' …), and arrives byte for byte');
  ok(await p.evaluate(async name=> (await window.__upmark.note(name)) === undefined, big.id + '.' + r3.rev), '[an older server] and its note is gone once it is stored');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

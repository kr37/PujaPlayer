// The same sound with other details in the file is the same recording when
// a device joins (2.17.004; desktop/PLAN-details-alone.md, step 2). Until
// now joining compared whole files (the same size, the same first and last
// 64 KB), so a copy whose details another program had touched was
// downloaded again, or sent to every device as a newer revision.
//   1. Rejoining (sharedReconcileAudio): B leaves; A's copy of t1 gets
//      other details in its file (a new revision, another size); B rejoins.
//      B keeps its own file, takes A's revision, downloads nothing, and
//      says its own size apart from the shared one (sizeHere).
//   2. Joining with plain files (sharedAdoptSameFiles): C imports copies of
//      the same recordings with other details in the files, then joins:
//      both are kept as the shared library's tracks, nothing downloaded,
//      nothing sent.
//   3. A copy of another sound, of the same name and length, is still
//      "different": it isn't taken over.
//   node samesound.js "<join code>"
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php';
const LIB = CODE.split(' ')[0], DATA = path.join(__dirname, 'syncdata', LIB);
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const FILES = {t1: fs.readFileSync(path.join(__dirname, 'fixtures', 'starter.mp3')), t2: fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3')), t3: fs.readFileSync(path.join(__dirname, 'www', 'ten.mp3'))};
// An M4A, and the same sound as another program leaves it: its index moved
// in front of the sound, and a comment written into it.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-samesound-')), T = f=> path.join(tmp, f);
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
ff('-f', 'lavfi', '-i', 'sine=f=300:d=30', '-ac', '2', '-c:a', 'aac', '-b:a', '128k', T('t4.m4a'));
ff('-i', T('t4.m4a'), '-c', 'copy', '-movflags', '+faststart', '-metadata', 'comment=Tagged elsewhere, at some length, by another program', T('t4-other.m4a'));
const M4A = fs.readFileSync(T('t4.m4a')), M4A_OTHER = fs.readFileSync(T('t4-other.m4a'));
// The same sound with other details: the file's ID3 tag made `pad` bytes
// longer (padding after its frames, as tag editors leave), or a tag of
// padding alone put in front of a file that has none.
const syncsafe = n=> Buffer.from([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]);
function otherDetails(buf, pad){
  if(buf.slice(0, 3).toString('latin1') === 'ID3'){
    const size = (buf[6] << 21) | (buf[7] << 14) | (buf[8] << 7) | buf[9];
    return Buffer.concat([buf.slice(0, 6), syncsafe(size + pad), buf.slice(10, 10 + size), Buffer.alloc(pad), buf.slice(10 + size)]);
  }
  return Buffer.concat([Buffer.from('ID3\x03\x00\x00', 'latin1'), syncsafe(pad), Buffer.alloc(pad), buf]);
}
const waitIdle = async (p)=>{ for(let k=0;k<400;k++){ const s = await p.evaluate(()=>({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer})); if(s.st!=='syncing' && !s.tr) return s; await sleep(250); } return 'timeout'; };
const syncNow = async P=>{ await P.evaluate(()=> window.__dbg3.sync()); await sleep(1500); await waitIdle(P); };
const log = P=> P.evaluate(()=> JSON.parse(localStorage.getItem('37player.backgroundLog') || '[]').map(e=> e.l || e).join('\n'));
const downloads = {};
async function device(b, name){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=> console.log(name, 'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name, 'ALERT:', d.message()); d.dismiss(); });
  // Whole recordings fetched (a read of 64 KB or so is a comparison) and sent.
  downloads[name] = []; const small = r=>{ const m = /bytes=(\d+)-(\d+)/.exec(r.headers().range || ''); return !!m && m[2] - m[1] < 70000; };
  p.on('request', r=>{ const u = r.url(); if(/op=file/.test(u) && /kind=audio/.test(u) && !(r.method() === 'GET' && small(r)) && !/^(HEAD|OPTIONS)$/.test(r.method())) downloads[name].push(r.method() + ' ' + decodeURIComponent((/name=([^&]+)/.exec(u) || [])[1] || '')); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; await window.__dbg.saveState(); });
  return p;
}
const importSet = async (P, files, n)=>{
  await P.evaluate((f)=>{ const list = Object.entries(f).map(([k, b64])=>{ const name = /\./.test(k) ? k : k + '.mp3'; const x = new File([Uint8Array.from(atob(b64), c=>c.charCodeAt(0))], name, {type: /m4a$/.test(name) ? 'audio/mp4' : 'audio/mpeg'}); Object.defineProperty(x, 'webkitRelativePath', {value: 'Set/' + name}); return x; }); window.__dbg.bulkImportFolder(list); }, Object.fromEntries(Object.entries(files).map(([k, v])=> [k, v.toString('base64')])));
  for(let i=0; i<60; i++){ await sleep(250); if(await P.$('#folderImportGo')) break; }
  await P.click('#folderImportGo').catch(()=>{});
  for(let i=0; i<160; i++){ await sleep(250); if(await P.evaluate((n)=> window.__dbg.getRoot().library.length === n && !document.getElementById('bulkImportStatus'), n)) break; }
  await sleep(1500); await P.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
};
const sha = (p, id)=> p.evaluate(async(id)=>{ const b = await window.__dmg.get(id).catch(()=> null); if(!b) return null; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x=> x.toString(16).padStart(2, '0')).join(''); }, id);
const shaOf = buf=> crypto.createHash('sha256').update(buf).digest('hex');
const tracks = p=> p.evaluate(()=> Object.fromEntries(window.__dbg.getRoot().library.map(t=> [t.filename, {id: t.id, rev: t.audioRev, size: t.fileSize, here: window.__here.size(t), sizeHere: t.sizeHere, tagsHere: t.tagsHere || null, name: t.name}])));
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const A = await device(b, 'A');
  await importSet(A, Object.assign({'t4.m4a': M4A}, FILES), 4);
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await waitIdle(A); await sleep(1500); await waitIdle(A);
  const B = await device(b, 'B');
  await B.evaluate((c, u)=>{ window.__dbg3.join(u, c, 'Mac mini'); }, CODE, URL_SYNC);
  for(let k=0; k<40; k++){ if(await B.evaluate(()=> window.__radio('^Use the shared library here'))) break; await sleep(250); }
  await waitIdle(B); await sleep(2000); await waitIdle(B);
  const tA = await tracks(A), tB0 = await tracks(B);
  ok(Object.keys(tB0).length === 4 && await sha(B, tB0['t1.mp3'].id) === shaOf(FILES.t1) && await sha(B, tB0['t4.m4a'].id) === shaOf(M4A), 'A and B share four recordings (three MP3s and an M4A); B has them byte for byte');

  // 1. Rejoining.
  await B.evaluate(()=> window.__dbg3.leave()); await sleep(500);
  const t1new = otherDetails(FILES.t1, 3000);
  await A.evaluate(async(id, b64)=>{ const blob = new Blob([Uint8Array.from(atob(b64), c=>c.charCodeAt(0))], {type: 'audio/mpeg'}); await window.__dmg.put(id, blob); window.__dbg.getRoot().library.find(t=> t.id === id).fileSize = blob.size; await window.__dbg.saveState(); }, tA['t1.mp3'].id, t1new.toString('base64'));
  await syncNow(A); await sleep(1500); await syncNow(A);
  const tA2 = await tracks(A), t1File = path.join(DATA, 'audio', tA2['t1.mp3'].id + '.' + tA2['t1.mp3'].rev);
  ok(tA2['t1.mp3'].rev !== tA['t1.mp3'].rev && fs.existsSync(t1File) && fs.statSync(t1File).size === FILES.t1.length + 3000, '1. A\'s t1 has other details in its file: a new revision, ' + (FILES.t1.length + 3000) + ' bytes, on the server');
  downloads.B = [];
  await B.evaluate((c, u)=>{ window.__dbg3.join(u, c, 'Mac mini'); }, CODE, URL_SYNC);
  for(let k=0; k<80; k++){ if(await B.evaluate(()=> window.__radio('^Combine'))) break; await sleep(250); }
  await waitIdle(B); await sleep(2500); await waitIdle(B); await syncNow(B);
  const L = await log(B), tB = await tracks(B);
  console.log(L.split('\n').filter(x=> /same sound|same recording|copy/.test(x)).join('\n'));
  ok(/the same sound here and in the shared library, with other details in this device's file; nothing to send or receive/.test(L), '   B rejoins: its log says the same sound, with other details in its file');
  ok(tB['t1.mp3'].rev === tA2['t1.mp3'].rev && !(await B.evaluate((id)=> window.__dbg3.pending().audio[id] !== undefined, tB['t1.mp3'].id)), '   B took A\'s revision, with nothing to download');
  ok(await sha(B, tB['t1.mp3'].id) === shaOf(FILES.t1), '   B\'s file is as it was');
  ok(tB['t1.mp3'].size === t1new.length && tB['t1.mp3'].sizeHere === FILES.t1.length && tB['t1.mp3'].here === FILES.t1.length, '   the size that travels is the revision\'s (' + tB['t1.mp3'].size + '), B\'s own is apart (' + tB['t1.mp3'].sizeHere + ')');
  ok(!downloads.B.length, '   nothing fetched whole, nothing sent (' + JSON.stringify(downloads.B) + ')');
  await syncNow(A); await syncNow(B); await syncNow(A);
  const tA3 = await tracks(A), tB3 = await tracks(B);
  ok(tA3['t1.mp3'].rev === tA2['t1.mp3'].rev && tA3['t1.mp3'].size === t1new.length && tB3['t1.mp3'].sizeHere === FILES.t1.length && shaOf(fs.readFileSync(t1File)) === shaOf(t1new) && !downloads.B.length, '   and it stays so over three more syncs: the revision, the server\'s copy, each device\'s own');

  // 2 and 3. Joining with plain files.
  const C = await device(b, 'C');
  const other = Buffer.from(FILES.t3); for(let i = other.length - 3000; i < other.length - 2900; i++) other[i] ^= 0x55; // another sound: the same name, length and size
  await importSet(C, {t1: otherDetails(FILES.t1, 700), t2: otherDetails(FILES.t2, 1234), t3: other, 't4.m4a': M4A_OTHER}, 4);
  const tC0 = await tracks(C);
  ok(Object.keys(tC0).length === 4 && tC0['t2.mp3'].size === FILES.t2.length + 1234 && tC0['t2.mp3'].id !== tA['t2.mp3'].id && M4A_OTHER.length !== M4A.length, '2. C has its own copies of the four, under its own IDs: t1, t2 and the M4A with other details in the files, t3 another sound');
  downloads.C = [];
  await C.evaluate((c, u)=>{ window.__dbg3.join(u, c, 'Stick'); }, CODE, URL_SYNC);
  for(let k=0; k<80; k++){ if(await C.evaluate(()=> window.__radio('^Combine'))) break; await sleep(250); }
  await waitIdle(C); await sleep(2500); await waitIdle(C); await syncNow(C); await sleep(1500); await waitIdle(C);
  const LC = await log(C), tC = await tracks(C);
  console.log(LC.split('\n').filter(x=> /joining|same sound|same recording/.test(x)).join('\n'));
  ok(/joining: 3 of 4 track\(s\) here are the same files as the shared library's \(3 by their sound, with other details in the file\), so they're kept/.test(LC), '   C joins: 3 of 4 are the shared library\'s by their sound, the log says');
  ok(tC['t1.mp3'] && tC['t1.mp3'].id === tA['t1.mp3'].id && tC['t2.mp3'].id === tA['t2.mp3'].id && tC['t2.mp3'].rev === tA3['t2.mp3'].rev, '   they are the shared library\'s tracks now, at its revisions');
  ok(await sha(C, tC['t1.mp3'].id) === shaOf(otherDetails(FILES.t1, 700)) && await sha(C, tC['t2.mp3'].id) === shaOf(otherDetails(FILES.t2, 1234)), '   with C\'s own files, as they were');
  ok(tC['t4.m4a'] && tC['t4.m4a'].id === tA['t4.m4a'].id && await sha(C, tC['t4.m4a'].id) === shaOf(M4A_OTHER) && tC['t4.m4a'].size === M4A.length && tC['t4.m4a'].sizeHere === M4A_OTHER.length, '   the M4A too, its index in another place: C\'s own file, ' + M4A_OTHER.length + ' bytes beside the revision\'s ' + M4A.length);
  ok(tC['t2.mp3'].size === FILES.t2.length && tC['t2.mp3'].sizeHere === FILES.t2.length + 1234 && tC['t1.mp3'].size === t1new.length && tC['t1.mp3'].sizeHere === FILES.t1.length + 700, '   each with the revision\'s size, and C\'s own apart (' + tC['t2.mp3'].size + ' and ' + tC['t2.mp3'].sizeHere + ')');
  ok(!downloads.C.some(x=> x.includes(tA['t1.mp3'].id) || x.includes(tA['t2.mp3'].id) || x.includes(tA['t4.m4a'].id)), '   none of them is fetched or sent (' + JSON.stringify(downloads.C) + ')');
  for(let i=0; i<40 && await sha(C, tA['t3.mp3'].id) !== shaOf(FILES.t3); i++) await sleep(500);
  ok(await sha(C, tA['t3.mp3'].id) === shaOf(FILES.t3) && downloads.C.some(x=> x.startsWith('GET ' + tA['t3.mp3'].id)), '3. t3, another sound of the same name, length and size, isn\'t taken over: the shared library\'s is fetched');
  await syncNow(A); await syncNow(C); await syncNow(A);
  const tA4 = await tracks(A);
  ok(Object.keys(tA4).length === 4 && tA4['t4.m4a'].rev === tA['t4.m4a'].rev && tA4['t1.mp3'].rev === tA2['t1.mp3'].rev && tA4['t2.mp3'].rev === tA['t2.mp3'].rev && tA4['t2.mp3'].size === FILES.t2.length && tA4['t2.mp3'].sizeHere === undefined, '   A is as it was: four tracks, the same revisions and sizes');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

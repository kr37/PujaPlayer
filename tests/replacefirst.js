// A Replace brings the file's recordings in before the library here goes
// (2.17.021; desktop/AUDIT-data-safety.md, F7 and fix 14; kr37, 31 Dec 2026:
// "keep the old library as long as we can until the new one replaces it").
// Until now everything was cleared first, so a file that failed part-way,
// or the app closed, left neither library whole.
// A library of 7 tracks (two under IDs the file has too: one the same
// recording, one another, with a picture), and a .37p of 23:
//  - a Replace that goes through: only the file's library is left, on the
//    device too; the recording that was the same isn't written again, the
//    other one is; the picture of a track the file gives none goes;
//  - storage lost while the recordings come in: the dialog says nothing
//    was replaced yet, and after a reload the library that was here is
//    whole, every recording its own; the next start asks about what came
//    in; the same file offers Carry on, and that finishes the Replace;
//  - Delete what came in, instead: the library here as it was, what came
//    in gone;
//  - no room for both: what came in goes again, the library here goes
//    first as it used to, the log says so, and the Replace finishes;
//  - storage lost after the swap (at the one recording written then): it
//    doesn't say nothing was replaced; the next start asks to carry on,
//    not "A restore didn't finish", and carrying on brings all of it.
// (Restore exactly, the backup's Replace, is importstop.js's third part.)
//   node replacefirst.js      (needs only the page server)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const N = 23, STARTER = fs.readFileSync(path.join(__dirname, 'fixtures', 'starter.mp3'));
// A .37p: a .zip with nothing compressed.
function crc32(b){ let c = ~0; for(const x of b){ c ^= x; for(let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; }
function zip(files){
  const out = [], dir = []; let at = 0;
  for(const [name, data] of files){
    const n = Buffer.from(name), crc = zlib.crc32 ? zlib.crc32(data) : crc32(data), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    out.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...out, d, e]);
}
// tracks: [{id, name, data, art}] (art: a Buffer, or none); the playlist holds them all.
function library(file, tracks, playlist){
  const lib = [], files = [];
  tracks.forEach((x, i)=>{
    lib.push({id: x.id, name: x.name, artist: 'A', album: 'B', trackNo: i + 1, duration: 60, peaks: Array(720).fill(0.5), hasArtwork: !!x.art, filename: x.id + '.mp3', fileSize: x.data.length});
    files.push(['audio/' + x.id + '.mp3', x.data]);
    if(x.art) files.push(['artwork/' + x.id + '.jpg', x.art]);
  });
  const tree = [{id: 'pl-' + playlist, kind: 'playlist', name: playlist, order: 0, items: lib.map((x, i)=>({id: playlist + i, kind: 'track', refId: x.id, order: i}))}];
  files.push(['meta.json', Buffer.from(JSON.stringify({format: 'temple-sound-library', version: 1, scope: 'library', library: lib, tree}))]);
  fs.writeFileSync(file, zip(files)); return file;
}
const dataNew = i=> Buffer.concat([STARTER, Buffer.alloc(50 + i, i)]), dataOld = i=> Buffer.concat([STARTER, Buffer.alloc(700 + i, 200 + i)]);
(async()=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replacefirst-'));
  // The library here: five tracks of its own, "imp000" with another recording and a picture, "imp001" the very recording the file has.
  const OLD = [0, 1, 2, 3, 4].map(i=> ({id: 'old00' + i, name: 'Old ' + i, data: dataOld(i), art: Buffer.alloc(800 + i, 9)})).concat([{id: 'imp000', name: 'Old zero', data: dataOld(9), art: Buffer.alloc(950, 7)}, {id: 'imp001', name: 'Old one', data: dataNew(1)}]);
  const old = library(path.join(dir, 'old.37p'), OLD, 'What was here');
  // The file: 23, "imp000" with no picture.
  const NEW = Array.from({length: N}, (_, i)=> ({id: 'imp' + String(i).padStart(3, '0'), name: 'Prayer ' + i, data: dataNew(i), art: i ? Buffer.alloc(900 + i, i) : null}));
  const big = library(path.join(dir, 'new.37p'), NEW, 'All of it');
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const open = async ()=>{
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
    await p.evaluateOnNewDocument(()=>{
      window.__noAutoConverter = true;
      // __lose: {after: n} loses the storage at the n-th recording written; {full: n} refuses that one write as a full device does.
      const tx = IDBDatabase.prototype.transaction, put = IDBObjectStore.prototype.put; let lost = false; window.__puts = 0; window.__put = [];
      IDBDatabase.prototype.transaction = function(...a){ if(lost) throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError'); return tx.apply(this, a); };
      IDBObjectStore.prototype.put = function(...a){
        if(this.name === 'audio' && /^(imp|old)/.test(a[0].id)){
          const n = ++window.__puts, l = window.__lose || {};
          if(l.after === n){ lost = true; throw new Error('a copy came out 0 bytes instead of 7511530'); }
          if(l.full === n) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          window.__put.push(a[0].id);
        }
        return put.apply(this, a);
      };
    });
    await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
    for(const x of ['^English$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(300);
    return p;
  };
  const modal = p=> p.evaluate(()=> document.querySelector('.modal-backdrop.show .modal')?.innerText || '');
  const until = async (p, re, ms)=>{ let m = ''; for(let t = 0; t < (ms || 15000); t += 150){ m = await modal(p); if(re.test(m)) return m; await sleep(150); } return m; };
  const one = s=> s.replace(/\n+/g, ' | ').slice(0, 220);
  const pick = async (p, f)=>{ await (await p.$('#importFile')).uploadFile(f); return until(p, /Merge into current|Carry on/); };
  const press = (p, id)=> p.evaluate(id=> document.getElementById(id).click(), id);
  const again = async p=>{ await p.reload({waitUntil: 'networkidle0'}); return until(p, /didn't come in completely/, 6000); };
  const left = p=> p.evaluate(()=> JSON.parse(localStorage.getItem('37player.importLeft')));
  // What the library lists, and what is on the device.
  const state = p=> p.evaluate(async()=>{
    const r = window.__dbg.getRoot(), mine = t=> /^(imp|old)/.test(t.id), out = {tracks: r.library.filter(mine).map(t=> t.id).sort().join(), names: r.library.filter(mine).map(t=> t.name).sort().join(), playlists: (r.tree || []).map(n=> n.name).join(), art: r.library.filter(t=> mine(t) && t.hasArtwork).map(t=> t.id).sort().join(), sizes: {}};
    await new Promise(res=>{ const q = indexedDB.open('temple-sound-library'); q.onsuccess = ()=>{ const tx = q.result.transaction(['audio', 'artwork', 'state']); for(const st of ['audio', 'artwork', 'state']){ const g = tx.objectStore(st).getAllKeys(); g.onsuccess = ()=>{ out[st] = g.result.filter(k=> st === 'state' || /^(imp|old)/.test(k)).sort().join(); }; } tx.oncomplete = ()=>{ q.result.close(); res(); }; }; });
    for(const t of r.library.filter(mine)){ const rec = await window.__disk.idbGet('audio', t.id).catch(()=> null); out.sizes[t.id] = rec && rec.blob ? rec.blob.size : 0; }
    return out;
  });
  const log = p=> p.evaluate(()=> window.__bglog());
  const IDS_OLD = OLD.map(x=> x.id).sort().join(), IDS_NEW = NEW.map(x=> x.id).sort().join();
  const sizesOld = Object.fromEntries(OLD.map(x=> [x.id, x.data.length])), sizesNew = Object.fromEntries(NEW.map(x=> [x.id, x.data.length]));
  const same = (a, b)=> JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  // The library that is here: old.37p merged into a new library.
  const withOld = async ()=>{
    const p = await open();
    await pick(p, old); await press(p, 'mergeGo');
    for(let i = 0; i < 100 && !/What was here/.test((await state(p)).playlists); i++) await sleep(100);
    await sleep(800); await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(300);
    return p;
  };
  const replace = async p=>{ await pick(p, big); await press(p, 'replaceGo'); await until(p, /can't be undone/); await press(p, 'delGo'); };
  const whole = async (p, what)=>{
    const s = await state(p);
    ok(s.tracks === IDS_NEW && s.audio === IDS_NEW && /^All of it$/.test(s.playlists) && same(s.sizes, sizesNew), what + ': only the file\'s library is left, listed and on the device (' + s.tracks.split(',').length + ' tracks, ' + s.audio.split(',').length + ' recordings, playlists: ' + s.playlists + ')');
    return s;
  };

  // 1. A Replace that goes through.
  let p = await withOld();
  let s = await state(p);
  ok(s.tracks === IDS_OLD && s.audio === IDS_OLD && same(s.sizes, sizesOld), 'to begin with: a library of 7, its recordings on the device');
  const puts0 = await p.evaluate(()=> window.__put.length);
  await replace(p);
  for(let i = 0; i < 150 && !/All of it/.test((await state(p)).playlists); i++) await sleep(100);
  await sleep(1200);
  s = await whole(p, 'replaced');
  const put = await p.evaluate(n=> window.__put.slice(n), puts0);
  ok(put.length === N - 1 && !put.includes('imp001') && put.indexOf('imp000') === put.length - 1, 'the recording that was here already isn\'t written again; the one under an ID of the library that was here is written last, after that library went (' + put.length + ' written, last ' + put[put.length - 1] + ')');
  ok(!s.art.split(',').includes('imp000') && !s.artwork.split(',').includes('imp000') && s.art.split(',').length === N - 1, 'the picture of a track the file gives none goes with the library that was here');
  ok(!s.state.split(',').includes('replacing') && await left(p) === null, 'nothing left to ask about');
  ok((await log(p)).some(l=> /replacing this library with “new\.37p”: its 21 recordings that aren't here .* come in first, beside the library that is here/.test(l)), 'the log says the file\'s recordings came in first');
  ok(!/didn't/.test(await again(p)), 'and nothing is asked at the next start');
  await p.close();

  // 2. Storage lost while the recordings come in.
  p = await withOld();
  await p.evaluate(()=>{ window.__lose = {after: window.__puts + 10}; });
  await replace(p);
  let m = await until(p, /Import stopped/);
  ok(/Nothing was replaced yet: the library that was here is still whole/.test(m), 'storage lost at the 10th recording: the dialog says nothing was replaced yet (' + one(m) + ')');
  m = await again(p);
  s = await state(p);
  ok(s.tracks === IDS_OLD && /What was here/.test(s.playlists) && !/All of it/.test(s.playlists) && same(s.sizes, sizesOld) && s.names.includes('Old zero'), 'after a reload the library that was here is whole: its 7 tracks, its playlist, every recording its own (' + JSON.stringify(s.sizes) + ')');
  ok(/“new\.37p” didn't come in completely/.test(m), 'the next start asks about what came in (' + one(m) + ')');
  const brought = s.audio.split(',').filter(k=> !IDS_OLD.split(',').includes(k));
  ok(brought.length === 9, 'which is on the device, under no track (' + brought.length + ' recordings)');
  await clickText(p, '.modal button', '^Not now$'); await sleep(600);
  m = await pick(p, big);
  ok(/Carry on/.test(m), 'the same file chosen again: Carry on');
  await press(p, 'mergeGo');
  for(let i = 0; i < 150 && !/All of it/.test((await state(p)).playlists); i++) await sleep(100);
  await sleep(1200);
  await whole(p, 'carried on, it is the Replace that was asked for');
  await p.close();

  // 3. Delete what came in, instead.
  p = await withOld();
  await p.evaluate(()=>{ window.__lose = {after: window.__puts + 6}; });
  await replace(p);
  await until(p, /Import stopped/);
  await again(p);
  await clickText(p, '.modal button', '^Delete what came in'); await sleep(1800);
  s = await state(p);
  ok(s.tracks === IDS_OLD && s.audio === IDS_OLD && same(s.sizes, sizesOld) && /What was here/.test(s.playlists) && !/All of it/.test(s.playlists), 'Delete what came in: the library here as it was, and nothing else on the device (' + s.audio + ')');
  ok(await left(p) === null && !/didn't/.test(await again(p)), 'and nothing is asked any more');
  await p.close();

  // 4. No room for both.
  p = await withOld();
  await p.evaluate(()=>{ window.__lose = {full: window.__puts + 5}; });
  await replace(p);
  for(let i = 0; i < 150 && !/All of it/.test((await state(p)).playlists); i++) await sleep(100);
  await sleep(1200);
  await whole(p, 'no room for both');
  ok((await log(p)).some(l=> /no room on this device for both libraries \(4 of 21 recordings came in\): they are removed again, and the library that is here goes first/.test(l)), 'the log says the library that was here went first, as it used to');
  ok(!/Import stopped/.test(await modal(p)) && await left(p) === null, 'and nothing is said to have stopped');
  await p.close();

  // 5. Storage lost after the swap: at "imp000", the one recording written once the library that was here has gone.
  p = await withOld();
  await p.evaluate(()=>{ window.__lose = {after: window.__puts + 22}; });
  await replace(p);
  m = await until(p, /Import stopped/);
  ok(/Import stopped/.test(m) && !/Nothing was replaced yet/.test(m), 'storage lost after the swap: it stops, and doesn\'t say that nothing was replaced (' + one(m) + ')');
  m = await again(p);
  ok(/“new\.37p” didn't come in completely/.test(m) && !/A restore didn't finish/.test(m), 'the next start asks to carry on, not "A restore didn\'t finish" (' + one(m) + ')');
  await clickText(p, '.modal button', '^Not now$'); await sleep(600);
  ok(!/A restore didn't finish/.test(await modal(p)), 'and not both');
  m = await pick(p, big);
  ok(/Carry on/.test(m), 'the same file again: Carry on');
  await press(p, 'mergeGo');
  for(let i = 0; i < 150 && !/All of it/.test((await state(p)).playlists); i++) await sleep(100);
  await sleep(1200);
  await whole(p, 'carried on');
  await b.close();
  try{ fs.rmSync(dir, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

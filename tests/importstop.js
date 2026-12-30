// A .37p import that stops part-way says so, keeps what it stored, and
// carries on (2.15.013; reports 2026-12-30-052620-61428f, -052757-303cd3,
// -064709-653692: a 1.8 GB .37p on an old iPad stopped three times as
// WebKit's storage process ended, without a word). Chrome can't lose its
// storage, so window.__lose makes every IndexedDB transaction fail as
// WebKit's do then; a reload brings it back. (The real thing was tried in
// WebKitGTK, its storage process killed: 2.15.013's entry.)
//  - storage lost at the 12th of 23 recordings: the dialog says how many are
//    in, that the browser closed the storage, and Reopen PujaPlayer; the
//    background log has where it stopped and why;
//  - the next start asks; Not now asks again at the one after; the same
//    file chosen offers Carry on, and what was stored isn't stored again;
//  - everything listed at the end, nothing asked at the next start;
//  - another failure (one write refused) names it and offers the file;
//  - Restore exactly cut off: the same question, not "A restore didn't
//    finish", and carrying on brings all of it;
//  - Don't ask again; another file isn't taken for it;
//  - Not saving, with the storage lost: says that, not "a full device".
//   node importstop.js      (needs only the page server)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const N = 23, STARTER = fs.readFileSync(path.join(__dirname, 'fixtures', 'starter.mp3'));
// A .37p: a .zip with nothing compressed.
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
function crc32(b){ let c = ~0; for(const x of b){ c ^= x; for(let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; }
function library(file, n, more){
  const lib = [], files = [];
  for(let i = 0; i < n; i++){
    const id = 'imp' + String(i).padStart(3, '0'), data = Buffer.concat([STARTER, Buffer.alloc(50 + i, i)]);
    lib.push({id, name: 'Prayer ' + i, artist: 'A', album: 'B', trackNo: i + 1, duration: 60, peaks: Array(720).fill(0.5), hasArtwork: true, filename: id + '.mp3', fileSize: data.length});
    files.push(['audio/' + id + '.mp3', data], ['artwork/' + id + '.jpg', Buffer.alloc(900 + i, i)]);
  }
  const tree = [{id: 'imppl', kind: 'playlist', name: 'All of it', order: 0, items: lib.map((x, i)=>({id: 'e' + i, kind: 'track', refId: x.id, order: i}))}];
  files.push(['meta.json', Buffer.from(JSON.stringify(Object.assign({format: 'temple-sound-library', version: 1, scope: 'library', library: lib, tree}, more || {})))]);
  fs.writeFileSync(file, zip(files)); return file;
}
(async()=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'importstop-'));
  const big = library(path.join(dir, 'big.37p'), N), other = library(path.join(dir, 'other.37p'), 5);
  const backup = library(path.join(dir, 'backup.37p'), N, {backupKind: 'full', baseId: 'b1', baseAt: Date.now(), createdAt: Date.now(), libraryModifiedAt: Date.now()});
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const open = async ()=>{
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
    await p.evaluateOnNewDocument(()=>{
      window.__noAutoConverter = true;
      // __lose: {after: n} loses the storage at the n-th recording written; {once: n} refuses that one write.
      const tx = IDBDatabase.prototype.transaction, put = IDBObjectStore.prototype.put; let lost = false; window.__puts = 0;
      IDBDatabase.prototype.transaction = function(...a){ if(lost || window.__loseNow) throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError'); return tx.apply(this, a); };
      IDBObjectStore.prototype.put = function(...a){
        if(this.name === 'audio' && /^imp/.test(a[0].id)){
          const n = ++window.__puts, l = window.__lose || {};
          if(l.after === n){ lost = true; throw new Error('a copy came out 0 bytes instead of 7511530'); }
          if(l.once === n) throw new DOMException('The write was refused', 'DataError');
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
  const one = s=> s.replace(/\n+/g, ' | ').slice(0, 170);
  const pick = async (p, f)=>{ await (await p.$('#importFile')).uploadFile(f); return until(p, /Merge into current|Carry on/); };
  const press = (p, id)=> p.evaluate(id=> document.getElementById(id).click(), id);
  const again = async p=>{ await p.reload({waitUntil: 'networkidle0'}); return until(p, /didn't finish/, 6000); };
  const left = p=> p.evaluate(()=> JSON.parse(localStorage.getItem('37player.importLeft')));
  const listed = p=> p.evaluate(()=>{ const r = window.__dbg.getRoot(); return {tracks: r.library.filter(t=> /^imp/.test(t.id)).length, art: r.library.filter(t=> /^imp/.test(t.id) && t.hasArtwork).length, playlist: JSON.stringify(r.tree).includes('All of it')}; });
  const log = p=> p.evaluate(()=> window.__bglog());

  // 1. The storage lost at the 12th.
  let p = await open();
  await p.evaluate(()=>{ window.__lose = {after: 12}; });
  await pick(p, big); await press(p, 'mergeGo');
  let m = await until(p, /Import stopped/);
  ok(/Import stopped/.test(m) && /11 of 23 recordings are in/.test(m) && /aren't listed yet/.test(m), 'the storage lost at the 12th: it says how many are in, and why they aren\'t listed (' + one(m) + ')');
  ok(/closed PujaPlayer's storage/.test(m) && /swipe it away/.test(m) && /same file again/.test(m) && /Reopen PujaPlayer/.test(m) && !/full/.test(m), 'what happened, and what to do; nothing about a full device');
  let l = await log(p);
  ok(l.some(x=> /import: “big\.37p”, 23 recordings, .*MB/.test(x)) && l.some(x=> /import: stopped with 11 of 23 recordings in: a copy came out 0 bytes instead of 7511530 \(the browser closed the storage\)/.test(x)), 'the background log has where it stopped and why (' + l.slice(-1) + ')');
  ok((await left(p)).done === 11, 'and the note for the next start has the 11');
  await Promise.all([p.waitForNavigation({waitUntil: 'networkidle0'}), clickText(p, '.modal button', '^Reopen PujaPlayer$')]);
  m = await until(p, /didn't finish/);
  ok(/“big\.37p” didn't come in completely/.test(m) && /11 of 23/.test(m) && /Audio not in the library/.test(m), 'reopened, it offers to carry on (' + one(m) + ')');
  ok((await listed(p)).tracks === 0, 'nothing listed yet');
  await clickText(p, '.modal button', '^Not now$'); await sleep(300);
  m = await again(p);
  ok(/didn't come in completely/.test(m), 'Not now: asked again at the next start');
  const [chooser] = await Promise.all([p.waitForFileChooser({timeout: 5000}), clickText(p, '.modal button', '^Choose the file')]);
  await chooser.accept([big]);
  m = await until(p, /Carry on/);
  ok(/11 of 23/.test(m) && !/Replace/.test(m), 'the same file chosen: Carry on, with no Merge or Replace to choose (' + one(m) + ')');
  await press(p, 'mergeGo');
  for(let i = 0; i < 60 && (await listed(p)).tracks < N; i++) await sleep(200);
  await sleep(600);
  let r = await listed(p);
  ok(r.tracks === N && r.art === N && r.playlist, 'everything is listed: ' + JSON.stringify(r));
  const puts = await p.evaluate(()=> window.__puts);
  ok(puts === N - 11, 'the 11 there already weren\'t stored again (' + puts + ' written)');
  l = await log(p);
  ok(l.some(x=> /import: 23 recordings in after \d+ s, 11 of them here already/.test(x)), 'and the log says so');
  ok(await left(p) === null && !/didn't finish/.test(await again(p)), 'done: nothing asked at the next start');
  await p.close();

  // 2. One write refused: named, and the file offered at once, no reopening.
  p = await open();
  await p.evaluate(()=>{ window.__lose = {once: 8}; });
  await pick(p, big); await press(p, 'mergeGo');
  m = await until(p, /Import stopped/);
  ok(/7 of 23/.test(m) && /DataError: The write was refused/.test(m) && /Choose the file/.test(m) && !/Reopen/.test(m), 'another failure is named, with the file to choose (' + one(m) + ')');
  const [ch2] = await Promise.all([p.waitForFileChooser({timeout: 5000}), clickText(p, '.modal button', '^Choose the file')]);
  await p.evaluate(()=>{ window.__lose = null; });
  await ch2.accept([big]); await until(p, /Carry on/); await press(p, 'mergeGo');
  for(let i = 0; i < 60 && (await listed(p)).tracks < N; i++) await sleep(200);
  ok((await listed(p)).tracks === N, 'and it carries on in the same window');
  await p.close();

  // 3. A backup, Restore exactly, cut off after the library was cleared.
  p = await open();
  await p.evaluate(()=>{ window.__lose = {after: 15}; });
  await pick(p, backup); await press(p, 'replaceGo');
  m = await until(p, /Import stopped/);
  ok(/14 of 23/.test(m), 'a restore that stops says the same (' + one(m) + ')');
  m = await again(p);
  ok(/“backup\.37p” didn't come in completely/.test(m) && !/library is empty/.test(m), 'the next start asks to carry on, in place of "A restore didn\'t finish"');
  await clickText(p, '.modal button', '^Not now$'); await sleep(1000);
  ok(!/A restore didn't finish/.test(await modal(p)), 'and not both');
  m = await pick(p, backup);
  ok(/Carry on/.test(m), 'the backup chosen again from Import: Carry on (' + one(m) + ')');
  await press(p, 'mergeGo');
  for(let i = 0; i < 60 && (await listed(p)).tracks < N; i++) await sleep(200);
  r = await listed(p); ok(r.tracks === N && r.playlist, 'all of it is back: ' + JSON.stringify(r));
  await p.close();

  // 4. Another file isn't taken for it; Don't ask again.
  p = await open();
  await p.evaluate(()=>{ window.__lose = {after: 6}; });
  await pick(p, big); await press(p, 'mergeGo'); await until(p, /Import stopped/);
  await again(p); await clickText(p, '.modal button', '^Not now$'); await sleep(500);
  m = await pick(p, other);
  ok(/Merge into current/.test(m) && !/Carry on/.test(m), 'another file gets the ordinary choice');
  await p.evaluate(()=> document.querySelector('.modal [data-close]').click()); await sleep(300);
  await again(p); await clickText(p, '.modal button', '^Don\'t ask again$'); await sleep(300);
  ok(await left(p) === null && !/didn't finish/.test(await again(p)), 'Don\'t ask again: not asked any more');

  // 5. Not saving, the storage lost.
  await p.evaluate(()=>{ window.__loseNow = true; window.__dbg.getRoot().library.push({id: 'x1', name: 'New', duration: 1, peaks: [0]}); return window.__dbg.saveState().catch(()=>{}); });
  m = await until(p, /aren't being saved/);
  ok(/closed PujaPlayer's storage/.test(m) && /doesn't mean the device is full/.test(m) && /Reopen PujaPlayer/.test(m) && !/usual cause/.test(m), 'Not saving says the storage was closed, not that the device is full (' + one(m) + ')');
  await Promise.all([p.waitForNavigation({waitUntil: 'networkidle0'}), clickText(p, '.modal button', '^Reopen PujaPlayer$')]);
  ok(await p.evaluate(()=> window.__dbg.saveState().then(()=> true, ()=> false)), 'and reopening it brings saving back');
  fs.rmSync(dir, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})().catch(e=>{ console.log('FAIL', e.stack); process.exit(1); });

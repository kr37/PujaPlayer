// What Duplicates deletes is kept for Undo like any other delete (2.16.001;
// found by another conversation, 30 Dec 2026): after the page is closed, the
// undo button brings a deleted copy back with its recording and artwork, and Redo takes
// it away again. Until then the files were erased at once, and the track
// came back without them. Also the page's own Undo, Delete this album, a
// picture taken from a copy, and Free up space counting what's kept.
//   node dupundo.js
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const TONE = fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3')).toString('base64');
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const color = {k1: 'rgb(255,0,0)', k2: 'rgb(0,0,255)'};
// k1 (kept: a number, more use) and k2, copies on two albums; each picture its own colour
const setLibrary = (p, art1)=> p.evaluate(async (b64, color, art1)=>{
  const r = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(b64), c=> c.charCodeAt(0));
  const mk = (id, album, no, art)=> ({id, name: 'Heart Jewel', artist: 'K', album, trackNo: no, duration: 100, peaks: [0.5, 0.4], hasArtwork: art, filename: id + '.mp3', fileSize: bytes.length, loudness: {i: -18, p: -1}});
  r.library = [mk('k1', 'One', 1, art1), mk('k2', 'Two', null, true)];
  r.tree = [{id: 'plD', kind: 'playlist', name: 'Puja', order: 0, items: ['k1', 'k1', 'k1', 'k1', 'k2'].map((id, i)=> ({id: 'it' + i, kind: 'track', refId: id, order: i}))}];
  for(const id of ['k1', 'k2']){
    await window.__idbPut('audio', {id, blob: new Blob([bytes], {type: 'audio/mpeg'})});
    if(id === 'k1' && !art1){ await window.__idbDel('artwork', id); continue; }
    const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.fillStyle = color[id]; g.fillRect(0, 0, 40, 40);
    await window.__idbPut('artwork', {id, blob: await new Promise(d=> c.toBlob(d, 'image/png'))});
  }
  await window.__dbg.saveState();
}, TONE, color, art1);
// What the library says and what's really stored.
const look = p=> p.evaluate(async ()=>{
  const r = window.__dbg.getRoot(), out = {refs: r.tree[0].items.map(i=> i.refId).join()};
  for(const id of ['k1', 'k2']){
    const tr = r.library.find(t=> t.id === id), a = await window.__idbGet('audio', id), art = await window.__idbGet('artwork', id);
    let px = null;
    if(art && art.blob){ const b = await createImageBitmap(art.blob), c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(b, 0, 0); px = 'rgb(' + [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join() + ')'; }
    out[id] = {track: !!tr, says: !!(tr && tr.hasArtwork), audio: a && a.blob ? a.blob.size : 0, art: px};
  }
  return out;
});
const whole = (x, id)=> x[id].track && x[id].audio > 1000 && x[id].says && x[id].art === color[id];
const undo = async p=>{ await p.evaluate(()=> window.__undo.undo()); await sleep(500); }, redo = async p=>{ await p.evaluate(()=> window.__undo.redo()); await sleep(500); };
const open = async p=>{ await p.evaluate(()=> window.__dup.open()); for(let i = 0; i < 50; i++){ await sleep(100); if((await p.evaluate(()=> window.__dup.now())).seen) break; } await sleep(200); };
const apply = async p=>{ await p.click('#dupApply'); await sleep(400); await p.click('#dupConfirmGo'); await sleep(900); };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  await p.goto('http://localhost:8861/37-player.html',{waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());

  console.log('--- Apply, the page closed, then Undo');
  await setLibrary(p, true); await sleep(1400); await open(p); await apply(p);
  let x = await look(p);
  ok(!x.k2.track && x.refs === 'k1,k1,k1,k1,k1', 'k2 is deleted, its playlist entry moved to k1');
  ok(await p.evaluate(async ()=> (await window.__dbKeys('undotrash:')).length) === 1, 'its files are marked as kept for Undo');
  await p.evaluate(()=> window.__dup.close()); await sleep(300);
  await undo(p); x = await look(p);
  ok(whole(x, 'k2'), 'Undo brings it back with its recording and artwork: ' + JSON.stringify(x.k2));
  ok(x.refs === 'k1,k1,k1,k1,k2', 'and its playlist entry');
  await redo(p); x = await look(p);
  ok(!x.k2.track && x.refs === 'k1,k1,k1,k1,k1', 'Redo deletes it again');
  await undo(p); x = await look(p);
  ok(whole(x, 'k2'), 'and Undo again brings it all back');

  console.log('--- the page\'s own Undo, then the toolbar\'s');
  await sleep(1300); await open(p); await apply(p); await sleep(1300);
  await p.click('#dupUndo'); await sleep(900); x = await look(p);
  ok(whole(x, 'k2') && x.refs === 'k1,k1,k1,k1,k2', 'the page\'s Undo brings all of it back');
  ok(await p.evaluate(async ()=> (await window.__dbKeys('undotrash:')).length) === 0, 'and nothing is left marked');
  await p.evaluate(()=> window.__dup.close()); await sleep(300);
  await undo(p); await undo(p); x = await look(p);
  ok(whole(x, 'k2') && whole(x, 'k1') && x.refs === 'k1,k1,k1,k1,k2', 'back through both steps: whole');

  console.log('--- a library read afresh while the page is open (as a sync does)');
  await sleep(1300); await open(p);
  await p.evaluate(()=>{ const r = window.__dbg.getRoot(); r.library = JSON.parse(JSON.stringify(r.library)); r.tree = JSON.parse(JSON.stringify(r.tree)); });
  await apply(p);
  await p.evaluate(()=>{ const r = window.__dbg.getRoot(); r.library = JSON.parse(JSON.stringify(r.library)); r.tree = JSON.parse(JSON.stringify(r.tree)); });
  await p.click('#dupUndo'); await sleep(900); x = await look(p);
  ok(whole(x, 'k2') && x.refs === 'k1,k1,k1,k1,k2', 'the page\'s Undo still finds the playlist entry: ' + x.refs);
  await p.evaluate(()=> window.__dup.close());

  console.log('--- a picture taken from the copy');
  await setLibrary(p, false); await sleep(1400); await open(p);
  await p.evaluate(()=>{ const i = window.__dup.now().ids.indexOf('k1'); document.querySelectorAll('#dupCards .dup-card')[i].querySelector('.dup-name').click(); }); await sleep(200);
  await apply(p); x = await look(p);
  ok(x.k1.says && x.k1.art === color.k2 && !x.k2.track, 'k1 took k2\'s picture');
  await p.evaluate(()=> window.__dup.close()); await sleep(300);
  await undo(p); x = await look(p);
  ok(whole(x, 'k2') && !x.k1.says && !x.k1.art, 'Undo: k2 whole, and k1 without a picture, as it was: ' + JSON.stringify(x.k1));
  await redo(p); x = await look(p);
  ok(x.k1.says && x.k1.art === color.k2 && !x.k2.track, 'Redo: taken again');
  await undo(p);

  console.log('--- Delete this album');
  await sleep(1300); await open(p);
  await p.evaluate(()=> [...document.querySelectorAll('.dup-album-col')].find(c=> c.querySelector('.dup-album-name').textContent.startsWith('Two')).querySelector('.dup-album-del').click()); await sleep(500);
  await clickText(p, '.modal .btn.danger', '.'); await sleep(900); x = await look(p);
  ok(!x.k2.track && x.refs === 'k1,k1,k1,k1,k1', 'the album is deleted, its entry moved');
  await p.evaluate(()=> window.__dup.close()); await sleep(300);
  const room = await p.evaluate(()=> window.__dup.room());
  ok(room.items >= 1 && room.bytes > 190000, 'Free up space counts what is kept: ' + JSON.stringify(room));
  await undo(p); x = await look(p);
  ok(whole(x, 'k2') && x.refs === 'k1,k1,k1,k1,k2', 'Undo brings it back whole');

  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close();
})().catch(e=>{ console.log('ERR', e); process.exit(1); });

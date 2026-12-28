// Bells (2.14.018): Edit Playlists' Bell button, the bell that comes with
// the app, a bell from the library, how loud one plays, and its own volume.
//   node bell.js        (needs only the http server of serve.sh)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const until = async (p, fn, arg, tries = 60)=>{ for(let i = 0; i < tries; i++){ if(await p.evaluate(fn, arg)) return true; await sleep(250); } return false; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox', ...(process.env.CHROME_ARGS||'').split(' ').filter(Boolean)]});
  const p = await b.newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  p.on('dialog', d=>{ console.log('DIALOG: ' + d.message()); d.dismiss(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(); r.settings.levelMode = 'album';
    // The album the bell comes from (kr37, 26 Dec 2026), as measured.
    [[300,-14.7],[300,-17.9],[300,-13.1],[600,-37.2],[300,-12.8],[300,-14.3]].forEach(([d, i], n)=> r.library.push({id: 'pw' + n, name: 'Prayer ' + n, album: 'Prayers', artist: 'NKT', duration: d, peaks: [], loudness: {i, peak: 0.5}}));
    r.tree.push({id: 'pl1', kind: 'playlist', name: 'Morning', order: 0, items: [{id: 'i0', kind: 'track', refId: 'pw0', order: 0}, {id: 'i1', kind: 'track', refId: 'pw1', order: 1}, {id: 'i2', kind: 'stop', name: 'Stop', order: 2}]});
    await window.__dbg.saveState(); window.__dbg.setMode('editing'); window.__dbg.editPl('pl1');
  }); await sleep(400);
  const lib = ()=> p.evaluate(()=> window.__dbg.getRoot().library.filter(t=> t.bell).map(t=> ({id: t.id, name: t.name, bell: t.bell, artist: t.artist, album: t.album, i: t.loudness && t.loudness.i, vol: t.volumeDb || 0, db: window.__bell.level(t).db})));
  const items = ()=> p.evaluate(()=> window.__dbg.getRoot().tree.find(x=> x.id === 'pl1').items.slice().sort((a, b)=> a.order - b.order).map(x=>{ const t = window.__dbg.getRoot().library.find(l=> l.id === x.refId); return t ? t.name : x.kind; }).join('|'));
  const dlg = ()=> p.evaluate(()=>{ const s = document.getElementById('bellPick'); return s && s.offsetParent ? {options: [...s.options].map(o=> o.textContent).join('|'), chosen: s.selectedOptions[0].textContent, vol: document.getElementById('bellVolume').value, save: document.getElementById('bellVolumeSave').style.display !== 'none', unmark: document.getElementById('bellUnmark').style.display !== 'none'} : null; });
  const vol = v=> p.evaluate(v=>{ const e = document.getElementById('bellVolume'); e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); }, v);

  // The one that comes with the app, placed offline before the selected item.
  await p.setOfflineMode(true);
  await p.evaluate(()=> window.__bell.select(['i1'])); await sleep(200);
  ok(await clickText(p, '#edCtxBar .tb-btn', '^Bell$'), 'Edit Playlists has a Bell button'); await sleep(300);
  let d = await dlg();
  ok(d && d.options === 'Bell' && !d.save && !d.unmark, 'the list has the bell that comes with the app: ' + JSON.stringify(d));
  await p.screenshot({path: 'shots/bell.png'});
  await p.click('#bellGo');
  ok(await until(p, ()=> window.__dbg.getRoot().tree.find(x=> x.id === 'pl1').items.length === 4), 'added, with the device offline');
  ok(await items() === 'Prayer 0|Bell|Prayer 1|stop', 'before the selected item, as a silence is: ' + await items());
  await p.setOfflineMode(false);
  await until(p, ()=>{ const t = window.__dbg.getRoot().library.find(t=> t.bell); return t && t.loudness; });
  let bells = await lib();
  ok(bells.length === 1 && bells[0].bell === 'bell-1' && bells[0].artist === 'PujaPlayer' && Math.abs(bells[0].i + 37.3) < 0.6, 'it is an ordinary track of the library, marked: ' + JSON.stringify(bells));
  ok(await p.evaluate(()=> !window.__dbg.getRoot().library.find(t=> t.bell).hasArtwork), 'with no picture');

  // How loud: as it came out in its own album, not as an album of its own.
  const lev = await p.evaluate(()=>{ const r = window.__dbg.getRoot(), t = r.library.find(t=> t.bell), L = m=> +window.__bell.level(t, m).db.toFixed(1), un = Object.assign({}, t); delete un.bell;
    return {album: L('album'), track: L('track'), off: L('off'), unmarked: +window.__bell.level(un, 'album').db.toFixed(1), chant: +window.__bell.level(r.library.find(t=> t.id === 'pw0'), 'album').db.toFixed(1), inAlbum: +window.__bell.level(Object.assign({}, r.library.find(t=> t.id === 'pw3'), {bell: 1}), 'track').db.toFixed(1)}; });
  ok(Math.abs(lev.album - lev.chant) < 0.6 && lev.track === lev.album && lev.off === 0, 'By album and By track both turn it down as its album is (' + JSON.stringify(lev) + ')');
  ok(lev.unmarked > 18, 'where an unmarked track like it would be turned up ' + lev.unmarked + ' dB');
  ok(Math.abs(lev.inAlbum - lev.chant) < 0.05, 'a bell in an album it is the soft part of takes that album\'s gain');

  // Its own volume, for every place it's used (kr37, 26 Dec 2026).
  await p.evaluate(()=> window.__bell.select([])); await clickText(p, '#edCtxBar .tb-btn', '^Bell$'); await sleep(300);
  await vol('4.5'); d = await dlg();
  ok(d.save && d.vol === '4.5', 'changing the volume offers Save volume');
  await p.click('#bellVolumeSave'); await sleep(500);
  bells = await lib(); d = await dlg();
  ok(bells.length === 1 && bells[0].vol === 4.5 && Math.abs(bells[0].db - lev.album - 4.5) < 0.11, 'saved on the bell itself: ' + JSON.stringify(bells));
  ok(d && d.vol === '4.5' && !d.save && (await items()).split('|').length === 4, 'the dialog stays, and nothing was added to the playlist');
  await vol('-2'); await clickText(p, '.modal button', '^Cancel$'); await sleep(200);
  ok((await lib())[0].vol === 4.5, 'Cancel leaves the volume as it was');
  await clickText(p, '#edCtxBar .tb-btn', '^Bell$'); await sleep(300);
  await vol('3'); await p.click('#bellGo'); await sleep(500);
  bells = await lib();
  ok(bells.length === 1 && bells[0].vol === 3 && await items() === 'Prayer 0|Bell|Prayer 1|stop|Bell', 'used again: the same track, its volume changed with Add bell too: ' + await items());

  // One from the library, named; then not a bell any more.
  await clickText(p, '#edCtxBar .tb-btn', '^Bell$'); await sleep(300);
  await p.click('#bellFromLibrary'); await sleep(300);
  await p.type('#bellSearch', 'prayer 3'); await sleep(200);
  ok(await p.evaluate(()=> document.querySelectorAll('#bellList .lib-row').length) === 1, 'From the library: found by its name');
  await p.click('#bellList .lib-row button'); await sleep(300);
  await p.evaluate(()=>{ document.getElementById('bellName').value = 'Gong'; }); await p.click('#bellMake'); await sleep(400);
  d = await dlg();
  ok(d && d.options === 'Bell|Gong' && d.chosen === 'Gong' && d.unmark, 'it joins the list, chosen: ' + JSON.stringify(d));
  await p.click('#bellUnmark'); await sleep(300); d = await dlg();
  ok(d.options === 'Bell' && await p.evaluate(()=>{ const t = window.__dbg.getRoot().library.find(t=> t.id === 'pw3'); return t && !t.bell && t.name === 'Gong'; }), 'Not a bell: off the list, the track kept');

  // One from a file.
  const [ch] = await Promise.all([p.waitForFileChooser(), p.click('#bellFromFile')]);
  await ch.accept([path.join(__dirname, 'fixtures', 'tone.mp3')]);
  await until(p, ()=> !!document.getElementById('bellMake'));
  await p.evaluate(()=>{ document.getElementById('bellName').value = 'Bowl'; }); await p.click('#bellMake');
  ok(await until(p, ()=>{ const s = document.getElementById('bellPick'); return s && s.selectedOptions[0].textContent === 'Bowl'; }), 'From a file: imported under the name typed, and chosen');
  await p.click('#bellGo'); await sleep(500);
  ok(/Bowl$/.test(await items()), 'and added');
  // Undo takes out the item.
  await p.evaluate(()=> document.activeElement && document.activeElement.blur());
  await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); await sleep(700);
  ok(!/Bowl$/.test(await items()), 'Undo takes it out of the playlist: ' + await items());
  // The bell stands in for a picture (2.14.023): the supplied one's, and the person's own in another colour; a picture of its own wins.
  await p.evaluate(()=> window.__undo.redo()); await sleep(700);
  await p.evaluate(()=> window.__undo.put('audio', {id: 'pw0', blob: new Blob(['x'], {type: 'audio/mpeg'})})); // (something for Playing to queue)
  const arts = async ()=>{ await p.evaluate(()=> window.__dbg.setMode('playing')); await sleep(400); await p.evaluate(()=> window.__personal.queueList('pl1')); await until(p, ()=> document.querySelectorAll('#playingTrackList .item-row').length > 4); return p.evaluate(()=>{ return new Promise(r=> setTimeout(()=> r([...document.querySelectorAll('#playingTrackList .item-row')].map(x=>{ const b = x.querySelector('.bell-art'); return x.querySelector('.tn').textContent + ':' + (b ? getComputedStyle(b).color : x.querySelector('.thumb') ? 'picture' : x.querySelector('.thumb-placeholder') ? 'note' : '-'); })), 700)); }); };
  let a = await arts(); const of = n=> (a.find(x=> x.startsWith(n + ':')) || '').split(':')[1];
  await p.screenshot({path: 'shots/bell-art.png'});
  ok(/^rgb/.test(of('Bell')) && /^rgb/.test(of('Bowl')) && of('Bell') !== of('Bowl') && of('Prayer 0') === 'note', 'on Playing, bells show the bell, the person\'s own in another colour: ' + a.join(', '));
  await p.evaluate(async()=>{ const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); const blob = await new Promise(r=> c.toBlob(r)); const t = window.__dbg.getRoot().library.find(t=> t.name === 'Bowl'); await window.__undo.put('artwork', {id: t.id, blob}); t.hasArtwork = true; });
  await p.evaluate(()=> window.__dbg.setMode('editing')); await sleep(300);
  a = await arts(); ok(of('Bowl') === 'picture' && /^rgb/.test(of('Bell')), 'a bell with a picture of its own shows that: ' + a.join(', '));
  await p.evaluate(()=>{ const t = window.__dbg.getRoot().library.find(t=> t.name === 'Bowl'); t.hasArtwork = false; window.__dbg.setMode('editing'); }); await sleep(400);
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
})();

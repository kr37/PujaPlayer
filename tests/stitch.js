// Stitch (2.14.019): tracks one after another in a playlist, and the
// silences between them, into one new track; and silences of part of a second.
// The new track's file has its details in it from the start (2.15.027, by ffprobe).
//   node stitch.js        (needs only the http server of serve.sh, with ffmpeg/)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const until = async (p, fn, arg, tries = 80)=>{ for(let i = 0; i < tries; i++){ if(await p.evaluate(fn, arg)) return true; await sleep(250); } return false; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-stitch-')); process.on('exit', ()=> fs.rmSync(tmp, {recursive: true, force: true}));
const tone = (name, f, d, ...enc)=>{ execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=' + d, ...enc, path.join(tmp, name)]); return {name, b64: fs.readFileSync(path.join(tmp, name)).toString('base64')}; };
const FILES = [tone('a.mp3', 400, 4, '-ac', '2', '-b:a', '128k'), tone('b.mp3', 1000, 3, '-ac', '2', '-b:a', '192k', '-metadata', 'title=b'), tone('c.wav', 2000, 2), tone('d.mp3', 3000, 2, '-ac', '2', '-ar', '48000', '-b:a', '128k')];
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:d=1', '-frames:v', '1', path.join(tmp, 'art.jpg')]);
const ART = fs.readFileSync(path.join(tmp, 'art.jpg')).toString('base64');
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox', ...(process.env.CHROME_ARGS||'').split(' ').filter(Boolean)]});
  const p = await b.newPage(); await p.setViewport({width:1300,height:900});
  let said = ''; p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  p.on('dialog', d=>{ said = d.message(); d.dismiss(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(async files=>{
    const r = window.__dbg.getRoot(); r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState();
    window.__dbg.bulkImportFolder(files.map(f=>{ const x = new File([Uint8Array.from(atob(f.b64), c=> c.charCodeAt(0))], f.name, {type: /wav/.test(f.name) ? 'audio/wav' : 'audio/mpeg'}); Object.defineProperty(x, 'webkitRelativePath', {value: 'Set/' + f.name}); return x; }));
  }, FILES);
  await until(p, ()=> !!document.getElementById('folderImportGo')); await p.click('#folderImportGo');
  await until(p, ()=> window.__dbg.getRoot().library.length >= 4 && !document.getElementById('bulkImportStatus')); await sleep(600);
  for(const x of ['^OK$','^Close$','^Not now$','^Keep them$']){ await clickText(p,'.modal button',x); await sleep(200); }
  await until(p, ()=> window.__dbg.getRoot().library.every(t=> t.loudness));
  // b and d have a picture: the first in a stitched track's parts is its own.
  await p.evaluate(async b64=>{ for(const t of window.__dbg.getRoot().library) if(/^[bd]\./.test(t.filename)){ await window.__idbPut('artwork', {id: t.id, blob: new Blob([Uint8Array.from(atob(b64), c=> c.charCodeAt(0))], {type: 'image/jpeg'})}); t.hasArtwork = true; } await window.__dbg.saveState(); }, ART);
  // What the stored file itself says, read by ffprobe, how often it was stored, and whether the library knows it's in step.
  await p.evaluate(()=>{ window.__stored = []; window.__storePutWatch(r=> window.__stored.push(r.id)); });
  const says = async file=>{
    const r = await p.evaluate(async file=>{ const t = window.__dbg.getRoot().library.find(x=> x.filename === file), u = new Uint8Array(await (await window.__idbGet('audio', t.id)).blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return {b64: btoa(s), puts: window.__stored.filter(i=> i === t.id).length, step: !!t.fileTags && t.fileTags.name === t.name && t.fileTags.art > 0 && t.fileSize === u.length}; }, file);
    const f = path.join(tmp, 'got-' + file.replace(/\W+/g, '-') + path.extname(file)); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
    const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream=codec_type', '-of', 'json', f]));
    return {tags: j.format.tags || {}, art: j.streams.some(s=> s.codec_type === 'video'), puts: r.puts, step: r.step};
  };
  // a, 0.5 s, b, stop, c, d; levels as measured, b with its own volume.
  await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(), id = n=> r.library.find(t=> t.filename.startsWith(n + '.')).id;
    const b = r.library.find(t=> t.filename === 'b.mp3'); b.volumeDb = -6; r.settings.levelMode = 'off';
    r.tree.push({id: 'pl1', kind: 'playlist', name: 'Set list', order: 9, items: [{id: 'ia', kind: 'track', refId: id('a')}, {id: 'is', kind: 'silence', seconds: 1, name: 'x'}, {id: 'ib', kind: 'track', refId: id('b')}, {id: 'ix', kind: 'stop', name: 'Stop'}, {id: 'ic', kind: 'track', refId: id('c')}, {id: 'id', kind: 'track', refId: id('d')}].map((x, i)=> Object.assign(x, {order: i}))});
    await window.__dbg.saveState(); window.__dbg.setMode('editing'); window.__dbg.editPl('pl1');
  }); await sleep(400);
  const select = async ids=>{ await p.evaluate(ids=> window.__bell.select(ids), ids); await sleep(200); };
  const items = ()=> p.evaluate(()=> window.__dbg.getRoot().tree.find(x=> x.id === 'pl1').items.slice().sort((a, b)=> a.order - b.order).map(x=>{ const t = window.__dbg.getRoot().library.find(l=> l.id === x.refId); return t ? t.filename : x.kind + (x.seconds || ''); }).join('|'));
  const enabled = ()=> p.evaluate(()=> !([...document.querySelectorAll('#edCtxBar .tb-btn')].find(x=> x.textContent.trim() === 'Stitch') || {disabled: true}).disabled);
  const press = async ()=>{ said = ''; await clickText(p, '#edCtxBar .tb-btn', '^Stitch$'); await sleep(300); };

  // A silence of half a second, by its dialog.
  await select(['is']); await clickText(p, '#edCtxBar .tb-btn', '^Edit$'); await sleep(300);
  await p.evaluate(()=>{ const s = document.getElementById('silenceSec'); s.value = '0.5'; s.dispatchEvent(new Event('input', {bubbles: true})); });
  await clickText(p, '.modal button', '^Save$'); await sleep(400);
  ok(await items() === 'a.mp3|silence0.5|b.mp3|stop|c.wav|d.mp3', 'a silence can be half a second: ' + await items());
  ok(await p.evaluate(()=> /0:00\.5/.test(document.getElementById('editorColB').textContent)), 'and its row says 0:00.5');
  const names = await p.evaluate(()=>{ const P = window.__personal; return [P.fmt(90), P.fmt(1.25), P.fromName('Silence 1 minute 0.5 seconds'), P.itemFrom({kind: 'silence', seconds: 0.522, name: 'Silence 0.5 seconds'}).seconds, P.itemFrom({kind: 'silence', seconds: 60.03, name: 'Rest'}).seconds, P.itemFrom({kind: 'silence', seconds: 0.522, name: 'Rest'}).seconds]; });
  ok(JSON.stringify(names) === '["1:30","0:01.25",60.5,0.5,60,0.5]', 'its time in lists, and its length read back from an export: ' + JSON.stringify(names));

  // What can't be stitched, and why.
  await select(['ia']); ok(!(await enabled()), 'one item: Stitch is off');
  await select(['ia', 'ib']); ok(await enabled(), 'two: on'); await press();
  ok(/next to each other/.test(said), 'not one after another: said (' + said.slice(0, 60) + '…)');
  await select(['ib', 'ix', 'ic']); await press();
  ok(/There's a stop/.test(said), 'with a stop between: said');

  // MP3s alike, with the silence: joined by their frames.
  const open = await select(['ia', 'is', 'ib']) || await press() || await p.evaluate(()=> document.getElementById('modalBody').textContent.replace(/\s+/g, ' '));
  ok(/3 items, 0:07 in all/.test(open), 'the dialog says what goes in');
  await p.screenshot({path: 'shots/stitch.png'});
  await p.evaluate(()=>{ document.getElementById('stitchName').value = 'Joined'; document.getElementById('stitchArtist').value = 'Someone'; document.getElementById('stitchAlbum').value = 'Whole'; document.getElementById('stitchNo').value = '7'; });
  await p.click('#stitchGo'); await until(p, ()=> !window.__stitch.busy()); await sleep(500);
  ok(await items() === 'Joined.mp3|stop|c.wav|d.mp3', 'one track in their place: ' + await items());
  // What's in a file: its length, and the level (dB) and pitch at some moments.
  const listen = (file, at)=> p.evaluate(async (file, at)=>{
    const t = window.__dbg.getRoot().library.find(x=> x.filename === file), rec = await window.__idbGet('audio', t.id);
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await rec.blob.arrayBuffer()), d = buf.getChannelData(0);
    const el = new Audio(URL.createObjectURL(rec.blob)); await new Promise((r, j)=>{ el.onloadedmetadata = r; el.onerror = j; });
    return {name: t.name, artist: t.artist, album: t.album, no: t.trackNo, vol: t.volumeDb || 0, lib: +t.duration.toFixed(2), player: +el.duration.toFixed(2), sound: +buf.duration.toFixed(2), spots: at.map(s=>{ const a = Math.round(s * 44100), n = 8820; let sum = 0, z = 0; for(let i = a; i < a + n; i++){ sum += d[i] * d[i]; if(d[i] >= 0 && d[i - 1] < 0) z++; } return {db: Math.round(10 * Math.log10(sum / n + 1e-9)), hz: Math.round(z / n * 44100 / 50) * 50}; })};
  }, file, at);
  let j = await listen('Joined.mp3', [2, 4.25, 6]);
  ok(j.name === 'Joined' && j.artist === 'Someone' && j.album === 'Whole' && j.no === 7, 'with the details typed');
  let q = await says('Joined.mp3');
  ok(q.tags.title === 'Joined' && q.tags.artist === 'Someone' && q.tags.album === 'Whole' && q.tags.track === '7' && q.art, 'and they, and the picture, are in its file (' + JSON.stringify(q.tags) + ')');
  ok(q.puts === 1 && q.step, 'stored once, and the library knows its file is in step');
  ok(Math.abs(j.lib - 7.6) < 0.15 && Math.abs(j.player - j.lib) < 0.1 && Math.abs(j.sound - j.lib) < 0.1, 'its length is the parts\' together, for the library, the player and the decoder: ' + [j.lib, j.player, j.sound]);
  ok(j.spots[0].hz === 400 && j.spots[1].db < -70 && j.spots[2].hz === 1000, 'a, then silence, then b: ' + JSON.stringify(j.spots));
  ok(Math.abs(j.spots[0].db - j.spots[2].db - 6) <= 1 && j.vol === 0, 'the one whose own volume is −6 dB is that much softer in it');
  const back = await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); return r.library.length; });
  ok(back === 5, 'the originals are still in the library');
  await p.evaluate(()=> document.activeElement && document.activeElement.blur());
  await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); await sleep(800);
  ok(await items() === 'a.mp3|silence0.5|b.mp3|stop|c.wav|d.mp3', 'one Undo brings the items back: ' + await items());

  // Not alike (a WAV, and an MP3 of another rate): only added to the library. First with no converter here, then with it.
  for(const conv of [false, true]){
    if(conv) await p.evaluate(()=> window.__stitchConverter());
    const name = conv ? 'Mixed two' : 'Mixed one';
    await select(['ic', 'id']); await press();
    await p.evaluate(name=>{ document.getElementById('stitchName').value = name; document.querySelector('input[name="stitchPlace"][value="add"]').click(); }, name);
    await p.click('#stitchGo'); await until(p, ()=> !window.__stitch.busy(), null, 200); await sleep(500);
    ok(/c\.wav\|d\.mp3$/.test(await items()), 'only added to the library: the playlist is as it was');
    const file = name + (conv ? '.mp3' : '.wav'); j = await listen(file, [1, 3]);
    ok(Math.abs(j.lib - 4) < 0.15 && Math.abs(j.player - j.lib) < 0.12 && j.spots[0].hz === 2000 && j.spots[1].hz === 3000, (conv ? 'through the converter: ' : 'decoded, with no converter: ') + JSON.stringify(j));
    q = await says(file);
    ok(q.tags.title === name && q.art && q.puts === 1 && q.step, 'its file has its name and the picture too, stored once (' + JSON.stringify(q.tags) + ')');
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
})();

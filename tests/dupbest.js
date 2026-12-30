// Duplicates begins with the best package chosen (2.15.019; kr37, TODO #9):
// the copy kept is one whose audio is on this device, and what it lacks (a
// picture, an artist, a track number of its own album) is taken from the
// copies to be deleted. Every copy with nothing to play here says so, and
// keeping one of those while deleting one with audio asks first.
//   node dupbest.js CODE
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php';
const TONE = fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3')).toString('base64');
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
// A library of these tracks only. audio/art: whether the file is really here;
// saysArt: marked with a picture that isn't.
const setLibrary = (p, tracks, used)=> p.evaluate(async (tracks, used, b64)=>{
  const r = window.__dbg.getRoot(), bytes = Uint8Array.from(atob(b64), c=> c.charCodeAt(0));
  if(document.getElementById('dupPage')) window.__dup.close();
  r.library = tracks.map(x=> ({id: x.id, name: x.name, artist: x.artist || '', album: x.album || '', trackNo: x.no == null ? null : x.no, duration: x.dur, sampleRate: x.rate, channels: x.ch, fileTags: x.tagArt ? {art: x.tagArt} : undefined, peaks: [0.5, 0.4], hasArtwork: !!(x.art || x.saysArt), filename: x.id + '.' + (x.ext || 'mp3'), fileSize: x.kbps ? x.kbps * 125 * x.dur + (x.tagArt || 0) : bytes.length, loudness: {i: -18, p: -1}}));
  r.tree = [{id: 'plD', kind: 'playlist', name: 'Puja', order: 0, items: (used || []).map((id, i)=> ({id: 'it' + i, kind: 'track', refId: id, order: i}))}];
  await window.__dbg.saveState();
  for(const x of tracks){
    if(x.audio) await window.__idbPut('audio', {id: x.id, blob: new Blob([bytes], {type: 'audio/mpeg'})}); else await window.__idbDel('audio', x.id);
    if(x.art){ const c = document.createElement('canvas'); c.width = c.height = 60; const g = c.getContext('2d'); g.fillStyle = x.art; g.fillRect(0, 0, 60, 60); await window.__idbPut('artwork', {id: x.id, blob: await new Promise(d=> c.toBlob(d, 'image/png'))}); }
    else await window.__idbDel('artwork', x.id);
  }
  await window.__dbg.saveState();
}, tracks, used, TONE);
const now = async p=>{ for(let i = 0; i < 50; i++){ await sleep(100); if((await p.evaluate(()=> window.__dup.now())).seen) break; } await sleep(150); return p.evaluate(()=> window.__dup.now()); };
const open = async (p, albums)=>{ await p.evaluate(a=> window.__dup.open(a), albums || null); return now(p); };
const cards = p=> p.evaluate(()=> [...document.querySelectorAll('#dupCards .dup-card')].map(c=> ({badge: c.querySelector('.dup-badge').textContent, warn: (c.querySelector('.dup-warn') || {}).textContent || '', artist: c.querySelector('.dup-artist').textContent, on: [...c.querySelectorAll('.dup-chip.on')].map(b=> b.textContent), chips: [...c.querySelectorAll('.dup-chip')].map(b=> b.textContent)})));
const card = (p, i, sel)=> p.evaluate((i, sel)=> document.querySelectorAll('#dupCards .dup-card')[i].querySelector(sel).click(), i, sel);
const track = (p, id)=> p.evaluate(id=>{ const x = window.__dbg.getRoot().library.find(t=> t.id === id); return x ? {artist: x.artist, no: x.trackNo, art: x.hasArtwork, album: x.album} : null; }, id);
const refs = p=> p.evaluate(()=> window.__dbg.getRoot().tree[0].items.map(i=> i.refId).join());
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.dismiss(); });
  await p.goto('http://localhost:8861/37-player.html',{waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());

  // 1. The one with audio is kept, though another has the picture, the number and all the use
  const HJ = [{id: 'a1', name: 'Heart Jewel', album: 'Prayers', no: 3, dur: 100, art: 'red'}, {id: 'a2', name: 'Heart Jewel', album: 'Prayers', dur: 100, audio: true}, {id: 'a3', name: 'Heart Jewel', artist: 'Manjushri', album: 'Prayers', dur: 100}];
  await setLibrary(p, HJ, ['a1', 'a1', 'a2', 'a3']);
  let s = await open(p), c = await cards(p);
  await p.screenshot({path: 'shots/dupbest-1.png'});
  ok(s.main === 'a2', 'the copy with audio is the one kept (' + s.main + ')');
  ok(s.takes.artwork === 'a1' && s.takes.artist === 'a3' && s.takes.trackNo === 'a1' && Object.keys(s.takes).length === 3, 'it takes the picture and number from one, the artist from another: ' + JSON.stringify(s.takes));
  ok(c.filter(x=> x.warn === 'No audio on this device').length === 2 && !c.find(x=> /★/.test(x.badge)).warn, 'both copies with no audio say so, the one kept doesn\'t');
  ok(c.find(x=> /★/.test(x.badge)).artist === 'Manjushri', 'the ★ card shows what it will be');
  await p.click('#dupApply'); await sleep(400);
  ok(/^Delete files\?/.test(await modal(p)), 'Apply asks only the usual question');
  await p.click('#dupConfirmGo'); await sleep(900);
  let t = await track(p, 'a2');
  ok(t.art && t.artist === 'Manjushri' && t.no === 3 && await p.evaluate(async()=> !!(await window.__idbGet('artwork', 'a2'))), 'applied: the kept copy has them all');
  ok(!await track(p, 'a1') && !await track(p, 'a3') && await refs(p) === 'a2,a2,a2,a2', 'the others are gone, and the playlist uses the one kept');
  await p.click('#dupUndo'); await sleep(900);
  t = await track(p, 'a2');
  ok(!t.art && !t.artist && t.no == null && await refs(p) === 'a1,a1,a2,a3', 'Undo puts everything back');

  // 2. A person's own choice: chips, and a copy with no audio
  s = await now(p); let i1 = s.ids.indexOf('a1'), i2 = s.ids.indexOf('a2'), i3 = s.ids.indexOf('a3');
  await p.evaluate(i=> [...document.querySelectorAll('#dupCards .dup-card')[i].querySelectorAll('.dup-chip')].find(x=> x.textContent === 'Artwork').click(), i1);
  await card(p, i3, '[data-mark="ignore"]');
  s = await now(p);
  ok(!s.takes.artwork && !s.takes.artist && s.takes.trackNo === 'a1', 'a detail turned off stays off; one from a copy no longer deleted is let go: ' + JSON.stringify(s.takes));
  await card(p, i3, '[data-mark="delete"]');
  await card(p, i1, '.dup-name');
  s = await now(p);
  ok(s.main === 'a1' && s.takes.artist === 'a3' && !s.takes.artwork, 'choosing another copy works out what that one lacks: ' + JSON.stringify(s.takes));
  await p.click('#dupApply'); await sleep(400);
  let m = await modal(p);
  await p.screenshot({path: 'shots/dupbest-2.png'});
  ok(/^Keep the copy with no audio\?/.test(m) && /“Heart Jewel”/.test(m), 'keeping one with no audio and deleting the one with it asks first');
  await clickText(p, '.modal button', '^Cancel$'); await sleep(300);
  ok((await now(p)).main === 'a1' && !!await track(p, 'a2'), 'Cancel changes nothing');
  await p.click('#dupApply'); await sleep(400); await p.click('#dupNoAudioUse'); await sleep(300);
  s = await now(p);
  ok(s.main === 'a2' && s.marks.a1 === 'delete' && !!await track(p, 'a1'), 'Keep the one with audio chooses it, and nothing is deleted yet');
  await card(p, i1, '.dup-name'); await p.click('#dupApply'); await sleep(400); await p.click('#dupNoAudioGo'); await sleep(900);
  ok(!!await track(p, 'a1') && !await track(p, 'a2'), 'Delete it anyway does');

  // 3. What isn't taken: a number of another album, a picture that isn't here; the commonest artist; "Unknown Artist"
  await setLibrary(p, [{id: 'b1', name: 'Mandala', artist: 'Unknown Artist', album: 'Offerings', dur: 200, audio: true, art: 'blue'}, {id: 'b2', name: 'Mandala', artist: 'Typo', album: 'Best of', no: 9, dur: 200, audio: true}, {id: 'b3', name: 'Mandala', artist: 'Kadampa', album: 'Other', dur: 200}, {id: 'b4', name: 'Mandala', artist: 'Kadampa', album: 'Another', dur: 200},
    {id: 'c1', name: 'Tara', album: 'T', dur: 300, audio: true, no: 1, artist: 'K'}, {id: 'c2', name: 'Tara', album: 'T', dur: 300, saysArt: true}, {id: 'c3', name: 'Tara', album: 'T', dur: 300, art: 'green'}], ['b1', 'b1', 'b1']);
  s = await open(p);
  if(!s.ids.includes('b1')){ await p.click('#dupNext'); s = await now(p); }
  ok(s.main === 'b1' && ['b3', 'b4'].includes(s.takes.artist) && !s.takes.trackNo && !s.takes.artwork && !s.takes.album, 'the artist most copies agree on replaces “Unknown Artist”; no number from another album: ' + JSON.stringify(s.takes));
  await p.click(await p.evaluate(()=> document.getElementById('dupNext').disabled) ? '#dupPrev' : '#dupNext'); s = await now(p); c = await cards(p);
  ok(s.main === 'c1' && s.takes.artwork === 'c3', 'a picture is taken from the copy that has it here, not one only marked with it');
  ok(!c[s.ids.indexOf('c2')].chips.includes('Artwork'), 'and the one only marked isn\'t offered');

  // 4. No copy has audio: said on each, one still suggested, no extra question
  await setLibrary(p, [{id: 'd1', name: 'Vajra', album: 'V', dur: 400}, {id: 'd2', name: 'Vajra', album: 'V', dur: 400, art: 'red'}], ['d1']);
  s = await open(p); c = await cards(p);
  ok(s.main === 'd2' && c.every(x=> x.warn === 'No audio on this device'), 'none with audio: both say so');
  await p.click('#dupApply'); await sleep(400);
  ok(/^Delete files\?/.test(await modal(p)), 'and Apply asks only the usual question');
  await clickText(p, '.modal button', '^Cancel$'); await sleep(200);

  // 5. Deleting a whole album whose tracks' other copies have no audio
  await setLibrary(p, [{id: 'e1', name: 'Dakini', album: 'Full', no: 1, dur: 500, audio: true}, {id: 'e2', name: 'Dakini', album: 'Empty', no: 1, dur: 500}], ['e1', 'e1']);
  s = await open(p);
  ok(s.main === 'e1', 'two alike but for the audio: the one with it');
  const del = album=> p.evaluate(a=> [...document.querySelectorAll('.dup-album-col')].find(x=> x.querySelector('.dup-album-name').textContent.startsWith(a)).querySelector('.dup-album-del').click(), album);
  await del('Full'); await sleep(500); m = await modal(p);
  ok(/2 playlist entries will switch/.test(m) && /2 of those entries would have nothing to play here/.test(m), 'deleting the album with the audio says what would fall silent');
  await clickText(p, '.modal button', '^Cancel$'); await sleep(300);
  await del('Empty'); await sleep(500); m = await modal(p);
  ok(/Delete the album “Empty”/.test(m) && !/nothing to play/.test(m), 'deleting the empty one doesn\'t');
  await clickText(p, '.modal button', '^Cancel$'); await sleep(300);

  // 6. Different formats (2.15.023): which of these is kept, the others having the artwork and all the use
  const pick = async (what, policy, ...files)=>{
    await p.evaluate(pol=>{ const r = window.__dbg.getRoot(); if(pol) r.formatPolicy = pol; else delete r.formatPolicy; }, policy);
    await setLibrary(p, files.map((f, i)=> ({id: 'g' + i, name: 'Format', album: 'G', dur: 240, audio: true, rate: 44100, ch: 2, art: i ? 'red' : null, ...f})), ['g1', 'g1', 'g1', 'g1']);
    const s = await open(p); ok(s.main === 'g0', what + ' (' + s.main + ')'); return s;
  };
  const mp3 = (kbps, more)=> ({ext: 'mp3', kbps, ...more}), m4a = (kbps, more)=> ({ext: 'm4a', kbps, ...more}), wav = more=> ({ext: 'wav', kbps: 1411, ...more});
  const s6 = await pick('an MP3 at 192 over a WAV, and it takes the artwork', null, mp3(192), wav());
  ok(s6.takes.artwork === 'g1', 'the artwork comes from the WAV');
  await p.screenshot({path: 'shots/dupbest-3.png'});
  ok(await p.evaluate(()=> [...document.querySelectorAll('.dup-format')].map(e=> e.textContent).sort().join('|')) === 'MP3 192k · 44.1 kHz · stereo|WAV · 44.1 kHz · stereo', 'the cards say each file\'s format');
  await pick('192 over 320, alike otherwise', null, mp3(192), mp3(320));
  await pick('320 at 44.1 kHz over 192 at 48', null, mp3(320), mp3(192, {rate: 48000}));
  await pick('the sample rate counts before the channels', null, mp3(192, {ch: 1}), mp3(192, {rate: 48000}));
  await pick('stereo over mono', null, mp3(192), mp3(96, {ch: 1}));
  await pick('a mono MP3 at 96 is a good one: over a WAV', null, mp3(96, {ch: 1}), wav());
  await pick('an MP3 over an M4A', null, mp3(192), m4a(192));
  await pick('an M4A at 256 over a WAV', null, m4a(256), wav());
  await pick('a WAV over a poor MP3', null, wav(), mp3(96));
  await pick('the better of two poor ones', null, m4a(128), mp3(64));
  await pick('a poor MP3 over an Ogg', null, mp3(128), {ext: 'ogg', kbps: 192});
  await pick('Apple Lossless counts as lossless: under a good MP3', null, mp3(320), m4a(800));
  await pick('a big picture inside the file isn\'t its bitrate', null, mp3(192, {tagArt: 3000000}), mp3(256));
  await pick('Best for Apple: an M4A over an MP3', {preset: 'apple'}, m4a(192), mp3(192));
  await pick('Don\'t touch my files: the WAV', {when: 'untouched'}, wav(), mp3(192));
  await pick('having audio here still comes first', null, wav(), mp3(192, {audio: false}));
  await p.evaluate(()=>{ delete window.__dbg.getRoot().formatPolicy; });

  // 7. Each card's own Play/Pause (2.15.025)
  await setLibrary(p, [{id: 'h1', name: 'Listen', album: 'A', dur: 60, audio: true}, {id: 'h2', name: 'Listen', album: 'B', dur: 60, audio: true, art: 'white'}], ['h1']);
  s = await open(p);
  const glyphs = ()=> p.evaluate(()=> [...document.querySelectorAll('#dupCards .dup-play')].map(x=> x.classList.contains('is-pause') ? 'pause' : 'play').join());
  const sound = ()=> p.evaluate(()=>{ const a = document.getElementById('dupAudio'); return (a.paused ? 'paused ' : 'playing ') + (a.dataset.id || ''); });
  const [x1, x2] = s.ids; const before = s.main;
  ok(await glyphs() === 'play,play', 'nothing plays: both say play');
  await p.screenshot({path: 'shots/dupbest-4.png'});
  await card(p, 0, '.dup-play'); await sleep(700);
  ok(await sound() === 'playing ' + x1 && await glyphs() === 'pause,play', 'pressed: it plays, and its button is a pause');
  await p.screenshot({path: 'shots/dupbest-5.png'});
  await card(p, 1, '.dup-play'); await sleep(700);
  ok(await sound() === 'playing ' + x2 && await glyphs() === 'play,pause', 'the other takes over');
  await card(p, 0, '[data-mark="keep"]'); await card(p, 1, '[data-mark="keep"]'); await sleep(200);
  ok(await glyphs() === 'play,pause', 'the cards drawn again still say which one plays');
  await card(p, 1, '.dup-play'); await sleep(300);
  ok(await sound() === 'paused ' + x2 && await glyphs() === 'play,play', 'pressed again: paused');
  ok((await now(p)).main === before, 'playing a copy doesn\'t choose it');
  await p.evaluate(()=>{ const b = document.querySelectorAll('#dupCards .dup-play'); b[0].click(); b[1].click(); b[0].click(); }); await sleep(900);
  ok(await sound() === 'playing ' + x1, 'of several pressed quickly, the last plays');
  await p.evaluate(()=> document.getElementById('dupAudio').pause());

  // 8. In a shared library, one on its way comes before one with nothing
  await setLibrary(p, [{id: 'f1', name: 'Lamrim', album: 'L', dur: 600, art: 'red', no: 2, artist: 'K'}, {id: 'f2', name: 'Lamrim', album: 'L', dur: 600, audio: true}], ['f1']);
  p.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC).catch(()=>{});
  for(let i = 0; i < 60; i++){ await sleep(300); if(/shared/i.test(await modal(p))) await p.evaluate(()=>{ const r = document.querySelector('.modal'); if(r && r.querySelector('#askGo')){ window.__radio && window.__radio('^Combine'); } }); const st = await p.evaluate(()=> window.__dbg3.status()); if(st.version >= 1 && st.state !== 'syncing' && !st.transfer) break; }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await p.evaluate(()=>{ window.__holdFetch = true; });
  await p.setOfflineMode(true);
  await p.evaluate(()=> window.__press.coming('f2')); await sleep(600);
  s = await open(p); c = await cards(p);
  ok(s.main === 'f2' && /on its way from the shared library/.test(c[s.ids.indexOf('f2')].warn) && c[s.ids.indexOf('f1')].warn, 'one on its way is kept before one with nothing: “' + c[s.ids.indexOf('f2')].warn + '”, “' + c[s.ids.indexOf('f1')].warn + '”');
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close();
})().catch(e=>{ console.log('ERR', e); process.exit(1); });

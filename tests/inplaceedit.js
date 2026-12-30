// An edit to tracks used in place (2.15.028; kr37, 30 Dec 2026): PujaPlayer
// never changes those files, so once the edit is saved a dialog says so and
// offers to copy or move just those tracks into the library, brought up to
// date. Through the stand-in shell; the files read by ffprobe.
//   node inplaceedit.js
const puppeteer = require('puppeteer-core'); const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = p=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | ').replace(/\s+/g, ' '));
const waitModal = async (p, re, ms)=>{ let x = ''; for(let i = 0; i < (ms || 8000) / 100; i++){ x = await modalText(p).catch(()=> ''); if(re.test(x)) return x; await sleep(100); } return x; };
const closeModals = p=> p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-inplaceedit-')); process.on('exit', ()=> fs.rmSync(tmp, {recursive: true, force: true}));
const tone = (name, f)=>{ const at = path.join(tmp, name); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=8', '-ac', '2', '-b:a', '128k', '-metadata', 'title=' + name.replace('.mp3', ''), '-metadata', 'artist=Old', '-metadata', 'album=Old Album', at]); return fs.readFileSync(at).toString('base64'); };
const disk = (p, at, b64)=> p.evaluate(async (at, b64)=>{
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('fake-shell', {create: true}); const parts = at.split('/'), name = parts.pop();
  for(const x of parts){ try{ d = await d.getDirectoryHandle(x, {create: b64 != null}); }catch(e){ return null; } }
  if(b64 != null){ const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(Uint8Array.from(atob(b64), c=> c.charCodeAt(0))); await w.close(); return true; }
  try{ const u = new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }catch(e){ return null; }
}, at, b64 == null ? null : b64);
const tagsOf = b64=>{ const f = path.join(tmp, 'got.mp3'); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', f])).format.tags || {}; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  const alerts = []; p.on('dialog', async d=>{ alerts.push(d.message()); await d.accept(); });
  await p.evaluateOnNewDocument(shell=>{ window.__noAutoConverter = true; window.__retagLaterMs = 300; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  for(const x of ['^Use this place$', '^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await closeModals(p);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
  const T = 'Users/Me/Music/Talks', NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'], orig = {};
  for(const [i, n] of NAMES.entries()){ orig[n] = tone(n + '.mp3', 300 + i * 50); await disk(p, T + '/' + n + '.mp3', orig[n]); }
  await p.evaluate(pick=>{ window.__fakeShellPick = pick; window.__disk.openImportChoice(); }, T); await sleep(400);
  await clickText(p, '.modal button', '^Choose a folder'); await waitModal(p, /How should PujaPlayer take/); await clickText(p, '.modal button', '^Use in place$');
  for(let i = 0; i < 60 && !(await p.$('#folderImportGo')); i++) await sleep(250); await p.click('#folderImportGo');
  for(let i = 0; i < 80; i++){ await sleep(250); if(await p.evaluate(()=> window.__dbg.getRoot().library.length === 7)) break; }
  await sleep(1500); await closeModals(p);
  // And one recording of the library's own.
  await p.evaluate(async data=>{ const R = window.__dbg.getRoot(); await window.__disk.idbPut('audio', {id: 'own', blob: new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], 'own.mp3', {type: 'audio/mpeg'})}); R.library.push({id: 'own', name: 'Own', artist: 'Old', album: 'Own Album', trackNo: null, filename: 'own.mp3', duration: 8, addedAt: Date.now(), loudness: {i: -20}}); await window.__dbg.saveState(); window.__dbg.setMode('library'); }, tone('own.mp3', 900));
  const id = n=> p.evaluate(n=> window.__dbg.getRoot().library.find(t=> t.filename === n + '.mp3').id, n);
  const I = {}; for(const n of NAMES) I[n] = await id(n);
  const inPlace = async ()=> p.evaluate(async ()=>{ const r = await window.__disk.libStore().placeRefs(); return window.__dbg.getRoot().library.filter(t=> r.has(t.id)).map(t=> t.filename.replace('.mp3', '')).sort().join(); });
  const stored = async tid=> p.evaluate(async id=>{ const r = await window.__disk.idbGet('audio', id); const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return {b64: btoa(s), inPlace: !!r.blob.inPlace}; }, tid);
  const edit = async (tid, name)=>{ await p.evaluate(id=> window.__editTrack(id), tid); await sleep(300); await p.evaluate(n=>{ if(n) document.getElementById('editName').value = n; document.getElementById('editSaveGo').click(); }, name); };
  const answer = async (v, dont)=>{ await p.evaluate((v, dont)=>{ document.querySelector('input[name="inPlace"][value="' + v + '"]').click(); if(dont) document.getElementById('inPlaceDontSay').click(); document.getElementById('inPlaceGo').click(); }, v, !!dont); await sleep(200); };
  const RE = /The files themselves haven't changed/;
  ok(await inPlace() === NAMES.slice().sort().join(), 'seven tracks used in place, and one of the library\'s own');

  // ---- One: said, and OK alone leaves the file.
  await edit(I.One, 'One, renamed');
  let x = await waitModal(p, RE);
  ok(/This file was imported as “Use in place”, and PujaPlayer never edits those/.test(x) && /opened outside PujaPlayer they're just as they were/.test(x), 'one edited: the dialog says the file hasn\'t changed');
  const first = await p.evaluate(()=> [...document.querySelectorAll('input[name="inPlace"]')].map(r=> r.value + (r.checked ? '*' : '')).join());
  ok(first === 'leave*,copy,move' && /go into \S*Music\/(37 Player|PujaPlayer) Libraries\//.test(x) && /go to the Trash|goes to the Trash/.test(x), 'leave (chosen), copy into the library\'s folder, named, or move (' + first + ')');
  await p.screenshot({path: 'shots/inplaceedit.png'});
  await p.click('#inPlaceGo'); await sleep(600);
  ok(await disk(p, T + '/One.mp3') === orig.One && (await inPlace()) === NAMES.slice().sort().join() && !(await modalText(p)), 'OK: the file is as it was, still used in place');

  // ---- Nothing changed, or the library's own: nothing said.
  await edit(I.One, null); await sleep(1200); ok(!RE.test(await modalText(p)), 'saved with nothing changed: nothing said');
  await edit('own', 'Own, renamed'); await sleep(1200); ok(!RE.test(await modalText(p)), 'one of the library\'s own edited: nothing said');
  ok(tagsOf((await stored('own')).b64).title === 'Own, renamed', 'and its file has the edit');

  // ---- Copy, from Edit several, with one of the library's own among them.
  await p.evaluate(ids=> window.__bulkEdit(ids), [I.Two, I.Three, 'own']); await sleep(400);
  await p.evaluate(()=>{ document.getElementById('bulkEditArtist').value = 'Sangha'; document.getElementById('bulkEditGo').click(); });
  x = await waitModal(p, RE);
  ok(/2 of these 3 files were imported as/.test(x), 'some of them: "2 of these 3 files"');
  await answer('copy');
  for(let i = 0; i < 60 && (await inPlace()) !== 'Five,Four,One,Seven,Six'; i++) await sleep(200); await sleep(1500);
  ok(await inPlace() === 'Five,Four,One,Seven,Six', 'Copy: those two are the library\'s own, the rest of the folder still in place (' + await inPlace() + ')');
  let g = await stored(I.Two);
  ok(!g.inPlace && tagsOf(g.b64).artist === 'Sangha' && tagsOf(g.b64).title === 'Two', 'the copy has the edit in it (' + JSON.stringify(tagsOf(g.b64)) + ')');
  ok(await disk(p, T + '/Two.mp3') === orig.Two && await disk(p, T + '/Three.mp3') === orig.Three, 'and the originals are as they were');

  // ---- Move, from renaming an album: four used in place; Five in the player, Six used by a second track.
  await p.evaluate(async ids=>{
    const R = window.__dbg.getRoot(), six = R.library.find(t=> t.id === ids.Six), rec = await window.__disk.idbGet('audio', ids.Six);
    await window.__disk.libStore().put('audio', Object.assign({}, rec, {id: 'six2'})); R.library.push(Object.assign({}, six, {id: 'six2', name: 'Six again', album: 'Elsewhere', filename: 'Six2.mp3'}));
    for(const n of ['Two', 'Three', 'Seven']) R.library.find(t=> t.id === ids[n]).album = 'Not this one';
    R.tree.push({id: 'pl', kind: 'playlist', name: 'P', order: 0, items: [{id: 'e5', kind: 'track', refId: ids.Five, order: 0}]}); await window.__dbg.saveState(); window.__play('e5');
  }, I);
  for(let i = 0; i < 40; i++){ await sleep(150); if(await p.evaluate(()=> !window.__aud().paused && window.__aud().t > 0.2)) break; }
  await p.evaluate(()=> window.__renameAlbum('Old Album')); await sleep(300);
  await p.evaluate(()=>{ document.getElementById('renameInput').value = 'New Album'; document.getElementById('renameGo').click(); });
  x = await waitModal(p, RE); ok(/These 4 files were imported as/.test(x), 'all of them: "These 4 files"');
  await answer('move');
  x = await waitModal(p, /Originals left where they were/, 15000);
  ok(/library's own files, with your changes in them: 4\./.test(x) && /Originals left where they were[^:]*: 2\./.test(x), 'Move: four are the library\'s own; two originals stayed, and why (' + x + ')');
  ok(await p.evaluate(()=> !window.__aud().paused && !window.__aud().err), 'the one in the player plays on');
  ok(await disk(p, T + '/One.mp3') === null && await disk(p, T + '/Four.mp3') === null, 'the others\' originals went to the Trash');
  ok(await disk(p, T + '/Five.mp3') === orig.Five && await disk(p, T + '/Six.mp3') === orig.Six, 'the one in the player, and the one another track uses, are where they were');
  const two = await p.evaluate(async()=>{ const r = await window.__disk.idbGet('audio', 'six2'); return !!(r && r.blob && r.blob.inPlace && (await r.blob.slice(0, 3).arrayBuffer()).byteLength === 3); });
  ok(two, 'and that other track still has it');
  await closeModals(p);
  g = await stored(I.Four); ok(tagsOf(g.b64).album === 'New Album' && !g.inPlace, 'a moved one has the edit in its file');
  g = await stored(I.One); ok(tagsOf(g.b64).title === 'One, renamed' && tagsOf(g.b64).album === 'New Album', 'with the edit left out of it before (' + JSON.stringify(tagsOf(g.b64)) + ')');
  for(let i = 0; i < 80; i++){ await sleep(200); if(await p.evaluate(()=> document.getElementById('audioEl').ended)) break; } await sleep(1500);
  ok(tagsOf((await stored(I.Five)).b64).album === 'New Album', 'the one that was playing gets its own once it has left the player');

  // ---- Look for new files: what's left in the folder isn't new.
  const root = await p.evaluate(async()=> ((await window.__disk.placeFolders())[0] || {}).root);
  await p.evaluate(r=> window.__disk.placeLookForNew(r), root); await sleep(2500);
  ok(alerts.some(a=> /No new recordings/.test(a)) && !(await p.$('#folderImportGo')), 'Look for new files doesn\'t bring in again what was copied');

  // ---- No Trash there; then not shown again; and no Move on Android.
  await p.evaluate(t=>{ window.__fakeNoTrash = [t]; }, T);
  await edit('six2', 'Six, last'); await waitModal(p, RE); await answer('move', true);
  x = await waitModal(p, /Originals left where they were/); ok(/: 1\./.test(x) && await disk(p, T + '/Six.mp3') === orig.Six, 'with no Trash on the drive the original stays, and it says so');
  await closeModals(p);
  await edit(I.Seven, 'Seven, renamed'); await sleep(1500); ok(!RE.test(await modalText(p)), '"Don\'t show this again until this window is closed": not shown again');
  await p.reload({waitUntil: 'domcontentloaded'}); await sleep(2500); await closeModals(p);
  await p.evaluate(()=>{ window.__p37NativeAudio = true; });
  await edit(I.Seven, 'Seven, once more'); await waitModal(p, RE);
  ok(await p.evaluate(()=> [...document.querySelectorAll('input[name="inPlace"]')].map(r=> r.value).join()) === 'leave,copy', 'opened again, it\'s shown; on Android with no Move');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('ERR', e, '\n1 FAILED'); process.exit(1); });

// Tracks dragged out of Library → Browse as files, in the computers' apps
// (2.16.000, the shell's fs_drag_out; kr37, 30 Dec 2026). Through the
// stand-in shell, which keeps what was asked: the drag itself is the
// system's, and can only be tried in a built app.
//   node dragout.js
const puppeteer = require('puppeteer-core'); const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el) el.click(); }, sel, src);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-dragout-')); process.on('exit', ()=> fs.rmSync(tmp, {recursive: true, force: true}));
const at = path.join(tmp, 'a.mp3'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=400:d=4', '-b:a', '64k', at]); const MP3 = fs.readFileSync(at).toString('base64');

async function open(b, shellDrags, out){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
  await p.evaluateOnNewDocument((shell, on, out)=>{ window.__noAutoConverter = true; window.__fakeShellDragOut = on; window.__fakeShellFilesOut = out; (0, eval)(shell); }, SHELL, shellDrags, !!out);
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  for(const x of ['^Use this place$', '^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(async (data, out)=>{
    document.querySelectorAll('.modal [data-close]').forEach(x=> x.click());
    const R = window.__dbg.getRoot(); R.tree = []; R.library = []; delete R.settings.starterPlaylistId;
    const bytes = Uint8Array.from(atob(data), c=> c.charCodeAt(0));
    const LIST = out ? [['Dedication', 'Sangha', 'Vajrayogini', 1], ['Dedication', 'Sangha', 'Heart Jewel', 1], ['Prayer: long', 'Sangha', 'Heart Jewel', 2], ['Talk', 'Gen', 'Talks', null], ['Away', 'Gen', 'Talks', null]] : null;
    if(LIST) for(const [i, [n, artist, album, trackNo]] of LIST.entries()){
      if(n !== 'Away') await window.__disk.idbPut('audio', {id: 't' + i, blob: new File([bytes], 'x' + i + '.mp3', {type: 'audio/mpeg'})});
      R.library.push({id: 't' + i, name: n, artist, album, trackNo, filename: 'x' + i + '.mp3', duration: 4, addedAt: Date.now(), loudness: {i: -20}});
    }
    else for(const [i, n] of ['One', 'Ōṃ #2 50%', 'Three', 'Away', 'Gone'].entries()){
      if(n !== 'Away') await window.__disk.idbPut('audio', {id: 't' + i, blob: new File([bytes], n + '.mp3', {type: 'audio/mpeg'})}); // (Away: not received yet)
      R.library.push({id: 't' + i, name: n, artist: 'Sangha', album: 'Album', trackNo: i + 1, filename: n + '.mp3', duration: 4, addedAt: Date.now(), loudness: {i: -20}});
    }
    await window.__dbg.saveState(); window.__dbg.setMode('library');
  }, MP3, !!out);
  return p;
}
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  let p = await open(b, true);
  // A dragstart as the browser sends it; true if the page stopped it.
  const drag = id=> p.evaluate(async id=>{ const e = new DragEvent('dragstart', {bubbles: true, cancelable: true, dataTransfer: new DataTransfer()}); document.querySelector('#libColTracks .lib-row[data-id="' + id + '"]').dispatchEvent(e); await new Promise(r=> setTimeout(r, 300)); return e.defaultPrevented; }, id);
  const asked = ()=> p.evaluate(()=> (window.__fakeDragged || []).splice(0));
  const end = async taken=>{ await p.evaluate(t=> window.__fakeDragEnd(t), taken); await sleep(100); };
  const click = async (id, mod)=>{ if(mod) await p.keyboard.down(mod); const r = await (await p.$('#libColTracks .lib-row[data-id="' + id + '"] .ln')).boundingBox(); await p.mouse.click(r.x + 10, r.y + 5); if(mod) await p.keyboard.up(mod); await sleep(500); };
  const toast = ()=> p.evaluate(()=>{ const t = document.getElementById('toast'); const s = t && t.classList.contains('show') ? t.textContent : ''; if(t) t.classList.remove('show'); return s; });
  const tracks = ()=> p.evaluate(()=> window.__dbg.getRoot().library.length);
  // A file dragged over the window and let go there.
  const dropOn = ()=> p.evaluate(async data=>{
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], 'New.mp3', {type: 'audio/mpeg'}));
    const el = document.getElementById('libColTracks'); let lit = false;
    for(const type of ['dragenter', 'dragover', 'drop']){ el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: dt})); lit = lit || document.getElementById('libraryScreen').classList.contains('file-drop-hover'); }
    await new Promise(r=> setTimeout(r, 1500)); return {lit, dialog: [...document.querySelectorAll('.modal')].some(m=> m.offsetParent !== null)};
  }, MP3);

  const lies = ()=> p.evaluate(async()=>{ const o = {}; for(const id of ['t0', 't1', 't2']){ const x = (await window.__disk.libStore().get('audio', id, {whereItLies: true})).blob; const w = x.p37root ? {root: x.p37root, path: x.p37path} : x.p37at; o[id] = w.root + '/' + w.path; } return o; });
  let where = await lies(); await sleep(400);
  await drag('t0'); let a = await asked(); ok(/own files\/audio\/t0\./.test(where.t0) && a.length === 1 && a[0].join() === where.t0, 'one just imported, not under its readable name yet: its file (' + where.t0 + ')'); await end(false);
  for(let i = 0; i < 60 && !/\/music\//.test(where.t2); i++){ await sleep(500); where = await lies(); }
  await sleep(700);
  ok(/\/music\/Sangha\/Album\/02 Ōṃ #2 50%\.mp3$/.test(where.t1), 'the recordings lie under readable names (' + where.t1 + ')');

  ok(await drag('t1') === true, 'the page\'s own drag is stopped, and the shell asked for one');
  a = await asked(); ok(a.length === 1 && a[0].join() === where.t1, 'one track not selected: that one, where its file lies');
  await drag('t0'); ok(!(await asked()).length, 'a second one isn\'t begun while the first goes on');
  let d = await dropOn(); ok(!d.lit && !d.dialog && await tracks() === 5, 'let go over PujaPlayer itself: nothing is brought in, nor lit up');
  await end(false); await sleep(600); ok(!(await toast()), 'dropped nowhere: nothing said');

  await click('t2'); await click('t0', 'Control'); await drag('t2');
  a = await asked(); ok(a.length === 1 && a[0].join('|') === [where.t0, where.t2].join('|'), 'one of the selected dragged: all of them, in the list\'s order');
  await end(true); await sleep(600);
  await drag('t1'); a = await asked(); ok(a.length === 1 && a[0].join() === where.t1, 'one outside the selection: only that one'); await end(true); await sleep(600);

  // The list of files read afresh: the same answer without it.
  await p.evaluate(()=>{ window.__disk.libStore().recordings = null; });
  await drag('t0'); a = await asked(); ok(a.length === 1 && a[0].join('|') === [where.t0, where.t2].join('|'), 'the same with each record read'); await end(true); await sleep(600);

  // One without a recording here, one whose file has gone.
  await drag('t3'); ok(!(await asked()).length && /isn't on this device/.test(await toast()), 'a recording that isn\'t on this device: said, and no drag');
  const gone = await p.evaluate(async()=>{ const x = (await window.__disk.libStore().get('audio', 't4', {whereItLies: true})).blob; const w = x.p37root ? {root: x.p37root, path: x.p37path} : x.p37at; await window.__TAURI_INTERNALS__.invoke('fs_remove', w); return w.path; });
  await click('t0'); await click('t4', 'Shift'); await drag('t0');
  a = await asked(); ok(a.length === 1 && a[0].length === 3 && !a[0].join().includes(gone), 'five selected: the three that are here go');
  await end(true); let s = await toast(); ok(/Left out.*: 2\.$/.test(s), 'and the two left out are counted (' + s + ')'); await sleep(600);

  // The button let go before the shell could begin: nothing said, and the next one works.
  await p.evaluate(()=>{ window.__fakeDragLetGo = true; }); await drag('t0'); ok(!(await toast()), 'let go too soon: nothing said');
  await p.evaluate(()=>{ window.__fakeDragLetGo = false; }); await drag('t1'); ok(((await asked())[0] || []).length === 3, 'and the next drag begins');
  // An answer that never comes: the mouse moving with no button down ends it.
  await sleep(1000); await p.mouse.move(600, 500); await p.mouse.move(610, 510); await sleep(200);
  d = await dropOn(); ok(d.dialog || await tracks() > 5, 'with the drag over, a file dropped on Library is taken as ever');

  // An app whose shell can't: as before.
  p = await open(b, false); ok(await drag('t0') === false && !(await asked()).length, 'an older app: the drag is the page\'s own, as before');

  // ---- Shell 2.17.0: artists and albums, folders, and Copy.
  p = await open(b, true, true);
  const clipped = ()=> p.evaluate(()=> (window.__fakeClipped || []).splice(0)), as = a=> (a || []).map(x=> x.split(' > ')[1] || '-').sort().join(' | ');
  const press = async sel=>{ const r = await (await p.$(sel)).boundingBox(); await p.mouse.move(r.x + 20, r.y + r.height / 2); return r; };
  const pick = async (sel, mod)=>{ await press(sel); if(mod) await p.keyboard.down(mod); await p.mouse.down(); await p.mouse.up(); if(mod) await p.keyboard.up(mod); await sleep(500); };
  const pull = async (sel, dx, dy)=>{ const r = await press(sel); await p.mouse.down(); for(let i = 1; i <= 8; i++) await p.mouse.move(r.x + 20 + dx * i / 8, r.y + r.height / 2 + dy * i / 8); await sleep(400); await p.mouse.up(); await sleep(300); };
  const A = k=> '#libColArtists [data-id="' + k + '"]', B = k=> '#libColAlbums [data-id="' + k + '"]', T = k=> '#libColTracks .lib-row[data-id="' + k + '"]';
  const sel = q=> p.evaluate(q=> [...document.querySelectorAll(q)].map(r=> r.dataset.id).join(), q);
  const bar = id=> p.evaluate(id=>{ const b = document.getElementById(id); return b ? (b.disabled ? 'off' : 'on') : 'none'; }, id);
  const GEN = 'Gen/Talks/Talk.mp3', ALL = ['Sangha/Heart Jewel/01 Dedication.mp3', 'Sangha/Heart Jewel/02 Prayer- long.mp3', 'Sangha/Vajrayogini/01 Dedication.mp3'];
  ok([await bar('libCopy-artists'), await bar('libCopy-albums'), await bar('libCopy-tracks')].join() === 'off,off,off', 'a Copy button over each list, off with nothing selected');
  // Just imported (no readable names yet), one track: under its own name.
  await pick(T('t2')); await p.click('#libCopy-tracks'); await sleep(300);
  a = await clipped(); ok(a.length === 1 && as(a[0]) === '02 Prayer- long.mp3', 'one track just imported: the file, under a readable name (' + as(a[0]) + ')');
  s = await toast(); ok(/^Files copied: 1\./.test(s), 'and it says so (' + s + ')');
  for(let i = 0; i < 60; i++){ await sleep(500); if(await p.evaluate(()=>{ const r = window.__disk.libStore().recordings; return r && [...r.values()].filter(x=> x && x.$path).length === 4; })) break; }
  await sleep(500);
  await p.click('#libCopy-tracks'); await sleep(300); a = await clipped(); ok(as(a[0]) === '-' && /music\/Sangha\/Heart Jewel\/02 Prayer- long\.mp3$/.test(a[0][0]), 'later: the library\'s own file as it is');
  // Two Dedications.
  await pick(T('t0')); await pick(T('t2'), 'Control'); await p.click('#libCopy-tracks'); await sleep(300);
  a = await clipped(); ok(as(a[0]) === '- | -', 'two tracks with different names: the files alone');
  await pick(T('t1'), 'Control'); await p.click('#libCopy-tracks'); await sleep(300);
  a = await clipped(); ok(as(a[0]) === ALL.join(' | '), 'two of the same name among them: in artist and album folders (' + as(a[0]) + ')');
  // An artist, by the button, by the key, by its menu.
  await pick(A('Sangha')); ok(await bar('libCopy-artists') === 'on' && await bar('libCopy-tracks') === 'off', 'an artist selected: its bar\'s Copy is on');
  await p.click('#libCopy-artists'); await sleep(300); a = await clipped(); ok(as(a[0]) === ALL.join(' | '), 'an artist: every album in its folder');
  await p.keyboard.down('Control'); await p.keyboard.press('c'); await p.keyboard.up('Control'); await sleep(300); a = await clipped(); ok(a.length === 1 && as(a[0]) === ALL.join(' | '), 'Ctrl+C the same');
  await p.screenshot({path: 'shots/copyfiles.png'});
  await pick(B('Heart Jewel')); await p.keyboard.down('Control'); await p.keyboard.press('c'); await p.keyboard.up('Control'); await sleep(300);
  a = await clipped(); ok(as(a[0]) === ALL.slice(0, 2).join(' | '), 'an album: under its artist too');
  await p.evaluate(()=> document.querySelector('#libColArtists [data-id="Gen"] [data-act="menu"]').click()); await sleep(200); await clickText(p, '#rowMenu button, #rowMenu [data-act], #rowMenu *', '^Copy files$'); await sleep(300);
  a = await clipped(); s = await toast(); ok(as(a[0]) === GEN && /Left out.*: 1\.$/.test(s), 'an artist\'s ⋯: that one, and the track not here is counted (' + s + ')');
  await p.evaluate(()=> document.querySelector('#libColTracks .lib-row [data-act="menu"]').click()); await sleep(200); await clickText(p, '#rowMenu button, #rowMenu [data-act], #rowMenu *', '^Copy file$'); await sleep(300);
  a = await clipped(); ok(a.length === 1 && a[0].length === 1, 'a track\'s ⋯: that one file');
  await p.evaluate(()=>{ window.__fakeNoLinks = true; }); await pick(A('Sangha')); await p.click('#libCopy-artists'); await sleep(300);
  s = await toast(); ok(/without artist and album folders/.test(s), 'a drive where no folders can be made: said'); await p.evaluate(()=>{ window.__fakeNoLinks = false; }); await clipped();

  // The mouse: from a row not selected it selects, from one that is it takes them out.
  await pick(A('Gen')); await pull(A('Gen'), 200, 150); a = await asked();
  ok(a.length === 1 && as(a[0]) === GEN && await sel('#libColArtists .selected') === 'Gen', 'a selected artist dragged: its files, in their folders'); await end(true); await sleep(700); await toast();
  await pull(A('Sangha'), 0, -30); ok(!(await asked()).length && await sel('#libColArtists .selected') === 'Gen,Sangha', 'dragged from one not selected: selects, as before');
  await pull(A('Sangha'), 200, 100); a = await asked(); ok(a.length === 1 && a[0].length === 4, 'then both are dragged out together'); await end(false); await sleep(700);
  await pick(A('Sangha')); await pick(B('Vajrayogini')); await pull(B('Vajrayogini'), 150, 80); a = await asked(); ok(a.length === 1 && as(a[0]) === ALL[2], 'a selected album dragged'); await end(true); await sleep(700);
  ok(await p.evaluate(()=>{ const r = document.querySelector('#libColArtists .selected'); return !r.classList.contains('drag-selecting') && !document.querySelector('.drag-selecting'); }), 'and no selecting is left under way');
  // Every button of the Tracks bar in view, however narrow the window.
  const cut = []; for(const w of [1300, 1100, 1000, 900, 800]){ await p.setViewport({width: w, height: 800}); await sleep(500); const x = await p.evaluate(()=>{ const r = document.getElementById('libTracksBar').getBoundingClientRect(); return [...document.getElementById('libTracksBar').children].filter(c=>{ const b = c.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.bottom > r.bottom + 1); }).length; }); if(x) cut.push(w + ' px: ' + x); if(w === 1000 || w === 800) await p.screenshot({path: 'shots/copyfiles-' + w + '.png'}); }
  ok(!cut.length, 'the Tracks bar shows every button from 1300 to 800 px wide ' + cut.join()); await p.setViewport({width: 1300, height: 900}); await sleep(500);
  // Table.
  await p.evaluate(()=>{ [...document.querySelectorAll('button')].find(x=> x.textContent.trim() === 'Table').click(); }); await sleep(600);
  const R = k=> '#libTableWrap tr[data-id="' + k + '"]';
  await pick(R('t3')); ok(await bar('libCopy-table') === 'on', 'Table has Copy files'); await p.click('#libCopy-table'); await sleep(300); a = await clipped(); ok(a.length === 1 && as(a[0]) === '-', 'and copies the file');
  await pull(R('t3'), 60, 120); a = await asked(); ok(a.length === 1 && a[0].length === 1, 'a selected row dragged out of Table'); await end(true); await sleep(700);
  await p.screenshot({path: 'shots/copyfiles-table.png'});

  // Pasted here: in Edit Playlists they're these tracks; in Library, nothing.
  const paste = names=> p.evaluate(async names=>{ const dt = new DataTransfer(); names.forEach(n=> dt.items.add(new File([new Uint8Array(400)], n, {type: 'audio/mpeg'}))); document.dispatchEvent(new ClipboardEvent('paste', {bubbles: true, cancelable: true, clipboardData: dt})); await new Promise(r=> setTimeout(r, 1200)); return {n: window.__dbg.getRoot().library.length, dialog: [...document.querySelectorAll('.modal')].some(m=> m.offsetParent !== null)}; }, names);
  const file = await p.evaluate(()=> window.__disk.libStore().recordings.get('t3').$path.split('/').pop());
  d = await paste([file]); ok(d.n === 5 && !d.dialog, 'what was copied pasted into Library: nothing comes in');
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id: 'pl', kind: 'playlist', name: 'P', order: 1, items: []}); window.__dbg.setMode('editing'); }); await sleep(500);
  await clickText(p, '#editorColA .tree-row, #editorColA *', '^P$'); await sleep(500);
  d = await paste([file]); ok(d.n === 5 && await p.evaluate(()=> window.__dbg.getRoot().tree.find(x=> x.id === 'pl').items.map(i=> i.refId).join()) === 't3', 'into a playlist: that track, not an import');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error(e); process.exit(1); });

// Recordings already in a folder library aren't downloaded again (2.8.003;
// kr37's MacBook, 29 Nov 2026, report 2026-11-29-211719-bc7517). A merge
// with a shared library its server had lost took 2,790 tracks out of the
// library, their records with them; their recordings stayed in the folder,
// on the waiting list to be tidied a day later. Once the server was put
// right, the tracks came back from the shared library, and every recording
// would have been downloaded again, over a phone's hotspot. (Since 2.8.004
// a sync's removal keeps the records aside 36 hours, for Undo: undosync.js;
// this is for the files of a loss without them.) Here, through
// the tests' stand-in shell: a library of 4 tracks (two with the same
// name, so one is "… (2)"), joined; then the same loss: the shared list
// with only one of them applied here, the tracks gone, the records too;
// then a sync with the shared library as it was:
// - the 3 tracks come back (one of them moved meanwhile into audio/ by its
//   ID, as an older library or an import keeps it), nothing is downloaded,
//   each with its own
//   recording, which the folder's tidy then takes off the waiting list;
//   the log says so.
//   node relink.js <code>
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
const waitFor = async(p, fn, ms)=>{ for(let t=0; t<ms; t+=250){ if(await p.evaluate(fn).catch(()=>false)) return true; await sleep(250); } return false; };
const waitIdle = async (p)=>{ for(let k=0;k<400;k++){ const s = await p.evaluate(()=>({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer})); if(s.st!=='syncing' && !s.tr) return; await sleep(250); } };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.accept());
  let downloads = [];
  // (A read of 64 KB or so is a comparison with the shared library's copy, 2.17.004: not a download.)
  const small = r=>{ const m = /bytes=(\d+)-(\d+)/.exec(r.headers().range || ''); return !!m && m[2] - m[1] < 70000; };
  p.on('request', r=>{ const u = r.url(); if(r.method() === 'GET' && /op=file/.test(u) && /kind=audio/.test(u) && !small(r)) downloads.push(decodeURIComponent((/name=([^&]+)/.exec(u) || [])[1] || '')); });
  await p.evaluateOnNewDocument((shell)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 32 * 1048576; window.__detailsCameMs = 300; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1000);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = [{id:'pl1', kind:'playlist', name:'P', items:[]}]; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; await window.__dbg.saveState(); });
  // Four recordings, each a different length of ten.mp3; two named alike.
  await p.evaluate(async()=>{
    const whole = await (await fetch('/ten.mp3')).arrayBuffer();
    const files = [['Gyalwa.mp3', 900000], ['Migtsema.mp3', 1100000], ['Migtsema.mp3', 1300000], ['Dedication.mp3', 1500000]].map(([n, len])=> new File([whole.slice(0, len)], n));
    window.__impDone = false; window.__conv.importFiles(files, window.__dbg.getRoot().tree[0], null, true).then(()=> window.__impDone = true);
  });
  await waitFor(p, ()=> window.__impDone === true, 90000);
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await sleep(4000); // the library's tidy and readable names (2 s after it opens)
  await p.evaluate((c,u)=> window.__dbg3.join(u,c,'MacBook'), CODE, URL_SYNC); await waitIdle(p); await sleep(2500); await waitIdle(p);
  await p.evaluate(()=> window.__dbg3.sync()); await sleep(1500); await waitIdle(p);
  const before = await p.evaluate(()=> window.__dbg.getRoot().library.map(t=> ({id: t.id, name: t.name, size: t.fileSize})));
  ok(before.length === 4, 'a library of 4 tracks, joined: ' + before.map(t=> t.name).join(', '));
  // The loss: the shared list with only one track, applied here: the longer
  // Migtsema. (It was the library's first track, which is in no set order:
  // when that was Dedication, the test then moved the kept track's own
  // recording into audio/, and it "failed" about 1 run in 3.)
  const keep = before.filter(t=> t.name === 'Migtsema').sort((a, b)=> b.size - a.size)[0].id;
  await p.evaluate(async(keep)=>{
    const full = window.__shr.doc(), base = await window.__shr.loadBase();
    const small = JSON.parse(JSON.stringify(full));
    small.tracks = small.tracks.filter(t=> t.id === keep);
    (function w(a){ (a || []).forEach(n=>{ if(n.items) n.items = n.items.filter(it=> it.kind !== 'track' || it.refId === keep); if(n.children) w(n.children); }); })(small.tree);
    await window.__shr.apply(small);
    // As it was before 2.8.004: the removed tracks' records deleted at once (now they're kept aside 36 hours).
    await window.__shr.dropKept(full.tracks.map(t=> t.id).filter(id=> id !== keep));
    await window.__shr.saveBase({version: base.version, doc: small}); // as the Mac's: its own small list, agreed
  }, keep);
  const gone = await p.evaluate(async()=> ({n: window.__dbg.getRoot().library.length, ledger: Object.keys(await window.__shr.ledger() || {})}));
  ok(gone.n === 1 && gone.ledger.length >= 3, 'the loss: 1 track left, the other 3 recordings on the waiting list (' + gone.ledger.join(', ') + ')');
  // One of them kept as an older library's or an import's are: in audio/ by its ID.
  const moved = before.find(t=> t.name === 'Dedication');
  const movedTo = await p.evaluate(async(id)=>{
    const inv = window.__TAURI_INTERNALS__.invoke, roots = await inv('fs_roots', {}), root = Object.keys(roots).find(k=> k.startsWith('lib-'));
    const to = "37 Player's own files/audio/" + id + ".zz1.mp3";
    await inv('fs_rename', {root, from: 'music/Unknown Artist/Unknown Album/Dedication.mp3', to});
    const st = await inv('fs_stat', {root, path: to}).catch(()=> null);
    return {to, size: st ? st.size : null};
  }, moved.id);
  // (WebKit's stand-in for the shell can't always move a file whole: then
  // that one isn't asked of the page, since it isn't in the folder to find.)
  const movedOk = movedTo.size === moved.size;
  if(!movedOk) console.log('note: the stand-in shell moved Dedication to ' + movedTo.size + ' bytes of ' + moved.size + ' in this engine: not counted');
  downloads = [];
  await p.evaluate(()=> window.__dbg3.sync()); await sleep(2000); await waitIdle(p); await sleep(1500); await waitIdle(p);
  const after = await p.evaluate(async(keep)=>{
    const r = window.__dbg.getRoot(), out = [];
    for(const t of r.library){ const rec = await window.__shr.audio(t.id).catch(()=> null); out.push({name: t.name, has: !!(rec && rec.blob && rec.blob.size === t.fileSize)}); }
    // The folder's tidy, as it runs when the library opens and every 6 hours:
    // what a record points at comes off the waiting list.
    await window.__shr.tidy();
    // Where each brought-back track's record points now (it may have moved
    // to its readable name meanwhile).
    const at = [];
    for(const t of r.library){ if(t.id === keep) continue; const raw = await window.__shr.raw(t.id).catch(()=> null); const b = raw && raw.blob; if(b) at.push(b.$path ? '/' + b.$path : 'audio/' + b.$blob); }
    return {tracks: out, at, log: window.__sharedLog().join('\n'), ledger: Object.keys(await window.__shr.ledger() || {})};
  }, keep);
  ok(after.tracks.length === 4 && after.tracks.every(t=> t.has || (!movedOk && t.name === 'Dedication')), 'the 3 tracks come back, each with its own recording, at its readable path or by its ID in audio/ (' + JSON.stringify(after.tracks) + ', ' + movedTo.to + ')');
  ok(downloads.length === 0, 'nothing downloaded (' + JSON.stringify(downloads) + ')');
  ok(new RegExp((movedOk ? 3 : 2) + " recordings( and \\d+ artwork)? already on this device: used again, not downloaded").test(after.log), 'the sync log says so');
  const still = after.at.filter(x=> after.ledger.some(k=> k.toLowerCase() === x.toLowerCase()));
  ok(after.at.length === (movedOk ? 3 : 2) && !still.length, 'and the folder\'s tidy takes them off the waiting list (' + after.at.join(', ') + (still.length ? '; still on it: ' + still.join(', ') : '') + ')');
  // Why a recording isn't found (2.8.010): the loss again, then one
  // recording renamed in its folder, another moved out of it (the other
  // Migtsema, another size, still has its name). The sync log says how
  // many, and why, with examples.
  await p.evaluate(async(keep)=>{
    const full = window.__shr.doc(), base = await window.__shr.loadBase();
    const small = JSON.parse(JSON.stringify(full));
    small.tracks = small.tracks.filter(t=> t.id === keep);
    (function w(a){ (a || []).forEach(n=>{ if(n.items) n.items = n.items.filter(it=> it.kind !== 'track' || it.refId === keep); if(n.children) w(n.children); }); })(small.tree);
    await window.__shr.apply(small);
    await window.__shr.dropKept(full.tracks.map(t=> t.id).filter(id=> id !== keep));
    await window.__shr.saveBase({version: base.version, doc: small});
  }, keep);
  const paths = after.at.filter(x=> x.startsWith('/music/')).map(x=> x.slice(1));
  const moves = await p.evaluate(async(paths)=>{
    const inv = window.__TAURI_INTERNALS__.invoke, roots = await inv('fs_roots', {}), root = Object.keys(roots).find(k=> k.startsWith('lib-'));
    const g = paths.find(x=> /Gyalwa/.test(x)), m = paths.find(x=> /Migtsema/.test(x));
    const out = [];
    if(g){ const to = g.replace(/Gyalwa(\.mp3)$/, 'Gyalwa, renamed$1'); await inv('fs_rename', {root, from: g, to}); out.push(to); }
    if(m){ const to = 'music/Elsewhere/' + m.split('/').pop(); await inv('fs_rename', {root, from: m, to}); out.push(to); }
    return out;
  }, paths);
  await p.evaluate(()=> window.__dbg3.sync()); await sleep(2000); await waitIdle(p); await sleep(1500); await waitIdle(p);
  const why = await p.evaluate(()=> window.__sharedLog().filter(l=> /not found in this library's folder/.test(l)).pop() || '');
  // (Which file is where after the first part varies a little by run: each
  // moved one is asked about only if it was moved.)
  const gMoved = moves.some(x=> /Gyalwa, renamed/.test(x)), mMoved = moves.some(x=> /Elsewhere/.test(x));
  ok(moves.length >= 1 && /not found in this library's folder: \d+ recordings?, fetched from the shared library when it has them/.test(why)
    && (!gMoved || /that size in its folder under another name \(for example “Gyalwa”.*Gyalwa, renamed\.mp3\)/.test(why))
    && (!mMoved || /(that name in its folder but another size|not in its folder|a file by its name there, but not the same recording as the shared library's) \(for example “Migtsema”/.test(why)), 'a recording not found: the log says why (' + why + '; moved: ' + moves.join(', ') + '; records at: ' + after.at.join(', ') + ')');
  // Looked for once (2.8.028, the timing audit's fix 2 a): a track still
  // on its way whose recording isn't in the folder is looked for at the
  // first pass, and not again at the next two, which say nothing more;
  // looking again (Sync now, the window back on screen) looks and says so.
  const once = await p.evaluate(async()=>{
    const r = window.__dbg.getRoot();
    r.library.push({id: 'nf1', name: 'Not in the folder', filename: 'nf1.mp3', fileType: 'mp3', duration: 1, fileSize: 12345, audioRev: 'rnf1'});
    const pend = await window.__rcv.loadPending(); pend.audio.nf1 = 'rnf1'; await window.__rcv.savePending();
    const said = ()=> window.__sharedLog().filter(l=> /not found in this library's folder: 1 recording,/.test(l) && /Not in the folder/.test(l)).length;
    const out = {};
    await window.__rcv.pass(); out.first = said(); out.misses = window.__rcv.misses();
    await window.__rcv.pass(); await window.__rcv.pass(); out.later = said(); out.misses2 = window.__rcv.misses();
    window.__rcv.lookAgain(true); await window.__rcv.pass(); out.again = said();
    delete pend.audio.nf1; await window.__rcv.savePending();
    r.library = r.library.filter(t=> t.id !== 'nf1');
    return out;
  });
  ok(once.first === 1 && once.later === 1 && once.misses2 === once.misses && once.again === 2, 'a recording not in the folder: looked for once, said once; looked for again when asked (' + JSON.stringify(once) + ')');
  // The folder's file beside the shared library's copy (2.17.004; found
  // 9 Dec: a file of the size listed was taken for the revision wanted by
  // its size alone). The loss a third time; then, as other programs would:
  // Gyalwa's file gets other details (an ID3 tag put in front: another
  // size, the same sound), and Dedication's gets other bytes of the same
  // size (an older copy, as a tag rewrite leaves). Gyalwa's is used again,
  // by its sound, with its own size said apart from the one that travels;
  // Dedication's isn't, and the shared library's is fetched.
  await waitFor(p, async()=>{ for(const t of window.__dbg.getRoot().library){ const rec = await window.__shr.audio(t.id).catch(()=> null); if(!(rec && rec.blob && rec.blob.size === t.fileSize)) return false; } return window.__dbg.getRoot().library.length === 4; }, 60000);
  await waitIdle(p);
  const recs = await p.evaluate(async(keep)=>{ const out = {}; for(const t of window.__dbg.getRoot().library){ if(t.id === keep) continue; const raw = await window.__shr.raw(t.id).catch(()=> null); out[t.name] = {id: t.id, ph: raw && raw.blob, size: t.fileSize, rev: t.audioRev}; } return out; }, keep);
  ok(recs.Gyalwa && recs.Gyalwa.ph && recs.Dedication && recs.Dedication.ph && recs.Migtsema && recs.Migtsema.ph, 'all four have their recordings again (' + JSON.stringify(Object.values(recs).map(r=> r.ph && (r.ph.$path || r.ph.$blob))) + ')');
  await p.evaluate(async(keep, recs)=>{
    const full = window.__shr.doc(), base = await window.__shr.loadBase();
    const small = JSON.parse(JSON.stringify(full));
    small.tracks = small.tracks.filter(t=> t.id === keep);
    (function w(a){ (a || []).forEach(n=>{ if(n.items) n.items = n.items.filter(it=> it.kind !== 'track' || it.refId === keep); if(n.children) w(n.children); }); })(small.tree);
    await window.__shr.apply(small);
    await window.__shr.dropKept(full.tracks.map(t=> t.id).filter(id=> id !== keep));
    await window.__shr.saveBase({version: base.version, doc: small});
    const g = await window.__folderFile.read(recs.Gyalwa.ph), pad = 2000, tag = new Uint8Array(10 + pad);
    tag.set([0x49, 0x44, 0x33, 3, 0, 0, (pad >> 21) & 127, (pad >> 14) & 127, (pad >> 7) & 127, pad & 127]);
    const had = g[0] === 0x49 && g[1] === 0x44 && g[2] === 0x33 ? 10 + ((g[6] << 21) | (g[7] << 14) | (g[8] << 7) | g[9]) : 0; // its own tag, if it has one, goes
    const g2 = new Uint8Array(tag.length + g.length - had); g2.set(tag); g2.set(g.subarray(had), tag.length);
    await window.__folderFile.write(recs.Gyalwa.ph, g2);
    const d = await window.__folderFile.read(recs.Dedication.ph);
    for(let i = d.length - 3000; i < d.length - 2900; i++) d[i] ^= 0x55;
    await window.__folderFile.write(recs.Dedication.ph, d);
    window.__rcv.lookAgain(true); // as when the window comes back on screen
  }, keep, recs);
  downloads = [];
  await p.evaluate(()=> window.__dbg3.sync()); await sleep(2000); await waitIdle(p); await sleep(1500); await waitIdle(p);
  await waitFor(p, async(id)=>{ const rec = await window.__shr.audio(id).catch(()=> null); return !!(rec && rec.blob && rec.blob.size); }, 30000, recs.Dedication.id).catch(()=>{});
  for(let i = 0; i < 60; i++){ if(await p.evaluate(async(id)=>{ const rec = await window.__shr.audio(id).catch(()=> null); return !!(rec && rec.blob && rec.blob.size); }, recs.Dedication.id)) break; await sleep(500); }
  // (The library's details go into the file found, 2.17.006: detailscame.js.)
  await waitFor(p, ()=> window.__bglog().some(l=> /details that came from another device: written into 1 file here/.test(l)), 15000);
  const snd = await p.evaluate(async(recs)=>{
    const out = {log: window.__sharedLog().join('\n'), came: window.__bglog().filter(l=> /details that came from another device/.test(l)).length};
    { const g = await window.__folderFile.read(recs.Gyalwa.ph); out.title = new TextDecoder('latin1').decode(g.subarray(0, 400)).replace(/[^ -~]/g, ''); }
    for(const k of ['Gyalwa', 'Dedication', 'Migtsema']){
      const t = window.__dbg.getRoot().library.find(x=> x.id === recs[k].id), rec = await window.__shr.audio(recs[k].id).catch(()=> null), b = rec && rec.blob;
      out[k] = t ? {fileSize: t.fileSize, sizeHere: t.sizeHere, tagsHere: t.tagsHere || null, stored: b ? b.size : null, rev: t.audioRev, pending: window.__dbg3.pending().audio[t.id]} : null;
      if(k === 'Dedication' && b){ const z = new Uint8Array(await b.slice(b.size - 3000, b.size - 2900).arrayBuffer()), whole = new Uint8Array(await (await fetch('/ten.mp3')).arrayBuffer()).subarray(b.size - 3000, b.size - 2900); out.dedicationRight = z.every((x, i)=> x === whole[i]); }
    }
    return out;
  }, recs);
  const used = snd.log.split('\n').filter(l=> /already on this device: used again/.test(l)).pop() || '', notFound = snd.log.split('\n').filter(l=> /not found in this library's folder/.test(l)).pop() || '';
  ok(/^.*2 recordings( and \d+ artwork)? already on this device: used again, not downloaded \(1 by its sound, with other details in the file; /.test(used), 'other details in a file: 2 recordings used again, 1 of them by its sound, the log says (' + used + ')');
  ok(snd.Gyalwa && snd.Gyalwa.fileSize === recs.Gyalwa.size && snd.Gyalwa.sizeHere > 0 && snd.Gyalwa.sizeHere !== recs.Gyalwa.size && snd.Gyalwa.stored === snd.Gyalwa.sizeHere && snd.Gyalwa.rev === recs.Gyalwa.rev && snd.Gyalwa.pending === undefined, '   Gyalwa is this device\'s own file, not a download: the size that travels stays, this device\'s own is apart (' + JSON.stringify(snd.Gyalwa) + ')');
  ok(snd.came === 1 && /TIT2.*Gyalwa/.test(snd.title) && snd.Gyalwa && snd.Gyalwa.stored === (snd.Gyalwa.sizeHere || snd.Gyalwa.fileSize), '   and the title the library has is written into that file, which had none (2.17.006; its first bytes: ' + snd.title.slice(0, 60) + ')');
  ok(snd.Migtsema && snd.Migtsema.stored === recs.Migtsema.size && snd.Migtsema.sizeHere === undefined, '   Migtsema, untouched, is the same file: used again as before');
  ok(/a file by its name there, but not the same recording as the shared library's \(for example “Dedication”/.test(notFound), 'a file of the same size but other bytes isn\'t taken for the recording: the log says why (' + notFound + ')');
  ok(downloads.length >= 1 && downloads.every(x=> x.startsWith(recs.Dedication.id + '.')) && snd.Dedication && snd.Dedication.stored === recs.Dedication.size && snd.dedicationRight === true, '   the shared library\'s copy is fetched instead, and is the right one (' + JSON.stringify(downloads) + ', ' + JSON.stringify(snd.Dedication) + ', ' + snd.dedicationRight + ')');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

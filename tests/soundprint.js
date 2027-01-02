// A revision names its sound (2.17.020; desktop/AUDIT-data-safety.md, F9
// and fix 15). The device that makes a recording's revision reads its
// sound once, whole, and the track carries the print (soundPrint). "The
// same recording?" is then one comparison of prints, exact, with nothing
// read from the shared library; three samples and a length (sameSound)
// took a recording changed anywhere else for the same.
// Two devices on sync.php:
//  - the print: the same for the same sound with other details in the
//    file, another for one byte changed where no sample looks (in the
//    first piece read, and in the second), none for a kind whose sound
//    isn't told apart from its details (WAV);
//  - an import gives the track its print at once, and it travels;
//  - a recording replaced: the old print is no longer the track's; the
//    new one is made behind the background scans, and travels; the note
//    that one is owed stays on the device;
//  - with a print, "the same as the shared library's?" reads nothing from
//    the shared library, and says no to the changed byte, which the
//    samples (asked without the print) take for the same sound;
//  - an import for a track whose recording was lost: the same sound with
//    other details is taken with nothing read from the shared library; the
//    file with one byte changed, of exactly the listed size, is not taken
//    for the revision (until now it was, unseen): it replaces it;
//  - a track copied to another library keeps its print, under no mark.
//   node soundprint.js CODE      (servers from serve.sh; needs ffmpeg)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const CODE = process.argv[2], URL_SYNC = 'http://127.0.0.1:8870/sync.php', APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const closeModal = async p=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-soundprint-')), T = f=> path.join(tmp, f);
fs.mkdirSync(T('same')); fs.mkdirSync(T('changed'));
const ff = (f, secs, rate, title, out)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=' + secs, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', rate, '-write_xing', '0', '-metadata', 'title=' + title, '-metadata', 'album=Evening', '-metadata', 'artist=Sangha', out]);
// "One": over 5 MB of sound, so its print is read in two pieces. "Two": a short one.
ff(300, 135, '320k', 'One', T('one.mp3')); ff(330, 6, '128k', 'Two', T('two.mp3')); ff(500, 6, '128k', 'Two', T('two-new.mp3'));
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=2', T('plain.wav')]);
// The same sound with other details in the file.
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', T('one.mp3'), '-c', 'copy', '-write_xing', '0', '-metadata', 'title=One', '-metadata', 'album=Evening', '-metadata', 'artist=Somebody else entirely, written by another program', T('same/one.mp3')]);
// One byte changed where the samples don't look (they take the first, the middle and the last 64 KB): a quarter in, and at 4.5 MB.
const whole = fs.readFileSync(T('one.mp3'));
const flip = (at, out)=>{ const b = Buffer.from(whole); b[at] ^= 0x55; fs.writeFileSync(out, b); };
flip(Math.floor(whole.length / 4), T('changed/one.mp3')); flip(4500000, T('late.mp3'));
const b64 = f=> fs.readFileSync(T(f)).toString('base64'), sizeOf = f=> fs.statSync(T(f)).size;
async function start(b){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=>{ console.log('ALERT:', d.message()); d.accept(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(p, '.modal button', x); await sleep(250); }
  await closeModal(p); await sleep(800);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = [{id: 'plP', kind: 'playlist', name: 'P', order: 0, items: []}]; r.library = []; delete r.settings.starterPlaylistId; r.formatPolicy = Object.assign({}, r.formatPolicy, {when: 'untouched'}); await window.__dbg.saveState(); });
  return p;
}
// A file put into the page once, kept as window.__files[name].
const give = (p, name, file, type)=> p.evaluate((name, data, type)=>{ (window.__files = window.__files || {})[name] = new File([Uint8Array.from(atob(data), c=> c.charCodeAt(0))], name.replace(/^.*\//, ''), {type}); }, name, b64(file), type || 'audio/mpeg');
const printOf = (p, name)=> p.evaluate(name=> window.__sprint.of(window.__files[name]), name);
const track = (p, name)=> p.evaluate(async name=>{ const t = window.__dbg.getRoot().library.find(x=> x.name === name), r = t && await window.__disk.idbGet('audio', t.id); return t && {id: t.id, rev: t.audioRev || '', print: t.soundPrint || null, due: t.printDue || null, mine: window.__sprint.track(t.id), fileSize: t.fileSize, sizeHere: t.sizeHere || null, artist: t.artist, stored: r && r.blob ? r.blob.size : 0}; }, name);
const idle = async p=>{ for(let k = 0; k < 200; k++){ const s = await p.evaluate(()=> ({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending() || {audio: {}}).audio).length})); if(s.st !== 'syncing' && !s.tr && !s.pend) return; await sleep(300); } };
const round = async (...ps)=>{ for(let k = 0; k < 3; k++) for(const p of ps){ await p.evaluate(()=> window.__dbg3.sync()).catch(()=>{}); await sleep(700); await idle(p); } };
const sent = p=> p.evaluate(()=> window.__bglog().filter(l=> /\bsending “/.test(l) && !/artwork/.test(l)).map(l=> l.replace(/^.*?sending /, '')));
const heads = p=> p.evaluate(()=> window.__sprint.heads);
const pick = async (p, dir)=>{
  const cdp = await p.target().createCDPSession();
  const {root} = await cdp.send('DOM.getDocument');
  const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector: '#bulkFolderInput'});
  await cdp.send('DOM.setFileInputFiles', {nodeId, files: [dir]});
  for(let i = 0; i < 120; i++){ await sleep(250); if(await p.$('#folderImportGo')) return true; }
  return false;
};
const go = async p=>{
  await p.click('#folderImportGo');
  for(let i = 0; i < 240; i++){ await sleep(250); const done = await p.evaluate(()=> [...document.querySelectorAll('.modal h3')].some(h=> /import/i.test(h.textContent) && !document.getElementById('bulkImportStatus'))); if(done) break; }
  await sleep(800); await closeModal(p);
};
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 180000});
  const A = await start(b);
  for(const [n, f, t] of [['one', 'one.mp3'], ['same', 'same/one.mp3'], ['changed', 'changed/one.mp3'], ['late', 'late.mp3'], ['two', 'two.mp3'], ['two-new', 'two-new.mp3'], ['wav', 'plain.wav', 'audio/wav']]) await give(A, n, f, t);
  // ---- the print
  const P = {}; for(const n of ['one', 'same', 'changed', 'late', 'two', 'two-new', 'wav']) P[n] = await printOf(A, n);
  ok(/^1\.[0-9a-z]+\.[0-9a-f]{32}$/.test(P.one || '') && parseInt(P.one.split('.')[1], 36) > 5e6 && parseInt(P.one.split('.')[1], 36) < whole.length, 'a recording\'s print: a number for the way it is made, the length of its sound and a mark of all of it (' + P.one + ', of a file of ' + whole.length + ' bytes)');
  ok(P.one === await printOf(A, 'one'), 'read again, the same');
  ok(sizeOf('same/one.mp3') !== sizeOf('one.mp3') && P.same === P.one, 'the same sound with other details in the file (' + sizeOf('same/one.mp3') + ' bytes): the same print');
  ok(P.changed && P.changed !== P.one && P.changed.split('.')[1] === P.one.split('.')[1], 'one byte changed a quarter of the way in: another print, of the same length');
  ok(P.late && P.late !== P.one && P.late !== P.changed, 'one byte changed at 4.5 MB, in the second piece read: another again');
  const samples = await A.evaluate(async()=>{ const S = window.__sound, F = window.__files; return {changed: await S.same(S.reader(F.one), S.reader(F.changed), 'mp3'), late: await S.same(S.reader(F.one), S.reader(F.late), 'mp3')}; });
  ok(samples.changed === true && samples.late === true, 'where the three samples (sameSound) take both for the same sound (' + JSON.stringify(samples) + ')');
  ok(P.two && P['two-new'] && P.two !== P['two-new'] && P.wav === null, 'two sounds, two prints; a WAV has none');
  // ---- an import gives the track its print, and it travels
  await A.evaluate(async()=>{ const pl = window.__dbg.getRoot().tree[0]; await window.__conv.importFiles([window.__files.one, window.__files.two], pl, null, true); });
  await sleep(600); await closeModal(A);
  const a1 = await track(A, 'One'), a2 = await track(A, 'Two');
  ok(a1 && a2 && a1.mine === P.one && a2.mine === P.two && a1.print.rev === '0' && !a1.due && !a2.due, 'imported on A: each track has its print from the start (' + JSON.stringify([a1 && a1.print, a2 && a2.print]) + ')');
  ok(a1.print.size === sizeOf('one.mp3') && /^[0-9a-z]+\.[0-9a-f]{32}$/.test(a1.print.rest || '') && parseInt(a1.print.rest, 36) + parseInt(P.one.split('.')[1], 36) === a1.print.size, 'and with it the size of the file it was made as and a mark of the rest of it, its details');
  await A.evaluate((c, u)=> window.__dbg3.join(u, c, 'Laptop'), CODE, URL_SYNC); await sleep(1500); await idle(A); await closeModal(A);
  const B = await start(b); await B.evaluate((c, u)=> window.__dbg3.join(u, c, 'Phone'), CODE, URL_SYNC); await sleep(4000); await idle(B); await closeModal(B);
  await round(A, B);
  const b1 = await track(B, 'One'), b2 = await track(B, 'Two');
  ok(b1 && b2 && b1.mine === P.one && b2.mine === P.two && b1.stored === sizeOf('one.mp3'), 'B, joined: the prints came with the tracks (' + JSON.stringify([b1 && b1.mine, b2 && b2.mine]) + ')');
  // ---- a recording replaced
  await A.evaluate(()=> window.__dbg3.put('audio', {id: window.__dbg.getRoot().library.find(t=> t.name === 'Two').id, blob: window.__files['two-new']}));
  const r0 = await track(A, 'Two');
  ok(r0.rev && r0.rev !== a2.rev && r0.mine === null && r0.print.is === P.two && r0.due === r0.rev, '"Two" replaced on A: a new revision; the print it carries is the old revision\'s and no longer counts, and a new one is owed (' + JSON.stringify(r0) + ')');
  let r1 = null; for(let k = 0; k < 60; k++){ await sleep(500); r1 = await track(A, 'Two'); if(r1.mine) break; }
  ok(r1.mine === P['two-new'] && r1.print.rev === r1.rev && !r1.due, 'behind the background scans the new print is made (' + JSON.stringify(r1.print) + ')');
  ok(await A.evaluate(()=> window.__bglog().some(l=> /1 recording made on this device: its sound's print noted/.test(l))), 'and the log says so');
  await round(A, B); await round(A, B);
  const b3 = await track(B, 'Two');
  ok(b3.rev === r1.rev && b3.mine === P['two-new'] && !b3.due && b3.stored === sizeOf('two-new.mp3'), 'B has the new recording and its print; what A owed stayed on A (' + JSON.stringify(b3) + ')');
  // ---- "the same as the shared library's?", with the print and without
  for(const n of ['one', 'same', 'changed']) await give(B, n, {one: 'one.mp3', same: 'same/one.mp3', changed: 'changed/one.mp3'}[n]);
  const h0 = await heads(B);
  const ask = (n, usePrint)=> B.evaluate((id, n, usePrint)=> window.__sprint.same(id, window.__files[n], usePrint), b1.id, n, usePrint);
  const w = {one: await ask('one', true), same: await ask('same', true), changed: await ask('changed', true)}, h1 = await heads(B);
  ok(w.one === 'bytes' && w.same === 'sound' && w.changed === '' && h1 === h0, 'with the print: the very file is known as that, the one with other details by its sound, the changed one is not the recording, and the shared library\'s copy wasn\'t read (' + JSON.stringify(w) + ', ' + (h1 - h0) + ' reads)');
  const old = await ask('changed', false), h2 = await heads(B);
  ok(old === 'bytes' && h2 > h1, 'without it (as until now): the changed file, of the same size, is taken for the same file, after ' + (h2 - h1) + ' reads of the shared library\'s copy');
  // ---- an import for a track whose recording was lost
  await B.evaluate(id=> window.__idbDel('audio', id), b1.id);
  ok(await pick(B, T('same')), 'B loses "One"; a folder with the same sound, other details in the file, is imported: the review appears');
  const h3 = await heads(B), before = (await sent(B)).length;
  await go(B);
  const c1 = await track(B, 'One'), h4 = await heads(B);
  ok(c1.rev === b1.rev && c1.stored === sizeOf('same/one.mp3') && c1.sizeHere === c1.stored && c1.fileSize === b1.fileSize && c1.artist === 'Sangha', 'taken as the track\'s recording: no new revision, the library\'s details and the listed size stay (' + JSON.stringify(c1) + ')');
  ok(h4 === h3, 'and nothing was read from the shared library for it');
  await B.evaluate(id=> window.__idbDel('audio', id), b1.id);
  ok(await pick(B, T('changed')), 'lost again; a folder with the file one byte changed, of exactly the listed size (' + sizeOf('changed/one.mp3') + '), is imported');
  await go(B);
  const c2 = await track(B, 'One');
  ok(c2.rev !== b1.rev && c2.stored === sizeOf('changed/one.mp3'), 'not taken for the revision: it replaces the recording, a new revision (' + JSON.stringify(c2.rev) + ')');
  ok(c2.mine === null || c2.mine === P.changed, 'whose print is not the old one (' + c2.mine + ')');
  await round(B, A); await round(B, A);
  const s = (await sent(B)).slice(before), aEnd = await track(A, 'One');
  ok(s.filter(l=> /One/.test(l)).length === 1 && aEnd.rev === c2.rev && aEnd.stored === sizeOf('changed/one.mp3'), 'B sent "One" once, as the replacement, and A has it (' + JSON.stringify(s) + ')');
  // ---- a copy to another library
  const cp = await A.evaluate(()=>{ const t = window.__dbg.getRoot().library.find(t=> t.name === 'Two'); return {of: window.__sprint.forCopy(t.id), rev: t.audioRev}; });
  ok(cp.rev && cp.of.audioRev === undefined && cp.of.printDue === undefined && cp.of.soundPrint && cp.of.soundPrint.rev === '0' && cp.of.soundPrint.is === P['two-new'], 'a track as it is copied to another library: no version mark, and its print kept under none (' + JSON.stringify(cp.of.soundPrint) + ')');
  await b.close();
  try{ fs.rmSync(tmp, {recursive: true}); }catch(e){}
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
})();

// Pictures in the tracks' own files, for other players (2.17.039; kr37, 2
// Jan 2027: "full, perfect MP3/M4A/etc files so that people using other
// players can just copy their files from Finder"). Read by ffprobe and by
// this test's own reader, not PujaPlayer's. Every picture PujaPlayer writes
// is a JPEG or PNG whose label says so:
// - Split and Stitch of a track whose artwork came from a shared library,
//   stored with no kind of its own (report 2027-01-02-012603-67d617);
// - an edit of a track whose stored artwork is a WebP, AVIF, GIF or BMP;
// - a file already wrong (its picture labelled octet-stream; a WebP; a PNG
//   an M4A calls a JPEG) is put right the next time its details are written;
// - an import of a file holding a WebP: the library's picture and the
//   file's are a JPEG.
// - Check library's artwork step makes an old one a JPEG, and its files' step
//   finds a picture with the wrong label; both have nothing to do after;
// - artwork from a shared library is stored under what it is.
//   node filepics.js CODE      (needs ffmpeg and www/ffmpeg/)
const puppeteer = require('puppeteer-core'), fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'filepics-')), f = n=> path.join(D, n);
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=240x240:d=1', '-frames:v', '1', f('p.png')]);
for(const [n, a] of [['p.jpg', []], ['p.webp', ['-c:v', 'libwebp']], ['p.gif', []], ['p.bmp', []], ['p.avif', ['-c:v', 'libaom-av1', '-still-picture', '1']]])
  try{ execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', f('p.png'), ...a, f(n)]); }catch(e){ console.log('     (no ' + n + ' from this ffmpeg)'); }
for(const [n, a] of [['s.mp3', ['-b:a', '96k']], ['s.m4a', ['-c:a', 'aac']], ['s.flac', []], ['s.wav', []]]) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=12', '-map_metadata', '-1', ...a, f(n)]);
const b64 = n=> fs.readFileSync(f(n)).toString('base64');
// What a file's first picture is called, and what it is.
const kind = b=> b[0] === 0xFF && b[1] === 0xD8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b.toString('latin1', 0, 3) === 'GIF' ? 'image/gif' : b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : '? ' + b.toString('hex', 0, 8);
function picture(b){
  if(b.toString('latin1', 0, 4) === 'fLaC'){
    for(let p = 4; p < b.length;){ const t = b[p] & 127, n = b.readUIntBE(p + 1, 3), d = b.subarray(p + 4, p + 4 + n); if(t === 6){ const m = d.readUInt32BE(4), said = d.toString('latin1', 8, 8 + m), q = 8 + m + 4 + d.readUInt32BE(8 + m) + 16; return {said, is: kind(d.subarray(q + 4))}; } if(b[p] & 128) return null; p += 4 + n; }
    return null;
  }
  let i = b.indexOf('covr', 0, 'latin1');
  if(i > 0 && b.toString('latin1', i + 8, i + 12) === 'data') return {said: {13: 'image/jpeg', 14: 'image/png'}[b.readUInt32BE(i + 12)] || String(b.readUInt32BE(i + 12)), is: kind(b.subarray(i + 20))};
  i = b.indexOf('APIC', 0, 'latin1'); if(i < 0) return null;
  const d = b.subarray(i + 10), e = d.indexOf(0, 1), said = d.toString('latin1', 1, e);
  let q = e + 2; if(d[0] === 1 || d[0] === 2){ while(d[q] || d[q + 1]) q += 2; q += 2; } else { while(d[q]) q++; q++; }
  return {said, is: kind(d.subarray(q))};
}
const seen = n=>{ try{ return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', f(n)]).toString().trim(); }catch(e){ return ''; } };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  try{
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.dismiss());
    await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(700);
    for(const x of ['^English$', '^No, just start$', '^Skip for now$', '^Finish$']){ await p.evaluate(src=>{ const e = [...document.querySelectorAll('.modal button')].find(e=> e.offsetParent && new RegExp(src).test(e.textContent.trim())); if(e) e.click(); }, x); await sleep(300); }
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
    await p.evaluate(()=>{ window.__dbg.getRoot().settings.preferredFormat = 'keep'; });
    const add = (id, sound, pic, type)=> p.evaluate(async(id, ext, A, P, type)=>{
      const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0)), r = window.__dbg.getRoot(), a = un(A);
      r.library.push({id, name: id, artist: 'Choir', album: 'Prayers', trackNo: 3, duration: 12, peaks: Array.from({length: 720}, (_, i)=> i % 7 / 7), filename: id + '.' + ext, fileSize: a.length, sampleRate: 44100, channels: 1, loudness: {i: -18}, hasArtwork: !!P});
      await window.__disk.idbPut('audio', {id, blob: new File([a], id + '.' + ext, {type: {mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac', wav: 'audio/wav'}[ext]})});
      if(P) await window.__disk.idbPut('artwork', {id, blob: new Blob([un(P)], {type})});
      await window.__dbg.saveState();
    }, id, sound.split('.').pop(), b64(sound), pic ? b64(pic) : null, type || '');
    const file = async(id, ext)=>{ const s = await p.evaluate(async id=>{ const r = await window.__disk.idbGet('audio', id), u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, id); const n = 'out-' + id + '.' + ext; fs.writeFileSync(f(n), Buffer.from(s, 'base64')); return {pic: picture(fs.readFileSync(f(n))), ff: seen(n)}; };
    const good = r=> !!r.pic && r.pic.said === r.pic.is && /^image\/(jpeg|png)$/.test(r.pic.is) && /mjpeg|png/.test(r.ff), say = r=> r.pic ? 'called ' + r.pic.said + ', is ' + r.pic.is + ', ffprobe sees ' + (r.ff || 'none') : 'no picture';
    const retag = async(id)=>{ await p.evaluate(async id=>{ const t = window.__dbg.getRoot().library.find(x=> x.id === id); t.artist = 'Changed'; await window.__dbg.saveState(); await window.__retag(id); }, id); await sleep(300); };

    // ---- Split and Stitch, the picture stored as a shared library gives it
    for(const [ext, pic] of [['mp3', 'p.jpg'], ['wav', 'p.png'], ['flac', 'p.jpg'], ['m4a', 'p.png'], ['mp3', 'p.webp']]){
      const id = 'split-' + ext + '-' + pic.slice(2); await add(id, 's.' + ext, pic, 'application/octet-stream');
      const made = await p.evaluate(async id=>{ const R = window.__dbg.getRoot(), had = new Set(R.library.map(t=> t.id)); await window.__split(R.library.find(t=> t.id === id), 6, {name: 'One', artist: 'A', album: 'B', trackNo: 1}, {name: 'Two', artist: 'A', album: 'B', trackNo: 2}); return R.library.filter(t=> !had.has(t.id)).map(t=> ({id: t.id, ext: t.filename.split('.').pop()})); }, id);
      const rs = []; for(const m of made) rs.push(await file(m.id, m.ext));
      ok(rs.length === 2 && rs.every(good), 'Split a .' + ext + ', an unlabelled ' + pic.slice(2) + ': ' + rs.map(say).join(' | '));
    }
    await add('st-a', 's.mp3', 'p.jpg', 'application/octet-stream'); await add('st-b', 's.mp3');
    const st = await p.evaluate(async()=>{ const R = window.__dbg.getRoot(), had = new Set(R.library.map(t=> t.id)); await window.__stitch.make({parts: [{trackId: 'st-a'}, {trackId: 'st-b'}], fields: {name: 'Both', artist: 'A', album: 'B', trackNo: 1}}); return R.library.filter(t=> !had.has(t.id)).map(t=> ({id: t.id, ext: t.filename.split('.').pop()})); });
    const sr = st.length ? await file(st[0].id, st[0].ext) : {}; ok(good(sr), 'Stitch, an unlabelled jpg: ' + say(sr));

    // ---- An edit, the stored picture of each kind
    for(const k of ['webp', 'avif', 'gif', 'bmp']) if(fs.existsSync(f('p.' + k))) for(const ext of ['mp3', 'm4a']){
      const id = 'edit-' + k + '-' + ext; await add(id, 's.' + ext, 'p.' + k, 'image/' + k); await retag(id); const r = await file(id, ext);
      ok(good(r), 'an edit, the artwork a ' + k + ', into .' + ext + ': ' + say(r));
      if(k === 'webp'){ const n = await p.evaluate(id=> window.__retag(id), id); ok(!n, 'and it isn\'t written again when nothing has changed'); }
    }

    // ---- A file already wrong, its details written again
    const wrong = async(id, ext, fix)=>{ await add(id, 's.' + ext, 'p.png', 'image/png'); await retag(id); const r0 = fs.readFileSync((await file(id, ext), f('out-' + id + '.' + ext))), made = fix(r0); await p.evaluate(async(id, ext, A)=>{ const a = Uint8Array.from(atob(A), c=> c.charCodeAt(0)); await window.__disk.idbPut('audio', {id, blob: new File([a], id + '.' + ext, {type: ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4'})}); }, id, ext, made.toString('base64')); return file(id, ext); };
    let w = await wrong('bad-mp3', 'mp3', r=>{ const i = r.indexOf('image/png'); return Buffer.concat([r.subarray(0, i), Buffer.from('image/xxx'), r.subarray(i + 9)]); });
    ok(w.pic && w.pic.said === 'image/xxx', 'a file whose picture is called ' + (w.pic && w.pic.said) + ' (' + (w.ff || 'ffprobe sees none') + ')');
    await p.evaluate(id=> window.__retag(id), 'bad-mp3'); w = await file('bad-mp3', 'mp3'); ok(good(w), 'is put right when its details are written: ' + say(w));
    w = await wrong('bad-m4a', 'm4a', r=>{ const i = r.indexOf('covr'); const o = Buffer.from(r); o.writeUInt32BE(13, i + 12); return o; });
    ok(w.pic && w.pic.said === 'image/jpeg' && w.pic.is === 'image/png', 'an M4A that calls its PNG a JPEG');
    await p.evaluate(id=> window.__retag(id), 'bad-m4a'); w = await file('bad-m4a', 'm4a'); ok(good(w), 'the same: ' + say(w));
    // "image/jpg" is as good as "image/jpeg" to every player: left alone.
    await add('jpg', 's.mp3', 'p.jpg', 'image/jpeg'); await retag('jpg');
    const left = await p.evaluate(async()=>{ const r = await window.__disk.idbGet('audio', 'jpg'), u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < 4000; i++) s += String.fromCharCode(u[i]); const i = s.indexOf('image/jpeg'); u.set([...'image/pjpg'].map(c=> c.charCodeAt(0)), i); await window.__disk.idbPut('audio', {id: 'jpg', blob: new File([u], 'jpg.mp3', {type: 'audio/mpeg'})}); return !(await window.__retag('jpg')); });
    ok(left, 'a JPEG called "image/pjpg" is left as it is');

    // ---- Coming in: a file that holds a WebP
    await p.evaluate(async()=>{ const R = window.__dbg.getRoot(); R.library = []; R.tree = []; await window.__dbg.saveState(); });
    const apic = pic=>{ const d = Buffer.concat([Buffer.from('\0image/webp\0\x03\0', 'latin1'), pic]), fr = Buffer.alloc(10); fr.write('APIC'); fr.writeUInt32BE(d.length, 4); const n = d.length + 10, h = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127]); return Buffer.concat([h, fr, d]); };
    const bare = fs.readFileSync(f('s.mp3')), at = bare.toString('latin1', 0, 3) === 'ID3' ? 10 + ((bare[6] << 21) | (bare[7] << 14) | (bare[8] << 7) | bare[9]) : 0;
    const withWebp = Buffer.concat([apic(fs.readFileSync(f('p.webp'))), bare.subarray(at)]);
    await p.evaluate(async A=>{ await window.__dbg.bulkImportFolder([new File([Uint8Array.from(atob(A), c=> c.charCodeAt(0))], 'in.mp3', {type: 'audio/mpeg'})]); }, withWebp.toString('base64')).catch(e=> console.log('     import:', e.message));
    await sleep(2500); await p.evaluate(()=>{ const b = [...document.querySelectorAll('.modal .btn.primary')].pop(); if(b) b.click(); }); await sleep(5000);
    const came = await p.evaluate(async()=>{ const t = window.__dbg.getRoot().library[0]; if(!t) return null; const r = await window.__disk.idbGet('artwork', t.id); return {id: t.id, type: r && r.blob.type}; });
    const cf = came ? await file(came.id, 'mp3') : {}; ok(came && came.type === 'image/jpeg' && good(cf), 'a file that holds a WebP, imported: the library\'s picture is ' + (came && came.type) + ', the file\'s ' + say(cf));

    // ---- Check library: its artwork step, then the tracks' own files
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close], .modal .btn.primary').forEach(b=> b.click())); await sleep(300);
    await p.evaluate(async()=>{ const R = window.__dbg.getRoot(); R.library = []; await window.__dbg.saveState(); });
    await add('c-webp', 's.mp3', 'p.webp', 'application/octet-stream'); await add('c-good', 's.mp3', 'p.png', 'image/png'); await retag('c-good');
    await add('c-label', 's.flac', 'p.png', 'image/png'); await retag('c-label');
    const lb = fs.readFileSync((await file('c-label', 'flac'), f('out-c-label.flac'))), li = lb.indexOf('image/png'); Buffer.from('image/xxx').copy(lb, li);
    await p.evaluate(async A=>{ await window.__disk.idbPut('audio', {id: 'c-label', blob: new File([Uint8Array.from(atob(A), c=> c.charCodeAt(0))], 'c-label.flac', {type: 'audio/flac'})}); }, lb.toString('base64'));
    const run = async ks=>{ await p.evaluate(ks=>{ window.__check.runSteps(ks); }, ks); let x = ''; for(let i = 0; i < 80 && !/Library checked/.test(x); i++){ await sleep(250); x = await p.evaluate(()=> document.getElementById('modalBackdrop').classList.contains('show') ? document.querySelector('.modal').innerText : ''); } await sleep(1200); await p.evaluate(()=>{ const c = document.querySelector('.modal [data-close]'); if(c) c.click(); }); await sleep(300); return x.replace(/\s+/g, ' '); };
    let x = await run(['pictures']); const wt = await p.evaluate(async()=> (await window.__disk.idbGet('artwork', 'c-webp')).blob.type);
    ok(/Artwork made a JPEG: 1\b/.test(x) && wt === 'image/jpeg', 'the artwork step makes the one WebP a JPEG, and leaves the PNGs (' + x.slice(0, 150) + ')');
    const cw = await file('c-webp', 'mp3'); ok(good(cw), 'and its recording has it: ' + say(cw));
    x = await run(['ownfiles']); const cl = await file('c-label', 'flac');
    ok(/Files made complete: 1\b/.test(x) && good(cl), 'the files\' step finds the picture with the wrong label, and puts it right: ' + say(cl) + ' (' + x.slice(0, 130) + ')');
    x = await run(['pictures', 'ownfiles']); ok(!/JPEG|made complete|different/.test(x), 'run again, there is nothing to do (' + x.slice(0, 80) + ')');

    // ---- From a shared library: stored under what it is
    await p.evaluate(async()=>{ const R = window.__dbg.getRoot(); R.library = R.library.filter(t=> t.id !== 'c-label'); await window.__dbg.saveState(); }); // (a FLAC in a shared library is asked about first)
    await p.evaluate((u, c)=>{ window.__dbg3.join(u, c, 'A'); }, 'http://127.0.0.1:8870/sync.php', process.argv[2]);
    for(let i = 0; i < 120 && !(await p.evaluate(()=> window.__bglog().some(l=> /everything here is in the shared library/.test(l)))); i++) await sleep(500);
    const q = await (await b.createBrowserContext()).newPage(); await q.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(700);
    for(const y of ['^English$', '^No, just start$', '^Skip for now$', '^Finish$']){ await q.evaluate(src=>{ const e = [...document.querySelectorAll('.modal button')].find(e=> e.offsetParent && new RegExp(src).test(e.textContent.trim())); if(e) e.click(); }, y); await sleep(300); }
    await q.evaluate((u, c)=>{ window.__dbg3.join(u, c, 'B'); }, 'http://127.0.0.1:8870/sync.php', process.argv[2]);
    let types = []; for(let i = 0; i < 80; i++){ await sleep(500); types = await q.evaluate(async()=>{ const o = []; for(const id of ['c-webp', 'c-good']){ const r = await window.__disk.idbGet('artwork', id).catch(()=> null); if(r) o.push(r.blob.type); } return o; }); if(types.length === 2) break; }
    ok(types.join() === 'image/jpeg,image/png', 'received from a shared library, which keeps no kind: ' + (types.join(', ') || 'nothing came'));
  } catch(e){ console.log('FAIL', e.message, (e.stack || '').split('\n')[1]); fails++; }
  await b.close(); fs.rmSync(D, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

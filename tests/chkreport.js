// Check library's report (2.17.045; kr37, 2 Jan 2027, after a run that said
// "Files made complete: 31": "the answer is a bit vague, so probably it fixed
// the artwork, but I wouldn't know"):
// - every track changed, by name, with what and why, from every step: which
//   detail was written in, or the picture, and whether it was missing, under
//   a wrong label, of a kind other players may not show, or too big;
// - all of them, past 50; Copy all and Save as a file give the same;
// - it opens from the summary, goes back to it, and the last one opens from
//   Library cleanup, after a reload too; a run with nothing to tell leaves it;
// - a Stop keeps what was done by then;
// - a file that says something else than the library: kept one way or the
//   other, a detail or a picture, one at a time or all; and a file that also
//   lacked a detail keeps its own title until someone chooses (until 2.17.045
//   the library's went in, while the summary said nothing was changed).
// - a track that plays: nothing stops it, its file is written once it has left;
// - the same in a library kept as files (the desktop app's).
// The files are read by ffprobe and by this test's own reader.
//   node chkreport.js CODE      (needs ffmpeg)
const puppeteer = require('puppeteer-core'), fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'chkreport-')), f = n=> path.join(D, n), ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
ff('-f', 'lavfi', '-i', 'testsrc=size=240x240:d=1', '-frames:v', '1', f('p.png'));
ff('-f', 'lavfi', '-i', 'mandelbrot=size=240x240', '-frames:v', '1', f('q.png'));
ff('-i', f('p.png'), f('p.jpg')); ff('-i', f('q.png'), f('q.jpg')); ff('-i', f('p.png'), '-c:v', 'libwebp', f('p.webp'));
ff('-f', 'lavfi', '-i', 'nullsrc=size=1400x1400,geq=random(1)*255:128:128', '-frames:v', '1', '-q:v', '3', f('big.jpg')); // noise: over 300 KB
const META = {title: 'Said', artist: 'Sangha', album: 'Evening', track: '2'};
const mp3 = (n, meta, d)=> ff('-f', 'lavfi', '-i', 'sine=f=300:d=' + (d || 4), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', '-write_xing', d ? '1' : '0', ...Object.entries(meta).flatMap(([k, v])=> ['-metadata', k + '=' + v]), f(n));
mp3('bare.mp3', {}); mp3('whole.mp3', META); mp3('noartist.mp3', {title: 'The file\'s own title', album: 'Evening', track: '2'});
mp3('other.mp3', {title: 'Other title', artist: 'Other artist', album: 'Evening', track: '7'}); mp3('long.mp3', META, 9); mp3('playing.mp3', {title: 'Other title', artist: 'Sangha', album: 'Evening', track: '2'}, 60);
ff('-f', 'lavfi', '-i', 'sine=f=300:d=4', '-ac', '2', '-c:a', 'aac', '-f', 'adts', f('raw.aac'));
// An ID3v2.3 picture, under whatever name, in front of a file's own tag's frames.
function withPicture(from, pic, said, to){
  const b = fs.readFileSync(f(from)), n = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9], v4 = b[3] === 4, d = Buffer.concat([Buffer.from('\0' + said + '\0\x03\0', 'latin1'), fs.readFileSync(f(pic))]), h = Buffer.alloc(10);
  const syn = x=> Buffer.from([x >> 21 & 127, x >> 14 & 127, x >> 7 & 127, x & 127]);
  h.write('APIC'); if(v4) syn(d.length).copy(h, 4); else h.writeUInt32BE(d.length, 4);
  fs.writeFileSync(f(to), Buffer.concat([b.subarray(0, 6), syn(n + 10 + d.length), h, d, b.subarray(10)]));
}
withPicture('whole.mp3', 'p.jpg', 'application/octet-stream', 'label.mp3'); withPicture('whole.mp3', 'p.webp', 'image/webp', 'webp.mp3');
withPicture('whole.mp3', 'big.jpg', 'image/jpeg', 'big.mp3'); withPicture('whole.mp3', 'q.jpg', 'image/jpeg', 'otherpic.mp3');
const b64 = n=> fs.readFileSync(f(n)).toString('base64');
const probe = b=>{ fs.writeFileSync(f('got'), b); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags', '-of', 'json', f('got')])).format.tags || {}; };
function picture(b){ const i = b.indexOf('APIC', 0, 'latin1'); if(i < 0) return null; const d = b.subarray(i + 10), e = d.indexOf(0, 1); let q = e + 2; if(d[0] === 1 || d[0] === 2){ while(d[q] || d[q + 1]) q += 2; q += 2; } else { while(d[q]) q++; q++; } return {said: d.toString('latin1', 1, e), at: d.subarray(q)}; }
const holds = (b, pic)=>{ const p = picture(b), w = fs.readFileSync(f(pic)); return !!p && p.at.subarray(0, w.length).equals(w); };
const clickText = (p, sel, src)=> p.evaluate((sel, src)=>{ const re = new RegExp(src), el = [...document.querySelectorAll(sel)].find(e=> e.offsetParent !== null && re.test(e.textContent.trim())); if(el) el.click(); return !!el; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop').classList.contains('show') ? document.querySelector('.modal').innerText : '');
const waitModal = async (p, re)=>{ let x = ''; for(let k = 0; k < 150; k++){ x = await modal(p); if(re.test(x)) return x; await sleep(200); } return x; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 120000});
  try{
    const ctx = await b.createBrowserContext(), p = await ctx.newPage(); await p.setViewport({width: 1200, height: 900});
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
    await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__retagLaterMs = 300; window.__copied = null; try{ navigator.clipboard.writeText = async x=>{ window.__copied = x; }; }catch(e){} const o = URL.createObjectURL; URL.createObjectURL = x=>{ if(x instanceof File) window.__saved = x; return o.call(URL, x); }; try{ Object.defineProperty(navigator, 'canShare', {value: undefined}); }catch(e){} });
    const open = async()=>{ await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'domcontentloaded'}); await sleep(2500); };
    await open();
    for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
    // pic: the library's; track: what its record says; each otherwise in order.
    const put = (list, keep)=> p.evaluate(async (list, keep)=>{
      const R = window.__dbg.getRoot(), un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
      if(!keep){ R.library = []; R.tree = []; delete R.settings.starterPlaylistId; R.formatPolicy = Object.assign({}, R.formatPolicy, {when: 'untouched'}); }
      for(const x of list){
        const a = un(x.data), t = Object.assign({id: x.id, name: 'Said', artist: 'Sangha', album: 'Evening', trackNo: 2, filename: x.file, fileType: x.file.split('.').pop(), fileSize: a.length, duration: 4, addedAt: 5, nativeRateChecked: 1, hasArtwork: !!x.pic, channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)}, x.track || {});
        for(const k in t) if(t[k] === null) delete t[k];
        await window.__disk.idbPut('audio', {id: x.id, blob: new File([a], x.file, {type: /aac$/.test(x.file) ? 'audio/aac' : 'audio/mpeg'})});
        if(x.pic && !x.gone) await window.__disk.idbPut('artwork', {id: x.id, blob: new Blob([un(x.pic)], {type: 'image/jpeg'})});
        R.library.push(t);
      }
      await window.__dbg.saveState();
    }, list.map(x=> ({...x, data: b64(x.file), pic: x.pic ? b64(x.pic) : null})), !!keep);
    const get = async id=> Buffer.from(await p.evaluate(async id=>{ const r = await window.__disk.idbGet('audio', id), u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, id), 'base64');
    const run = async ks=>{ await p.evaluate(ks=>{ if(ks) window.__check.runSteps(ks); else window.__check.run(); }, ks || null); return waitModal(p, /Library checked/); };
    const row = (id, step)=> p.evaluate(async (id, step)=>{ const r = await window.__check.report(); return r.rows.filter(x=> x.id === id && (!step || x.s === step)).flatMap(x=> x.c.map(c=> ({...c, found: x.found}))); }, id, step);
    const codes = async (id, step)=> (await row(id, step)).map(c=> c.w + (c.f && !/^art/.test(c.w) ? ':' + c.f.replace(/^libCol/, '') : '')).join(' ');
    const close = async()=>{ await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300); };

    // ---- Every step, each reason
    const same = (name, art)=> ({name, artist: 'Sangha', album: 'Evening', trackNo: 2, art: art || null});
    await put([
      {id: 'undated', file: 'whole.mp3', track: {}},
      {id: 'unread', file: 'whole.mp3', track: {loudness: null, sampleRate: null, peaks: null}},
      {id: 'kindless', file: 'whole.mp3', track: {fileType: null}}, {id: 'misnamed', file: 'whole.mp3', track: {fileType: null, filename: 'whole.m4a'}},
      {id: 'sized', file: 'whole.mp3', track: {fileSize: 99}},
      {id: 'rate', file: 'whole.mp3', track: {nativeRateChecked: null, sampleRate: 48000}},
      {id: 'length', file: 'long.mp3', track: {duration: 18}},
      {id: 'missing', file: 'bare.mp3', pic: 'p.jpg', track: {name: 'Refuge'}},
      {id: 'edited', file: 'whole.mp3', track: {name: 'New title', fileTags: same('Said')}},
      {id: 'label', file: 'label.mp3', pic: 'p.jpg'},
      {id: 'webp', file: 'webp.mp3', pic: 'p.webp'},
      {id: 'bigpic', file: 'big.mp3', pic: 'big.jpg'},
      {id: 'bigonly', file: 'big.mp3', pic: 'p.jpg', track: {fileTags: same('Said', 1)}},
      {id: 'artgone', file: 'otherpic.mp3', pic: 'q.jpg', gone: true},
      {id: 'aac', file: 'raw.aac'},
      {id: 'both', file: 'noartist.mp3', track: {name: 'The library\'s title'}},
      {id: 'differs', file: 'other.mp3', track: {name: 'Library title', artist: 'Library artist'}},
      {id: 'pics', file: 'otherpic.mp3', pic: 'p.jpg', track: {name: 'Said', fileTags: same('Said', fs.statSync(f('p.jpg')).size)}},
      {id: 'good', file: 'whole.mp3'},
    ]);
    await p.evaluate(async()=>{ delete window.__dbg.getRoot().library[0].addedAt; await window.__dbg.saveState(); }); // (a new track is given its date as it's saved)
    let x = await run();
    ok(/Files made complete: \d/.test(x) && /Show the report/.test(x) && !/missing\./.test(x), 'the summary is as short as it was, with Show the report');
    await p.screenshot({path: 'shots/chkreport-summary.png'});
    const want = {undated: ['dates', 'date'], kindless: ['kinds', 'kind'], misnamed: ['kinds', 'kindName'], sized: ['sizes', 'wrong:sizeLabel'], rate: ['rates', 'wrong:fmtRateLabel'], length: ['lengths', 'wrong:Length again'],
      missing: ['ownfiles', 'missing:Name missing:Artist missing:Album missing:TrackNo artMissing'], edited: ['ownfiles', 'edited:Name'], label: ['ownfiles', 'artLabel'], webp: ['pictures', 'artKind'], bigpic: ['pictures', 'artBig'], bigonly: ['ownfiles', 'artBig'], artgone: ['pictures', 'artFound'],
      aac: ['ownfiles', 'leftKind'], both: ['ownfiles', 'differs:Name missing:Artist'], differs: ['ownfiles', 'differs:Name differs:Artist differs:TrackNo'], pics: ['ownfiles', 'differsArt'], good: [undefined, '']};
    for(const id in want){ const got = await codes(id, want[id][0]); ok(got === want[id][1], id + ': ' + (got || 'nothing said') + (got === want[id][1] ? '' : ' (wanted ' + want[id][1] + ')')); }
    const un = await codes('unread', 'reread'); ok(/missing:Loudness/.test(un) && /wave/.test(un) && /missing:fmtRateLabel/.test(un), 'unread: each thing read again is named (' + un + ')');
    ok(!(await p.evaluate(async()=> (await window.__check.report()).rows.some(r=> r.s === 'ownfiles' && r.c.some(c=> c.w === 'failed')))), 'no file is called one that couldn\'t be written: the pictures\' step writes its own first');
    ok(holds(await get('webp'), 'p.webp') === false && picture(await get('webp')).said === 'image/jpeg' && (await get('bigpic')).length < fs.statSync(f('big.mp3')).size - 100000, 'and the two pictures made again are in their files');
    let g = probe(await get('both'));
    ok(g.artist === 'Sangha' && g.title === 'The file\'s own title', 'a file that lacked its artist got it, and keeps its own title till someone chooses (' + JSON.stringify(g) + ')');

    // ---- The report, from the summary and back
    await p.evaluate(()=> document.getElementById('chkShowReport').click()); await sleep(1500);
    x = await modal(p);
    ok(/What Check library did/.test(x) && /Artwork: its label in the file corrected\. The file called it “application\/octet-stream”, and it's a JPEG/.test(x) && /Artwork: made a JPEG\. It was a WebP/.test(x) && /Artwork: made smaller, .* → .*\. It was too big/.test(x) && /Artist: Sangha\. It was missing\./.test(x) && /Name: New title\. The file still said “Said”/.test(x), 'the report says it in words');
    ok(/Refuge/.test(x), 'by the track\'s name');
    await p.screenshot({path: 'shots/chkreport.png'});
    ok(await p.evaluate(()=>{ const m = document.querySelector('.modal').getBoundingClientRect(), c = document.querySelector('.modal [data-close]').getBoundingClientRect(), l = document.getElementById('chkRepList'); return c.bottom <= m.bottom && m.bottom <= innerHeight && l.scrollHeight > l.clientHeight; }), 'its list scrolls, with Close in reach');
    ok(await p.evaluate(()=> [...document.querySelectorAll('.chk-rep-pics img')].length === 2 && [...document.querySelectorAll('.chk-rep-pics img')].every(i=> i.naturalWidth > 50)), 'where the pictures differ, both are shown');
    await p.evaluate(()=> document.getElementById('chkRepCopy').click()); await sleep(200);
    await p.evaluate(()=> document.getElementById('chkRepSave').click()); await sleep(500);
    const copied = await p.evaluate(()=> window.__copied), saved = await p.evaluate(async()=> window.__saved ? {name: window.__saved.name, text: await window.__saved.text()} : null);
    ok(copied && /Refuge/.test(copied) && /    - Artist: Sangha\. It was missing\./.test(copied) && copied === await p.evaluate(()=> window.__check.reportText()), 'Copy all gives the whole of it as text');
    ok(saved && saved.text === copied && /^PujaPlayer-check-library-.*\d{4}-\d\d-\d\d-\d{4}\.txt$/.test(saved.name), 'Save as a file the same (' + (saved && saved.name) + ')');
    await p.evaluate(()=> document.getElementById('chkRepBack').click()); await sleep(300);
    ok(/Library checked/.test(await modal(p)), 'Back to the summary goes back to it');
    await close();

    // ---- The last one, from Library cleanup, after a reload
    await open();
    const cleanup = async()=>{ await p.evaluate(()=>{ window.__dbg.setMode('editing'); window.__dbg4.settings(); window.__dbg4.section('cleanup'); }); for(let k = 0; k < 50 && !(await p.evaluate(()=> document.querySelectorAll('#chkSteps .chk-step').length)); k++) await sleep(100); };
    await cleanup();
    ok(await p.evaluate(()=> /^The last report: /.test(document.getElementById('chkReportBtn').textContent) && document.getElementById('chkReportBtn').offsetParent !== null), 'after a reload, Library cleanup has The last report');
    await (await p.$('#cleanupCheck')).screenshot({path: 'shots/chkreport-cleanup.png'});
    await p.evaluate(()=> document.getElementById('chkReportBtn').click()); await sleep(1500);
    x = await modal(p); ok(/What Check library did/.test(x) && /Refuge/.test(x) && !/Back to the summary/.test(x), 'and it opens');

    // ---- Settling: one at a time
    await p.evaluate(()=>{ const l = document.getElementById('chkRepList'); l.scrollTop = document.querySelector('.chk-rep-settle [data-settle]').getBoundingClientRect().top - l.getBoundingClientRect().top - 140; }); await sleep(200); await p.screenshot({path: 'shots/chkreport-differ.png'});
    const press = async (id, k, keep)=>{ await p.evaluate(async (id, k, keep)=>{ const r = await window.__check.report(), i = r.rows.findIndex(x=> x.id === id && x.found && x.c.some(c=> c.k === k)), j = r.rows[i].c.findIndex(c=> c.k === k); document.querySelector(`#chkRepList li[data-row="${i}"] [data-settle="${keep}"][data-c="${j}"]`).click(); }, id, k, keep); for(let n = 0; n < 50; n++){ await sleep(150); if((await row(id)).find(c=> c.k === k).done) break; } await sleep(300); return (await row(id)).find(c=> c.k === k).done; };
    const track = id=> p.evaluate(id=>{ const t = window.__dbg.getRoot().library.find(t=> t.id === id); return {name: t.name, artist: t.artist, trackNo: t.trackNo, artRev: t.artRev}; }, id);
    let d = await press('both', 'name', 'lib'); g = probe(await get('both'));
    ok(d === 'lib' && g.title === 'The library\'s title' && g.artist === 'Sangha', 'Keep the library\'s: it\'s in the file (' + JSON.stringify(g) + ')');
    d = await press('differs', 'artist', 'file'); g = probe(await get('differs')); let t = await track('differs');
    ok(d === 'file' && t.artist === 'Other artist' && t.name === 'Library title' && g.title === 'Other title' && g.artist === 'Other artist', 'Keep the file\'s: the library has it, and nothing else of either changed (' + JSON.stringify([t, g]) + ')');
    await p.evaluate(async()=>{ window.__dbg.getRoot().library.find(t=> t.id === 'differs').trackNo = 5; await window.__dbg.saveState(); });
    d = await press('differs', 'trackNo', 'lib');
    ok(d === 'changed' && probe(await get('differs')).track === '7' && (await row('differs')).find(c=> c.k === 'trackNo').now === '5', 'one changed since the check is shown as it is now, and nothing is done yet');
    d = await press('differs', 'trackNo', 'lib'); ok(d === 'lib' && probe(await get('differs')).track === '5', 'pressed again, it is');
    d = await press('pics', 'art', 'file');
    const art = await p.evaluate(async()=> (await window.__disk.idbGet('artwork', 'pics')).blob.size); ok(d === 'file' && art === fs.statSync(f('q.jpg')).size && holds(await get('pics'), 'q.jpg'), 'a picture, the file\'s kept: the library has it');
    x = await modal(p); ok(/The library's was kept, and written into the file\./.test(x) && /The file's was kept, and the library now has it too\./.test(x), 'each row says what came of it');
    await p.screenshot({path: 'shots/chkreport-settled.png'});
    await close();
    // Undo has what the library took.
    await p.evaluate(()=>{ window.__dbg4.settings; document.querySelector('#settingsPage [data-close], #settingsClose')?.click(); });
    x = await run(['ownfiles']);
    ok(/different from the library: 1\b/.test(x) && !/made complete/.test(x), 'checked again, only the one not settled is left (' + x.replace(/\s+/g, ' ').slice(0, 160) + ')');
    await close();

    // ---- A run with nothing to tell leaves the last report
    const at = await p.evaluate(async()=> (await window.__check.report()).at);
    x = await run(['dates']); ok(/Nothing needed fixing/.test(x) && !/Show the report/.test(x) && await p.evaluate(async()=> (await window.__check.report()).at) === at, 'a run with nothing to tell has no report, and leaves the last one');
    await close();
    // What only the report tells isn't called nothing.
    await p.evaluate(async()=>{ delete window.__dbg.getRoot().library.find(t=> t.id === 'good').fileType; await window.__dbg.saveState(); });
    x = await run(['kinds']); ok(!/Nothing needed fixing/.test(x) && /small details put right: 1\b/.test(x), 'where only the report has something to tell, the summary says so');
    await close();

    // ---- Past 50, and all at once
    await put([...Array.from({length: 62}, (_, i)=> ({id: 'm' + i, file: 'bare.mp3', track: {name: 'Verse ' + i}})), ...Array.from({length: 4}, (_, i)=> ({id: 'd' + i, file: 'other.mp3', track: {name: 'Kept ' + i, artist: 'Other artist', trackNo: 7}}))]);
    x = await run(['ownfiles']); await p.evaluate(()=> document.getElementById('chkShowReport').click()); await sleep(600);
    ok((await p.evaluate(()=> [...document.querySelectorAll('#chkRepList li b')].filter(e=> /^Verse \d+$/.test(e.textContent)).length)) === 62 && (await p.evaluate(()=> window.__check.reportText())).match(/  Verse \d+ /g).length === 62, 'all 62 are in the list, and in the text');
    const all = async (src)=>{ await clickText(p, '#chkSettleAll button', src); await sleep(500); const q = await modal(p); await clickText(p, '.modal .btn.primary', src); for(let n = 0; n < 60; n++){ await sleep(200); if(await p.evaluate(async()=> (await window.__check.report()).rows.filter(r=> r.found).every(r=> r.c.every(c=> c.done)))) break; } await sleep(700); return q; };
    await p.evaluate(()=>{ document.getElementById('chkRepList').scrollTop = 1e6; }); await sleep(200); await p.screenshot({path: 'shots/chkreport-all.png'});
    x = await all('^Keep the library\'s for all 4$');
    const names = []; for(let i = 0; i < 4; i++) names.push(probe(await get('d' + i)).title);
    ok(/Undo can't bring that back/.test(x) && names.join() === 'Kept 0,Kept 1,Kept 2,Kept 3', 'Keep the library\'s for all 4 asks, then writes them (' + names.join(', ') + ')');
    ok(/What Check library did/.test(await modal(p)) && !(await p.evaluate(()=> document.querySelector('#chkSettleAll button'))), 'and the report is there again, with nothing left to settle');
    await close();
    await put(Array.from({length: 3}, (_, i)=> ({id: 'e' + i, file: 'other.mp3', track: {name: 'Mine ' + i, artist: 'Other artist', trackNo: 7}})));
    await run(['ownfiles']); await p.evaluate(()=> document.getElementById('chkShowReport').click()); await sleep(600);
    await all('^Keep the file\'s for all 3$');
    ok((await p.evaluate(()=> window.__dbg.getRoot().library.map(t=> t.name).join())) === 'Other title,Other title,Other title', 'Keep the file\'s for all 3: the library has their titles');
    await close(); await sleep(600);
    await p.evaluate(()=> window.__undo.undo()); await sleep(1500);
    ok((await p.evaluate(()=> window.__dbg.getRoot().library.map(t=> t.name).join())) === 'Mine 0,Mine 1,Mine 2', 'and one Undo brings the library\'s own back');

    // ---- The track that plays: it goes on, and its file is written once it has left
    await put([{id: 'now', file: 'playing.mp3', track: {name: 'In the library', duration: 60}}, {id: 'next', file: 'long.mp3', track: {duration: 9}}]);
    await p.evaluate(async()=>{ const R = window.__dbg.getRoot(); R.tree = [{id: 'pl', kind: 'playlist', name: 'P', order: 0, items: [{id: 'iA', kind: 'track', refId: 'now', order: 0}, {id: 'iS', kind: 'stop', name: 'Stop', order: 1}, {id: 'iB', kind: 'track', refId: 'next', order: 2}]}]; await window.__dbg.saveState(); window.__dbg.setMode('playing'); window.__play('iA'); });
    for(let i = 0; i < 40; i++){ await sleep(250); if(await p.evaluate(()=> !window.__aud().paused && window.__aud().t > 0.3)) break; }
    await run(['ownfiles']); await p.evaluate(()=> document.getElementById('chkShowReport').click()); await sleep(500);
    d = await press('now', 'name', 'lib'); const t1 = await p.evaluate(()=> window.__aud().t); await sleep(600);
    ok(d === 'later' && probe(await get('now')).title === 'Other title' && await p.evaluate(t1=> !window.__aud().paused && window.__aud().t > t1, t1), 'the track that plays: its file waits, and it plays on (' + d + ')');
    await close(); await p.evaluate(()=> window.__play('iB'));
    for(let i = 0; i < 40 && probe(await get('now')).title !== 'In the library'; i++) await sleep(300);
    ok(probe(await get('now')).title === 'In the library', 'and it has the library\'s title once it has left the player');
    await p.evaluate(()=> document.querySelectorAll('audio').forEach(a=> a.pause()));

    // ---- Stop: what was done by then
    await put(Array.from({length: 30}, (_, i)=> ({id: 's' + i, file: 'bare.mp3', track: {name: 'Line ' + i}})));
    await p.evaluate(()=>{ window.__stored = 0; window.__storePutWatch(r=>{ window.__stored++; }); window.__check.runSteps(['ownfiles']); });
    for(let k = 0; k < 400 && (await p.evaluate(()=> window.__stored)) < 3; k++) await sleep(5);
    await clickText(p, 'button', '^Stop$'); await sleep(1500);
    const s = await p.evaluate(async()=>{ const r = await window.__check.report(); return {stopped: r.stopped, n: r.rows.length, stored: window.__stored, kept: (await window.__idbGet('state', 'checkLibrary')).value.reportAt === r.at}; });
    ok(s.stored < 30 ? s.stopped && s.n === s.stored && s.kept : true, 'Stop keeps a report of what was done (' + JSON.stringify(s) + ')');
    await cleanup(); await p.evaluate(()=> document.getElementById('chkReportBtn').click()); await sleep(500);
    if(s.stored < 30) ok(/stopped before it finished/.test(await modal(p)), 'and it says it was stopped');
    // On a phone.
    await p.setViewport({width: 375, height: 667}); await sleep(500); await p.screenshot({path: 'shots/chkreport-phone.png'});
    ok(await p.evaluate(()=>{ const m = document.querySelector('.modal').getBoundingClientRect(), c = document.querySelector('.modal [data-close]').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && c.bottom <= innerHeight && document.getElementById('chkRepList').clientHeight > 80; }), 'it fits a phone');
    await p.close();

    // ---- A library kept as files: the desktop app's
    const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8'), q = await (await b.createBrowserContext()).newPage(); await q.setViewport({width: 1200, height: 900});
    q.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); q.on('dialog', d=> d.accept());
    await q.evaluateOnNewDocument(shell=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__diskBlobMin = 20000; (0, eval)(shell); }, SHELL);
    await q.goto('http://localhost:8861/37-player.html', {waitUntil: 'domcontentloaded'}); await sleep(2500);
    for(const x of ['^Use this place$', '^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$', '^OK$', '^Close$']){ await clickText(q, '.modal button', x); await sleep(x === '^Use this place$' ? 1500 : 300); }
    await q.evaluate(async A=>{
      const R = window.__dbg.getRoot(), a = Uint8Array.from(atob(A), c=> c.charCodeAt(0)); R.library = []; R.tree = []; delete R.settings.starterPlaylistId; R.formatPolicy = Object.assign({}, R.formatPolicy, {when: 'untouched'});
      for(const id of ['lib', 'file']){ await window.__disk.idbPut('audio', {id, blob: new File([a], 'other.mp3', {type: 'audio/mpeg'})}); R.library.push({id, name: 'Title here ' + id, artist: 'Other artist', album: 'Evening', trackNo: 7, filename: 'other.mp3', fileType: 'mp3', fileSize: a.length, duration: 4, addedAt: 5, nativeRateChecked: 1, channels: 2, sampleRate: 44100, loudness: {i: -20}, peaks: Array.from({length: 720}, (_, i)=> 0.2 + (i % 7) / 10)}); }
      await window.__dbg.saveState(); window.__check.runSteps(['ownfiles']);
    }, b64('other.mp3'));
    await waitModal(q, /Library checked/); await q.evaluate(()=> document.getElementById('chkShowReport').click()); await sleep(500);
    for(const [i, keep] of [[0, 'lib'], [1, 'file']]){ await q.evaluate((i, keep)=> document.querySelector(`#chkRepList li[data-row="${i}"] [data-settle="${keep}"]`).click(), i, keep); await sleep(1500); }
    await sleep(3500); // (the files take their new names)
    const disk = await q.evaluate(async()=>{ const out = {}; for(const id of ['lib', 'file']){ const r = await window.__disk.idbGet('audio', id), u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); out[id] = {d: btoa(s), disk: r.blob instanceof window.__disk.DiskBlob, name: window.__dbg.getRoot().library.find(t=> t.id === id).name}; } return out; });
    const dl = probe(Buffer.from(disk.lib.d, 'base64')).title, df = probe(Buffer.from(disk.file.d, 'base64')).title;
    ok(disk.lib.disk && dl === 'Title here lib' && disk.lib.name === dl && df === 'Other title' && disk.file.name === df, '[desktop] both ways, file and library agree (' + [dl, disk.lib.name, df, disk.file.name].join(', ') + ')');
  }catch(e){ console.log('FAIL', e.message, (e.stack || '').split('\n').slice(1, 3).join(' ')); fails++; }
  await b.close(); fs.rmSync(D, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

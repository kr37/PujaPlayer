// What a taker asks of Google for an offering kept on Drive, counted
// (desktop/PLAN-sharing.md, "Open": Google's hold on the key's downloads;
// the page's "Google's files asked for gently").
// A fake Google (fake-google.js) holds an offering of 12 tracks, each with a
// recording, artwork and a waveform; every request made with the key is
// logged there, preflights and refused ones too.
//   1. One device takes it: one request for the offering's file, one for
//      each recording, then one for each picture; no waveform is read (the
//      device makes them); one request at a time, a pause between them.
//   2. Another device takes it and Google begins to refuse after 3
//      recordings: four requests at the refusal (the file, and what
//      answered asked about once); then, through an hour of refusals, a
//      try after 5 minutes, 10 and 20, one request each (the clock is
//      shortened: one second here stands for housekeeping's five minutes);
//      a reload during a wait asks nothing; a pressed track is asked for at
//      once, and doesn't lengthen the wait; once Google relents, the next
//      try brings everything.
// On the page before this (2.15.010): 37 requests for the 12 tracks, six at
// once and none apart; 48 through the hour of refusals, four at each of
// housekeeping's turns.
// It needs none of serve.sh's servers: its own site is on 8866 and its fake
// Google on 8876, so it can run beside other tests.
//   node gentlefetch.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), {execFileSync} = require('child_process');
const google = require('./fake-google');
const SITE = 'http://localhost:8866', DRIVE = 'http://127.0.0.1:8876';
const TURN = 1000; // stands for housekeeping's five minutes
const PAUSE = 250; // the pause between Google's files, shortened (1.5 s)
const WAIT = 0.8 * TURN; // the first wait after a refusal (5 minutes), a little under a turn so that no try falls on a turn's edge
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const waitFor = async (p, fn, ms, arg)=>{ for(let k=0; k<ms/200; k++){ try{ if(await p.evaluate(fn, arg)) return true; }catch(err){} await sleep(200); } return false; };
const waitModal = async (p, re, ms)=>{ for(let k=0; k<(ms||15000)/200; k++){ const m = await modal(p); if(re.test(m)) return m; await sleep(200); } return await modal(p); };
const settle = async p=>{ for(const x of ['^English$', '^Start a library on this device$','^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(250); } await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); };
async function taker(b, name, opts){
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage(); await p.setViewport({width: 1300, height: 900});
  await p.evaluateOnNewDocument((d, l, o)=>{ window.__noAutoConverter = true; window.__p37DriveApi = d; window.__p37DriveKey = 'test-key'; window.__p37OfferingBase = l; window.__pressWaitMs = 6000; window.__playableCheckMs = 600000; window.__offerPauseMs = o.pause; window.__offerHoldFirstMs = o.wait; window.__offerHoldMaxMs = 16 * o.wait; }, DRIVE, SITE + '/offering', Object.assign({pause: PAUSE, wait: WAIT}, opts || {}));
  p.on('pageerror', e=> console.log(name, 'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name, 'ALERT:', d.message()); d.dismiss(); });
  await p.goto(SITE + '/37-player.html', {waitUntil: 'networkidle0'}); await sleep(700);
  p.__ctx = ctx;
  return p;
}
const pendingN = p=> p.evaluate(()=>{ const x = window.__offerTake.pending(); return x ? Object.keys(x.audio).length + Object.keys(x.art).length : -1; });
const allIn = p=> waitFor(p, ()=>{ const x = window.__offerTake.pending(); return x && !Object.keys(x.audio).length && !Object.keys(x.art).length && !window.__offerTake.downloading(); }, 120000);
// Three short recordings whose loudness changes (a steady tone's waveform is flat, which the page takes for a stand-in), and a picture.
function fixtures(){
  const dir = path.join(__dirname, 'www', 'gentle'); fs.mkdirSync(dir, {recursive: true});
  const ff = (args)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
  [[330, 6], [440, 8], [550, 5]].forEach(([f, d], i)=>{ const out = path.join(dir, 'r' + i + '.mp3'); if(!fs.existsSync(out)) ff(['-f', 'lavfi', '-i', `sine=f=${f}:d=${d},volume='0.2+0.15*sin(2*PI*t/2)':eval=frame`, '-c:a', 'libmp3lame', '-b:a', '96k', out]); });
  const art = path.join(dir, 'art.png'); if(!fs.existsSync(art)) ff(['-f', 'lavfi', '-i', 'color=c=0x336699:s=96x96', '-frames:v', '1', art]);
  return {audio: [0, 1, 2].map(i=> fs.readFileSync(path.join(dir, 'r' + i + '.mp3'))), art: fs.readFileSync(art)};
}
// An offering as a giver's device leaves it in Drive: its own file, and each track's recording, artwork and waveform, all shared by link.
function makeOffering(g, fx, n, name){
  let seq = 0;
  const put = (nm, data, mime)=>{ const id = name + 'F' + (++seq); g.files.set(id, {id, name: nm, mimeType: mime, parents: ['folder-' + name], data, anyone: true, trashed: false, createdTime: new Date().toISOString(), modifiedTime: new Date().toISOString()}); return id; };
  const files = {audio: {}, artwork: {}, peaks: {}}, tracks = [], items = [], kinds = new Map();
  let bytes = 0;
  for(let i = 1; i <= n; i++){
    const id = name + 't' + String(i).padStart(2, '0'), au = fx.audio[i % 3];
    // (each recording a different file: a few bytes of padding after the MP3's last frame)
    const data = Buffer.concat([au, Buffer.alloc(i, 0)]);
    const peaks = Buffer.from(JSON.stringify(Array.from({length: 300}, (_, k)=> +(0.2 + 0.15 * Math.sin(k / 9 + i)).toFixed(3))));
    const a = put(id + '.0', data, 'application/octet-stream'), ar = put(id + '.0', fx.art, 'application/octet-stream'), pk = put(id + '.0', peaks, 'application/json');
    files.audio[id + '.0'] = [a, data.length]; files.artwork[id + '.0'] = [ar, fx.art.length]; files.peaks[id + '.0'] = [pk, peaks.length];
    kinds.set(a, 'audio'); kinds.set(ar, 'art'); kinds.set(pk, 'peaks');
    bytes += data.length;
    tracks.push({id, name: 'Prayer ' + i, artist: 'Sangha', album: name, trackNo: i, duration: [6, 8, 5][i % 3], hasArtwork: true, filename: 'prayer' + i + '.mp3', fileSize: data.length, fileModified: Date.now(), addedAt: Date.now()});
    items.push({id: name + 'i' + i, kind: 'track', refId: id});
  }
  const doc = {p37: 'offering', format: 1, id: name + 'off', name, from: 'A Center', edition: 1, published: Date.now(), covers: {kind: 'playlist', id: name + 'pl', playlists: 1, tracks: n, bytes},
    tree: [{id: name + 'pl', kind: 'playlist', name, order: 0, items}], tracks, files};
  const docId = put(name + '.json', Buffer.from(JSON.stringify(doc)), 'application/json');
  kinds.set(docId, 'doc');
  return {token: 'g.' + docId, kinds, n};
}
// What the fake Google was asked since `from` (an index into its log), by kind.
function counted(g, of, from){
  const all = g.keyAll.slice(from || 0), by = {};
  let most = 0, gap = Infinity, last = null;
  const order = [];
  all.forEach((e)=>{
    const kind = e.m === 'OPTIONS' ? 'preflight' : !e.media ? 'details' : e.mode === 'no-cors' ? 'blind' : of.kinds.get(e.id) || 'other';
    by[kind] = (by[kind] || 0) + 1;
    order.push(kind);
    const open = all.filter(x=> x.at <= e.at && (!x.end || x.end > e.at)).length; if(open > most) most = open;
    // (how close together: from one file's answer to the next file's request, the recordings and pictures only)
    if(kind === 'audio' || kind === 'art'){ if(last) gap = Math.min(gap, e.at - (last.end || last.at)); last = e; }
  });
  return {total: all.length, by, order, most, gap: gap === Infinity ? null : gap, ms: all.length ? (all[all.length - 1].end || all[all.length - 1].at) - all[0].at : 0, refused: all.filter(e=> e.status === 403).length};
}
const say = c=> c.total + ' requests (' + Object.entries(c.by).map(([k, v])=> v + ' ' + k).join(', ') + '); at most ' + c.most + ' at once; the closest two ' + c.gap + ' ms apart; ' + (c.ms / 1000).toFixed(1) + ' s in all';
(async()=>{
  const fx = fixtures();
  const g = google.start(8876);
  g.keyDelayMs = 40; // (an answer takes a moment, so requests made together are seen together)
  const page = ()=> fs.readFileSync(path.join(__dirname, 'www', '37-player.html'));
  const site = require('http').createServer((req, res)=>{ const u = req.url.split('?')[0]; if(u === '/offering' || u === '/37-player.html'){ res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}); res.end(page()); } else { res.writeHead(404); res.end(); } }).listen(8866, '127.0.0.1');
  await sleep(500);
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], protocolTimeout: 120000});
  try{
    const N = 12;
    // ---- 1. One device takes an offering of 12 tracks
    const one = makeOffering(g, fx, N, 'Morning');
    const A = await taker(b, 'A'); await settle(A);
    g.keyAll.length = 0;
    await A.evaluate((tk)=> window.__offerTake.open(tk), one.token);
    await waitModal(A, /Import now/, 15000);
    await A.evaluate(()=> document.querySelector('.modal [data-act="offerUseHere"]').click());
    ok(await allIn(A), 'a device takes an offering of ' + N + ' tracks: every recording and picture arrives');
    await sleep(1500);
    const c1 = counted(g, one);
    console.log('     one device, ' + N + ' tracks: ' + say(c1));
    ok(c1.total === 1 + 2 * N && c1.by.doc === 1 && c1.by.audio === N && c1.by.art === N && !c1.by.peaks, 'one request for the offering\'s file, one for each recording and one for each picture; no waveform is read from Google');
    ok(c1.most === 1, 'never two requests at once');
    ok(c1.order.lastIndexOf('audio') < c1.order.indexOf('art'), 'the pictures come once the recordings are all in: ' + c1.order.join(' ').replace(/(audio ?)+/, 'audio×' + N + ' ').replace(/(art ?)+/, 'art×' + N));
    ok(c1.gap >= PAUSE - 30, 'a pause before each file (' + PAUSE + ' ms here, 1.5 s in the page): the closest two ' + c1.gap + ' ms apart');
    const logA = await A.evaluate(()=> window.__bglog().join('\n'));
    ok(/received 24 files of an offering/.test(logA), 'the log says what came: ' + (logA.match(/received \d+ files of an offering[^\n]*/) || [''])[0]);
    const libA = await A.evaluate((n)=> window.__dbg.getRoot().library.filter(t=> /^Morningt/.test(t.id)).map(t=> ({peaks: (t.peaks || []).length, art: !!t.hasArtwork})), N);
    await waitFor(A, ()=> window.__dbg.getRoot().library.filter(t=> /^Morningt/.test(t.id)).every(t=> (t.peaks || []).length > 10), 60000);
    ok(libA.length === N && await A.evaluate(()=> window.__dbg.getRoot().library.filter(t=> /^Morningt/.test(t.id)).every(t=> (t.peaks || []).length > 10 && t.hasArtwork)), 'each track has its waveform and its picture');
    await A.__ctx.close();
    // ---- 2. Another device, and Google begins to refuse after 3 files; it relents an "hour" later (12 turns)
    const two = makeOffering(g, fx, N, 'Evening');
    const B = await taker(b, 'B'); await settle(B);
    await B.evaluate((tk)=> window.__offerTake.open(tk), two.token);
    await waitModal(B, /Import now/, 15000);
    const from = g.keyAll.length;
    g.keyRefuseOnly = (id)=> two.kinds.get(id) === 'audio'; g.keyRefuseAfter = 3; // (three recordings, then the hold)
    await B.evaluate(()=> document.querySelector('.modal [data-act="offerUseHere"]').click());
    await waitFor(B, ()=> /Google is holding back downloads from this network/.test(window.__bglog().join('\n')) && !window.__offerTake.downloading(), 30000);
    const t0 = (await B.evaluate(()=> window.__offerFix.hold())).at; // the refusal, by the page's clock (the same computer's)
    await sleep(300);
    const atHold = g.keyAll.length;
    const c2a = counted(g, two, from);
    console.log('     until Google refused: ' + say(c2a) + '; refused ' + c2a.refused);
    ok(c2a.by.audio === 5 && c2a.by.details === 1 && c2a.by.blind === 1 && c2a.total === 7 && !c2a.by.art, 'three recordings arrive, the fourth is refused, and what answered is asked about once (its details, and its contents twice more)');
    let hold = await B.evaluate(()=> window.__offerFix.hold());
    const logB0 = await B.evaluate(()=> window.__bglog().join('\n'));
    ok(hold && hold.tries === 1 && Math.abs(hold.nextAt - hold.at - WAIT) < 50, 'the hold is noted: the passes ask again after the first wait (5 minutes in the page)');
    ok(/\(Google is holding back downloads from this network\); stopped, and tried again in \d+ minutes? \(refused 1 time since /.test(logB0), 'and the log says when: ' + (logB0.match(/stopped, and tried again[^\n]*/) || [''])[0]);
    const note = await B.evaluate(()=>{ const id = Object.keys(window.__offerTake.pending().audio)[0]; return id ? window.__offerTake.note(id) : ''; });
    ok(/Google is holding back downloads from this network for a while/.test(note), 'the rows say why: ' + note);
    // Housekeeping's turns, one a "five minutes", for an "hour". At turn 8 the page is reloaded.
    const turn = async (k)=>{ await sleep(Math.max(0, t0 + k * TURN + 150 - Date.now())); await B.evaluate(()=> window.__offerTake.down()).catch(()=>{}); await sleep(250); };
    const tries = [];
    let reloadAsked = null;
    for(let k = 1; k <= 12; k++){
      if(k === 8){
        const n = g.keyAll.length;
        await B.reload({waitUntil: 'networkidle0'}); await sleep(600);
        await waitFor(B, ()=> !!(window.__offerFix && window.__offerTake && window.__offerTake.pending()), 15000);
        hold = await B.evaluate(()=> window.__offerFix.hold());
        reloadAsked = g.keyAll.length - n;
        ok(hold && hold.tries === 4 && await B.evaluate(()=> window.__offerFix.holdWaiting()), 'a reload during a wait: the hold is still known (refused ' + (hold && hold.tries) + ' times), and the passes still wait');
        const noteR = await B.evaluate(()=>{ const id = Object.keys(window.__offerTake.pending().audio)[0]; return id ? window.__offerTake.note(id) : ''; });
        ok(/Google is holding back downloads from this network for a while/.test(noteR), 'and the rows still say why');
      }
      const n = g.keyAll.length;
      await turn(k);
      if(g.keyAll.length > n) tries.push(k + ':' + (g.keyAll.length - n));
    }
    await sleep(400);
    const c2b = counted(g, two, atHold);
    console.log('     during an hour of refusals (12 turns of housekeeping): ' + say(c2b) + '; asked at turns ' + tries.join(', '));
    ok(tries.join(',') === '1:1,3:1,7:1', 'through the hour it asks at 5 minutes, 15 and 35 (waits of 5, 10 and 20), one request a try: turns ' + tries.join(', '));
    ok(c2b.total === 3 && c2b.by.audio === 3 && c2b.most === 1, 'three requests in the hour, where the page before made 48; what answered isn\'t asked about again');
    ok(reloadAsked === 0, 'the reload asked Google nothing');
    hold = await B.evaluate(()=> window.__offerFix.hold());
    ok(hold && hold.tries === 4 && Math.abs(hold.nextAt - hold.at - 8 * WAIT) < 50, 'the fourth wait is 40 minutes');
    // a pressed track is asked for at once, and doesn't lengthen the wait
    const item = await B.evaluate(()=>{ const p = window.__offerTake.pending(); let hit = null; (function w(a){ (a||[]).forEach(n=>{ (n.items||[]).forEach(i=>{ if(!hit && i.refId && p.audio[i.refId] !== undefined) hit = i.id; }); if(n.children) w(n.children); }); })(window.__dbg.getRoot().tree); return hit; });
    const nPress = g.keyAll.length, nextBefore = hold.nextAt;
    await B.evaluate(()=> window.__dbg.setMode('playing')); await sleep(200);
    await B.evaluate((id)=>{ window.__play(id); }, item);
    await sleep(1400);
    const pressed = g.keyAll.slice(nPress);
    hold = await B.evaluate(()=> window.__offerFix.hold());
    ok(pressed.length === 1 && pressed[0].status === 403 && hold.tries === 4 && hold.nextAt === nextBefore, 'a pressed track is asked for at once (one request, refused), and the passes\' wait is as it was');
    await B.evaluate(()=> document.querySelectorAll('.modal [data-close], .modal .btn.primary').forEach(b=> b.click())); await sleep(200);
    // Google relents: the next try (turn 14) brings everything, the recordings and then the pictures
    g.keyUnreadable = false;
    const atFree = g.keyAll.length;
    for(let k = 13; k <= 18 && await pendingN(B) > 0; k++) await turn(k);
    ok(await allIn(B), 'once Google relents, the next try brings everything, by itself');
    const c2c = counted(g, two, atFree);
    console.log('     after Google relented: ' + say(c2c));
    ok(c2c.by.audio === 9 && c2c.by.art === 12 && c2c.total === 21 && c2c.most === 1 && c2c.order.lastIndexOf('audio') < c2c.order.indexOf('art'), 'the nine recordings left, then the twelve pictures, one at a time');
    ok(await B.evaluate(()=> !window.__offerFix.hold()) && !/Google is holding back/.test(await B.evaluate(()=>{ const t = window.__dbg.getRoot().library.find(t=> /^Eveningt/.test(t.id)); return window.__offerTake.missing(t.id) ? window.__offerTake.note(t.id) : ''; })), 'and the hold is forgotten');
    const all2 = counted(g, two, from);
    console.log('     the second device in all: ' + say(all2));
    ok(all2.total === 7 + 3 + 1 + 21, 'the second device in all: ' + all2.total + ' requests, where the page before made 88');
    await waitFor(B, ()=> window.__dbg.getRoot().library.filter(t=> /^Eveningt/.test(t.id)).every(t=> (t.peaks || []).length > 10), 90000);
    ok(await B.evaluate(()=> window.__dbg.getRoot().library.filter(t=> /^Eveningt/.test(t.id)).every(t=> (t.peaks || []).length > 10)), 'each of its tracks has the waveform this device made');
    await B.__ctx.close();
    // ---- 3. In an app, Google lets the recordings through and then refuses the artwork (report 2026-12-31-044811-327288:
    // an iPad asked for three artworks at every turn, since the shell's 403 for a file that isn't written to disk
    // wasn't taken for Google's hold). One request, the wait, and nothing more until it is over.
    const three = makeOffering(g, fx, 4, 'Night');
    const artIds = [...three.kinds].filter(([, k])=> k === 'art').map(([id])=> id);
    const qctx = await b.createBrowserContext();
    const Q = await qctx.newPage(); await Q.setViewport({width: 1300, height: 900});
    await Q.evaluateOnNewDocument((d, l, o, shell)=>{
      window.__noAutoConverter = true; window.__p37DriveApi = d; window.__p37OfferingBase = l; window.__pressWaitMs = 6000; window.__playableCheckMs = 600000;
      window.__offerPauseMs = o.pause; window.__offerHoldFirstMs = o.wait; window.__offerHoldMaxMs = 16 * o.wait;
      window.__p37DriveKey = 'the-website-key-is-no-use-here'; // (only the shell's reads are answered)
      window.__fakeShellNoPlace = true; window.__fakeShellAppendAt = true; window.__fakeShellOffering = {api: d, key: 'test-key'};
      window.__diskBlobMin = 2000; // (a picture is read into memory, as in the apps, where only a file over 32 MB stays on disk; the stand-in shell's 0 would leave it there)
      (0, eval)(shell);
    }, DRIVE, SITE + '/offering', {pause: 30, wait: WAIT}, fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8'));
    Q.on('pageerror', e=> console.log('Q PAGE ERROR:', e.message));
    Q.on('dialog', d=>{ console.log('Q ALERT:', d.message()); d.dismiss(); });
    await Q.goto(SITE + '/37-player.html', {waitUntil: 'domcontentloaded'});
    await waitModal(Q, /Where should your libraries live/, 15000);
    await clickText(Q, '.modal button', '^Use this place$'); await sleep(1500);
    await settle(Q); await sleep(1200);
    await Q.evaluate((tk)=> window.__offerTake.open(tk), three.token);
    await waitModal(Q, /Import now/, 15000);
    await Q.evaluate((ids)=>{ window.__fakeOfferingReads.length = 0; window.__fakeOfferingHeld = (a)=> ids.includes(a.file); }, artIds);
    await Q.evaluate(()=> document.querySelector('.modal [data-act="offerUseHere"]').click());
    await waitFor(Q, ()=> /Google is holding back downloads from this network/.test(window.__bglog().join('\n')) && !window.__offerTake.downloading(), 30000);
    const artReads = ()=> Q.evaluate((ids)=> (window.__fakeOfferingReads || []).filter(r=> ids.includes(r.file)).length, artIds);
    let qp = await Q.evaluate(()=>{ const x = window.__offerTake.pending(); return {audio: Object.keys(x.audio).length, art: Object.keys(x.art).length}; });
    let qLog = (await Q.evaluate(()=> window.__bglog().join('\n'))).split('\n').filter(l=> /an offering's recordings: /.test(l));
    ok(qp.audio === 0 && qp.art === 4 && await artReads() === 1, 'in an app, the recordings in and the first artwork refused: one artwork was asked for, not the next and the next (' + await artReads() + ' asked; ' + qp.art + ' still to come)');
    ok(qLog.length === 1 && /the artwork of “[^”]+” didn't come: download 403 \(Google is holding back downloads from this network\); stopped, and tried again in \d+ minutes? \(refused 1 time since /.test(qLog[0]), 'and the log says it is Google holding back, and when it asks next: ' + (qLog[0] || '').replace(/^.*?an offering/, 'an offering'));
    ok(await Q.evaluate(()=>{ const h = window.__offerFix.hold(); return !!h && h.tries === 1 && window.__offerFix.holdWaiting(); }), 'the wait has begun');
    await Q.evaluate(()=> window.__offerTake.down()); await sleep(400);
    ok(await artReads() === 1, 'a turn during the wait asks for nothing');
    // (its rows are looked at meanwhile, on the Library screen: no pictures yet; they are to show them as they come, report 2026-12-31-051443-8fbd58)
    const thumbs = ()=> Q.evaluate(()=>{ const c = document.getElementById('libColTracks'); return c ? [...c.querySelectorAll('.lib-row')].filter(r=> /^Nightt/.test(r.dataset.id || '')).map(r=> r.querySelector('img.thumb') ? 1 : 0) : []; });
    await Q.evaluate(()=> window.__dbg.setMode('library')); await sleep(600);
    const thumbs0 = await thumbs();
    ok(thumbs0.length === 4 && !thumbs0.some(Boolean), 'its four rows on the Library screen have no picture yet (' + thumbs0.join('') + ')');
    await Q.evaluate(()=>{ window.__fakeOfferingHeld = false; });
    await sleep(WAIT);
    await Q.evaluate(()=> window.__offerTake.down());
    ok(await allIn(Q) && await artReads() === 5 && await Q.evaluate(()=> !window.__offerFix.hold()), 'after the wait, with Google letting them through, the four artworks come and the hold is forgotten (' + await artReads() + ' artwork reads in all)');
    await waitFor(Q, ()=>{ const c = document.getElementById('libColTracks'); return c && [...c.querySelectorAll('.lib-row')].filter(r=> /^Nightt/.test(r.dataset.id || '')).every(r=> r.querySelector('img.thumb')); }, 8000);
    const thumbs1 = await thumbs();
    ok(thumbs1.length === 4 && thumbs1.every(Boolean), 'and the rows that were on screen show their pictures, with nothing pressed (' + thumbs1.join('') + ')');
    await qctx.close();
  } finally {
    await b.close(); site.close(); g.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(err=>{ console.error(err); process.exit(1); });

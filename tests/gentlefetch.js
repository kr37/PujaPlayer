// What a taker asks of Google for an offering kept on Drive, counted
// (desktop/PLAN-sharing.md, "Open": Google's hold on the key's downloads).
// A fake Google (fake-google.js) holds an offering of 12 tracks, each with a
// recording, artwork and a waveform; every request made with the key is
// logged there, preflights and refused ones too.
//   1. One device takes it: how many requests, of which kinds, how many at
//      once, and how close together.
//   2. Another device takes it and Google begins to refuse after 3 files:
//      what is asked during an hour of refusals (the clock is shortened:
//      one second here stands for housekeeping's five minutes), and that
//      everything arrives once Google relents.
// It needs none of serve.sh's servers: its own site is on 8866 and its fake
// Google on 8876, so it can run beside other tests.
//   node gentlefetch.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), {execFileSync} = require('child_process');
const google = require('./fake-google');
const SITE = 'http://localhost:8866', DRIVE = 'http://127.0.0.1:8876';
const TURN = 1000; // stands for housekeeping's five minutes
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const waitFor = async (p, fn, ms, arg)=>{ for(let k=0; k<ms/200; k++){ try{ if(await p.evaluate(fn, arg)) return true; }catch(err){} await sleep(200); } return false; };
const waitModal = async (p, re, ms)=>{ for(let k=0; k<(ms||15000)/200; k++){ const m = await modal(p); if(re.test(m)) return m; await sleep(200); } return await modal(p); };
const settle = async p=>{ for(const x of ['^English$', '^Start a library on this device$','^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(250); } await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); };
async function taker(b, name, opts){
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage(); await p.setViewport({width: 1300, height: 900});
  await p.evaluateOnNewDocument((d, l, o)=>{ window.__noAutoConverter = true; window.__p37DriveApi = d; window.__p37DriveKey = 'test-key'; window.__p37OfferingBase = l; window.__pressWaitMs = 6000; window.__playableCheckMs = 600000; Object.assign(window, o || {}); }, DRIVE, SITE + '/offering', opts || {});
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
  let most = 0, gap = Infinity;
  all.forEach((e, i)=>{
    const kind = e.m === 'OPTIONS' ? 'preflight' : !e.media ? 'details' : e.mode === 'no-cors' ? 'blind' : of.kinds.get(e.id) || 'other';
    by[kind] = (by[kind] || 0) + 1;
    const open = all.filter(x=> x.at <= e.at && (!x.end || x.end > e.at)).length; if(open > most) most = open;
    if(i > 0 && e.m !== 'OPTIONS') gap = Math.min(gap, e.at - all[i - 1].at);
  });
  return {total: all.length, by, most, gap: gap === Infinity ? null : gap, ms: all.length ? (all[all.length - 1].end || all[all.length - 1].at) - all[0].at : 0, refused: all.filter(e=> e.status === 403).length};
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
    await waitFor(B, ()=> /Google is holding back downloads from this network/.test(window.__bglog().join('\n')), 30000);
    await sleep(300);
    const atHold = g.keyAll.length, t0 = Date.now();
    const c2a = counted(g, two, from);
    console.log('     until Google refused: ' + say(c2a) + '; refused ' + c2a.refused);
    // housekeeping's turns, one a "five minutes", for an "hour"
    for(let k = 0; k < 12; k++){ await sleep(Math.max(0, t0 + (k + 1) * TURN - Date.now())); await B.evaluate(()=> window.__offerTake.down()).catch(()=>{}); }
    await sleep(600);
    const c2b = counted(g, two, atHold);
    console.log('     during an hour of refusals (12 turns of housekeeping): ' + say(c2b));
    const note = await B.evaluate(()=>{ const id = Object.keys(window.__offerTake.pending().audio)[0]; return id ? window.__offerTake.note(id) : ''; });
    ok(/Google is holding back downloads from this network for a while/.test(note), 'while it lasts the rows say why: ' + note);
    // Google relents: the turns that follow bring everything
    g.keyUnreadable = false;
    const atFree = g.keyAll.length;
    for(let k = 0; k < 40 && await pendingN(B) > 0; k++){ await B.evaluate(()=> window.__offerTake.down()).catch(()=>{}); await sleep(TURN); }
    ok(await allIn(B), 'once Google relents, everything arrives by itself');
    const c2c = counted(g, two, atFree);
    console.log('     after Google relented: ' + say(c2c));
    console.log('     the second device in all: ' + say(counted(g, two, from)));
    await B.__ctx.close();
  } finally {
    await b.close(); site.close(); g.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch(err=>{ console.error(err); process.exit(1); });

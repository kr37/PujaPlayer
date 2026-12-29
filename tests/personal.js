// Personal use (2.14.020): the Speed menu on Playing, and each playlist's
// place kept, both off until All settings' first row, "Use of this device",
// is turned from Center to Personal (2.14.033).
//   node personal.js        (needs only the http server of serve.sh)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const until = async (p, fn, arg, tries = 60)=>{ for(let i = 0; i < tries; i++){ if(await p.evaluate(fn, arg)) return true; await sleep(100); } return false; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-pers-')); process.on('exit', ()=> fs.rmSync(tmp, {recursive: true, force: true}));
const tone = (f, d)=>{ const o = path.join(tmp, f + '.mp3'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=' + f + ':d=' + d, '-b:a', '64k', o]); return fs.readFileSync(o).toString('base64'); };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...(process.env.CHROME_ARGS||'').split(' ').filter(Boolean)]});
  const p = await b.newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.dismiss());
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  await p.goto(APP, {waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(async files=>{
    const r = window.__dbg.getRoot(); r.tree = []; delete r.settings.starterPlaylistId;
    for(const [id, b64, d] of files){ await window.__idbPut('audio', {id, blob: new File([Uint8Array.from(atob(b64), c=> c.charCodeAt(0))], id + '.mp3', {type: 'audio/mpeg'})}); r.library.push({id, name: id, artist: 'x', album: 'y', duration: d, peaks: new Array(400).fill(0.3), filename: id + '.mp3', loudness: {i: -18, peak: 0.5}}); }
    const pl = (id, refs, order)=> r.tree.push({id, kind: 'playlist', name: id, order, items: refs.map((x, i)=> ({id: id + i, kind: 'track', refId: x, order: i}))});
    pl('teaching', ['t1', 't2'], 0); pl('prayers', ['t3', 't4'], 1);
    await window.__dbg.saveState(); window.__dbg.setMode('playing');
  }, [['t1', tone(300, 30), 30], ['t2', tone(400, 40), 40], ['t3', tone(500, 20), 20], ['t4', tone(600, 2), 2]]); await sleep(300);
  const now = ()=> p.evaluate(()=> window.__personal.now());
  const until2 = (id, playing)=> until(p, ([id, playing])=>{ const n = window.__personal.now(); return n.id === id && (!playing || (!n.paused && n.at > 0)); }, [id, playing]);
  const queue = async (id)=>{ await p.evaluate(id=> window.__personal.queueList(id), id); await sleep(500); };
  const seek = t=> p.evaluate(t=>{ document.getElementById('audioEl').currentTime = t; }, t);
  const pause = async ()=>{ if(!(await now()).paused) await p.evaluate(()=> window.__personal.toggle()); await sleep(300); };

  // Off to begin with.
  await p.evaluate(()=> window.__personal.play('teaching1')); await until2('teaching1', true); await seek(20); await sleep(300); await pause();
  await queue('prayers'); await queue('teaching');
  ok((await now()).id === 'teaching0' && (await now()).at < 1 && !Object.keys(await p.evaluate(()=> window.__personal.places())).length, 'off to begin with: a playlist queued again starts at its beginning, and nothing is kept');
  ok(!(await p.$('#playingSpeed')), 'and there is no Speed menu');
  // Turned on in All settings.
  await p.evaluate(()=> window.__dbg4.settings()); await sleep(400); await clickText(p, '#settingsNav .settings-nav-item', '^All settings$'); await sleep(400);
  const use = await p.evaluate(()=>{ const rows = [...document.querySelectorAll('.all-settings tbody tr')].filter(r=> r.querySelector('.all-name')); const tr = rows[0], sel = tr.querySelector('select'); const o = {name: tr.querySelector('.all-name').textContent, was: sel ? sel.options[sel.selectedIndex].textContent : null, old: rows.some(r=> /^(Playback speed|Keep my place in each playlist)$/.test(r.querySelector('.all-name').textContent))}; if(sel){ sel.value = [...sel.options].find(x=> x.textContent === 'Personal').value; sel.dispatchEvent(new Event('change')); } return o; });
  ok(use.name === 'Use of this device' && use.was === 'Center' && !use.old, 'All settings begins with Use of this device, on Center, and the two old switches are gone (' + JSON.stringify(use) + ')'); await sleep(300);
  ok(await p.evaluate(()=> window.__dbg.getRoot().settings.deviceUse) === 'personal', 'Personal chosen there');
  await p.evaluate(()=> window.__dbg.setMode('playing')); await sleep(300);

  // The seekbar and the time move as it plays, and go on to the next track by themselves (kr37, 26 Dec 2026: they stood still).
  const bar = ()=> p.evaluate(()=>{ const c = document.getElementById('waveform'), x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for(let i = 0; i < x.length; i += 4) if(x[i] === 217 && x[i + 1] === 164) n++; return {time: document.getElementById('timeCur').textContent, length: document.getElementById('timeDur').textContent, played: n, n: window.__personal.now()}; });
  await p.evaluate(()=> window.__personal.play('teaching0')); await until2('teaching0', true); await until(p, ()=> window.__personal.now().at > 1.5, null, 60); // (WebKit on a slow runner starts late)
  const b1 = await bar(); await sleep(2500); const b2 = await bar();
  ok(b1.time !== '0:00' && b2.time !== b1.time && b2.played > b1.played && b1.played > 0, 'the time and the seekbar move as it plays: ' + JSON.stringify([b1, b2]));
  await seek(29); await until2('teaching1', true); await sleep(2000);
  const b3 = await bar(); ok(b3.n.id === 'teaching1' && b3.length === '0:40' && b3.time !== '0:00' && b3.played < b2.played * 2, 'and show the next track when it comes by itself: ' + JSON.stringify(b3));

  // Speed, by playlist.
  ok(await p.evaluate(()=>{ const s = document.getElementById('playingSpeed'); return s && s.value === '1' && s.options.length === 9; }), 'Playing\'s toolbar has the Speed menu, at 1×');
  // Center or Personal is on the toolbar too (2.14.034).
  const useMenu = v=> p.evaluate(v=>{ const s = document.getElementById('playingUse'); const was = s.options[s.selectedIndex].textContent; if(v){ s.value = v; s.dispatchEvent(new Event('change')); } return was; }, v);
  ok(await useMenu('center') === 'Personal', 'and the Center or Personal menu, saying Personal'); await sleep(400);
  ok(!(await p.$('#playingSpeed')) && await useMenu() === 'Center' && await p.evaluate(()=> window.__dbg.getRoot().settings.deviceUse) === 'center', 'Center chosen there: the Speed menu is gone, and the setting says Center');
  await useMenu('personal'); await sleep(400);
  ok(!!(await p.$('#playingSpeed')) && await useMenu() === 'Personal', 'Personal chosen there: the Speed menu is back');
  ok((await p.evaluate(()=> window.__log())).some(l=> /this device is for personal listening, from Playing's toolbar/.test(l)), 'and the log says where it was chosen');
  await p.screenshot({path: 'shots/personal.png'});
  const speed = v=> p.evaluate(v=>{ const s = document.getElementById('playingSpeed'); s.value = v; s.dispatchEvent(new Event('change')); }, v);
  await p.evaluate(()=> window.__personal.play('teaching1')); await until2('teaching1', true);
  await speed('1.5'); const a = await now(), t0 = Date.now(); await sleep(2000); const z = await now(), took = (Date.now() - t0) / 1000;
  ok(z.rate === 1.5 && Math.abs((z.at - a.at) / took - 1.5) < 0.12, 'it plays at 1.5× (' + ((z.at - a.at) / took).toFixed(2) + ')');
  ok(await p.evaluate(()=> document.getElementById('audioEl').preservesPitch), 'the pitch is kept');
  await seek(20); await sleep(400);
  await p.evaluate(()=> window.__personal.play('prayers0')); await until2('prayers0', true);
  ok((await now()).rate === 1 && await p.evaluate(()=> document.getElementById('playingSpeed').value) === '1', 'another playlist plays at its own speed, 1×');

  // The place in the playlist left.
  await seek(12); await sleep(400);
  let pl = await p.evaluate(()=> window.__personal.places()); const k = id=> pl[Object.keys(pl).find(x=> x.endsWith('|' + id))];
  ok(k('teaching') && k('teaching').item === 'teaching1' && Math.abs(k('teaching').pos - 20.5) < 1.5, 'the place in the teaching was kept as the prayers were started: ' + JSON.stringify(pl));
  await pause(); await queue('teaching'); await sleep(500);
  let n = await now();
  ok(n.id === 'teaching1' && Math.abs(n.at - 20.5) < 1.5 && n.paused && n.rate === 1.5, 'queued again: at the place, not playing, at its speed: ' + JSON.stringify(n));
  ok(/Where you left off: “t2”, 0:2\d/.test(await p.evaluate(()=> (document.querySelector('#toast.show') || {}).textContent || '')), 'and it says so');
  await p.evaluate(()=> window.__personal.toggle()); await until(p, ()=> window.__personal.now().at > 21);
  ok(!(await now()).paused, 'Play goes on from there'); await pause();
  // Looked at from the playlist that isn't playing.
  await p.evaluate(()=> window.__personal.overlay('prayers')); await sleep(400);
  ok(await p.evaluate(()=> (document.querySelector('.plov-list .place-note') || {}).textContent) === 'Your place: 0:12', 'another playlist looked at shows its place on the row');
  await p.screenshot({path: 'shots/personal-place.png'});
  await p.keyboard.press('Escape'); await sleep(300);

  // Kept across a reload; a row started by itself starts at its beginning.
  await p.reload({waitUntil: 'networkidle0'}); await sleep(1200);
  await queue('prayers'); await sleep(500); n = await now();
  ok(n.id === 'prayers0' && Math.abs(n.at - 12) < 1.5, 'after closing and opening PujaPlayer too: ' + JSON.stringify(n));
  await p.evaluate(()=> window.__personal.play('teaching1')); await until2('teaching1', true);
  ok((await now()).at < 3, 'a track started by itself starts at its beginning');
  // Played to the end: no place any more.
  await p.evaluate(()=> window.__personal.play('prayers1')); await until2('prayers1', true);
  await until(p, ()=>{ const x = window.__personal.now(); return x.id !== 'prayers1'; }, null, 80); await sleep(300);
  pl = await p.evaluate(()=> window.__personal.places());
  ok(!k('prayers'), 'played to its end, the playlist starts at the beginning next time: ' + JSON.stringify(pl));
  n = await now();
  ok(n.id === 'prayers0' && n.at < 1 && n.paused, 'and its first track is queued, not playing (2.14.022): ' + JSON.stringify(n));
  await sleep(1500); ok((await now()).paused, 'and stays so');
  await p.reload({waitUntil: 'networkidle0'}); await sleep(1200); n = await now();
  ok(n.id === 'prayers0' && n.at < 1 && n.paused, 'after closing and opening PujaPlayer too: ' + JSON.stringify(n));
  await queue('prayers'); ok((await now()).id === 'prayers0' && (await now()).at < 1, '(and queued by hand, at its start)');
  // In a silence too (2.14.025).
  await p.evaluate(()=>{ const r = window.__dbg.getRoot(); r.tree.push({id: 'sit', kind: 'playlist', name: 'sit', order: 2, items: [{id: 'sit0', kind: 'track', refId: 't4', order: 0}, {id: 'sit1', kind: 'silence', seconds: 600, name: 'Meditation', order: 1}, {id: 'sit2', kind: 'track', refId: 't4', order: 2}]}); return window.__dbg.saveState(); });
  const sil = ()=> p.evaluate(()=>{ const q = s=> (document.getElementById(s) || {}).textContent; return {id: window.__personal.now().id, time: q('timeCur'), on: window.__personal.silence().on, at: window.__personal.silence().at}; });
  const toastSays = ()=> p.evaluate(()=> (document.querySelector('#toast.show') || {}).textContent || '');
  await p.evaluate(()=> window.__personal.play('sit1')); await sleep(400);
  await p.evaluate(()=>{ const c = document.getElementById('waveform'), r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: r.left + r.width / 4, clientY: r.top + 5})); });
  await sleep(400); let q = await sil(); ok(q.on && Math.abs(q.at - 150) < 3, '(a press on the seekbar moves in a silence: ' + JSON.stringify(q) + ')');
  await p.evaluate(()=> window.__personal.play('prayers0')); await until2('prayers0', true);
  pl = await p.evaluate(()=> window.__personal.places());
  ok(k('sit') && k('sit').item === 'sit1' && Math.abs(k('sit').pos - 150) < 3, 'left part-way through a silence, the place is in it: ' + JSON.stringify(k('sit')));
  await p.evaluate(()=> window.__personal.overlay('sit')); await sleep(400);
  const ov = await p.evaluate(()=> [(document.querySelector('.plov-list .place-note') || {}).textContent, (document.querySelector('.plov-start') || {}).textContent]);
  ok(/^Your place: 2:3\d$/.test(ov[0]) && /2:3\d|2:29/.test(ov[1]), 'the row and the start show it: ' + JSON.stringify(ov));
  await p.evaluate(()=> document.querySelector('.plov-play').click()); await sleep(600); q = await sil();
  ok(q.id === 'sit1' && q.on && q.at > 147 && q.at < 156, 'and it plays from there: ' + JSON.stringify(q));
  await pause(); await p.evaluate(()=>{ if(window.__personal.silence().on) window.__personal.toggle(); }); await sleep(300);
  await queue('prayers'); await queue('sit'); q = await sil();
  ok(q.id === 'sit1' && !q.on && q.at > 147 && q.at < 158 && /^2:3\d/.test(q.time), 'queued again: at the place in the silence, not running: ' + JSON.stringify(q));
  ok(/Where you left off: “Meditation”, 2:3\d/.test(await toastSays()), 'and it says so');
  const was = q.at; await p.evaluate(()=> window.__personal.toggle()); await sleep(1500); q = await sil();
  ok(q.on && q.at > was + 1 && q.at < was + 3, 'Play goes on from there: ' + JSON.stringify(q));
  await p.evaluate(()=> window.__personal.toggle()); await sleep(300); await queue('prayers');
  await p.reload({waitUntil: 'networkidle0'}); await sleep(1200); await queue('sit'); q = await sil();
  ok(q.id === 'sit1' && !q.on && Math.abs(q.at - was - 1.5) < 2, 'after closing and opening PujaPlayer too: ' + JSON.stringify(q));
  await p.evaluate(()=> window.__personal.play('sit1')); await sleep(400); q = await sil();
  ok(q.on && q.at < 2, 'the silence started by itself starts at its beginning: ' + JSON.stringify(q));
  // The message at the bottom stays as long as it takes to read (2.15.008).
  const long = "Hall Mac ·1b8f isn't there just now. It has to be on this local Wi-Fi, with PujaPlayer open in the library that gives this. This carries on by itself once that device can give it.";
  const ms = await p.evaluate((x)=> [window.__toast.ms('Copied.'), window.__toast.ms(x), window.__toast.ms(x + x), window.__toast.ms('这'.repeat(40))], long);
  ok(ms[0] === 4500 && ms[1] > 14000 && ms[1] < 15500 && ms[2] === 20000 && ms[3] === 10400, 'a short message at the bottom stays 4.5 s, one of three sentences 14 to 15, none over 20: ' + ms.join(', '));
  await p.evaluate((x)=>{ window.__toast.show(x); }, long); await sleep(6000); const longStays = await toastSays();
  await p.evaluate(()=>{ window.__toast.show('Copied.'); }); await sleep(5200);
  ok(longStays === long && !(await toastSays()), 'the long one is still there after 6 s; a short one after it goes in its own time');
  // (The iPhone, iPad and Android apps, whose own player plays: nativespeed.js.)
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
})();

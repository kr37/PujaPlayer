// Audio files opened with 37 Player ("Open with" on a computer, Share on
// Android): Play it now plays without touching the library; Import imports;
// Import and play imports and plays it, in the same small player (2.17.042). The manifest says which files the
// installed app takes. (The browser's own hand-over, launchQueue and the
// service worker's share POST, can't be driven from here: the files are
// handed in where those would.)
//   node openwith.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const APP = 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const give = (p, from, as)=> p.evaluate(async(from, as)=>{ const blob = await (await fetch('/' + from)).blob(); window.__open.take([new File([blob], as, {type: blob.type})]); }, from, as);
async function finishImport(p){
  for(let k=0; k<80; k++){ const h = await p.evaluate(()=> document.querySelector('.modal h3')?.textContent || ''); if(/Review/.test(h)) await clickText(p, '.modal button', '^Import$'); if(/Import finished/.test(h)){ await p.evaluate(()=> document.querySelectorAll('.modal [data-close], .modal .btn.primary').forEach(x=>x.click())); return true; } await sleep(200); }
  return false;
}
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1200, height: 900});
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; });
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', d=> d.dismiss());
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(600);
  // the manifest the installed app reads
  const man = await p.evaluate(async()=>{ const href = document.querySelector('link[rel=manifest]').href; const m = await (await fetch(href)).json(); return {href, id: m.id, fh: m.file_handlers && m.file_handlers[0], st: m.share_target}; });
  ok(/\/manifest\.webmanifest$/.test(man.href) && man.id === './37-player.html', 'on the website the manifest is the real file: ' + man.href);
  // Only what plays as it is, without converting (kr37, 2 Jan 2027); the Windows installer's list is the same (windows/hooks.nsh on `desktop`).
  const listed = [...new Set(Object.values((man.fh || {accept: {}}).accept).flat())].sort().join(' ');
  ok(listed === '.aac .flac .m4a .m4b .mka .mp3 .oga .ogg .opus .wav .weba', 'it offers PujaPlayer under Open with for the types that play without converting: ' + listed);
  ok(man.st && man.st.method === 'POST' && man.st.params.files[0].name === 'audio', 'and to Android\'s Share menu');
  // a file opened during the welcome waits for it
  await give(p, 'ten.mp3', 'Opened talk.mp3'); await sleep(800);
  ok(/language|English/i.test(await modal(p)) && !/Open “/.test(await modal(p)), 'a file opened while the welcome is up waits for it');
  await clickText(p, '.modal button', '^English$'); await sleep(300);
  await clickText(p, '.modal button', '^No, just start$'); await sleep(300);
  await clickText(p, '.modal button', '^Skip for now$'); await sleep(300); await clickText(p, '.modal button', '^Finish$'); await sleep(1500);
  let m = await modal(p);
  ok(/Open “Opened talk\.mp3”/.test(m) && /Play it now/.test(m) && /Import/.test(m) && /Import and play/.test(m), 'then asks: Play it now, Import, or Import and play');
  await p.screenshot({path: 'shots/openwith-ask.png'});
  const before = await p.evaluate(()=> window.__dbg.getRoot().library.length);
  // Play it now
  await clickText(p, '.modal button', '^Play it now$');
  let st = null;
  for(let k = 0; k < 25; k++){ await sleep(200); st = await p.evaluate(()=>{ const a = document.getElementById('openedAudio'); return a ? {paused: a.paused, t: a.currentTime, name: document.getElementById('openPlayingName').textContent} : null; }); if(st && !st.paused && st.t > 0) break; } // up to 5 s (WebKit's test browser can take a while to start)
  ok(st && !st.paused && st.t > 0 && st.name === 'Opened talk.mp3', 'Play it now plays it: ' + JSON.stringify(st));
  ok(await p.evaluate(()=> window.__dbg.getRoot().library.length) === before, 'and the library stays as it was');
  await p.screenshot({path: 'shots/openwith-play.png'});
  await clickText(p, '.modal button', '^Close$'); await sleep(300);
  // Import
  await give(p, 'ten.mp3', 'Opened talk.mp3'); await sleep(500);
  await clickText(p, '.modal button', '^Import$'); await sleep(500);
  ok(await finishImport(p), 'Import goes through the usual import');
  ok(await p.evaluate(()=> window.__dbg.getRoot().library.length) === before + 1, 'and the track is in the library');
  // Import and play: the same small player, with the import's summary in it
  const small = ()=> p.evaluate(()=>{ const a = document.getElementById('openedAudio'), l = document.getElementById('libPreviewAudio'); return {open: !!a, playing: !!a && !a.paused && a.currentTime > 0, name: (document.getElementById('openPlayingName') || {}).textContent, list: [...document.querySelectorAll('.open-item')].map(x=> x.textContent), on: [...document.querySelectorAll('.open-item')].findIndex(x=> x.classList.contains('active')), imp: !!document.getElementById('openedImport'), text: (document.querySelector('.modal') || {}).innerText || '', lib: !!l && !l.paused, said: (document.getElementById('openedProblem') || {}).textContent}; });
  const smallPlays = async()=>{ let s = null; for(let k = 0; k < 40; k++){ await sleep(200); s = await small(); if(s.playing) break; } return s; };
  const reviewed = async()=>{ for(let k = 0; k < 60; k++){ await sleep(200); const h = await p.evaluate(()=> (document.querySelector('.modal h3') || {}).textContent || ''); if(/Review/.test(h)) await clickText(p, '.modal button', '^Import$'); if(await p.evaluate(()=> !!document.getElementById('openedAudio'))) return true; } return false; };
  // (Bytes of its own, so not one the library has; an MP3, so nothing is converted, whose question afterwards would come in between.)
  const giveOwn = (name, extra)=> p.evaluate(async(name, extra)=>{ const b = await (await fetch('ten.mp3')).blob(); window.__open.take([new File([b, new Uint8Array(extra)], name, {type: 'audio/mpeg'})]); }, name, extra);
  const count = ()=> p.evaluate(()=> window.__dbg.getRoot().library.length);
  await giveOwn('Second talk.mp3', 32); await sleep(500);
  await clickText(p, '.modal button', '^Import and play$');
  ok(await reviewed(), 'Import and play imports, and the small player opens');
  let pv = await smallPlays();
  ok(pv.playing && /Second talk/.test(pv.name) && !pv.lib && !pv.imp && await count() === before + 2, 'and plays the new track there, not in the Library\'s player: ' + JSON.stringify(pv));
  ok(/import/i.test(pv.text), 'with the import\'s summary in it');
  await p.screenshot({path: 'shots/openwith-both.png'});
  await clickText(p, '.modal button', '^Close$'); await sleep(300);
  ok(!(await small()).open, 'closed, it\'s over');
  // The same file again: nothing new in the library, and it plays.
  await giveOwn('Second talk.mp3', 32); await sleep(500);
  await clickText(p, '.modal button', '^Import and play$'); await reviewed(); pv = await smallPlays();
  ok(pv.playing && /Second talk/.test(pv.name) && await count() === before + 2, 'one already in the library: the same, with nothing imported twice');
  await clickText(p, '.modal button', '^Close$'); await sleep(300);
  // An import declined leaves nothing behind for the next one.
  await p.evaluate(()=> window.__open.both([])); await sleep(300); await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await give(p, 'ten.mp3', 'Third talk.mp3'); await sleep(500);
  await clickText(p, '.modal button', '^Import$'); ok(await finishImport(p) && !(await small()).open, 'and a later Import alone plays nothing');
  // Several opened together, which the Windows app gives one by one: one question
  await sleep(2200);
  for(const n of ['One.mp3', 'Two.mp3', 'Three.mp3']){ await give(p, 'ten.mp3', n); await sleep(150); }
  m = await modal(p); ok(/Open 3 /.test(m) && /One\.mp3/.test(m) && /Three\.mp3/.test(m), 'several opened together: one question for them all');
  await clickText(p, '.modal button', '^Play it now$'); pv = await smallPlays();
  ok(pv.playing && pv.name === 'One.mp3' && pv.list.length === 3 && pv.on === 0, 'and one list in the small player, from the first: ' + pv.list.join(', '));
  await clickText(p, '.modal button', '^Close$'); await sleep(300);
  // A Personal device: no question
  await p.evaluate(()=> window.__playersTry.use('personal')); await sleep(2200);
  for(const n of ['Uno.mp3', 'Due.mp3']){ await give(p, 'ten.mp3', n); await sleep(150); }
  pv = await smallPlays();
  ok(pv.playing && pv.name === 'Uno.mp3' && pv.list.join() === 'Uno.mp3,Due.mp3' && pv.imp, 'on a Personal device they play at once, with no question, and Import is a button there');
  await sleep(2200); await giveOwn('Tre.mp3', 64); await sleep(900); pv = await smallPlays();
  ok(pv.playing && pv.name === 'Tre.mp3' && pv.list.length === 3 && pv.on === 2, 'another double-clicked later joins the list and plays: ' + JSON.stringify(pv.list));
  await p.screenshot({path: 'shots/openwith-personal.png'});
  const had = await count();
  await p.evaluate(()=> document.getElementById('openedImport').click());
  ok(await finishImport(p) && await count() === had + 1 && !(await small()).open, 'its Import brings them in (two of the three are the library\'s already)');
  await sleep(600); await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300);
  // Not played by this browser: said there, with Import
  await sleep(2200); await p.evaluate(()=> window.__open.take([new File([new Uint8Array(3000)], 'Old.wma')])); await sleep(1200); pv = await small();
  ok(pv.open && !pv.playing && /can't play this file/.test(pv.said) && pv.imp, 'one this browser can\'t play: it says so, and offers Import: ' + JSON.stringify(pv));
  await clickText(p, '.modal button', '^Close$'); await sleep(300);
  // Every type the apps are offered for is taken (.weba wasn't, with no type given, as the apps give none).
  const taken = await p.evaluate(()=> 'mp3 m4a m4b aac wav aif aiff aifc flac ogg oga opus webm weba mka wma caf'.split(' ').filter(x=> !window.__open.takes('a.' + x)));
  ok(!taken.length, 'every type the apps offer PujaPlayer for is taken' + (taken.length ? ', but not ' + taken.join(' ') : ''));
  // The Library's player hidden: a track double-clicked there brings it, for as long as that track is in it
  await p.evaluate(()=> window.__dbg.setMode('library')); await sleep(500);
  const bar = ()=> p.evaluate(()=>{ const b = document.getElementById('libPlayerBar'), a = document.getElementById('libPreviewAudio'); return {shown: !!b && getComputedStyle(b).display !== 'none', playing: !a.paused}; });
  await p.evaluate(()=> window.__open.player()); await sleep(200); ok(!(await bar()).shown, 'the Library\'s player hidden');
  await p.evaluate(()=> window.__playersTry.library(window.__dbg.getRoot().library[0].id)); await sleep(700); let bb = await bar();
  ok(bb.shown && bb.playing, 'a track played there brings it back');
  await p.evaluate(()=> window.__open.player()); await sleep(300); bb = await bar(); ok(!bb.shown && !bb.playing, 'its button hides it, and the track stops');
  await p.evaluate(()=> window.__playersTry.library(window.__dbg.getRoot().library[0].id)); await sleep(500);
  await p.evaluate(()=> window.__dbg.setMode('playing')); await sleep(300); await p.evaluate(()=> window.__dbg.setMode('library')); await sleep(400);
  bb = await bar(); ok(!bb.shown && !bb.playing, 'and it\'s hidden again once that track is let go');
  // Shared on Android: the service worker has kept the file; the app opens with ?shared
  await p.evaluate(async()=>{ const blob = await (await fetch('/ten.mp3')).blob(); const c = await caches.open('37player-share'); await c.put('/__shared/0', new Response(blob, {headers: {'Content-Type': 'audio/mpeg', 'X-Name': encodeURIComponent('From WhatsApp.mp3'), 'X-Modified': '1'}})); });
  await p.goto(APP + '?shared=1', {waitUntil: 'networkidle0'}); await sleep(1500);
  m = await modal(p);
  ok(/Open “From WhatsApp\.mp3”/.test(m), 'a shared file is asked about, on a Personal device too');
  ok(!/shared/.test(p.url()) && !(await p.evaluate(async()=> (await caches.keys()).includes('37player-share'))), 'and the address and the kept copy are cleared');
  // In the apps (an address at tauri.localhost, or tauri:) there's no manifest at all (2.12.023).
  const q = await (await b.createBrowserContext()).newPage();
  await q.goto('http://tauri.localhost:8861/37-player.html', {waitUntil: 'domcontentloaded'}).catch(()=>{});
  const inApp = await q.evaluate(()=>({host: location.hostname, link: !!document.querySelector('link[rel=manifest]')})).catch(e=>({err: String(e)}));
  ok(inApp.host === 'tauri.localhost' && inApp.link === false, 'at the apps\' address the page has no manifest (' + JSON.stringify(inApp) + ')');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

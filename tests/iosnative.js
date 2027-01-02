// The iOS app's own player as the page's main player (2.10.003): the
// page, marked by the plugin (window.__p37NativeAudio), plays through a
// stand-in for its audio element; the app's player holds the playlist and
// is the only thing that moves on; the page follows it, also after being
// off screen. A fake app's player here (its own clock: a track lasts 3 s)
// on top of the stand-in shell, the page as an iPad. Needs www/ten.mp3.
//   node iosnative.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
const waitFor = async(p, fn, ms)=>{ for(let t=0; t<ms; t+=100){ if(await p.evaluate(fn).catch(()=>false)) return true; await sleep(100); } return false; };

// The fake app's player, answering p37_native_* as the Swift one does.
function fakeNative(){
  window.__p37NativeAudio = true;
  const N = window.__nat = {calls: [], items: [], index: 0, pos: 0, playing: false, has: false, atEnd: false, active: false, log: [], seq: 0, trackLen: 3, held: 0, holds: 0};
  const cur = ()=> N.items[N.index];
  const note = s=>{ N.seq++; N.log.push([N.seq, s]); };
  const go = (i, at, play)=>{
    if(i >= N.items.length){ N.atEnd = true; N.playing = false; N.index = N.items.length - 1; note('end of the playlist'); return; }
    N.atEnd = false; N.held = 0; N.index = Math.max(0, i); N.pos = at || 0;
    const it = cur();
    // A track with no recording, or one that won't open (N.bad), is waited at (shell 2.14.10).
    if(it.kind === 'track' && (!it.path || (N.bad || []).includes(it.id))){ N.held = ++N.holds; N.heldWhy = it.path ? 'failed' : 'missing'; N.heldPlay = !!play; N.heldAt = performance.now(); N.pos = 0; N.playing = false; note('waits at ' + it.id); return; }
    N.playing = it.kind === 'stop' ? false : !!play;
    note((play ? 'start ' : 'queued ') + it.kind + ' ' + it.id);
  };
  N.go = go;
  setInterval(()=>{
    if(!N.has || !N.playing || N.atEnd) return;
    N.pos += 0.1;
    const it = cur(), len = it.kind === 'track' ? N.trackLen : it.seconds;
    if(N.pos >= len) go(N.index + 1, 0, true);
  }, 100);
  N.resume = ()=>{ if(N.atEnd) return; if(N.held) go(N.index, 0, true); else if(cur().kind === 'stop') go(N.index + 1, 0, true); else N.playing = true; };
  const st = ()=>{ const it = cur(); return {has: N.has, over: !!N.over, events: !!N.events, id: it ? it.id : null, kind: it ? it.kind : null, index: N.index, position: N.pos, duration: it ? (it.kind === 'track' ? N.trackLen : it.seconds || 0) : 0, playing: N.playing, atEnd: N.atEnd, failed: null, held: N.held, heldWhy: N.heldWhy, heldPlay: !!N.heldPlay, heldFor: N.held ? (performance.now() - N.heldAt) / 1000 : 0, active: N.active, logTo: N.seq, log: []}; };
  const orig = window.__TAURI_INTERNALS__.invoke;
  const inv = async (cmd, args, opts)=>{
    if(cmd === 'p37_shell_info'){ const r = await orig(cmd, args, opts); r.native_audio = true; return r; }
    if(cmd === 'p37_native_play'){ N.calls.push({cmd, index: args.index, position: args.position, playing: args.playing, items: args.items}); N.items = args.items; N.has = true; N.active = true; go(args.index, args.position, args.playing); return null; }
    if(cmd === 'p37_native_update'){ N.calls.push({cmd, index: args.index, items: args.items}); N.items = args.items; if(args.index >= 0) N.index = args.index; return null; }
    if(cmd === 'p37_native_cmd'){
      const c = args.cmd;
      if(c !== 'state' && c !== 'relayout') N.calls.push({cmd: c, value: args.value});
      if(c === 'state' && N.hang){ N.hang--; return new Promise(()=>{}); }
      if(c === 'state'){ N.asks = (N.asks || 0) + 1; const s = st(); s.log = N.log.filter(x=> x[0] > (args.value || 0)).map(x=> x[1]); return s; }
      if(c === 'pause') N.playing = false;
      // (as the apps do: Play has the sound to itself again. What of the page's sounded as that happened is noted.)
      const alone = ()=>{ if(N.over) N.aloneWith = (N.aloneWith || []).concat([...document.querySelectorAll('audio')].filter(a=> a.id !== 'audioEl' && !a.paused && !a.ended).map(a=> a.id)); N.over = false; };
      if(c === 'resume'){ alone(); N.active = true; N.resume(); }
      if(c === 'over'){ if(args.value) N.over = true; else alone(); }
      if(c === 'release'){ N.playing = false; N.active = false; N.releasedAt = performance.now(); }
      if(c === 'seek') N.pos = args.value;
      return st();
    }
    return orig(cmd, args, opts);
  };
  window.__TAURI_INTERNALS__.invoke = inv;
  if(window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke = inv;
}
const hide = (p, on)=> p.evaluate(on=>{
  Object.defineProperty(document, 'hidden', {get: ()=> on, configurable: true});
  Object.defineProperty(document, 'visibilityState', {get: ()=> on ? 'hidden' : 'visible', configurable: true});
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
const nat = p=> p.evaluate(()=>{ const N = window.__nat, it = N.items[N.index]; return {id: it && it.id, kind: it && it.kind, playing: N.playing, atEnd: N.atEnd, pos: N.pos, calls: N.calls.map(c=> c.cmd + (c.index !== undefined ? '@' + c.index : '') + (c.playing !== undefined ? (c.playing ? '+' : '-') : '') + (c.value !== undefined && c.cmd === 'seek' ? '=' + c.value : ''))}; });
const st = p=> p.evaluate(()=> window.__st());

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage();
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.accept());
  await p.emulate({viewport: {width: 1024, height: 768, isMobile: true, hasTouch: true, deviceScaleFactor: 1}, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile'});
  await p.evaluateOnNewDocument((shell, fake)=>{
    window.__noAutoConverter = true; window.__fakeShellNoPlace = true;
    (0, eval)(shell);
    (0, eval)('(' + fake + ')()');
    // Every WebKit player the page starts, counted (the app's player should be the only sound).
    window.__webPlays = 0; const pl = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function(){ window.__webPlays++; window.__webPlayIds = (window.__webPlayIds || []).concat(this.id || '?'); return pl.apply(this, arguments); };
  }, SHELL, fakeNative.toString());
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1000);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = [{id:'pl1', kind:'playlist', name:'P', items:[]}]; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; await window.__dbg.saveState(); });
  await p.evaluate(async()=>{ const blob = await (await fetch('/ten.mp3')).blob(); window.__impDone = false; window.__conv.importFiles([new File([blob], 'ten.mp3')], window.__dbg.getRoot().tree[0], null, true).then(()=> window.__impDone = true); });
  await waitFor(p, ()=> window.__impDone === true, 90000);
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(), tk = r.library[0].id;
    r.tree[0].items = [{id:'a', kind:'track', refId: tk, order:0}, {id:'s1', kind:'silence', seconds: 2, name: 'Pause', order:1}, {id:'b', kind:'track', refId: tk, order:2}, {id:'st', kind:'stop', name:'Teaching', order:3}, {id:'c', kind:'track', refId: tk, order:4}];
    await window.__dbg.saveState(); window.__dbg.setMode('playing');
  });
  await sleep(800);
  ok(await p.evaluate(()=> !!document.getElementById('audioEl')._p37native), 'the main player is the stand-in');
  // How often the page looks at the player (2.17.025; the stability audit's fix 4).
  let looks = await p.evaluate(()=> window.__nat.asks); await sleep(4000);
  looks = await p.evaluate(()=> window.__nat.asks) - looks;
  ok(looks <= 2, 'a player with nothing in it is looked at every 5 s, not twice a second (' + looks + ' looks in 4 s)');

  // Play: the app's player gets the playlist from the item.
  await p.evaluate(()=> window.__play('a'));
  await waitFor(p, ()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_play'), 8000);
  let n = await nat(p), s = await st(p);
  const first = await p.evaluate(()=> window.__nat.calls.find(c=> c.cmd === 'p37_native_play'));
  ok(first && first.index === 0 && first.playing && first.items.length === 5, 'Play gives the app\'s player the playlist from item 1, playing (' + JSON.stringify(n.calls) + ')');
  ok(first && first.items[0].root && first.items[0].path && typeof first.items[0].db === 'number' && first.items[1].seconds === 2 && first.items[3].kind === 'stop', 'tracks as their files with a gain in dB, silences with their length, stops (' + JSON.stringify(first && first.items[0]) + ')');
  await sleep(1000); s = await st(p);
  ok(!s.paused && s.t > 0.5 && s.cur === 'a', 'Playing shows the track playing, its time running (' + s.t.toFixed(2) + ')');

  // The app's player moves on to the silence; the page follows.
  ok(await waitFor(p, ()=> window.__st().cur === 's1' && window.__st().sil, 5000), 'the page follows the app\'s player into the silence');
  n = await nat(p);
  ok(n.calls.filter(c=> /^p37_native_play/.test(c)).length === 1 && !n.calls.includes('pause'), 'following sends the app\'s player nothing (' + JSON.stringify(n.calls) + ')');

  // Off screen (the page suspended in the app): the app's player carries on alone.
  await hide(p, true);
  await waitFor(p, ()=> window.__nat.items[window.__nat.index].kind === 'stop', 12000);
  n = await nat(p); s = await st(p);
  ok(n.kind === 'stop' && !n.playing, 'off screen, the app\'s player went through the silence and the track to the stop (' + n.id + ')');
  ok(s.cur === 's1', 'the page, off screen, didn\'t move or push (' + s.cur + ', ' + JSON.stringify(n.calls) + ')');
  ok(n.calls.filter(c=> /^p37_native_play/.test(c)).length === 1, 'no play from the page while off screen');
  // Back on screen: the page catches up.
  await hide(p, false);
  ok(await waitFor(p, ()=> window.__st().cur === 'st', 3000), 'back on screen, the page is at the stop');
  // The lock screen's Play goes on past it.
  await p.evaluate(()=> window.__nat.resume());
  ok(await waitFor(p, ()=> window.__st().cur === 'c' && !window.__st().paused, 3000), 'the lock screen\'s Play at the stop: the page follows to the next track, playing');
  await p.evaluate(()=>{ window.__nat.trackLen = 60; }); // (time for what follows)
  // Off screen, the 5 s save asks the app's player (report 2026-12-17-151716-46f441): the page's
  // clock follows it, and its item and place are what's saved for a restart.
  await hide(p, true); await sleep(500);
  await p.evaluate(()=>{ window.__nat.pos = 30; }); // the lock screen's forward, three times
  await sleep(6000);
  const hc = await p.evaluate(()=>{ const s = window.__dbg.getRoot().session || {}; return {t: document.getElementById('audioEl').currentTime, n: window.__nat.pos, item: s.currentItemId, saved: s.positionSeconds}; });
  ok(Math.abs(hc.t - hc.n) < 1.5, 'off screen, the page\'s clock follows the app\'s player after a skip on the lock screen (page ' + hc.t.toFixed(1) + ', player ' + hc.n.toFixed(1) + ')');
  ok(hc.item === 'c' && Math.abs(hc.saved - hc.n) < 6, 'and the place saved for a restart is the player\'s (' + hc.item + ' at ' + hc.saved + ', player ' + hc.n.toFixed(1) + ')');
  const moved = await p.evaluate(()=>{ const N = window.__nat; const i = N.items.findIndex(x=> x.id !== 'c' && x.kind === 'track'); N.go(i, 0, true); return N.items[N.index].id; });
  await sleep(6000);
  const hs = await p.evaluate(()=>{ const s = window.__dbg.getRoot().session || {}; return {item: s.currentItemId, saved: s.positionSeconds, page: String(window.__st().cur)}; });
  ok(hs.item === moved && hs.page === 'c', 'the player moved on off screen: its item is saved, though the page waits for the screen to follow (' + JSON.stringify(hs) + ', player on ' + moved + ')');
  await p.evaluate(()=>{ const N = window.__nat; N.go(N.items.findIndex(x=> x.id === 'c'), 31, true); }); // (back on c for what follows)
  await hide(p, false); await sleep(800);

  // The page's own buttons press the app's player's.
  await p.evaluate(()=> window.__pause());
  await sleep(400); n = await nat(p); s = await st(p);
  ok(n.calls.includes('pause') && !n.playing && s.paused, 'Pause here pauses the app\'s player (' + JSON.stringify(n.calls.slice(-3)) + ')');
  await p.evaluate(()=>{ document.getElementById('audioEl').currentTime = 1.5; });
  await sleep(300); n = await nat(p);
  ok(n.calls.includes('seek=1.5') && Math.abs(n.pos - 1.5) < 0.01, 'a seek here moves the app\'s player');
  await p.evaluate(()=> document.getElementById('audioEl').play());
  await sleep(400); n = await nat(p); s = await st(p);
  ok(n.calls.includes('resume') && n.playing && !s.paused, 'Play here resumes it');
  // A paused-then-resumed track from the lock screen: the page hears it.
  await p.evaluate(()=>{ window.__nat.playing = false; }); await sleep(900); s = await st(p);
  ok(s.paused, 'a pause made on the lock screen shows here');
  await p.evaluate(()=>{ window.__nat.playing = true; }); await sleep(900); s = await st(p);
  ok(!s.paused, 'and its play, without the page\'s guard pausing it again');
  // A change of the playing playlist's loudness goes to the app's player.
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.settings.levelMode = 'track'; await window.__dbg.saveState(); });
  ok(await waitFor(p, ()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_update'), 3000), 'a loudness change updates the app\'s player\'s playlist');

  // A preview played over it: the app's player lets go first, keeping its place; Playing shows it paused there.
  // Pressed again, the track playing starts again from its start (not resumed where it was).
  await p.evaluate(()=>{ window.__nat.pos = 20; window.__play('c'); });
  await sleep(600); n = await nat(p);
  ok(n.id === 'c' && n.pos < 2 && n.calls.slice(-1)[0] === 'p37_native_play@4+', 'pressing the track playing plays it again from its start (' + n.pos.toFixed(1) + ', ' + JSON.stringify(n.calls.slice(-2)) + ')');
  await waitFor(p, ()=> window.__nat.items[window.__nat.index].id === 'c' && window.__nat.playing && window.__nat.pos > 5 && window.__st().t > 4.5, 10000);
  await p.evaluate(async()=>{ const a = document.getElementById('edPreviewAudio'); a.src = URL.createObjectURL(await (await fetch('/ten.mp3')).blob()); /* from a blob: WebKit on GitHub refuses the address */ const t0 = performance.now(); await a.play(); window.__prevPlayedAt = t0; window.__prevAfterRelease = window.__nat.releasedAt != null; });
  await sleep(900); n = await nat(p); s = await st(p);
  const prev = await p.evaluate(()=> ({after: window.__prevAfterRelease, playing: !document.getElementById('edPreviewAudio').paused}));
  ok(n.calls.slice(-1)[0] === 'release' && prev.after && prev.playing, 'a preview asks the app\'s player to let go before it plays, and plays (' + JSON.stringify(n.calls.slice(-2)) + ')');
  ok(s.paused && s.t > 4.5, 'Playing shows its track paused where it was, not at 0:00 (' + s.t.toFixed(2) + ')');
  await p.evaluate(()=> document.getElementById('edPreviewAudio').play());
  await sleep(300); n = await nat(p);
  ok(n.calls.filter(c=> c === 'release').length === 1, 'a second preview play doesn\'t ask again (the player has let go)');
  await p.evaluate(()=> document.getElementById('audioEl').play());
  await sleep(600); n = await nat(p); s = await st(p);
  ok(n.playing && n.calls.slice(-1)[0] === 'resume' && !s.paused && await p.evaluate(()=> document.getElementById('edPreviewAudio').paused), 'Play on Playing takes the sound back and the preview stops');
  // A shell whose player can share the sound (2.17.8, window.__p37NativeOver): no preview stops Playing's
  // (kr37, 2 Jan 2027). Told before the preview plays, and told it's over once none has played for a second.
  await p.evaluate(()=>{ const N = window.__nat; window.__p37NativeOver = true; N.trackLen = 60; N.calls.length = 0; N.aloneWith = [];
    const a = document.getElementById('edPreviewAudio'); window.__sharedFirst = null; a.addEventListener('playing', ()=>{ if(window.__sharedFirst === null) window.__sharedFirst = !!N.over; }); });
  const over = ()=> p.evaluate(()=>{ const N = window.__nat; return {asks: N.calls.filter(c=> c.cmd === 'over').map(c=> c.value), other: N.calls.filter(c=> c.cmd !== 'over').map(c=> c.cmd), over: !!N.over, playing: N.playing, pos: N.pos, cut: N.aloneWith.slice(), prev: !document.getElementById('edPreviewAudio').paused, page: !window.__st().paused, first: window.__sharedFirst}; });
  const from = (await over()).pos;
  await p.evaluate(()=> document.getElementById('edPreviewAudio').play()); await sleep(2500);
  let o = await over();
  ok(o.first === true && o.prev && o.over && !o.asks.includes(0), 'a preview: the app\'s player shares the sound before it plays, and as long as it plays (' + JSON.stringify(o) + ')');
  ok(o.playing && o.page && o.pos > from + 2 && !o.other.length, 'and plays on under it, Playing showing so, with nothing else asked of it');
  // One preview after another: the sound isn't taken back in between, which would stop the second.
  for(let i = 0; i < 3; i++){ await p.evaluate(()=> document.getElementById('edPreviewAudio').pause()); await sleep(500); await p.evaluate(()=> document.getElementById('edPreviewAudio').play()); await sleep(700); }
  o = await over();
  ok(o.prev && o.over && !o.asks.includes(0) && !o.cut.length, 'previews one after another: shared all through (' + JSON.stringify(o.asks) + ')');
  await p.evaluate(()=> document.getElementById('libPreviewAudio').src = document.getElementById('edPreviewAudio').src);
  await p.evaluate(()=>{ document.getElementById('edPreviewAudio').pause(); return document.getElementById('libPreviewAudio').play(); }); await sleep(2500);
  o = await over(); ok(o.over && !o.asks.includes(0) && o.playing, 'another of the page\'s players goes on with it');
  await p.evaluate(()=> document.getElementById('libPreviewAudio').pause()); await sleep(2600);
  o = await over();
  ok(!o.over && o.asks.filter(v=> v === 0).length === 1 && o.playing && o.page && !o.cut.length && !o.other.length, 'none playing for a second: told once it\'s over, Playing playing on throughout (' + JSON.stringify(o) + ')');
  // A page made again in the middle of it (its state says shared, and nothing of its own plays): put right.
  await p.evaluate(()=>{ window.__nat.calls.length = 0; window.__nat.over = true; }); await sleep(2600);
  o = await over(); ok(!o.over && o.asks.join() === '0', 'found shared with no preview playing: told it\'s over');
  // Off screen (Android's page runs on): at the 5 s save.
  await p.evaluate(()=>{ window.__nat.calls.length = 0; window.__nat.over = true; }); await hide(p, true); await sleep(11500);
  o = await over(); ok(!o.over && o.asks.join() === '0', 'off screen too'); await hide(p, false); await sleep(600);
  // Play on Playing, paused: the sound is its own again, and Edit Playlists' preview stops, as before.
  await p.evaluate(()=> document.getElementById('audioEl').pause()); await sleep(600);
  await p.evaluate(()=> document.getElementById('edPreviewAudio').play()); await sleep(800);
  await p.evaluate(()=> document.getElementById('audioEl').play()); await sleep(800);
  o = await over(); ok(o.playing && !o.prev && !o.over, 'Play on Playing has the sound to itself, and the preview stops (' + JSON.stringify(o) + ')');
  await p.evaluate(()=>{ window.__p37NativeOver = false; window.__nat.trackLen = 3; });

  // The end of the playlist.
  ok(await waitFor(p, ()=> window.__nat.atEnd && !window.__st().cur, 6000), 'at the playlist\'s end the page ends too');
  // With places kept, its first item is queued, not playing (2.14.022).
  const ends = await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(), items = window.__nat.items; r.settings.keepPlaces = true;
    await window.__play(items[items.length - 1].id);
    const until = async f=>{ for(let i = 0; i < 80; i++){ if(f()) return true; await new Promise(x=> setTimeout(x, 100)); } return false; };
    const ended = await until(()=> window.__nat.atEnd) && await until(()=> window.__st().cur === items[0].id);
    await new Promise(x=> setTimeout(x, 1500));
    const s = window.__st(), out = {ended, cur: s.cur, first: items[0].id, paused: s.paused, t: s.t, native: window.__nat.playing};
    r.settings.keepPlaces = false; return out;
  });
  ok(ends.ended && ends.cur === ends.first && ends.paused && !ends.native && ends.t < 0.5, 'with places kept, the first track is queued there and nothing plays (' + JSON.stringify(ends) + ')');
  // A silence started here plays there.
  await p.evaluate(()=> window.__play('s1'));
  await sleep(600); n = await nat(p);
  ok(n.calls.slice(-1)[0] === 'p37_native_play@1+' && n.kind === 'silence' && n.playing, 'a silence started here starts there (' + JSON.stringify(n.calls.slice(-2)) + ')');
  await p.evaluate(()=> window.__pause());
  await sleep(400); n = await nat(p);
  ok(!n.playing && n.calls.slice(-1)[0] === 'pause', 'pausing the silence here pauses it there');
  await p.evaluate(()=> window.__pause());
  await sleep(400); n = await nat(p);
  ok(n.playing && n.calls.slice(-1)[0] === 'resume', 'and Play resumes it');

  // Another playlist queued while the player is paused in this one: it stays queued, with its place kept (2.14.021).
  await p.evaluate(()=>{ window.__nat.trackLen = 9; const r = window.__dbg.getRoot(), tk = r.library[0].id; r.settings.keepPlaces = true; ['T', 'U'].forEach((id, k)=> r.tree.push({id, kind: 'playlist', name: id, order: 5 + k, items: [0, 1].map(i=> ({id: id + i, kind: 'track', refId: tk, order: i}))})); return window.__dbg.saveState(); });
  await p.evaluate(()=> window.__personal.play('T1')); await sleep(900);
  await p.evaluate(()=>{ document.getElementById('audioEl').currentTime = 5; }); await sleep(300);
  await p.evaluate(()=> window.__personal.play('U0')); await sleep(900);
  await p.evaluate(()=> window.__personal.toggle()); await sleep(700);
  await p.evaluate(()=> window.__personal.queueList('T')); await sleep(1600); s = await st(p);
  ok(s.cur === 'T1' && s.paused && Math.abs(s.t - 5) < 1, 'a playlist queued while the player is paused in another stays queued, at its place: ' + s.cur + ' ' + s.t);
  await p.evaluate(()=> window.__personal.toggle()); await sleep(900); n = await nat(p); s = await st(p);
  ok(n.id === 'T1' && n.playing && n.pos > 4.9 && !s.paused && s.t > 5, 'and Play starts it there, the time moving: ' + s.t.toFixed(1));

  // The place in a silence, there too (2.14.025).
  await p.evaluate(()=>{ const r = window.__dbg.getRoot(), tk = r.library[0].id; r.tree.push({id: 'V', kind: 'playlist', name: 'V', order: 8, items: [{id: 'V0', kind: 'track', refId: tk, order: 0}, {id: 'V1', kind: 'silence', seconds: 600, name: 'Sit', order: 1}]}); return window.__dbg.saveState(); });
  await p.evaluate(()=> window.__personal.play('V1')); await sleep(900);
  await p.evaluate(()=>{ const c = document.getElementById('waveform'), r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + 5})); });
  await sleep(900); n = await nat(p); ok(n.id === 'V1' && Math.abs(n.pos - 300) < 5, 'a press on the seekbar moves the app\'s player in a silence: ' + n.pos);
  await p.evaluate(()=> window.__personal.play('U0')); await sleep(900);
  await p.evaluate(()=> window.__personal.queueList('V')); await sleep(1600); n = await nat(p);
  let v = await p.evaluate(()=> window.__personal.silence());
  ok(n.id === 'V1' && !n.playing && Math.abs(n.pos - 300) < 6 && !v.on && Math.abs(v.at - 300) < 6, 'a playlist left in a silence is queued there, in the app\'s player too: ' + JSON.stringify([n.id, n.pos, n.playing, v]));
  await p.evaluate(()=> window.__personal.toggle()); await sleep(1500); n = await nat(p); v = await p.evaluate(()=> window.__personal.silence());
  ok(n.id === 'V1' && n.playing && n.pos > 300 && n.pos < 310 && v.on && Math.abs(v.at - n.pos) < 2, 'and Play goes on from there: ' + JSON.stringify([n.pos, v]));
  // Off screen, the app's player is the one asked.
  await p.evaluate(()=>{ window.__nat.pos = 420; Object.defineProperty(document, 'hidden', {configurable: true, get: ()=> true}); }); await sleep(6500);
  const off = await p.evaluate(()=>{ delete document.hidden; const all = window.__personal.places(); return all[Object.keys(all).find(x=> x.endsWith('|V'))]; });
  ok(off && off.item === 'V1' && off.pos > 418, 'off screen, the place is the app\'s player\'s: ' + JSON.stringify(off));

  // A question left without an answer (iOS put the app to sleep under it): the page follows again all the same (2.14.021).
  await p.evaluate(()=>{ window.__nat.hang = 1; }); await sleep(700);
  const stuck = await p.evaluate(()=> window.__nat.hang === 0);
  await p.evaluate(()=>{ window.__nat.pos = 0; window.__personal.play('U0'); }); await sleep(600);
  await p.evaluate(()=>{ window.__nat.pos = 8.8; });
  ok(stuck && await waitFor(p, ()=> window.__st().cur === 'U1', 6000), 'a question left without an answer: the page follows the player on again');
  await sleep(1300); const said = await p.evaluate(()=> ({time: document.getElementById('timeCur').textContent, log: window.__log().some(l=> /no answer to where it is/.test(l))}));
  ok(said.time !== '0:00' && said.log, 'the time moves, and the log says so: ' + JSON.stringify(said));

  // Recordings still arriving as the playlist is started (2.14.036; report 2026-12-27-212622-83a05e): the player is
  // given them as they come, on screen and off, and a track pressed after it came is played.
  await p.evaluate(async()=>{ window.__nat.trackLen = 60; const r = window.__dbg.getRoot(), t0 = r.library[0]; ['late1', 'late2', 'late3'].forEach(id=> r.library.push(Object.assign(JSON.parse(JSON.stringify(t0)), {id, name: id})));
    r.tree.push({id: 'L', kind: 'playlist', name: 'L', order: 9, items: [{id: 'L0', kind: 'track', refId: t0.id, order: 0}, {id: 'L1', kind: 'track', refId: 'late1', order: 1}, {id: 'L2', kind: 'track', refId: 'late2', order: 2}, {id: 'L3', kind: 'track', refId: 'late3', order: 3}]}); await window.__dbg.saveState(); });
  await p.evaluate(()=> window.__personal.play('L0')); await sleep(1200);
  const files = ()=> p.evaluate(()=> window.__nat.items.map(x=> x.path ? 1 : 0).join(''));
  ok(await files() === '1000', 'started before its recordings came: the player has only the first (' + await files() + ')');
  const arrive = id=> p.evaluate(async id=> window.__arrive(id, await (await fetch('/ten.mp3')).blob()), id);
  await arrive('late1'); await sleep(1500);
  n = await nat(p);
  ok(await files() === '1100' && n.id === 'L0' && n.playing && n.pos > 1.5, 'one that came is given to the player, the track playing carrying on (' + await files() + ', ' + n.id + ' at ' + n.pos.toFixed(1) + ')');
  await hide(p, true); await arrive('late2'); await sleep(6500);
  n = await nat(p);
  ok(await files() === '1110' && n.id === 'L0' && n.playing, 'off screen too, at the next save (' + await files() + ', ' + n.id + ')');
  await hide(p, false); await sleep(700);
  await arrive('late3'); await p.evaluate(()=> window.__personal.play('L3')); await sleep(700);
  const lastPlay = await p.evaluate(()=>{ const c = window.__nat.calls.filter(c=> c.cmd === 'p37_native_play').slice(-1)[0]; return {id: c.items[c.index].id, has: !!c.items[c.index].path}; });
  ok(lastPlay.id === 'L3' && lastPlay.has, 'one pressed as soon as it came is played, not passed by (' + JSON.stringify(lastPlay) + ')');

  // A track that can't be played is waited at, never passed by (2.14.037; kr37: "Never messing with the order of prayers").
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(), t0 = r.library[0]; ['w1', 'w2', 'w3'].forEach(id=> r.library.push(Object.assign(JSON.parse(JSON.stringify(t0)), {id, name: id})));
    r.tree.push({id: 'W', kind: 'playlist', name: 'W', order: 10, items: [{id: 'W0', kind: 'track', refId: t0.id, order: 0}, {id: 'W1', kind: 'track', refId: 'w1', order: 1}, {id: 'W2', kind: 'track', refId: 'w2', order: 2}, {id: 'W3', kind: 'track', refId: t0.id, order: 3}]}); await window.__dbg.saveState(); });
  const body = ()=> p.evaluate(()=> (document.getElementById('audioMissingBody') || {}).textContent || '');
  const close = ()=> p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  const plays = ()=> p.evaluate(()=> window.__nat.calls.filter(c=> c.cmd === 'p37_native_play').length);
  await p.evaluate(()=>{ window.__nat.trackLen = 3; }); await p.evaluate(()=> window.__personal.play('W0'));
  ok(await waitFor(p, ()=> window.__nat.held && window.__st().cur === 'W1', 8000) && await waitFor(p, ()=> !!document.getElementById('audioMissingBody'), 4000), 'at a track with no recording the player waits, the page shows that track and says why (' + (await body()).slice(0, 80) + ')');
  s = await st(p); let c0 = await plays(); await close(); await sleep(2500); n = await nat(p);
  ok(s.paused && n.id === 'W1' && !n.playing && await plays() === c0 && !(await body()), 'it stays there, said once, nothing started by itself');
  await p.evaluate(()=> document.getElementById('btnPlay').click()); await sleep(1500); n = await nat(p);
  ok(n.id === 'W1' && !n.playing && !!(await body()), 'Play tries that track again, not the one before or after (' + n.id + ')'); await close();
  await arrive('w1'); await sleep(1500);
  await p.evaluate(()=> document.getElementById('btnPlay').click());
  ok(await waitFor(p, ()=>{ const N = window.__nat; return N.items[N.index].id === 'W1' && N.playing && !window.__st().paused; }, 4000), 'once it has come, Play plays it');
  // One that won't open: waited at, said, not tried again by itself.
  await arrive('w2'); await p.evaluate(()=>{ window.__nat.bad = ['W2']; });
  ok(await waitFor(p, ()=> window.__nat.held && window.__nat.items[window.__nat.index].id === 'W2' && window.__st().cur === 'W2' && !!document.getElementById('audioMissingBody'), 9000), 'one that won\'t open is waited at too, and said');
  c0 = await plays(); await close(); await sleep(2500);
  ok(await plays() === c0 && (await nat(p)).id === 'W2', 'and isn\'t tried again by itself');
  // The lock screen's Play starts the track waited at, once it can be played: the page shows it playing.
  await p.evaluate(()=>{ window.__nat.trackLen = 60; window.__nat.bad = []; window.__nat.resume(); });
  ok(await waitFor(p, ()=> window.__st().cur === 'W2' && !window.__st().paused && window.__st().t > 0.5, 4000) && await plays() === c0, 'the lock screen\'s Play tries it again: it plays, and the page shows it playing');
  await p.evaluate(()=>{ window.__nat.trackLen = 3; });
  // One on its way: fetched first, and it starts by itself when it comes within the wait.
  await p.evaluate(()=>{ window.__nat.bad = []; const r = window.__dbg.getRoot(); r.library.push(Object.assign(JSON.parse(JSON.stringify(r.library[0])), {id: 'w5', name: 'w5'})); r.tree.find(x=> x.id === 'W').items.push({id: 'W5', kind: 'track', refId: 'w5', order: 5});
    window.__came = null;
    window.__stubComing(async id=> id === 'w5' && window.__came !== 1, (id, ms)=> id === 'w5' && !window.__came ? new Promise(r=>{ window.__came = ()=>{ window.__came = 1; r('here'); }; setTimeout(()=> r('fetching'), ms); }) : Promise.resolve('here')); });
  await p.evaluate(()=> window.__personal.play('W3'));
  ok(await waitFor(p, ()=> typeof window.__came === 'function' && window.__st().cur === 'W5', 8000), 'one on its way: the player waits at it and the page fetches it first');
  await sleep(1500); n = await nat(p);
  ok(n.id === 'W5' && !n.playing && !(await body()), 'nothing plays meanwhile, and no dialog yet');
  await arrive('w5'); await p.evaluate(()=> window.__came());
  ok(await waitFor(p, ()=>{ const N = window.__nat; return N.items[N.index].id === 'W5' && N.playing && !window.__st().paused && window.__st().cur === 'W5'; }, 4000), 'it comes within the wait, and starts by itself');
  await p.evaluate(()=> window.__stubComing());
  // Off screen, the page asleep past the ten seconds (an iPad): back on screen nothing starts by itself.
  await p.evaluate(()=>{ window.__nat.bad = []; }); await p.evaluate(()=>{ const r = window.__dbg.getRoot(); r.library.push(Object.assign(JSON.parse(JSON.stringify(r.library[0])), {id: 'w4', name: 'w4'})); r.tree.find(x=> x.id === 'W').items[3].refId = 'w4'; });
  await p.evaluate(()=> window.__personal.play('W2')); await sleep(800);
  await p.evaluate(()=> Object.defineProperty(document, 'hidden', {get: ()=> true, configurable: true}));
  await p.evaluate(()=>{ const N = window.__nat; N.go(3, 0, true); N.heldAt -= 60000; });
  await arrive('w4'); c0 = await plays(); await hide(p, false); await sleep(2500);
  s = await st(p); n = await nat(p);
  ok(s.cur === 'W3' && s.paused && n.id === 'W3' && !n.playing && await plays() === c0, 'come to a minute ago, off screen: the page is at it, paused, though it has come meanwhile');
  await close(); await p.evaluate(()=> document.getElementById('btnPlay').click());
  ok(await waitFor(p, ()=> window.__nat.playing && window.__nat.items[window.__nat.index].id === 'W3', 4000), 'and Play plays it');

  // A recording's file moved while its playlist plays (its details edited): the player is given its new place (2.14.038).
  await p.evaluate(()=>{ window.__nat.trackLen = 60; }); await p.evaluate(()=> window.__personal.play('W0')); await sleep(900);
  const pathOf = i=> p.evaluate(i=> window.__nat.items[i].path, i);
  const was = await pathOf(1);
  await p.evaluate(async()=>{ window.__dbg.getRoot().library.find(t=> t.id === 'w1').album = 'Another album'; await window.__dbg.saveState(); });
  let now = was; for(let i = 0; i < 40 && now === was; i++){ await sleep(200); now = await pathOf(1); }
  ok(/Another album/.test(now) && now !== was && (await nat(p)).id === 'W0', 'a file moved after an edit: the player is given its new place (' + was + ' → ' + now + ')');
  // The page started again while the player plays on (its library renamed, say, which renames its folder): the player,
  // whose list came from the page before, is given it afresh (report 2026-12-27-232712-8847fa).
  const kept = await p.evaluate(()=>{ const N = window.__nat; return {items: N.items, index: N.index, pos: N.pos}; });
  await p.evaluate(()=> window.__dbg.saveState()); await sleep(800);
  await p.evaluateOnNewDocument(k=>{ const N = window.__nat; k.items.forEach(x=>{ if(x.path) x.path = 'old folder/' + x.path; }); Object.assign(N, {items: k.items, index: k.index, pos: k.pos, has: true, playing: true, active: true, trackLen: 60}); }, kept);
  await p.reload({waitUntil: 'domcontentloaded'});
  ok(await waitFor(p, ()=>{ const N = window.__nat; return N.items.length && N.items.every(x=> x.kind !== 'track' || !x.path || !/^old folder/.test(x.path)) && N.items[1].path && N.playing && window.__st().cur === 'W0'; }, 15000), 'after a start of the page the player playing on is given the list afresh, and plays on (' + await pathOf(1) + ')');
  ok(!(await p.evaluate(()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_play' || c.cmd === 'pause'))), 'without stopping it or starting it again');
  // What the page took up is the player's track, not one loaded afresh: Previous and the waveform reach it (2.17.029).
  await waitFor(p, ()=> !window.__st().paused, 4000);
  await p.evaluate(()=>{ window.__nat.pos = 20; }); await sleep(1200);
  await p.evaluate(()=>{ window.__nat.calls = []; document.getElementById('btnPrev').click(); }); await sleep(600);
  n = await nat(p);
  ok(n.calls.includes('seek=0') && n.id === 'W0' && n.playing, 'a page made again while a track plays: Previous goes to its start in the player too (' + JSON.stringify(n.calls) + ')');
  // The page ended while the player played on, and made again once the player had come to rest further on, paused
  // (2.17.023): it takes up the player's place, not the older one saved here, which Play would have started again.
  await p.evaluate(()=> window.__dbg.saveState()); await sleep(800);
  await p.evaluateOnNewDocument(()=>{ Object.assign(window.__nat, {index: 1, pos: 7, playing: false}); });
  await p.reload({waitUntil: 'domcontentloaded'});
  ok(await waitFor(p, ()=> window.__st().cur === 'W1' && window.__st().paused && !window.__nat.playing, 15000), 'a page made again with the player paused further on shows the player\'s place (' + (await st(p)).cur + ')');
  await sleep(800);
  await p.evaluate(()=> document.getElementById('btnPlay').click());
  ok(await waitFor(p, ()=>{ const N = window.__nat; return N.playing && N.items[N.index].id === 'W1' && N.pos >= 7; }, 4000), 'and Play goes on from there (' + JSON.stringify(await p.evaluate(()=>{ const N = window.__nat; return [N.items[N.index].id, N.pos]; })) + ')');

  // A player that says when it changes (its answers carry `events`, and it sends "p37-native-changed"): looked
  // at at once at its word, and between its words twice a second only while it plays (2.17.025).
  await p.evaluate(()=>{ window.__nat.events = true; }); await sleep(800);
  await p.evaluate(()=>{ window.__nat.playing = false; window.__fakeEmit('p37-native-changed'); });
  ok(await waitFor(p, ()=> window.__st().paused, 400), 'a player that says when it changes: paused on the lock screen, the page shows it at once');
  looks = await p.evaluate(()=> window.__nat.asks); await sleep(3000);
  looks = await p.evaluate(()=> window.__nat.asks) - looks;
  ok(looks <= 1, 'paused, it is looked at every 5 s, not twice a second (' + looks + ' looks in 3 s)');
  await p.evaluate(()=>{ window.__nat.playing = true; window.__fakeEmit('p37-native-changed'); });
  ok(await waitFor(p, ()=> !window.__st().paused, 400), 'Play on the lock screen: the page shows it at once, not at its next look');
  looks = await p.evaluate(()=> window.__nat.asks); await sleep(2000);
  looks = await p.evaluate(()=> window.__nat.asks) - looks;
  ok(looks >= 3, 'playing, it is looked at twice a second, for the time and the seekbar (' + looks + ' looks in 2 s)');

  const web = await p.evaluate(()=> ({n: window.__webPlays, ids: window.__webPlayIds || [], ka: window.__st().ka}));
  ok(web.ids.every(id=> id === 'edPreviewAudio' || id === 'libPreviewAudio'), 'no sound of WebKit\'s own on Playing, only the previews asked for (' + JSON.stringify(web) + ')');
  const log = await p.evaluate(()=> window.__log());
  ok(log.some(l=> /app's player: start track a/.test(l)), 'the app\'s player\'s lines are in the playback log');
  console.log(log.slice(-25).join('\n'));
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

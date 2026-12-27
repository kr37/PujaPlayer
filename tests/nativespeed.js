// Speed in the iPhone, iPad and Android apps (2.14.026, shell 2.14.6): their
// own player has a speed, so Playing's Speed menu is there too. A fake app's
// player (as iosnative.js's; a track lasts 14 s, played at the speed it's
// told) on top of the stand-in shell, the page as an iPad.
// - an app whose player has no speed (an older one) shows no Speed menu and
//   no setting for it;
// - with it: the setting turns the menu on; Play gives the player the
//   playlist's speed in the same call; a change of speed while a track plays
//   goes to the player at once, and the page's own clock runs at it;
// - the player moves on through a silence to the next track without being
//   told the speed again;
// - another playlist plays at its own speed, given with its Play, and the
//   player isn't told a speed before it;
// - a speed the player lost is told again at the page's next look;
// - the setting turned off puts the player back to 1×.
//   node nativespeed.js     (www/ten.mp3)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
const waitFor = async(p, fn, ms)=>{ for(let t=0; t<ms; t+=100){ if(await p.evaluate(fn).catch(()=>false)) return true; await sleep(100); } return false; };

// The fake app's player, answering p37_native_* as the Swift and Kotlin ones do.
function fakeNative(speed, waits){
  window.__p37NativeAudio = true; if(speed) window.__p37NativeSpeed = true; if(waits) window.__p37NativeWaits = true;
  const N = window.__nat = {calls: [], items: [], index: 0, pos: 0, playing: false, has: false, atEnd: false, active: false, log: [], seq: 0, trackLen: 14, rate: 1};
  const cur = ()=> N.items[N.index];
  const note = s=>{ N.seq++; N.log.push([N.seq, s]); };
  const go = (i, at, play)=>{
    if(i >= N.items.length){ N.atEnd = true; N.playing = false; N.index = N.items.length - 1; note('end of the playlist'); return; }
    N.atEnd = false; N.index = Math.max(0, i); N.pos = at || 0;
    const it = cur(); N.playing = it.kind === 'stop' ? false : !!play;
    note((play ? 'start ' : 'queued ') + it.kind + ' ' + it.id);
  };
  let last = performance.now();
  setInterval(()=>{
    const t = performance.now(), dt = (t - last) / 1000; last = t;
    if(!N.has || !N.playing || N.atEnd) return;
    const it = cur(); N.pos += dt * (it.kind === 'track' ? N.rate : 1); // a silence keeps its length
    if(N.pos >= (it.kind === 'track' ? N.trackLen : it.seconds)) go(N.index + 1, 0, true);
  }, 50);
  const st = ()=>{ const it = cur(); const o = {has: N.has, id: it ? it.id : null, kind: it ? it.kind : null, index: N.index, position: N.pos, duration: it ? (it.kind === 'track' ? N.trackLen : it.seconds || 0) : 0, playing: N.playing, atEnd: N.atEnd, failed: null, active: N.active, logTo: N.seq, log: []}; if(speed) o.rate = N.rate; return o; };
  const orig = window.__TAURI_INTERNALS__.invoke;
  const inv = async (cmd, args, opts)=>{
    if(cmd === 'p37_shell_info'){ const r = await orig(cmd, args, opts); r.native_audio = true; return r; }
    if(cmd === 'p37_native_play'){ N.calls.push({cmd, id: args.items[args.index].id, rate: args.rate, hasRate: 'rate' in args, waits: args.waits}); N.items = args.items; N.has = true; N.active = true; if(speed && args.rate) N.rate = args.rate; go(args.index, args.position, args.playing); return null; }
    if(cmd === 'p37_native_update'){ N.items = args.items; if(args.index >= 0) N.index = args.index; return null; }
    if(cmd === 'p37_native_cmd'){
      const c = args.cmd;
      if(c !== 'state' && c !== 'relayout') N.calls.push({cmd: c, value: args.value});
      if(c === 'state' && N.hang){ N.hang--; return new Promise(()=>{}); }
      if(c === 'state'){ const s = st(); s.log = N.log.filter(x=> x[0] > (args.value || 0)).map(x=> x[1]); return s; }
      if(c === 'rate'){ if(!speed) throw new Error('no such command: rate'); N.rate = args.value; note('speed ' + args.value); }
      if(c === 'pause') N.playing = false;
      if(c === 'resume'){ N.active = true; if(!N.atEnd){ if(cur().kind === 'stop') go(N.index + 1, 0, true); else N.playing = true; } }
      if(c === 'release'){ N.playing = false; N.active = false; }
      if(c === 'seek') N.pos = args.value;
      return st();
    }
    return orig(cmd, args, opts);
  };
  window.__TAURI_INTERNALS__.invoke = inv;
  if(window.__TAURI__ && window.__TAURI__.core) window.__TAURI__.core.invoke = inv;
}
const calls = p=> p.evaluate(()=> window.__nat.calls.map(c=> c.cmd === 'p37_native_play' ? 'play ' + c.id + (c.hasRate ? ' at ' + c.rate : '') : c.cmd + (c.value !== undefined && c.cmd !== 'pause' && c.cmd !== 'resume' ? ' ' + c.value : '')));
const speedMenu = (p, v)=> p.evaluate(v=>{ const s = document.getElementById('playingSpeed'); s.value = v; s.dispatchEvent(new Event('change')); }, v);

async function start(b, speed, waits){
  const p = await (await b.createBrowserContext()).newPage();
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.accept());
  await p.emulate({viewport: {width: 1024, height: 768, isMobile: true, hasTouch: true, deviceScaleFactor: 1}, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile'});
  await p.evaluateOnNewDocument((shell, fake, speed, waits)=>{
    window.__noAutoConverter = true; window.__fakeShellNoPlace = true;
    (0, eval)(shell);
    (0, eval)('(' + fake + ')(' + speed + ', ' + waits + ')');
  }, SHELL, fakeNative.toString(), !!speed, !!waits);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await sleep(1000);
  await p.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.library = []; r.tree = [{id:'teaching', kind:'playlist', name:'Teaching', items:[]}, {id:'prayers', kind:'playlist', name:'Prayers', items:[]}]; delete r.settings.starterPlaylistId; r.settings.levelMode = 'off'; await window.__dbg.saveState(); });
  await p.evaluate(async()=>{ const blob = await (await fetch('/ten.mp3')).blob(); window.__impDone = false; window.__conv.importFiles([new File([blob], 'ten.mp3')], window.__dbg.getRoot().tree[0], null, true).then(()=> window.__impDone = true); });
  await waitFor(p, ()=> window.__impDone === true, 90000);
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(), tk = r.library[0].id;
    r.tree[0].items = [{id:'a', kind:'track', refId: tk, order:0}, {id:'s1', kind:'silence', seconds: 2, name: 'Pause', order:1}, {id:'b', kind:'track', refId: tk, order:2}];
    r.tree[1].items = [{id:'x', kind:'track', refId: tk, order:0}];
    await window.__dbg.saveState(); window.__dbg.setMode('playing');
  });
  await sleep(800);
  return p;
}
// All settings' "Use of this device" (2.14.033; it was "Playback speed"): what it says, and Personal (true) or Center (false) chosen there.
const setting = async (p, on)=>{
  await p.evaluate(()=> window.__dbg4.settings()); await sleep(400); await clickText(p, '#settingsNav .settings-nav-item', '^All settings$'); await sleep(400);
  const r = await p.evaluate(on=>{ const tr = [...document.querySelectorAll('.all-settings tbody tr')].find(r=> r.querySelector('.all-name')?.textContent === 'Use of this device'); if(!tr) return 'none'; const sel = tr.querySelector('select'); const was = sel.options[sel.selectedIndex].textContent; if(on !== undefined){ sel.value = [...sel.options].find(x=> x.textContent === (on ? 'Personal' : 'Center')).value; sel.dispatchEvent(new Event('change')); } return was; }, on);
  await sleep(300); await p.evaluate(()=> window.__dbg.setMode('playing')); await sleep(300);
  return r;
};
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});

  // An app whose player has no speed.
  let p = await start(b, false);
  ok(await setting(p, true) === 'Center', 'an app whose player has no speed: Use of this device is there, on Center, and Personal is chosen');
  ok(!(await p.$('#playingSpeed')), 'and no Speed menu, even as a Personal device');
  await p.evaluate(()=> window.__play('a'));
  await waitFor(p, ()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_play'), 8000); await sleep(1200);
  let c = await calls(p);
  ok(c[0] === 'play a' && !c.some(x=> /^rate/.test(x)), 'Play carries no speed, and none is sent: ' + JSON.stringify(c));
  await p.close();

  // An app whose player has one.
  p = await start(b, true);
  ok(await setting(p) === 'Center', 'an app whose player has a speed: Use of this device, on Center');
  ok(!(await p.$('#playingSpeed')), 'no Speed menu until it is turned on');
  await setting(p, true);
  ok(await p.evaluate(()=>{ const s = document.getElementById('playingSpeed'); return !!s && s.value === '1'; }), 'turned on: the Speed menu, at 1×');
  await p.evaluate(()=> window.__play('a'));
  await waitFor(p, ()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_play'), 8000); await sleep(700);
  c = await calls(p);
  ok(c[0] === 'play a at 1' && c.length === 1, 'Play gives the player the playlist\'s speed, 1×, and nothing more: ' + JSON.stringify(c));

  // A change while the track plays.
  await speedMenu(p, '1.5'); await sleep(250);
  c = await calls(p);
  ok(c[1] === 'rate 1.5' && await p.evaluate(()=> window.__nat.rate) === 1.5, 'the menu at 1.5×: the player is told at once: ' + JSON.stringify(c));
  await p.evaluate(()=>{ window.__nat.hang = 1; }); await sleep(600); // (the page's own clock counts: its next look gets no answer for 3 s)
  const t0 = await p.evaluate(()=> ({t: document.getElementById('audioEl').currentTime, at: performance.now()}));
  await sleep(1500);
  const t1 = await p.evaluate(()=> ({t: document.getElementById('audioEl').currentTime, at: performance.now(), rate: document.getElementById('audioEl').playbackRate}));
  const ran = (t1.t - t0.t) / ((t1.at - t0.at) / 1000);
  ok(t1.rate === 1.5 && ran > 1.25 && ran < 1.8, 'the page\'s time runs at 1.5× (' + ran.toFixed(2) + ')');
  await sleep(2000);
  ok((await calls(p)).filter(x=> /^rate/.test(x)).length === 1, 'told once: ' + JSON.stringify(await calls(p)));

  // On through the silence to the next track, by the player.
  ok(await waitFor(p, ()=> window.__st().cur === 's1', 12000), 'the player moves on to the silence, the page follows');
  const s0 = Date.now();
  ok(await waitFor(p, ()=> window.__st().cur === 'b' && !window.__st().paused, 6000), 'and to the next track');
  const sil = (Date.now() - s0) / 1000;
  ok(sil > 1.4 && sil < 3.2, 'the silence kept its length, 2 s (' + sil.toFixed(1) + ')');
  await sleep(700); c = await calls(p);
  ok(c.filter(x=> /^rate/.test(x)).length === 1 && c.filter(x=> /^play/.test(x)).length === 1 && await p.evaluate(()=> window.__nat.rate) === 1.5, 'nothing more was sent; the player is still at 1.5×: ' + JSON.stringify(c));

  // Another playlist: its own speed, with its Play.
  await p.evaluate(()=> window.__play('x'));
  await waitFor(p, ()=> window.__nat.calls.filter(c=> c.cmd === 'p37_native_play').length === 2, 8000); await sleep(700);
  c = await calls(p);
  ok(c[c.length - 1] === 'play x at 1' && c.filter(x=> /^rate/.test(x)).length === 1 && await p.evaluate(()=> window.__nat.rate) === 1, 'another playlist: its speed, 1×, comes with its Play and not before: ' + JSON.stringify(c));
  ok(await p.evaluate(()=> document.getElementById('playingSpeed').value) === '1', 'the menu says 1×');
  await p.evaluate(()=> window.__play('a'));
  await waitFor(p, ()=> window.__nat.calls.filter(c=> c.cmd === 'p37_native_play').length === 3, 8000); await sleep(700);
  c = await calls(p);
  ok(c[c.length - 1] === 'play a at 1.5' && await p.evaluate(()=> document.getElementById('playingSpeed').value) === '1.5', 'back to the first: 1.5× again, with its Play: ' + JSON.stringify(c.slice(-2)));

  // A speed the player lost.
  await p.evaluate(()=>{ window.__nat.rate = 1; });
  ok(await waitFor(p, ()=> window.__nat.rate === 1.5, 3000), 'a speed the player lost is told again at the next look');

  // The setting turned off.
  await setting(p, false);
  ok(await waitFor(p, ()=> window.__nat.rate === 1, 3000) && !(await p.$('#playingSpeed')), 'the setting off: the player back at 1×, the menu gone');

  const log = await p.evaluate(()=> window.__log());
  ok(log.some(l=> /speed 1\.5×/.test(l)) && log.some(l=> /app's player: speed 1\.5/.test(l)), 'the playback log has the speed, and the player\'s line');
  ok(!(await calls(p)).some(x=> /waits/.test(x)), 'a player that doesn\'t say it can wait for a press is never told to');
  await p.close();

  // A player that can wait for a press after an interruption (shell 2.14.9): told with Play, and at a change of the setting.
  p = await start(b, true, true);
  await p.evaluate(()=> window.__play('a'));
  await waitFor(p, ()=> window.__nat.calls.some(c=> c.cmd === 'p37_native_play'), 8000); await sleep(700);
  ok(await p.evaluate(()=> window.__nat.calls.find(c=> c.cmd === 'p37_native_play').waits) === false, 'a Center\'s device: Play tells the player not to wait for a press after an interruption');
  await setting(p, true); await sleep(500);
  c = await calls(p);
  ok(c.includes('waits 1'), 'Personal chosen: the player is told to wait, at once: ' + JSON.stringify(c));
  await p.evaluate(()=> window.__play('b'));
  await waitFor(p, ()=> window.__nat.calls.filter(c=> c.cmd === 'p37_native_play').length === 2, 8000); await sleep(500);
  ok(await p.evaluate(()=> window.__nat.calls.filter(c=> c.cmd === 'p37_native_play')[1].waits) === true, 'and the next Play says so too');
  await setting(p, false); await sleep(500);
  ok((await calls(p)).includes('waits 0'), 'Center chosen again: told not to wait');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
})();

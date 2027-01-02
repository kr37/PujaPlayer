// No other player stops Playing's (kr37, 2 Jan 2027: "it'd be best if no
// players had the ability to stop the main one"). A playlist plays on Playing;
// each of the other players is started, and stopped, over it: the Library's,
// Edit Playlists', the duplicates page's, the Splitter's (the cursor's Play, a
// piece), a recording not in the library (Library cleanup) and "Play it now"
// (a file opened with PujaPlayer). Not here: the import review's.
// Playing's player must never pause, seek or start again, and its time must
// run on; the other one must really play. On a Center's device and on a
// Personal one. And the other way round, as before: Play on Playing stops
// Edit Playlists' preview.
//   node mainplays.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const p = await b.newPage(); await p.setViewport({width: 1200, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  p.on('dialog', d=> d.accept());
  // Every sound the page starts, whichever player it is.
  await p.evaluateOnNewDocument(()=>{
    window.__noAutoConverter = true; window.__els = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(){ if(!window.__els.includes(this)) window.__els.push(this); return play.apply(this, arguments); };
  });
  await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$','^OK$','^Close$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300);
  await p.evaluate(async()=>{
    const r = window.__dbg.getRoot(); const blob = await (await fetch('ten.mp3')).blob();
    for(const [id, name] of [['tk', 'Ten'], ['tk2', 'Ten again'], ['tk3', 'Ten again']]){ r.library.push({id, name, artist: 'A', album: id === 'tk' ? 'B' : 'C', duration: 600, peaks: new Array(720).fill(0.5)}); await window.__dbg3.put('audio', {id, blob}); }
    r.tree.push({id: 'pl', kind: 'playlist', name: 'Morning', items: [{id: 'a', kind: 'track', refId: 'tk', order: 0}, {id: 'b', kind: 'track', refId: 'tk2', order: 1}]});
    await window.__dbg.saveState();
    const a = document.getElementById('audioEl'); window.__ev = [];
    for(const e of ['pause', 'seeking', 'emptied', 'loadstart', 'ended', 'waiting']) a.addEventListener(e, ()=> window.__ev.push(e + '@' + a.currentTime.toFixed(1)));
  });
  const mode = m=> p.evaluate(m=> window.__dbg.setMode(m), m);
  const main = ()=> p.evaluate(()=>{ const a = document.getElementById('audioEl'); return {paused: a.paused, t: a.currentTime, ev: window.__ev.slice()}; });
  const others = ()=> p.evaluate(()=> window.__els.filter(e=> e.id !== 'audioEl' && !e.paused && e.currentTime > 0.2).length);

  // `start` begins the other player, `stop` ends it.
  async function over(what, start, stop){
    await p.evaluate(()=>{ window.__ev.length = 0; });
    const t0 = await main(), at = Date.now();
    await start();
    let n = 0; for(let i = 0; i < 40 && !n; i++){ await sleep(200); n = await others(); }
    await sleep(600);
    const m = await main();
    ok(n === 1, what + ': it plays');
    ok(!m.paused && !m.ev.length && m.t > t0.t && Math.abs((m.t - t0.t) - (Date.now() - at) / 1000) < 1, what + ': Playing plays on over it, untouched (' + t0.t.toFixed(1) + ' to ' + m.t.toFixed(1) + (m.ev.length ? ', ' + m.ev.join(' ') : '') + (m.paused ? ', PAUSED' : '') + ')');
    await stop(); await sleep(600);
    const e = await main();
    ok(!e.paused && !e.ev.length && await others() === 0, what + ': stopped, and Playing plays on' + (e.ev.length ? ' (' + e.ev.join(' ') + ')' : ''));
    if(e.paused){ await p.evaluate(()=> window.__play('a')); await sleep(800); await p.evaluate(()=>{ document.getElementById('audioEl').currentTime = 30; }); await sleep(500); }
  }

  for(const use of ['center', 'personal']){
    console.log('-- ' + use);
    await p.evaluate(u=> window.__playersTry.use(u), use);
    await mode('playing'); await sleep(300);
    await p.evaluate(()=> window.__play('a')); await sleep(800);
    await p.evaluate(()=>{ document.getElementById('audioEl').currentTime = 30; }); await sleep(700);
    ok(!(await main()).paused && (await main()).t > 30, 'a playlist plays, at ' + (await main()).t.toFixed(1));

    await mode('library'); await sleep(500);
    await over('the Library\'s player', ()=> p.evaluate(()=> window.__playersTry.library('tk2')), ()=> p.evaluate(()=> document.getElementById('libPreviewAudio').pause()));
    await over('a recording not in the library', ()=> p.evaluate(async()=>{ await window.__dbg3.put('audio', {id: 'lost', blob: await (await fetch('ten.mp3')).blob()}); await window.__playersTry.orphan('lost'); window.__playersTry.orphanPress(); }),
      ()=> p.evaluate(()=>{ window.__playersTry.orphanPress(); setTimeout(window.__playersTry.orphanGone, 200); }));
    await over('the duplicates page\'s', ()=> p.evaluate(async()=>{ window.__dup.open(); await window.__playersTry.duplicate('tk3'); }), ()=> p.evaluate(()=> window.__dup.close()));
    await over('a file opened with PujaPlayer, "Play it now"', async()=>{ await p.evaluate(async()=>{ const bl = await (await fetch('ten.mp3')).blob(); window.__playersTry.file(new File([bl], 'Opened.mp3', {type: 'audio/mpeg'})); }); },
      ()=> clickText(p, '.modal button', '^Close$'));

    await mode('editing'); await sleep(500);
    await over('Edit Playlists\' player', ()=> p.evaluate(()=> window.__edPrev('tk2')), ()=> p.evaluate(()=> document.getElementById('edPreviewAudio').pause()));
    await p.evaluate(()=> window.__splitter.open(window.__dbg.getRoot().library.find(t=> t.id === 'tk2'))); await sleep(800);
    await over('the Splitter\'s', ()=> p.evaluate(()=> document.getElementById('spPlay').click()), ()=> p.evaluate(()=> document.getElementById('spPlay').click()));
    await p.evaluate(()=> window.__splitter.mark(100));
    await over('the Splitter\'s, a piece', ()=> p.evaluate(()=> window.__splitter.playPiece(1)), ()=> p.evaluate(()=> window.__splitter.close(true)));

    // The other way round, as it has always been.
    await mode('editing'); await sleep(300);
    await p.evaluate(()=> document.getElementById('audioEl').pause()); await p.evaluate(()=> window.__edPrev('tk3')); await sleep(1200);
    ok(await others() === 1, 'Playing paused, Edit Playlists\' player plays');
    await p.evaluate(()=> document.getElementById('audioEl').play()); await sleep(600);
    ok(await others() === 0 && !(await main()).paused, 'Play on Playing stops it');
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('FAIL', e); process.exit(1); });

// Play undone after the page stood still (2.17.036; report
// 2027-01-02-033902-24672a, kr37's Surface, 1 Jan 2027). Pause was pressed
// while the page was held up, and the player's word of it came 27 s late:
// PujaPlayer took it for another app's pause, and paused again after each
// Play. A pause is now told by when it happened, not by when it's heard of.
// The page is held up here by a loop that lets nothing else run.
//   node latepause.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  try{
    for(const use of ['personal', 'center']){
      const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1100, height: 760});
      p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
      await p.evaluateOnNewDocument(()=>{ window.__nativePause = HTMLMediaElement.prototype.pause; });
      await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
      for(const x of ['^English$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
      await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
      await p.evaluate(async(use)=>{
        const r = window.__dbg.getRoot(), blob = await (await fetch('ten.mp3')).blob();
        r.settings.deviceUse = use;
        r.library.push({id: 'tk', name: 'Ten', duration: 600, peaks: Array.from({length: 720}, (_, i)=> i % 5 / 5), filename: 'ten.mp3', fileSize: blob.size});
        await window.__dbg3.put('audio', {id: 'tk', blob: new File([blob], 'ten.mp3', {type: 'audio/mpeg'})});
        r.tree = [{id: 'pl', kind: 'playlist', name: 'P', order: 0, items: [{id: 'it', kind: 'track', refId: 'tk', order: 0}]}];
        await window.__dbg.saveState();
      }, use);
      await p.evaluate(()=> window.__play('it')); await sleep(1800);
      // Each step and what follows from it at once, then the page held up 1.2 s: no timer, answer or event gets in; what the log says and whether it plays, once it has caught up.
      const run = (steps)=> p.evaluate(async(steps)=>{
        const n = window.__log().length, a = document.getElementById('audioEl');
        for(const s of steps){ if(s === 'press') document.getElementById('btnPlay').click(); else window.__nativePause.call(a); for(let i = 0; i < 40; i++) await null; const t = performance.now(); while(performance.now() - t < 1200); }
        await new Promise(r=> setTimeout(r, 1200));
        return {playing: !a.paused, log: window.__log().slice(n).join(' | ')};
      }, steps);
      ok(await p.evaluate(()=> !document.getElementById('audioEl').paused), use + ': a track plays');
      let r = await run(['press', 'press']);
      ok(r.playing && !/outside PujaPlayer|without PujaPlayer/.test(r.log), use + ': Pause then Play while the page is held up: it plays on, and nobody else is blamed (' + r.log + ')');
      r = await run(['press', 'press', 'press']);
      ok(!r.playing && !/outside PujaPlayer|without PujaPlayer/.test(r.log), use + ': Pause, Play, Pause: paused, and not as a start nobody asked for (' + r.log + ')');
      r = await run(['press']); ok(r.playing, use + ': Play, heard of late: plays');
      r = await run(['other', 'press']);
      ok(r.playing && !/without PujaPlayer/.test(r.log), use + ': another app\'s pause, then Play pressed: plays (' + r.log + ')');
      r = await run(['other']);
      ok(!r.playing && /paused from outside PujaPlayer/.test(r.log), use + ': another app\'s pause heard of late is still told as one (' + r.log + ')');
      r = await run(['press']); ok(r.playing, use + ': and Play plays again');
      await p.close();
    }
  } catch(e){ console.log('FAIL', e.message); fails++; }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

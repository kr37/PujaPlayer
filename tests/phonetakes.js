// The phone taking the sound (2.11.036; report 2026-12-20-053053-6f1bb1: an
// iPhone recording a WhatsApp voice message while 37 Player was paused off
// screen). iOS sent a lock-screen "pause", which the pause hold took as
// "pause while paused: resuming"; the track and the silent loop kept taking
// the sound back. Now:
// - under the pause hold, the lock screen is told "paused" again as the loop
//   really starts (WebKit sets "playing" then), so it shows ▶;
// - a lock-screen pause while paused is ignored; play still resumes;
// - under the pause hold that pause also ends the hold, the loop with it
//   (2.13.034.1; report 2026-12-27-091221-44107f: the loop's own pause came
//   too late, and the loop cut off a WhatsApp voice message);
// - the phone pausing the loop ends the pause hold, and the loop stays off;
// - the phone pausing a playing track sets no pause hold (nothing restarts).
// - after the phone has paused the track, only a person starts it again
//   (2.14.030; the same report of 27 Dec, a track playing as the voice
//   message was started): a start by the phone, at once or later, is paused
//   again and the "play" that comes with it ignored; a pressed play plays.
// The "phone" is the media element's own pause, past the page's wrapper.
//   node phonetakes.js
const puppeteer = require('puppeteer-core'); const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
let fails=0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const open = async(ua)=>{
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', e=>console.log('PAGE ERROR:', e.message));
    await p.evaluateOnNewDocument(()=>{ window.__np = 0; const np = HTMLMediaElement.prototype.pause; window.__npLoop = 0; HTMLMediaElement.prototype.pause = function(){ if(this.id === 'audioEl') window.__np++; else if(this.loop) window.__npLoop++; return np.apply(this, arguments); }; window.__ah = {}; const o = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession); navigator.mediaSession.setActionHandler = (k,f)=>{ window.__ah[k]=f; o(k,f); }; });
    await p.emulate({viewport:{width:1024,height:768,isMobile:true,hasTouch:true,deviceScaleFactor:1}, userAgent: ua});
    await p.goto('http://localhost:8861/37-player.html',{waitUntil:'networkidle0'}); await sleep(800);
    for(const x of ['^English$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
    await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
    await p.evaluate(async()=>{ const r=window.__dbg.getRoot(); const blob = await (await fetch('ten.mp3')).blob(); r.library.push({id:'tk', name:'Ten', duration:600, peaks:Array.from({length:720},(_, i)=>i%5/5)}); await window.__dbg3.put('audio',{id:'tk', blob}); r.tree.push({id:'pl', kind:'playlist', name:'P', items:[{id:'it', kind:'track', refId:'tk', order:0}]}); await window.__dbg.saveState(); });
    await p.evaluate(()=> window.__play('it')); await sleep(1500);
    await p.evaluate(()=>{ Object.defineProperty(document,'hidden',{get:()=>true, configurable:true}); Object.defineProperty(document,'visibilityState',{get:()=>'hidden', configurable:true}); document.dispatchEvent(new Event('visibilitychange')); });
    return p;
  };
  const p = await open('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Mobile');
  await sleep(500);
  const tail = async(from)=> (await p.evaluate(()=> window.__log())).slice(from).join(' | ');
  const logLen = async()=> (await p.evaluate(()=> window.__log())).length;

  // 1. Paused from the lock screen, off screen: the pause hold, the loop on.
  await p.evaluate(()=> window.__ah.pause()); await sleep(800);
  let s = await p.evaluate(()=> window.__st());
  ok(s.paused && s.pauseHold && s.ka && s.ms === 'paused', 'paused off screen: the pause hold, the loop on, "paused" (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka, ms: s.ms}) + ')');

  // 2. WebKit sets "playing" as the loop really starts: told "paused" again.
  ok(await p.evaluate(()=> window.__loopReallyStarts()) === 'paused', 'the loop really starting: the lock screen is told "paused" again');

  // 3. A lock-screen pause while paused under the hold (what an iPhone sends as another app takes the sound):
  // the track isn't resumed, and the hold ends there, the loop with it (2.13.034.1; report 2026-12-27-091221-44107f).
  let n = await logLen();
  await p.evaluate(()=> window.__ah.pause()); await sleep(800);
  s = await p.evaluate(()=> window.__st());
  let t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka && !s.hold, 'a pause while paused under the hold: still paused, the hold ended, the loop off (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka, loopHold: s.hold}) + ')');
  ok(/pause \(already paused: ignored\)/.test(t) && /pause hold ended \(the phone took the sound\)/.test(t) && /silent loop off/.test(t) && !/resuming|silent loop on/.test(t), 'and the log says so (' + t + ')');
  await sleep(1500);
  s = await p.evaluate(()=> window.__st());
  ok(s.paused && !s.pauseHold && !s.ka, 'nothing sets the hold or starts the loop again');
  // 3b. A second such pause, with no hold: ignored as before.
  n = await logLen();
  await p.evaluate(()=> window.__ah.pause()); await sleep(500);
  t = await tail(n);
  ok((await p.evaluate(()=> window.__st())).paused && /pause \(already paused: ignored\)/.test(t) && !/pause hold ended/.test(t), 'a pause with no hold: ignored (' + t + ')');
  // The lock screen's play resumes, and its pause sets the hold again, for the next step.
  await p.evaluate(()=> window.__ah.play()); await sleep(1200);
  ok(!(await p.evaluate(()=> window.__st())).paused, 'lock-screen play resumes after that');
  await p.evaluate(()=> window.__ah.pause()); await sleep(800);
  s = await p.evaluate(()=> window.__st());
  ok(s.paused && s.pauseHold && s.ka, 'and its pause sets the pause hold again');

  // 4. The phone pauses the loop: the hold ends, and the loop isn't started again.
  n = await logLen();
  await p.evaluate(()=> window.__phoneTakes('loop')); await sleep(1500);
  s = await p.evaluate(()=> window.__st());
  t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka && !s.hold, 'the phone takes the loop\'s sound: the hold ends, the loop stays off (' + JSON.stringify({hold: s.pauseHold, ka: s.ka, loopHold: s.hold}) + ')');
  ok(/pause hold ended \(the phone took the sound\)/.test(t) && !/silent loop on/.test(t), 'and the log says so (' + t + ')');

  // 5. The lock screen's play still resumes.
  await p.evaluate(()=> window.__ah.play()); await sleep(1200);
  s = await p.evaluate(()=> window.__st());
  ok(!s.paused && s.ka, 'lock-screen play resumes, the loop on again for playing off screen');

  // 6. The phone pauses the playing track (over 5 s after its start): no pause hold, the loop goes off.
  await sleep(5200);
  n = await logLen();
  await p.evaluate(()=>{ window.__np = 0; }); await p.evaluate(()=> window.__phoneTakes('track')); await sleep(300);
  ok(await p.evaluate(()=> window.__np) === 1, 'a Center\'s device: the phone\'s pause is left as it is, for the phone to start again (pauses of the player: ' + await p.evaluate(()=> window.__np) + ')');
  // 6·. A Center's device, as every device begins (2.14.033): the phone starting it again plays on, as before 2.14.030.
  ok(await p.evaluate(()=> window.__dbg.getRoot().settings.deviceUse === undefined && window.__st().paused), 'a new device has no use chosen (Center); the track is paused by the phone');
  n = await logLen();
  await p.evaluate(()=> HTMLMediaElement.prototype.play.call(document.getElementById('audioEl')).catch(()=>{})); await sleep(900);
  t = await tail(n);
  ok(!(await p.evaluate(()=> window.__st())).paused && !/started again by the phone/.test(t), 'on a Center\'s device the phone\'s own start plays on (' + t + ')');
  // Personal chosen: from here the rule of 2.14.030. The phone pauses it again first.
  await p.evaluate(async()=>{ window.__dbg.getRoot().settings.deviceUse = 'personal'; await window.__dbg.saveState(); });
  await sleep(5200);
  // (the phone pauses the track; the loop, on when Personal was chosen off screen, is off by now: 2.15.002)
  ok(!(await p.evaluate(()=> window.__st())).ka && !(await p.evaluate(()=> window.__st())).paused, 'Personal, in Safari: a track plays off screen with the loop off');
  const took = await p.evaluate(()=>{ window.__np = 0; window.__phoneTakes('loop'); window.__npLoop = 0; window.__phoneTakes('track'); return new Promise(r=> queueMicrotask(()=> r({np: window.__np, loop: window.__npLoop}))); });
  await sleep(300);
  ok(await p.evaluate(()=> window.__np) === 1 && await p.evaluate(()=> window.__st().paused), 'Personal, in Safari: the page adds no pause of its own, which cut into a recording (2.15.002; pauses of the player: ' + await p.evaluate(()=> window.__np) + ')');
  // The loop started by the phone with nobody wanting it: stopped at once, and said.
  const nLoop = await logLen();
  await p.evaluate(()=> HTMLMediaElement.prototype.play.call(window.__loopEl()).catch(()=>{})); await sleep(400);
  t = await tail(nLoop);
  ok(await p.evaluate(()=> window.__loopEl().paused) && /silent loop started without PujaPlayer asking \(o[nf]f? screen\): stopped again/.test(t), 'the loop started by the phone is stopped again, and the log says so (' + t + ')');
  // 6a. The phone starts it again (2.14.030; report 2026-12-27-091221-44107f: WebKit starts the track again and the
  // lock screen's "play" comes, within the second, while the other app is still using the sound): only a person
  // starts it after the phone has paused it. Paused again, that "play" ignored, and no pause hold comes of that pause.
  const sysPlay = ()=> p.evaluate(()=> HTMLMediaElement.prototype.play.call(document.getElementById('audioEl')).catch(()=>{}));
  await sysPlay(); await sleep(500);
  s = await p.evaluate(()=> window.__st());
  t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka, 'started again by the phone at once: paused again, no pause hold, the loop off (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka}) + ')');
  ok(/started again by the phone 0\.\d s after it paused it: paused again/.test(t), 'and the log says so (' + t + ')');
  await p.evaluate(()=> window.__ah.play()); await sleep(500);
  s = await p.evaluate(()=> window.__st());
  t = await tail(n);
  ok(s.paused && !s.ka && /lock screen \/ phone: play, ignored: the phone's own, as it started the player again/.test(t), 'the phone\'s "play" right then is ignored (' + JSON.stringify({paused: s.paused, ka: s.ka}) + ')');
  await sleep(700);
  s = await p.evaluate(()=> window.__st());
  t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka, 'the phone pauses the track: no pause hold, the loop off (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka}) + ')');
  ok(/paused by the phone/.test(t) && /lock screen not kept ready: the phone took the sound/.test(t) && !/kept ready \(|paused off screen: lock screen kept ready/.test(t), 'and the log says so (' + t + ')');
  await sleep(1500);
  ok((await p.evaluate(()=> window.__st())).paused, 'nothing starts it again');

  // 7. A pause 37 Player made still keeps the lock screen ready.
  await p.evaluate(()=> window.__ah.play()); await sleep(1200);
  await p.evaluate(()=> window.__ah.pause()); await sleep(800);
  s = await p.evaluate(()=> window.__st());
  ok(s.paused && s.pauseHold && s.ka, 'after play, a lock-screen pause: the pause hold again');

  // 8. The phone pauses the track and starts it again later (a recording or a call that ended): paused again all the same.
  await p.evaluate(()=> window.__ah.play()); await sleep(1200);
  ok(!(await p.evaluate(()=> window.__st())).paused, 'a person\'s play from the lock screen plays');
  n = await logLen();
  await p.evaluate(()=> window.__phoneTakes('track')); await sleep(3000);
  ok((await p.evaluate(()=> window.__st())).paused, 'paused by the phone, and left so meanwhile');
  await sysPlay(); await sleep(800);
  s = await p.evaluate(()=> window.__st());
  t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka && /started again by the phone 3\.\d s after it paused it: paused again/.test(t), 'started again by the phone three seconds later: paused again, no hold, no loop (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka}) + ')');
  // 9. Again, with nothing asked between (the next recording ends): still paused.
  await sysPlay(); await sleep(800);
  ok((await p.evaluate(()=> window.__st())).paused, 'and a second start by the phone is paused too');
  // 10. A person's play, once that start's own "play" is past: it plays, and the phone's pause and start count afresh.
  await sleep(1000);
  await p.evaluate(()=> window.__ah.play()); await sleep(1000);
  ok(!(await p.evaluate(()=> window.__st())).paused, 'the lock screen\'s play, pressed, plays');

  // 11. On screen (another app beside PujaPlayer on an iPad; 2.14.031, report 2026-12-27-160519-ce01fb): the phone
  // pauses the track, the log says so, and leaving the screen then sets no pause hold and starts no loop.
  const vis = h => p.evaluate(h=>{ Object.defineProperty(document,'hidden',{get:()=>h, configurable:true}); Object.defineProperty(document,'visibilityState',{get:()=>h?'hidden':'visible', configurable:true}); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await vis(false); await sleep(800);
  ok(!(await p.evaluate(()=> window.__st())).paused, 'back on screen, still playing');
  n = await logLen();
  await p.evaluate(()=> window.__phoneTakes('track')); await sleep(600);
  t = await tail(n);
  ok((await p.evaluate(()=> window.__st())).paused && /paused from outside PujaPlayer at \d+:\d\d, on screen/.test(t), 'paused by the phone on screen: the log says so (' + t + ')');
  n = await logLen();
  await vis(true); await sleep(900);
  s = await p.evaluate(()=> window.__st()); t = await tail(n);
  ok(s.paused && !s.pauseHold && !s.ka && !s.hold, 'leaving the screen after that: no pause hold, no loop (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka, loopHold: s.hold}) + ')');
  ok(/lock screen not kept ready: the phone took the sound/.test(t) && !/kept ready$|silent loop on/.test(t), 'and the log says so (' + t + ')');
  // A pause the person makes on screen, then leaving: the lock screen is kept ready as before.
  await vis(false); await sleep(500);
  await p.evaluate(()=> window.__ah.play()); await sleep(1200);
  await p.evaluate(()=> window.__ah.pause()); await sleep(600);
  await vis(true); await sleep(900);
  s = await p.evaluate(()=> window.__st());
  ok(s.paused && !s.pauseHold && !s.ka, 'Personal, in Safari: paused on screen, then leaving: no hold, no loop, so another app can record (2.15.002; ' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka}) + ')');
  ok(/lock screen not kept ready: paused before leaving/.test(await tail(n)), 'and the log says so');
  // The same on a Center's device: kept ready as before.
  const use = u => p.evaluate(async u=>{ window.__dbg.getRoot().settings.deviceUse = u; await window.__dbg.saveState(); }, u);
  await vis(false); await use('center'); await sleep(300); await vis(true); await sleep(700);
  s = await p.evaluate(()=> window.__st());
  ok(s.paused && s.pauseHold && s.ka, 'a Center\'s device, paused on screen, then leaving: the pause hold and the loop, as before (' + JSON.stringify({paused: s.paused, hold: s.pauseHold, ka: s.ka}) + ')');
  await vis(false); await sleep(300);

  // 12. The loop around each change of track (2.15.002): off through a track, on for its last ten seconds, and off
  // again a few seconds into the next. On a Center's device it stays on throughout.
  await use('personal');
  const at = await p.evaluate(()=>{ const a = document.getElementById('audioEl'); return a.duration; });
  await p.evaluate(()=>{ const a = document.getElementById('audioEl'); a.currentTime = 0; }); await p.evaluate(()=> window.__ah.play()); await sleep(600);
  await vis(true); await sleep(900);
  const len = at;
  s = await p.evaluate(()=> window.__st());
  ok(!s.paused && !s.ka, 'off screen, far from the end: playing, the loop off (the recording ' + Math.round(at) + ' s)');
  await p.evaluate(len=>{ document.getElementById('audioEl').currentTime = len - 8; }, len); await sleep(1200);
  s = await p.evaluate(()=> window.__st());
  ok(!s.paused && s.ka, 'in its last ten seconds: the loop on');
  await p.evaluate(()=>{ document.getElementById('audioEl').currentTime = 1; }); await sleep(900);
  s = await p.evaluate(()=> window.__st());
  ok(!s.paused && !s.ka, 'moved back: the loop off again, the track playing on');
  await use('center'); await sleep(300); await vis(false); await sleep(300); await vis(true); await sleep(900);
  s = await p.evaluate(()=> window.__st());
  ok(!s.paused && s.ka, 'a Center\'s device: the loop on the whole time off screen, as before');

  // 12b. A track just begun off screen, and the phone takes the sound within its first five seconds: not started
  // again on a Personal device in Safari (on Android such a pause is the phone's slip, and is).
  await use('personal'); await p.evaluate(()=> window.__play('it')); await sleep(1500);
  n = await logLen();
  await p.evaluate(()=> window.__phoneTakes('track')); await sleep(900);
  t = await tail(n);
  ok((await p.evaluate(()=> window.__st())).paused && !/starting it again/.test(t), 'Personal, in Safari: taken right after a track\'s start, it stays paused (' + t + ')');

  // 13. An Android phone set to Personal: as before 2.15.002, the loop on through a track, and the page's own pause
  // at the phone's (Chrome on kr37's Pixel records all right so, 27 Dec 2026).
  const q = await open('Mozilla/5.0 (Linux; Android 15; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36');
  await q.evaluate(async()=>{ window.__dbg.getRoot().settings.deviceUse = 'personal'; await window.__dbg.saveState(); });
  await sleep(5200);
  s = await q.evaluate(()=> window.__st());
  ok(!s.paused && s.ka, 'Android, Personal: the loop on through a track, off screen');
  await q.evaluate(()=>{ window.__np = 0; window.__npLoop = 0; window.__phoneTakes('track'); }); await sleep(500);
  const c = await q.evaluate(()=>({np: window.__np, loop: window.__npLoop, paused: window.__st().paused}));
  ok(c.paused && c.np === 2 && c.loop >= 1, 'and the page pauses the player and the loop at the phone\'s pause (' + JSON.stringify(c) + ')');

  console.log(fails? fails+' FAILED':'ALL OK'); await b.close();
})();

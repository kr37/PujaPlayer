// A measurement for desktop/AUDIT-data-safety.md (finding F3), not a guard:
// it shows what the code does today, and FAILs while the fault is there.
//
// A file put here by the person is a new revision (audioRev, artRev), which
// is what sends it to a shared library. A file that syncing receives is
// not: `syncWritingFiles` says so while idbPut is called. Receiving
// (sharedFetchFileOnce) leaves that flag up across its awaits, until the
// received file is typed and stored; any other file put in that time, for
// any track, gets no revision either, and is never sent.
// fillTrackAudio raises it only around the call itself, with a comment
// that says why.
//
// Here the tests' stand-in for an arrival (window.__arrive, debug-hooks.js)
// holds the flag the way sharedFetchFileOnce does. A picture chosen for
// another track while a recording arrives: is it a new revision?
//   cd tests/safety; node arrivewindow.js   (with tests/serve.sh running, and CHROME set)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const settle = async p=>{ for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); } await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await b.newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=>console.log('PAGE ERROR:', e.message)); p.on('dialog', d=> d.dismiss());
  await p.goto(process.env.APP || 'http://localhost:8861/37-player.html', {waitUntil:'domcontentloaded'}); await sleep(1500); await settle(p);
  const r = await p.evaluate(async()=>{
    const D = window.__disk, R = window.__dbg.getRoot();
    R.tree = []; R.library = [];
    const sound = n=> new File([new Uint8Array(n)], 'x.wav', {type: 'audio/wav'}), picture = n=> new Blob([new Uint8Array(n).fill(n & 255)], {type: 'image/png'});
    for(const id of ['arriving', 'mine']) R.library.push({id, name: id, filename: id + '.wav', addedAt: Date.now()});
    await D.idbPut('audio', {id: 'mine', blob: sound(1000)});
    await window.__dbg.saveState();
    const tr = R.library.find(t=> t.id === 'mine'), out = {};
    // With nothing arriving: a picture, then a recording, put by the person.
    let a = tr.artRev, s = tr.audioRev;
    await D.idbPut('artwork', {id: 'mine', blob: picture(2000)}); out.quietArt = tr.artRev !== a;
    await D.idbPut('audio', {id: 'mine', blob: sound(1100)}); out.quietSound = tr.audioRev !== s;
    // While a recording of 40 MB arrives for another track.
    a = tr.artRev; s = tr.audioRev;
    const t0 = performance.now();
    const arriving = window.__arrive('arriving', sound(40 * 1048576));
    await D.idbPut('artwork', {id: 'mine', blob: picture(3000)}); out.busyArt = tr.artRev !== a;
    await D.idbPut('audio', {id: 'mine', blob: sound(1200)}); out.busySound = tr.audioRev !== s;
    await arriving; out.ms = Math.round(performance.now() - t0);
    return out;
  });
  ok(r.quietArt && r.quietSound, 'with nothing arriving: a picture and a recording put here are new revisions (they will be sent)');
  ok(r.busyArt, 'while another track\'s recording is being stored (' + r.ms + ' ms here): a picture put here is a new revision');
  ok(r.busySound, 'while another track\'s recording is being stored: a recording put here is a new revision');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); await b.close();
})();

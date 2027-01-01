// The app's copy of the device's values (device.json) isn't written again
// for a count (2.17.025; desktop/AUDIT-stability.md, S5 and fix 5). A log
// line repeated is counted in place ("checked: nothing new …, 24 times,
// the last at …"), and each count sent all the values to the app a second
// later: device.json written whole every three minutes by an app nobody was
// using. Through the stand-in shell, with the ten minutes made 6 s:
//  - a new line goes within a second or two, as before;
//  - counts changed in place after it don't go, though the page's own
//    storage has them at once;
//  - they go once the 6 s since the last sending are over, once;
//  - a new line while a count waits takes the count with it at once;
//  - a count waiting when the page is left goes then.
//  - real checks of a shared library that find nothing new (the test sync
//    server) change nothing else among the device's values.
//   tests/run-all.sh devicequiet
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME, headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', async d=> d.accept());
  await p.evaluateOnNewDocument((shell)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__deviceCountMs = 6000; window.__startJobsMs = 2000; (0, eval)(shell); }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  // The start's own lines and values settle: its jobs (begun 2 s after the screen here, one of them 10 s
  // later), each of which may write a line, which would end a count.
  const puts = ()=> p.evaluate(()=> window.__fakeShellCalls.filter(c=> c === 'p37_device_put').length + '/' + window.__dlogs.bg().length + '/' + window.__dlogs.play().length);
  let was = await puts(), still = 0, began = false;
  for(let i = 0; i < 90 && !(began && still >= 8); i++){
    await sleep(1000); const n = await puts(); still = n === was ? still + 1 : 0; was = n;
    began = began || await p.evaluate(()=> window.__dlogs.bg().some(e=> /after the start: its jobs began/.test(e.l)));
  }
  const n0 = +was.split('/')[0];
  ok(began && still >= 8 && n0 > 0, 'the start has settled: no new line and nothing sent to the app for 8 s (' + n0 + ' sendings so far)');
  // What device.json would hold, and the page's own storage, of the counted line.
  const held = ()=> p.evaluate(()=>{
    const last = v=>{ try{ const a = JSON.parse(v || '[]'); return a.length ? a[a.length - 1].l : ''; }catch(e){ return '?'; } };
    const d = JSON.parse(localStorage.getItem('__fakeDevice') || '{}');
    return {app: last(d['37player.backgroundLog']), page: last(localStorage.getItem('37player.backgroundLog')), n: window.__fakeShellCalls.filter(c=> c === 'p37_device_put').length};
  });
  const count = ()=> p.evaluate(()=> window.__dlogs.counted('checked: nothing new (version 7)'));

  await count(); await sleep(2200);
  let h = await held();
  ok(h.n === n0 + 1 && /checked: nothing new \(version 7\)/.test(h.app) && !/times/.test(h.app), 'a new line goes to the app within two seconds, as before (' + (h.n - n0) + ' sending; "' + h.app.replace(/^.*?  /, '').slice(0, 50) + '")');
  await count(); await sleep(1200); await count(); await sleep(1300);
  h = await held();
  ok(/, 3 times, the last at /.test(h.page), 'counted twice more: the page\'s own storage has "3 times" at once');
  ok(h.n === n0 + 1 && !/times/.test(h.app), 'and nothing was sent to the app for the counts (' + (h.n - n0 - 1) + ' more sendings)');
  await sleep(5000);
  h = await held();
  ok(h.n === n0 + 2 && /, 3 times, the last at /.test(h.app), 'once the time since the last sending is over (6 s here, ten minutes in use) the counts go, in one sending (' + (h.n - n0 - 1) + ' more; "' + h.app.replace(/^.*?  /, '').slice(0, 70) + '")');

  // A count waits; a new line takes it along at once.
  await count(); await sleep(600);
  await p.evaluate(()=> window.__dlogs.playLog('a line of the test'));
  await sleep(2200);
  h = await held();
  ok(h.n === n0 + 3 && /, 4 times, the last at /.test(h.app), 'a new line while a count waits: both go within two seconds, in one sending (' + (h.n - n0 - 2) + ' more; "' + h.app.replace(/^.*?  /, '').slice(0, 70) + '")');

  // A count waits; the page is left.
  await count(); await sleep(800);
  h = await held();
  ok(h.n === n0 + 3 && /, 5 times/.test(h.page) && /, 4 times/.test(h.app), 'another count: waiting again (the app\'s copy still says 4 times)');
  await p.evaluate(()=> window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted: true})));
  await sleep(300);
  h = await held();
  ok(h.n === n0 + 4 && /, 5 times, the last at /.test(h.app), 'the page left: the count goes at once (' + (h.n - n0 - 3) + ' more sending)');
  await sleep(2500);
  h = await held();
  ok(h.n === n0 + 5, 'and the line that says the page was left follows a second later, as any new line (in a page that lives that long)');

  // The real thing: checks of a shared library that find nothing new (the test sync server).
  if(process.argv[2]){
    await p.evaluate(()=>{ window.__putKeys = []; const real = window.__TAURI__.core.invoke; window.__TAURI__.core.invoke = (cmd, args, o)=>{ if(cmd === 'p37_device_put'){ const was = window.__putWas || {}; window.__putKeys.push(Object.keys(args.values).filter(k=> args.values[k] !== was[k]).join(',')); window.__putWas = args.values; } return real(cmd, args, o); }; });
    await p.evaluate((u, c)=> window.__dbg3.join(u, c, 'Desk'), 'http://127.0.0.1:8870/sync.php', process.argv[2]); await sleep(1500);
    for(let k = 0; k < 60 && (await p.evaluate(()=> window.__dbg3.status().state)) === 'syncing'; k++) await sleep(250);
    const round = async ()=>{ await p.evaluate(()=> window.__dbg3.sync()); for(let k = 0; k < 40 && (await p.evaluate(()=> window.__dbg3.status().state)) === 'syncing'; k++) await sleep(250); };
    await round(); await round(); await sleep(7000); // (joined, and two checks; whatever they send has gone)
    const before = (await held()).n;
    await p.evaluate(()=>{ window.__putKeys = []; });
    await round(); await sleep(1500); await round(); await sleep(1500); await round(); await sleep(1500);
    h = await held();
    ok(/checked: nothing new .*, \d+ times/.test(h.page), 'three more checks of a shared library with nothing new are counted in one line');
    const keys = await p.evaluate(()=> window.__putKeys);
    ok(h.n - before <= 1 && keys.every(k=> k === '37player.backgroundLog'), 'and change nothing in the device\'s values but that line, sent once at most in these 5 s, not once a check (' + (h.n - before) + ' sendings: ' + JSON.stringify(keys) + ')');
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error(e); process.exit(1); });

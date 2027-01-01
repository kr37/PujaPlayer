// A measurement (31 Dec 2026), not a guard: no pass or fail.
// The way from a followed offering to a joined library on one device, as
// built: Copy to another library gives a recording to a track the other
// library lists without its recording, when the two listed sizes agree
// (copyToLibraryNow). Since 2.17.005 the file on this device can have
// details written into it and be another size than listed (sizeHere).
// What does the library copied into hold then, and what does it make of it?
//   cd tests/safety; node copyfill.js   (the http server of serve.sh, CHROME set)
const fs = require('fs'), path = require('path');
const STARTER = path.join(__dirname, '..', 'www', 'libraries', 'starter.mp3');
fs.mkdirSync(path.dirname(STARTER), {recursive: true});
const hadStarter = fs.existsSync(STARTER);
if(!hadStarter) fs.copyFileSync(path.join(__dirname, '..', 'fixtures', 'starter.mp3'), STARTER);
process.on('exit', ()=>{ if(!hadStarter) try{ fs.unlinkSync(STARTER); }catch(e){} });
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const say = (m, v)=> console.log(m + (v === undefined ? '' : ': ' + (typeof v === 'string' ? v : JSON.stringify(v))));
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
async function page(ctx, name, lib){
  const p = await ctx.newPage(); await p.setViewport({width:1300,height:900});
  p.on('pageerror', e=> console.log(name,'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name + ' alert: ' + d.message()); d.dismiss(); });
  await p.evaluateOnNewDocument(()=>{ window.__p37WindowGuard = 'warn'; });
  if(lib) await p.evaluateOnNewDocument(id=>{ if(sessionStorage.getItem('__testLib')) return; sessionStorage.setItem('__testLib', '1'); try{ const reg = JSON.parse(localStorage.getItem('37player.libraries') || 'null'); if(reg && Array.isArray(reg.list) && reg.list.some(l=> l.id === id)){ reg.last = id; localStorage.setItem('37player.libraries', JSON.stringify(reg)); } }catch(e){} }, lib);
  return p;
}
const settle = async p=>{ for(const x of ['^English$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(250); } await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); };
async function reloading(p, fn, arg){ const nav = p.waitForNavigation({waitUntil:'networkidle0', timeout: 20000}); p.evaluate(fn, arg).catch(()=>{}); await nav; await sleep(900); }
async function copy(p, whatRe, toName){
  await p.evaluate(()=> window.__copyLib.ie()); await sleep(200);
  await p.evaluate(()=> document.getElementById('ieCopyLib').click()); await sleep(200);
  await p.evaluate((whatRe, toName)=>{ const w = document.getElementById('copyWhat'), to = document.getElementById('copyTo');
    const wi = [...w.options].findIndex(o=> new RegExp(whatRe).test(o.textContent)); if(wi >= 0) w.selectedIndex = wi;
    to.selectedIndex = [...to.options].findIndex(o=> o.textContent === toName); to.dispatchEvent(new Event('change')); }, whatRe, toName);
  await p.evaluate(()=> document.getElementById('copyGo').click());
  let body = '';
  for(let i = 0; i < 50 && !/Copied to/.test(body); i++){ await sleep(200); body = await p.evaluate(()=> document.querySelector('.modal')?.innerText || ''); }
  await clickText(p, '.modal button', '^OK$'); await sleep(300);
  return body.replace(/\n+/g, ' / ');
}
const facts = (p, id)=> p.evaluate(async id=>{ const tr = window.__dbg.getRoot().library.find(t=> t.id === id), r = await window.__undo.get('audio', id);
  return {name: tr && tr.name, fileSize: tr && tr.fileSize, sizeHere: tr && tr.sizeHere, tagsHere: tr && tr.tagsHere ? tr.tagsHere.name : undefined, fileTags: tr && tr.fileTags ? tr.fileTags.name : undefined, audioRev: tr && tr.audioRev, stored: r && r.blob ? r.blob.size : 0, rev: r && r.rev}; }, id);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  const ctx = await b.createBrowserContext();
  const A = await page(ctx, 'A');
  await A.goto(APP, {waitUntil:'networkidle0'}); await sleep(800); await settle(A);
  let id = null;
  for(let i = 0; i < 40 && !id; i++){ await sleep(250); id = await A.evaluate(async()=>{ const t = window.__dbg.getRoot().library[0]; return t && await window.__copyLib.audioIn('main', t.id) ? t.id : null; }); }
  say('version', await A.evaluate(()=> document.querySelector('meta[name="app-version"]').content));
  const first = await facts(A, id); say('1. the giving library, as the recording came', first);
  // the other library: the same track by its ID, listed at the same size, its recording still to come
  await reloading(A, ()=> window.__lib.create('Teachings')); await settle(A);
  const idTwo = await A.evaluate(()=> window.__lib.id());
  await A.evaluate(async(id, f)=>{ const r = window.__dbg.getRoot(); r.library.push({id, name: 'The title as the shared library has it', album: 'Alb', artist: 'Art', filename: 'starter.mp3', duration: 10, fileSize: f.fileSize, audioRev: 'their-rev', addedAt: 1}); await window.__dbg.saveState(); }, id, first);
  await A.close();
  const B = await page(ctx, 'B', 'main');
  await B.goto(APP, {waitUntil:'networkidle0'}); await sleep(900); await settle(B);
  await B.evaluate((lib, id, size)=> window.__copyLib.awaiting(lib, id, 'their-rev', size), idTwo, id, first.fileSize);
  // details written into the giving library's file: another size than listed
  const wrote = await B.evaluate(async id=>{ const tr = window.__dbg.getRoot().library.find(t=> t.id === id); tr.name = 'A much longer title, written into this device\'s file only'; tr.album = 'An album it did not have'; await window.__dbg.saveState(); return window.__retag(id); }, id);
  await sleep(500);
  const given = await facts(B, id); say('2. the giving library after a details write (' + wrote + ')', given);
  say('3. the copy says', await copy(B, 'Entire library', 'Teachings'));
  const C = await page(ctx, 'C', idTwo);
  await C.goto(APP, {waitUntil:'networkidle0'}); await sleep(2500); await settle(C);
  const got = await facts(C, id); say('4. the library copied into, opened', got);
  say('   its list of files to fetch', await B.evaluate((lib)=> window.__copyLib.pendingIn(lib), idTwo));
  say('   its log', await C.evaluate(()=> window.__playLib.bgEntries().map(e=> e.l).filter(l=> /copied in|damaged|size|details|recording/i.test(l)).slice(-8)));
  say('   damaged notes', await C.evaluate(()=> JSON.stringify((window.__dbg.getRoot().damagedAudio || window.__dbg.getRoot().settings.damagedAudio || null))));
  // a details write there (as when details come from another device)
  const w2 = await C.evaluate(id=> window.__retag(id), id); await sleep(500);
  say('5. after a details write there (' + w2 + ')', await facts(C, id));
  say('   its log', await C.evaluate(()=> window.__playLib.bgEntries().map(e=> e.l).slice(-4)));
  await b.close();
})();

// A library brought to a new Android phone, and artwork named by its type
// (2.14.017; shell 2.14.5, spare.rs). With the stand-in shell (fake-shell.js)
// as the phone app is:
//  - artwork stored in a library's folder is named by what the picture says
//    it is, or, when it says nothing (as artwork received from a shared
//    library does), by its first bytes: .jpg, .png, .webp, .gif; .img only
//    when neither tells (Android's copy to a new phone takes a file for a
//    picture by its ending, and brought none named .img);
//  - when the shell says it put this library's records back from its own
//    copy (p37_shell_info's `spare`), the start says so once, in the words
//    for a folder Android had brought or for one not here yet, and the log
//    has the line; a reload of the window doesn't say it again;
//  - a library that isn't the open one is logged, with nothing said.
// The shell's side (what is kept, kept in step, and put back only on another
// phone) is tested in spare.rs on the apps' branch.
//   node newphone.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return await modalText(p).catch(()=> ''); };
const waitLoaded = async (p)=>{ for(let i = 0; i < 150; i++){ if(await p.evaluate(()=> !!(window.__dbg && window.__dbg.getRoot && document.getElementById('btnLibrary'))).catch(()=> false)) break; await sleep(200); } await sleep(1500); };
const shellFiles = (p)=> p.evaluate(async()=>{
  const out = []; let top; try{ top = await (await navigator.storage.getDirectory()).getDirectoryHandle('fake-shell'); }catch(e){ return out; }
  const walk = async (d, at)=>{ for await (const [n, h] of d.entries()){ if(h.kind === 'directory') await walk(h, at + n + '/'); else out.push(at + n); } };
  await walk(top, ''); return out;
});
const logHas = (p, re)=> p.evaluate((src)=>{ const re = new RegExp(src); let n = 0; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!/backgroundLog/.test(k)) continue; try{ for(const e of JSON.parse(localStorage.getItem(k))) if(re.test(e.l || '')) n++; }catch(err){} } return n; }, re.source);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 420, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  p.on('dialog', async d=>{ console.log('ALERT:', d.message()); await d.accept(); });
  await p.evaluateOnNewDocument((shell)=>{
    window.__noAutoConverter = true; window.__fakeShellNoPlace = true; window.__fakeShellNoChooser = true;
    try{ const s = localStorage.getItem('test.spare'); if(s) window.__fakeShellSpare = JSON.parse(s); }catch(e){}
    (0, eval)(shell);
  }, SHELL);
  await p.goto(APP, {waitUntil: 'domcontentloaded'});
  await waitModal(p, /Where should your libraries live/);
  await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
  await waitLoaded(p);
  const id = (await p.evaluate(()=> JSON.parse(localStorage.getItem('37player.libraries')))).list[0].id;

  // Artwork: named by its type, or by its first bytes when it says nothing.
  await p.evaluate(async()=>{
    const pad = (head)=>{ const u = new Uint8Array(64); u.set(head); return u; };
    const jpg = pad([0xFF,0xD8,0xFF,0xE0]), png = pad([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]), gif = pad([0x47,0x49,0x46,0x38,0x39,0x61]);
    const webp = pad([0x52,0x49,0x46,0x46, 0x20,0,0,0, 0x57,0x45,0x42,0x50]), odd = pad([1,2,3,4,5,6,7,8,9,10,11,12]);
    await window.__dbg3.put('artwork', {id: 'njpg', blob: new Blob([jpg])});
    await window.__dbg3.put('artwork', {id: 'npng', blob: new Blob([png], {type: 'application/octet-stream'})});
    await window.__dbg3.put('artwork', {id: 'ngif', blob: new Blob([gif])});
    await window.__dbg3.put('artwork', {id: 'nwebp', blob: new Blob([webp])});
    await window.__dbg3.put('artwork', {id: 'nodd', blob: new Blob([odd])});
    await window.__dbg3.put('artwork', {id: 'ntyped', blob: new Blob([jpg], {type: 'image/png'})});
    await window.__dbg3.put('artwork', {id: 'ntiny', blob: new Blob([new Uint8Array([0xFF])])});
  });
  await sleep(800);
  const files = await shellFiles(p);
  const ext = (k)=> ((files.find(f=> new RegExp("/artwork/" + k + "\\.[^/]*$").test(f) && !/\.json$/.test(f)) || '').match(/\.[a-z0-9]+$/) || ['none'])[0];
  const got = ['njpg', 'npng', 'ngif', 'nwebp', 'nodd', 'ntyped', 'ntiny'].map(k=> k + ext(k)).join(' ');
  ok(got === 'njpg.jpg npng.png ngif.gif nwebp.webp nodd.img ntyped.png ntiny.img', 'artwork that says nothing of its type is named by its first bytes; a type said is kept; unknown stays .img (' + got + ')');
  const back = await p.evaluate(async()=>{ const r = await window.__undo.get('artwork', 'njpg'); return r && r.blob ? r.blob.size : -1; }).catch(()=> -2);
  ok(back === 64, 'and it reads back whole (' + back + ' bytes)');

  // No report from the shell (every start but the first on a new phone): nothing said.
  await p.reload({waitUntil: 'domcontentloaded'}); await waitLoaded(p);
  let m = await modalText(p);
  ok(!/brought to this device/.test(m) && await logHas(p, /put back from the app's own copy/) === 0, 'no report from the shell: nothing said, nothing logged');

  // The shell put this library's records back, into a folder Android had brought.
  await p.evaluate((id)=>{ localStorage.setItem('test.spare', JSON.stringify([{root: 'lib-' + id, files: 12, folder: true}, {root: 'lib-other1', files: 3, folder: false}])); }, id);
  await p.reload({waitUntil: 'domcontentloaded'});
  m = await waitModal(p, /brought to this device/);
  ok(/Your library was brought to this device/.test(m) && /Android copied this library's recordings here/.test(m) && /Library cleanup/.test(m), 'the start says the library was brought here, and where recordings that never arrive are listed');
  ok(await logHas(p, /records were put back from the app's own copy \(12 files\); its folder was here/) === 1 && await logHas(p, /\(3 files\); its folder wasn't here yet/) === 1, 'the log has a line for each library the shell put back');
  await clickText(p, '.modal button', '^OK$'); await waitLoaded(p);
  // A reload of the window in the same run of the app: not said again.
  await p.reload({waitUntil: 'domcontentloaded'}); await waitLoaded(p);
  m = await modalText(p);
  ok(!/brought to this device/.test(m) && await logHas(p, /\(12 files\)/) === 1, 'a reload of the window doesn\'t say or log it again');

  // The folder wasn't here yet (Android still copying, or Google's backup, which brings no recordings).
  await p.evaluate((id)=>{ sessionStorage.removeItem('37player.broughtBackSaid'); localStorage.setItem('test.spare', JSON.stringify([{root: 'lib-' + id, files: 9, folder: false}])); }, id);
  await p.reload({waitUntil: 'domcontentloaded'});
  m = await waitModal(p, /brought to this device/);
  ok(/Its recordings haven't been brought here/.test(m) && !/Android copied this library's recordings here/.test(m), 'with no folder brought, it says the recordings haven\'t come');
  await clickText(p, '.modal button', '^OK$'); await sleep(500);

  // Only another library was put back: logged, nothing said here.
  await p.evaluate(()=>{ sessionStorage.removeItem('37player.broughtBackSaid'); localStorage.setItem('test.spare', JSON.stringify([{root: 'lib-other2', files: 5, folder: true}])); });
  await p.reload({waitUntil: 'domcontentloaded'}); await waitLoaded(p);
  m = await modalText(p);
  ok(!/brought to this device/.test(m) && await logHas(p, /\(5 files\)/) === 1, 'another library put back: logged, nothing said in this one');

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

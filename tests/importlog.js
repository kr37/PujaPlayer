// Import's pickers write what happened to the playback log (2.7.039; report
// 2026-11-29-145201-828c22, where Import → Files seemed to do nothing):
// - Import → Files, a file chosen: "the picker for files opened", then
//   "1 file chosen (files)", and the import goes on as before (its review);
// - the same picker cancelled: "nothing chosen (files)";
// - Import → A zip file, cancelled: its own lines;
// - files with no ending to their name and no type, as Android 7's picker
//   gives them ("Track 02"): known by what's inside and imported (2.15.021);
//   one that isn't audio is still refused.
//   node importlog.js     (needs only the page server, ./serve.sh)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const path = require('path'), fs = require('fs'), os = require('os');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); const alerts = []; p.on('dialog', d=>{ alerts.push(d.message()); d.dismiss(); });
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__playableCheckMs = 600000; window.__noHeadsUp = true; });
  await p.goto(process.env.APP || 'http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
  await p.evaluate(()=> window.__dbg.setMode('library')); await sleep(400);
  const importLines = async ()=> (await p.evaluate(()=> window.__bglog())).filter(l=> /import: /.test(l)).map(l=> l.replace(/^.*?import: /, '').replace(/  \[\d+ MB\]$/, ''));
  // Opens Import, chooses an entry, and answers the picker that follows.
  const choose = async (entry, files)=>{
    await p.evaluate(()=> document.getElementById('btnImportExport').click()); await sleep(400);
    await p.evaluate(()=> document.getElementById('ieImport').click()); await sleep(400);
    const [chooser] = await Promise.all([p.waitForFileChooser({timeout: 5000}).catch(()=> null), clickText(p, '.modal button', entry)]);
    if(!chooser) return false;
    if(files) await chooser.accept(files); else await chooser.cancel();
    await sleep(800);
    return true;
  };
  const before = (await importLines()).length;
  let got = await choose('^Choose audio files', [path.join(__dirname, 'fixtures', 'tone.mp3')]);
  let lines = (await importLines()).slice(before);
  ok(got && lines[0] === 'the picker for files opened' && lines[1] === '1 file chosen (files)', 'Import → Files, a file chosen: ' + JSON.stringify(lines));
  const review = await p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent).map(m=> m.innerText.slice(0, 60)).join(' | '));
  ok(review.length > 0, 'and the import goes on: ' + JSON.stringify(review.slice(0, 80)));
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await p.keyboard.press('Escape'); await sleep(600);
  await p.evaluate(()=>{ document.querySelectorAll('.modal').forEach(m=>{ const c = [...m.querySelectorAll('button')].find(b=> /^Cancel$/.test(b.textContent.trim())); if(c && m.offsetParent) c.click(); }); }); await sleep(600);
  let n = (await importLines()).length;
  got = await choose('^Choose audio files', null);
  lines = (await importLines()).slice(n);
  ok(got && lines[0] === 'the picker for files opened' && lines[1] === 'nothing chosen (files)', 'Import → Files, cancelled: ' + JSON.stringify(lines));
  n = (await importLines()).length;
  got = await choose('zip', null);
  lines = (await importLines()).slice(n);
  ok(got && lines[0] === 'the picker for a zip file opened' && lines[1] === 'nothing chosen (a zip file)', 'Import → a zip file, cancelled: ' + JSON.stringify(lines));
  // Android 7's titles. A dot in one isn't an ending ("No.5").
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(400);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bare-'));
  const bare = (name, from)=>{ const f = path.join(dir, name); if(Buffer.isBuffer(from)) fs.writeFileSync(f, from); else fs.copyFileSync(from, f); return f; };
  const tone = path.join(__dirname, 'fixtures', 'tone.mp3');
  alerts.length = 0;
  n = (await importLines()).length;
  got = await choose('^Choose audio files', [bare('notes', Buffer.from('only some words, no sound at all in here'))]);
  ok(got && /No audio files/.test(alerts.join()), 'a file with no ending that is no audio is refused: ' + JSON.stringify(alerts));
  alerts.length = 0;
  n = (await importLines()).length;
  got = await choose('^Choose audio files', [bare('Track 02', tone), bare('Symphony No.5', Buffer.concat([fs.readFileSync(tone), Buffer.alloc(4000)]))]);
  lines = (await importLines()).slice(n);
  ok(got && lines[1] === '2 files chosen (files)' && lines[2] === '2 of them had no ending to the name, known by the content' && !alerts.length, 'titles with no ending are taken for audio: ' + JSON.stringify(lines) + JSON.stringify(alerts));
  for(let i = 0; i < 40 && !(await p.$('#folderImportGo')); i++) await sleep(250);
  await p.evaluate(()=>{ const g = document.getElementById('folderImportGo'); if(g) g.click(); });
  let names = [];
  for(let i = 0; i < 60; i++){ names = await p.evaluate(()=> document.body.innerText.match(/Track 02|Symphony No\.5/g) || []); if(new Set(names).size === 2 && !(await p.$('#folderImportGo'))) break; await sleep(250); }
  ok(new Set(names).size === 2, 'and both come into the library: ' + JSON.stringify([...new Set(names)]));
  fs.rmSync(dir, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error('ERR', e); process.exit(1); });

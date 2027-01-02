// Receiving with no network (2.17.037; report 2027-01-02-012603-67d617, the
// Windows app put in airplane mode while a shared library's files arrived:
// 754 files asked for and failed in 41 s). The first that fails for want of
// a network ends the pass, and the network's return starts it again. A
// shared library that doesn't answer ends it after three. Three files that
// can't be had, from a library that does answer, hold up nothing.
//   node netgone.js <code> <code>
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const URL = 'http://127.0.0.1:8870/sync.php', code = process.argv[2], N = 60;
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const open = async(name)=>{
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1100, height: 760});
    p.on('pageerror', e=>{ console.log(name, 'PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.dismiss());
    await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__startJobsMs = 2000; });
    await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(700);
    for(const x of ['^English$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
    return p;
  };
  const log = (p)=> p.evaluate(()=> window.__bglog()), got = async(p)=> (await log(p)).filter(l=> /received “/.test(l)).length;
  const until = async(f, s)=>{ for(let i = 0; i < s * 4; i++){ if(await f()) return true; await sleep(250); } return false; };
  try{
    const a = await open('A');
    await a.evaluate(async(N)=>{
      const r = window.__dbg.getRoot(), raw = new Uint8Array(await (await fetch('ten.mp3')).arrayBuffer()).slice(0, 400000);
      for(let i = 0; i < N; i++){ const id = 's' + i; r.library.push({id, name: 'Song ' + i, duration: 25, peaks: [0.1, 0.9], filename: id + '.mp3', fileSize: raw.length}); await window.__dbg3.put('audio', {id, blob: new File([raw], id + '.mp3', {type: 'audio/mpeg'})}); }
      await window.__dbg.saveState();
    }, N);
    await a.evaluate((u, c)=> window.__dbg3.join(u, c, 'A'), URL, code);
    ok(await until(async()=>{ const l = await log(a); return l.filter(x=> /sending “/.test(x)).length >= N && l.some(x=> /everything here is in/.test(x)); }, 90), 'A has sent its ' + N + ' files');
    await a.close();

    for(const how of ['no network', 'the library doesn\'t answer', 'three files can\'t be had']){
      const p = await open('B'); let asked = 0, broken = false;
      await p.setRequestInterception(true);
      p.on('request', r=>{
        const u = r.url(), file = /op=file/.test(u);
        if(file) asked++;
        // (Each file's own delay, so there is time to cut the network in the middle.)
        if(broken && /sync\.php/.test(u) && (how !== 'three files can\'t be had' || (file && /name=s(1[0-2])\./.test(u)))) return r.abort('failed').catch(()=>{});
        setTimeout(()=> r.continue().catch(()=>{}), file ? 60 : 0);
      });
      if(how === 'three files can\'t be had') broken = true;
      await p.evaluate((u, c)=>{ window.__dbg3.join(u, c, 'B'); }, URL, code);
      if(how !== 'three files can\'t be had'){
        ok(await until(async()=> await got(p) >= 8, 40), how + ': files are arriving');
        const t0 = (await log(p)).length; asked = 0;
        if(how === 'no network') await p.setOfflineMode(true); else broken = true;
        await sleep(5000);
        const said = (await log(p)).slice(t0), here = await got(p), couldnt = said.filter(l=> /couldn't receive/.test(l)).length;
        const line = said.find(l=> /receiving stops, \d+ files still to come/.test(l)) || '';
        ok(here < N && asked <= 6 && couldnt <= 3, how + ': ' + asked + ' files asked for in 5 s, ' + couldnt + ' said to have failed, with ' + (N - here) + ' to come');
        ok(how === 'no network' ? /no network: receiving stops/.test(line) : /the shared library doesn't answer: receiving stops/.test(line), 'and the log says so once (' + said.filter(l=> /receiving stops/.test(l)).length + '): ' + line.slice(20, 130));
        ok(await p.evaluate(()=> !document.querySelector('.modal-backdrop.show')), 'no dialog comes of it');
        if(how === 'no network') await p.setOfflineMode(false); else broken = false;
        const t = Date.now(), all = await until(async()=> await got(p) >= N, how === 'no network' ? 30 : 75);
        ok(all, how + ': when it\'s back, the rest arrive by themselves, all ' + N + ' after ' + Math.round((Date.now() - t) / 1000) + ' s');
      } else {
        ok(await until(async()=> await got(p) >= N - 3, 60), how + ': all the others arrive, ' + await got(p) + ' of ' + N);
        const l = await log(p); ok(!l.some(x=> /receiving stops/.test(x)) && l.filter(x=> /couldn't receive “Song 1[0-2]”/.test(x)).length === 3, 'and the log names the three');
      }
      await p.close();
    }
  } catch(e){ console.log('FAIL', e.message, (e.stack || '').split('\n')[1]); fails++; }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

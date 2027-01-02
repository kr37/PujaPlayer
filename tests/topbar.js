// The top bar says which kind of screen this is (2.17.032; kr37 and kr62,
// 1 Jan 2027): plain green on Player with Player and Manage; striped blue on
// Edit Playlists and Library with Back to Player and those two. Manage's menu
// opens either, asking for the PIN when there is one; the menu closes at
// Escape and when the window changes size; on a phone "← Player", nothing off
// the screen in any language.
//   node topbar.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args:['--no-sandbox']});
  const p = await b.newPage(); await p.setViewport({width:1200, height:800});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
  await p.goto('http://localhost:8861/37-player.html', {waitUntil:'networkidle0'}); await sleep(800);
  for(const x of ['^English$','^Start a library on this device$','^No, just start$','^Skip for now$','^Finish$']){ await clickText(p,'.modal button',x); await sleep(300); }
  await p.evaluate(()=>{ document.querySelector('.modal [data-close]')?.click(); window.__dbg.setMode('playing'); }); await sleep(400);

  const bar = ()=> p.evaluate(()=>{
    const seen = [...document.querySelectorAll('#topTabs button')].filter(e=> e.getClientRects().length);
    const cs = getComputedStyle(document.querySelector('header.topbar'));
    const cur = [...document.querySelectorAll('#topTabs [aria-current="page"]')].map(e=> e.id).join();
    return {names: seen.map(e=> e.innerText.trim()).join(' | '), striped: /repeating-linear-gradient/.test(cs.backgroundImage), color: cs.backgroundColor, cur, filled: seen.filter(e=> e.classList.contains('active')).map(e=> e.id).join(), arrow: !!document.querySelector('.tab-arrow').getClientRects().length};
  });
  const where = ()=> p.evaluate(()=> document.querySelector('#topTabs .mode-tab.active').dataset.mode);
  let s = await bar();
  ok(s.names === 'Player | Manage' && !s.striped && s.cur === 'tabPlaying' && s.filled === 'tabPlaying' && !s.arrow, 'on Player: Player and Manage, a plain bar: ' + JSON.stringify(s));
  const plain = s.color;
  await p.click('#tabManage'); await sleep(200);
  const items = await p.evaluate(()=> [...document.querySelectorAll('#rowMenu .rm-item')].map(e=> e.textContent).join(' | '));
  const place = await p.evaluate(()=> ({menu: Math.round(document.getElementById('rowMenu').getBoundingClientRect().left), btn: Math.round(document.getElementById('tabManage').getBoundingClientRect().left), exp: document.getElementById('tabManage').getAttribute('aria-expanded')}));
  ok(items === 'Edit Playlists | Library' && place.menu === place.btn && place.exp === 'true', 'Manage opens a menu of the two, under its left edge: ' + items + ' ' + JSON.stringify(place));
  await p.keyboard.press('Escape'); await sleep(100);
  ok(!(await p.$('#rowMenu')) && await where() === 'playing', 'Escape closes it, still on Player');
  await p.click('#tabManage'); await sleep(200); await p.setViewport({width:1150, height:800}); await sleep(200);
  ok(!(await p.$('#rowMenu')), 'the window changing size closes it, with no error');
  await p.click('#tabManage'); await sleep(200); await clickText(p, '#rowMenu .rm-item', '^Edit Playlists$'); await sleep(400);
  s = await bar();
  ok(await where() === 'editing' && s.names === 'Back to Player | Edit Playlists | Library' && s.striped && s.cur === 'tabEditing' && s.filled === 'tabEditing' && s.arrow, 'on Edit Playlists: Back to Player and the two, a striped bar: ' + JSON.stringify(s));
  await p.click('#tabLibrary'); await sleep(400); s = await bar();
  ok(await where() === 'library' && s.striped && s.filled === 'tabLibrary' && s.names === 'Back to Player | Edit Playlists | Library', 'Library is one press from there, the bar the same');
  await p.click('#tabPlaying'); await sleep(400); s = await bar();
  ok(await where() === 'playing' && !s.striped && s.color === plain, 'Back to Player: the plain bar again');

  // The PIN, asked from Manage as from a tab.
  await p.evaluate(()=>{ window.__dbg.getRoot().settings.pin = '1234'; });
  await p.click('#tabManage'); await sleep(200); await clickText(p, '#rowMenu .rm-item', '^Library$'); await sleep(300);
  ok(!!(await p.$('#pinInput')) && await where() === 'playing', 'with a PIN, Manage → Library asks for it, still on Player');
  await p.type('#pinInput', '1234'); await p.click('#pinGo'); await sleep(400);
  ok(await where() === 'library', 'the PIN given: Library');
  await p.evaluate(()=>{ delete window.__dbg.getRoot().settings.pin; window.__dbg.setMode('playing'); }); await sleep(200);

  // Readable: every button's words on what is behind them, both themes.
  const contrast = ()=> p.evaluate(()=>{
    const rgb = c=> c.match(/[\d.]+/g).slice(0,3).map(Number), lum = c=>{ const [r,g,b] = rgb(c).map(v=>{ v/=255; return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4; }); return .2126*r+.7152*g+.0722*b; };
    return Math.min(...[...document.querySelectorAll('#topTabs button')].filter(e=> e.getClientRects().length).map(e=>{ const c = getComputedStyle(e), a = lum(c.color), b = lum(c.backgroundColor); return (Math.max(a,b)+.05)/(Math.min(a,b)+.05); }));
  });
  for(const th of ['dark','light']) for(const m of ['playing','library']){
    await p.evaluate((th, m)=>{ window.__dbg.disp(th, false); window.__dbg.setMode(m); }, th, m); await sleep(250);
    const c = await contrast(); ok(c >= 4.5, th + ', ' + m + ': the least contrast of a button\'s words ' + c.toFixed(1) + ' (4.5 or more)');
  }

  // Phones, every language: nothing off the screen, Player in one place.
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '37-player.html'), 'utf8');
  const all = k=> [...src.matchAll(new RegExp('^    "' + k + '": (".*"),$', 'gm'))].map(m=> JSON.parse(m[1]));
  const words = {}; for(const k of ['tabPlaying','tabBackToPlayer','tabManage','tabEditPlaylists','tabLibrary']) words[k] = all(k);
  ok(Object.values(words).every(v=> v.length === 9 && v.every(Boolean)), 'the five names are there in all nine languages');
  for(const w of [360, 390, 740, 820]){
    await p.setViewport({width:w, height:w === 740 ? 360 : 780}); await sleep(200);
    // Warnings on the bar, as on kr37's Pixel: they wrap, the buttons' row doesn't.
    await p.evaluate(()=>{ for(const [id, s] of [['btnSharedReview', '8 new in the shared library'], ['btnBackup', 'In sync']]){ const e = document.getElementById(id); e.style.display = ''; e.textContent = s; } });
    const bad = [], tops = new Set();
    for(let i = 0; i < 9; i++) for(const m of ['playing','editing','library']){
      await p.evaluate((words, i, m)=>{ document.querySelectorAll('#topTabs [data-i18n]').forEach(e=>{ e.textContent = words[e.dataset.i18n][i]; }); window.__dbg.setMode(m); }, words, i, m);
      const r = await p.evaluate(()=>{ const bs = [...document.querySelectorAll('#topTabs button, #btnHelp, #railToggle')].filter(e=> e.getClientRects().length).map(e=> e.getBoundingClientRect()), pl = document.getElementById('tabPlaying').getBoundingClientRect(); return {right: Math.max(...bs.map(r=> r.right)), at: Math.round(pl.left) + ',' + Math.round(pl.top), txt: document.getElementById('tabPlaying').innerText.trim(), help: (h=> h.top < pl.bottom && h.bottom > pl.top)(document.getElementById('btnHelp').getBoundingClientRect())}; });
      if(r.right > w) bad.push(i + m + ' ' + Math.round(r.right));
      if(w < 600) tops.add(r.at);
      if(w < 600 && !r.help) bad.push('? not on the buttons\' row: ' + i + m);
      if(w < 760 && i === 0 && r.txt !== 'Player') bad.push('"' + r.txt + '" on a phone');
    }
    ok(!bad.length && tops.size <= 1, w + ' px wide: all on the screen in nine languages' + (w < 600 ? ', Player in one place and ? on its row, with warnings above' : '') + (bad.length || tops.size > 1 ? ': ' + bad.join('; ') + ' ' + [...tops].join(' ') : ''));
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

// A menu or a drop-down that's open stays open while redraws are asked for
// in the background (2.17.032; kr37, 31 Dec 2026 and 1 Jan 2027, reports
// 2026-12-31-194038-4b8468 and 2027-01-02-012603-67d617: with hundreds of
// files arriving, a library header's ⋯ menu and Table's drop-down closed
// before anything in them could be chosen). Files arriving are played here
// by asking the gate for a redraw every 200 ms, as sharedRefreshSoon does.
// - Library → Table: a track's ⋯ menu stays open, and Escape brings the
//   redraw that waited; Show stays the same open drop-down, a choice in it
//   is taken, and closing it with nothing chosen brings the redraw too;
// - Edit Playlists: a playlist's ⋯ menu;
// - Playing: its toolbar's Loudness; a library header's ⋯ menu, also when one item ends and the next
//   begins: the player shows the next at once, the menu stays;
// - a menu left open holds redraws only so long (60 s; 3 s here);
// - a drop-down in a browser that can't say it's open (:open): held from
//   the press, until a choice, a press elsewhere or its own limit;
// - "Make this the active library" can be chosen, and switches.
//   node menuopen.js     (needs only the page server, ./serve.sh)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
async function open(b, before){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.dismiss());
  await p.evaluateOnNewDocument(()=>{ window.__noAutoConverter = true; window.__playableCheckMs = 600000; try{ localStorage.setItem('37player.playingAutoHide', '0'); }catch(e){} });
  if(before) await p.evaluateOnNewDocument(before);
  await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(async ()=>{
    document.querySelectorAll('.modal [data-close]').forEach(x=> x.click());
    const r = window.__dbg.getRoot(), lib = [];
    for(let i = 0; i < 60; i++) lib.push({id: 't' + i, name: 'Track ' + i, artist: i < 5 ? '' : 'A', album: 'B', trackNo: i + 1, duration: 200, peaks: [0.15, 0.15, 0.15], filename: 't' + i + '.mp3', fileSize: 4e6 + i, sampleRate: 44100, channels: 2});
    r.library = lib;
    r.tree = [0, 1].map(n=> ({id: 'pl' + n, kind: 'playlist', name: 'List ' + n, order: n, items: [{id: 'a' + n, kind: 'silence', name: 'First', seconds: 4, order: 0}, {id: 'b' + n, kind: 'silence', name: 'Second', seconds: 900, order: 1}]}));
    delete r.settings.starterPlaylistId;
    await window.__dbg.saveState();
    const reg = window.__lib.list(); reg.list.push({id: 'other1', name: 'Other library'}); localStorage.setItem('37player.libraries', JSON.stringify(reg));
    // Every whole drawing of a screen, counted by what it makes anew.
    window.__n = {lib: 0, rail: 0, ed: 0, player: 0};
    const count = (sel, k)=>{ const el = document.querySelector(sel); if(el) new MutationObserver(()=>{ window.__n[k]++; }).observe(el, {childList: true}); };
    count('#libTableWrap', 'lib'); count('#rail', 'rail'); count('#editorColA', 'ed');
  });
  return p;
}
const arriving = (p, on)=> p.evaluate(on=>{ clearInterval(window.__arr); if(on) window.__arr = setInterval(()=> window.__redraw.soon(), 200); }, on);
const mode = async (p, m)=>{ await p.evaluate(m=> window.__dbg.setMode(m), m); await sleep(500); };
const draws = (p, k)=> p.evaluate(k=> window.__n[k], k);
const menuOpen = p=> p.evaluate(()=> !!document.getElementById('rowMenu'));
// Pressed by its place on the screen, looked up in the page each time: an
// element handle would be of a row that a redraw has replaced meanwhile.
const place = (p, sel)=> p.evaluate(sel=>{ const r = document.querySelector(sel).getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2}; }, sel);
const press = async (p, sel)=>{ const c = await place(p, sel); await p.mouse.move(c.x, c.y); await p.mouse.click(c.x, c.y); await sleep(100); };
// The pointer on the row first (its ⋯ shows on hover), then the ⋯ pressed.
const pressDots = async (p, row)=>{ const r = await place(p, row); await p.mouse.move(r.x, r.y); await press(p, row + ' [data-act="menu"]'); };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4']});
  let p = await open(b);
  // --- Library → Table
  await mode(p, 'library'); await p.evaluate(()=> document.querySelector('.lib-view-toggle button[data-view="table"]').click()); await sleep(400);
  await arriving(p, true); await sleep(900);
  ok(await draws(p, 'lib') >= 2, 'files arriving: Table is drawn again and again (' + await draws(p, 'lib') + ')');
  await pressDots(p, '#libTableWrap tr.lt-row'); let n = await draws(p, 'lib'); await sleep(2500);
  ok(await menuOpen(p) && await draws(p, 'lib') === n, 'a track\'s ⋯ menu in Table is still open after 2.5 s of files arriving');
  await p.keyboard.press('Escape'); await sleep(700);
  ok(!await menuOpen(p) && await draws(p, 'lib') > n, 'Escape closes it, and the redraw that waited comes');
  await pressDots(p, '#libTableWrap tr.lt-row'); await sleep(900);
  await p.evaluate(()=>{ const x = document.querySelector('#rowMenu [data-act="edit"]'); if(x) x.click(); }); await sleep(400);
  ok(await p.evaluate(()=> !!document.querySelector('.modal-backdrop.show .modal')), 'and what\'s chosen in it is done: Edit details… opens');
  await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); await sleep(400);

  const sel = ()=> p.evaluate(()=> ({same: document.getElementById('libShowSelect') === window.__sel, open: document.getElementById('libShowSelect').matches(':open'), value: document.getElementById('libShowSelect').value}));
  const pressShow = async ()=>{ await p.evaluate(()=>{ window.__sel = null; }); await press(p, '#libShowSelect'); await p.evaluate(()=>{ window.__sel = document.getElementById('libShowSelect'); }); };
  await pressShow(); n = await draws(p, 'lib'); await sleep(2500);
  let s = await sel();
  ok(s.same && s.open && await draws(p, 'lib') === n, 'Show is still the same open drop-down after 2.5 s: ' + JSON.stringify(s));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await sleep(700); // (the next one that isn't greyed)
  ok(await p.evaluate(()=> document.getElementById('libShowSelect').value === 'missing' && !!document.querySelector('.lib-show.filtering')), 'a choice in it is taken: Missing details, ' + JSON.stringify(await sel()));
  ok(await draws(p, 'lib') > n + 1, 'and redraws go on');
  await pressShow(); await sleep(600); n = await draws(p, 'lib'); await p.keyboard.press('Escape'); await sleep(1300);
  ok(await draws(p, 'lib') > n, 'closed with nothing chosen: redraws go on');
  await pressShow(); await sleep(600); n = await draws(p, 'lib'); await press(p, '#libShowSelect'); await sleep(300); await p.keyboard.press('Escape'); await sleep(1600);
  ok(await draws(p, 'lib') > n, 'pressed twice, then Escape: the same');
  await p.evaluate(()=> document.getElementById('libShowSelect').focus()); await p.keyboard.press('Space'); await p.evaluate(()=>{ window.__sel = document.getElementById('libShowSelect'); }); await sleep(1200);
  s = await sel(); ok(s.same && s.open, 'opened from the keyboard: it stays too: ' + JSON.stringify(s));
  await p.keyboard.press('Escape'); await sleep(700);

  // --- Edit Playlists
  await mode(p, 'editing'); await pressDots(p, '#editorColA .playlist-row'); await sleep(1500);
  ok(await menuOpen(p), 'Edit Playlists: a playlist\'s ⋯ menu is still open after 1.5 s');
  await p.keyboard.press('Escape'); await sleep(300);

  // --- Playing: a header's ⋯, and one item following another
  await mode(p, 'playing'); await arriving(p, false); await sleep(500);
  await p.evaluate(()=> [...document.querySelectorAll('#rail .playlist-row')].find(x=> /List 0/.test(x.textContent)).click()); await sleep(600);
  await p.evaluate(()=> document.getElementById('btnStartPlaylist').click()); await sleep(600);
  await arriving(p, true); await sleep(500);
  const head = '#rail .rail-lib-head[data-lib="other1"]';
  await press(p, head + ' .rail-lib-menu'); await p.evaluate(()=>{ window.__play = document.getElementById('btnPlay'); });
  n = await draws(p, 'rail'); await sleep(5000);
  const q = await p.evaluate(()=> ({player: document.getElementById('btnPlay') !== window.__play, menu: !!document.getElementById('rowMenu')}));
  ok(q.menu && await draws(p, 'rail') === n, 'Playing: a library header\'s ⋯ menu is still open after 5 s, across the end of one item and the start of the next');
  ok(q.player, 'and the player was drawn for the next item, without waiting for the menu');
  await p.keyboard.press('Escape'); await sleep(900);
  ok(await draws(p, 'rail') > n, 'closed: the rail is drawn again');
  await press(p, '#playingLevelMode'); await p.evaluate(()=>{ window.__sel = document.getElementById('playingLevelMode'); }); await sleep(1500);
  ok(await p.evaluate(()=>{ const x = document.getElementById('playingLevelMode'); return x === window.__sel && x.matches(':open'); }), 'the toolbar\'s Loudness is still the same open drop-down after 1.5 s');
  await p.keyboard.press('Escape'); await sleep(700);
  await press(p, head + ' .rail-lib-menu'); await sleep(1500);
  // It can be chosen: the page comes back in the other library.
  const nav = p.waitForNavigation({waitUntil: 'networkidle0', timeout: 20000}).then(()=> true, ()=> false);
  const item = await p.evaluate(()=> !!document.querySelector('#rowMenu [data-act="active"]')); if(item) await press(p, '#rowMenu [data-act="active"]'); await sleep(400);
  await clickText(p, '.modal-backdrop.show .modal button.primary', '.'); // (something's playing: it asks)
  ok(!!item && await nav && (await sleep(900), await p.evaluate(()=> JSON.parse(localStorage.getItem('37player.libraries')).last)) === 'other1', '"Make this the active library" is chosen and switches');

  // --- a menu left open: only so long
  p = await open(b, ()=>{ window.__menuHoldMs = 3000; });
  await mode(p, 'library'); await p.evaluate(()=> document.querySelector('.lib-view-toggle button[data-view="table"]').click()); await sleep(400);
  await arriving(p, true); await pressDots(p, '#libTableWrap tr.lt-row'); await sleep(1800);
  const early = await menuOpen(p); await sleep(2500);
  ok(early && !await menuOpen(p), 'a menu left open holds a redraw only so long (3 s here), then closes with it as before');

  // --- a browser that can't say a drop-down is open
  p = await open(b, ()=>{ window.__dropDownBlindMs = 3000; const was = CSS.supports.bind(CSS); CSS.supports = (...a)=> /:open/.test(a.join()) ? false : was(...a); });
  await mode(p, 'library'); await p.evaluate(()=> document.querySelector('.lib-view-toggle button[data-view="table"]').click()); await sleep(400);
  await arriving(p, true); await sleep(300);
  await pressShow(); await sleep(1500);
  s = await sel(); ok(s.same && s.open, 'without :open, the drop-down is held from the press: ' + JSON.stringify(s));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); n = await draws(p, 'lib'); await p.keyboard.press('Enter'); await sleep(1200);
  ok(await draws(p, 'lib') > n + 1, 'a choice lets redraws go on');
  await pressShow(); await sleep(500); n = await draws(p, 'lib'); await p.mouse.click(700, 880); await sleep(1200);
  ok(await draws(p, 'lib') > n, 'so does a press elsewhere');
  await pressShow(); await sleep(500); n = await draws(p, 'lib'); await p.keyboard.press('Escape'); await sleep(4500);
  ok(await draws(p, 'lib') > n, 'and its own limit (3 s here), when nothing says it closed');
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error('ERR', e); process.exit(1); });

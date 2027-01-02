// Library → Table with Wrap on and a long library, and the rows' waveforms
// (2.17.035; kr37's Surface, 1 Jan 2027: reports 2027-01-02-033902 to
// -052047). Before, a table with Wrap on was drawn whole, every row at every
// redraw, and each row's waveform was an SVG picture, which the browser
// keeps as a document of its own and goes through after every job: with
// 2,087 tracks and files arriving, the page stuck for minutes at a time.
// Now only the rows near the view are in the page, whatever their heights;
// the rows in view don't move by themselves as heights become known, the
// columns keep their widths, and no row's waveform is a picture.
//   node tablelong.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const N = 600;
// The rows in view: {id: its top, from the view's}, the column widths, and how much is in the page.
const look = (p)=> p.evaluate(()=>{
  const w = document.getElementById('libTableWrap'), r0 = w.getBoundingClientRect(), head = w.querySelector('thead').getBoundingClientRect().height, rows = [...w.querySelectorAll('tr.lt-row')], seen = {};
  rows.forEach(r=>{ const b = r.getBoundingClientRect(); if(b.bottom > r0.top + head && b.top < r0.bottom) seen[r.dataset.id] = b.top - r0.top; });
  const ids = Object.keys(seen);
  return {seen, first: ids[0], last: ids[ids.length - 1], n: rows.length, widths: [...w.querySelectorAll('thead th')].map(t=> Math.round(t.getBoundingClientRect().width)).join(','),
    top: w.scrollTop, over: w.scrollWidth - w.clientWidth, view: w.clientHeight, all: w.scrollHeight,
    blank: ids.length ? Math.max(0, Math.min(...Object.values(seen)) - head) + Math.max(0, r0.height - 20 - Math.max(...rows.filter(r=> seen[r.dataset.id] != null).map(r=> r.getBoundingClientRect().bottom - r0.top))) : 999};
});
const scroll = async (p, top, by)=>{ await p.evaluate((top, by)=>{ const w = document.getElementById('libTableWrap'); w.scrollTop = by ? w.scrollTop + top : top; }, top, by); await sleep(90); };
// How far the rows seen both before and after went, against how far the scroll went.
const drift = (a, b, by)=>{ const both = Object.keys(a.seen).filter(k=> b.seen[k] != null); return both.length ? Math.max(...both.map(k=> Math.abs((a.seen[k] - b.seen[k]) - by))) : null; };
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  try{
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1000, height: 760});
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; });
    await p.evaluateOnNewDocument(()=>{ localStorage.setItem('37player.libTable', JSON.stringify({v: 4, on: true, key: 'trackNo', up: true, width: 'scroll', hidden: ['file', 'path', 'type', 'kbps', 'rate', 'ch', 'added', 'used']})); });
    await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
    for(const x of ['^English$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
    await p.evaluate(async(N)=>{
      const R = window.__dbg.getRoot(), W = 'Bringing the mind toward Dharma with a prayer of refuge and generating bodhichitta for all living beings every day of our life'.split(' ');
      R.library = Array.from({length: N}, (_, i)=> ({id: 't' + i, name: 'No ' + i + ' ' + W.slice(0, (i * 7) % 20 + (i > 450 ? 1 : 0)).join(' '), artist: i % 9 ? 'A Kadampa Choir' : 'The very long named choir of another temple far away', album: 'Album ' + i % 31, trackNo: i + 1, duration: 60 + i, filename: 'f' + i + '.mp3', fileSize: 1e6 + i, changedAt: 1.7e12 + i * 1e8, peaks: Array.from({length: 720}, (_, k)=> Math.abs(Math.sin(k * (i % 37 + 1) / 50)))}));
      R.tree = [{id: 'pl', kind: 'playlist', name: 'Long', order: 0, items: R.library.slice(0, 300).map((t, i)=> ({id: 'i' + i, kind: 'track', refId: t.id, order: i}))}];
      R.settings.wrapNames = true; R.settings.showTrackWaveforms = true; delete R.settings.starterPlaylistId;
      await window.__dbg.saveState();
    }, N);
    await p.reload({waitUntil: 'networkidle0'}); await sleep(800);
    await p.evaluate(()=>{ document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()); window.__dbg.setMode('library'); }); await sleep(700);

    let a = await look(p); const widths = a.widths;
    await p.screenshot({path: 'shots/tablelong.png'});
    ok(a.first === 't0' && a.n < 150, 'Wrap on, ' + N + ' tracks: ' + a.n + ' rows are in the page, from the first');
    const hs = await p.evaluate(()=> [...new Set([...document.querySelectorAll('tr.lt-row')].map(r=> r.offsetHeight))].length);
    ok(hs > 1, 'the rows have ' + hs + ' different heights');
    const svg = await p.evaluate(()=>{ const s = document.querySelector('tr.lt-row td.c-name > svg.row-wave'), t = s.parentElement, r = s.getBoundingClientRect(), c = t.getBoundingClientRect(); return {w: Math.abs(r.width - c.width) < 6, h: Math.abs(r.height - c.height) < 3, pos: getComputedStyle(t).position, d: s.querySelector('path').getAttribute('d').split('M').length - 1}; });
    ok(svg.w && svg.h && svg.pos === 'sticky' && svg.d === 80, 'a row\'s waveform fills the name\'s cell, which still stays in view: ' + JSON.stringify(svg));
    const docs = (p.metrics ? (await p.metrics()).Documents : 0);
    ok(docs < 20 && !await p.evaluate(()=> [...document.querySelectorAll('tr.lt-row td')].some(x=> /svg/.test(getComputedStyle(x).backgroundImage))), 'no row\'s waveform is a picture (' + docs + ' documents in the page)');

    // ---- Down, a bit at a time, then up from a jump: the rows in view go as far as the scroll, no further
    let worst = 0, blank = 0, most = 0, w = true;
    for(let i = 0; i < 25; i++){ await scroll(p, 230, true); const c = await look(p); worst = Math.max(worst, drift(a, c, 230)); blank = Math.max(blank, c.blank); most = Math.max(most, c.n); w = w && c.widths === widths; a = c; }
    ok(worst < 1.6, 'scrolling down, the rows in view went as far as the scroll, to ' + worst.toFixed(1) + ' px');
    await scroll(p, Math.round(a.all * 0.7)); a = await look(p); blank = Math.max(blank, a.blank);
    worst = 0; let moved = 0;
    for(let i = 0; i < 40; i++){ await scroll(p, -230, true); const c = await look(p); const d = drift(a, c, -230); worst = Math.max(worst, d == null ? 0 : d); moved += a.top - c.top; blank = Math.max(blank, c.blank); most = Math.max(most, c.n); w = w && c.widths === widths; a = c; }
    ok(worst < 1.6, 'up again from a jump, past rows not drawn before: to ' + worst.toFixed(1) + ' px');
    ok(blank < 2 && most < 150, 'the view was never left empty (' + blank.toFixed(1) + ' px), and never more than ' + most + ' rows in the page');
    ok(w, 'the columns kept their widths: ' + widths);
    // ---- The ends
    await scroll(p, 1e7); await scroll(p, 1e7); a = await look(p);
    ok(a.last === 't' + (N - 1) && a.blank < 2, 'at the foot, the last track: ' + a.last);
    for(let i = 0; i < 12; i++) await scroll(p, 0);
    a = await look(p); ok(a.first === 't0' && a.top === 0 && a.blank < 2, 'at the top, the first: ' + a.first);

    // ---- A redraw in the background keeps the place; the selection and the keys
    await scroll(p, 9000); a = await look(p);
    for(let i = 0; i < 3; i++){ await p.evaluate(()=> window.__dbg.render ? window.__dbg.render() : window.__dbg.setMode('library')); await sleep(250); }
    let c = await look(p); ok(c.first === a.first && drift(a, c, 0) < 1.6, 'drawn again, the same rows stand where they were: ' + a.first + ', ' + (drift(a, c, 0) || 0).toFixed(1) + ' px');
    const mid = Object.keys(a.seen)[3], rect = await p.evaluate(id=>{ const r = document.querySelector(`tr.lt-row[data-id="${id}"] td.c-album`).getBoundingClientRect(); return {x: r.left + 10, y: r.top + 8}; }, mid);
    await p.mouse.click(rect.x, rect.y); await sleep(500);
    c = await look(p); ok(drift(a, c, 0) < 1.6 && await p.evaluate(id=> document.querySelector(`tr.lt-row[data-id="${id}"]`).classList.contains('selected'), mid), 'a click selects its row, and nothing moves');
    let inView = true, now = +mid.slice(1);
    for(const [key, by, times] of [['ArrowDown', 1, 30], ['ArrowUp', -1, 55]]) for(let i = 0; i < times; i++){
      await p.keyboard.press(key); now += by; await sleep(40);
      const s = await p.evaluate(()=>{ const w = document.getElementById('libTableWrap'), r0 = w.getBoundingClientRect(), h = w.querySelector('thead').getBoundingClientRect().height, r = w.querySelector('tr.lt-row.selected'); if(!r) return null; const b = r.getBoundingClientRect(); return {id: r.dataset.id, ok: b.top >= r0.top + h - 1.5 && b.bottom <= r0.bottom + 1.5}; });
      if(!s || !s.ok || s.id !== 't' + now){ inView = false; console.log('    ', key, i, now, JSON.stringify(s)); break; }
    }
    ok(inView, '30 down and 55 up with the arrow keys: each selects the next track, all of it in view');
    await p.keyboard.press('PageDown'); await sleep(200); c = await look(p); ok(c.blank < 2, 'a page down leaves nothing empty');
    await p.click('th[data-key="length"]'); await sleep(400); await p.click('th[data-key="length"]'); await sleep(400);
    ok(await p.evaluate(()=>{ const w = document.getElementById('libTableWrap').getBoundingClientRect(), r = document.querySelector('tr.lt-row.selected'); if(!r) return false; const b = r.getBoundingClientRect(); return b.top > w.top && b.bottom < w.bottom; }), 'sorted the other way, the selected track is in view');

    // ---- A narrower window, and Wrap off and on
    const wide = (await look(p)).widths;
    await p.setViewport({width: 640, height: 760}); await sleep(500); c = await look(p);
    ok(c.blank < 2 && c.n < 200 && c.widths !== wide, 'a narrower window: drawn again at its own widths, ' + c.widths);
    await p.setViewport({width: 1000, height: 760}); await sleep(500); c = await look(p); ok(c.widths === wide, 'wide again, the same widths as at first: ' + c.widths);
    await p.evaluate(()=> document.getElementById('wrapNamesToggle').click()); await sleep(500);
    ok(await p.evaluate(()=> new Set([...document.querySelectorAll('tr.lt-row')].map(r=> r.offsetHeight)).size === 1 && !document.querySelector('#libTableWrap colgroup')), 'Wrap off: rows of one height, and the widths are the browser\'s again');
    await p.evaluate(()=> document.getElementById('wrapNamesToggle').click()); await sleep(500); c = await look(p); ok(c.blank < 2 && c.n < 150, 'Wrap on again: ' + c.n + ' rows');

    // ---- Edit Playlists
    await p.evaluate(()=>{ window.__dbg.setMode('editing'); }); await sleep(600);
    await clickText(p, '.playlist-row', 'Long'); await sleep(900);
    const ed = await p.evaluate(()=>{ const rows = [...document.querySelectorAll('.item-row.has-row-wave')], r = rows[0], s = r && r.querySelector(':scope > svg.row-wave'); return {rows: rows.length, share: s ? s.getBoundingClientRect().height / r.getBoundingClientRect().height : 0, flex: r ? getComputedStyle(s).position : ''}; });
    await p.screenshot({path: 'shots/tablelong-edit.png'});
    const d2 = (p.metrics ? (await p.metrics()).Documents : 0);
    ok(ed.rows >= 300 && ed.share > 0.36 && ed.share < 0.48 && d2 < 20, 'Edit Playlists: ' + ed.rows + ' rows with a waveform along the foot (' + Math.round(ed.share * 100) + '% of the row), ' + d2 + ' documents');
  } catch(e){ console.log('FAIL', e.message, (e.stack || '').split('\n')[1]); fails++; }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();

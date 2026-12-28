// All settings' "Version to follow" (2.15.004, shell 2.15.1): an app that
// follows the released version or the test one, changed there. Only in an
// app whose shell can (p37_shell_info's channel_switch); asked first, with
// how it ends (the app restarts, or on a phone or tablet closes); Cancel
// changes nothing; the shell is asked after saving; a refusal is said and
// the row shows what still is. The stand-in shell (fake-shell.js) notes
// what it was asked (window.__fakeChannelSets).
//   node channel.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.querySelector('.modal-backdrop.show .modal')?.innerText || '');
const NAME = 'Version to follow';
// The row's value: null when there's no such row, else the option chosen and all of them.
const row = p=> p.evaluate((name)=>{ const tr = [...document.querySelectorAll('.all-settings tbody tr')].find(r=> r.querySelector('.all-name')?.textContent === name); if(!tr) return null; const sl = tr.children[1].querySelector('select'); return {now: sl.options[sl.selectedIndex].textContent, all: [...sl.options].map(o=> o.textContent), about: tr.children[2].textContent}; }, NAME);
const pick = (p, text)=> p.evaluate((name, text)=>{ const tr = [...document.querySelectorAll('.all-settings tbody tr')].find(r=> r.querySelector('.all-name')?.textContent === name); const sl = tr.children[1].querySelector('select'); sl.value = [...sl.options].findIndex(o=> o.textContent === text); sl.dispatchEvent(new Event('change', {bubbles: true})); }, NAME, text);
const sets = p=> p.evaluate(()=> window.__fakeChannelSets || []);
const alerts = [];
async function open(b, shell){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message)); p.on('dialog', d=>{ alerts.push(d.message()); d.dismiss(); });
  await p.evaluateOnNewDocument((src, shell)=>{
    window.__noAutoConverter = true; window.__startJobsMs = 2000;
    if(shell){ window.__fakeShellPages = true; window.__fakeShellChannel = shell.says; window.__fakeShellChannelNow = shell.now; window.__fakeChannelFails = shell.fails; (0, eval)(src); }
  }, SHELL, shell);
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
  await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); await sleep(300);
  await p.evaluate(()=> window.__dbg4.settings()); await sleep(400);
  await clickText(p, '#settingsNav .settings-nav-item', '^All settings$'); await sleep(600);
  return p;
}
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});

  // 1. In a browser, and in an app whose shell can't: no such row.
  let p = await open(b, null);
  ok(await row(p) === null && await p.evaluate(()=> document.querySelectorAll('.all-settings tbody tr').length) > 10, 'in a browser: no "Version to follow" among All settings\' rows');
  await p.close();
  p = await open(b, {says: undefined, now: 'latest'});
  ok(await row(p) === null && await p.evaluate(()=> document.querySelectorAll('.all-settings tbody tr').length) > 10, 'an app with an older shell: no such row either');
  await p.close();

  // 2. An app on the released version (a computer: it restarts).
  p = await open(b, {says: 'restarts', now: 'latest'});
  let r = await row(p);
  ok(r && r.now === 'Released (pujaplayer.com)' && r.all.join('|') === 'Released (pujaplayer.com)|Test (test.pujaplayer.com)', 'an app that can: the row says Released, with Test to choose: ' + JSON.stringify(r && r.all));
  ok(r && /test version gets changes first/.test(r.about), 'and says what the test version is');
  ok(await p.evaluate(()=> !document.getElementById('appVersion').classList.contains('on-test')), 'the top bar doesn\'t show the version, as on the released one');
  await pick(p, 'Test (test.pujaplayer.com)'); await sleep(500);
  let m = await modal(p);
  ok(/follow the test version/.test(m) && /before they have been tried much/.test(m) && /PujaPlayer restarts to change over/.test(m) && /Change and restart/.test(m) && !/This stops/.test(m), 'choosing Test asks first, and says the app restarts: ' + m.replace(/\n/g, ' | ').slice(0, 150));
  ok((await sets(p)).length === 0, 'nothing is asked of the shell before the answer');
  await clickText(p, '.modal button', '^Cancel$'); await sleep(500);
  r = await row(p);
  ok((await sets(p)).length === 0 && r && r.now === 'Released (pujaplayer.com)', 'Cancel: nothing asked, and the row says Released again');
  await pick(p, 'Released (pujaplayer.com)'); await sleep(400);
  ok(!(await modal(p)) && (await sets(p)).length === 0, 'choosing what it is already: no question, nothing asked');
  await pick(p, 'Test (test.pujaplayer.com)'); await sleep(500);
  await clickText(p, '.modal button', '^Change and restart$'); await sleep(900);
  let s = await sets(p);
  ok(s.length === 1 && s[0].channel === 'test', 'Change and restart: the shell is asked for the test channel, once: ' + JSON.stringify(s.map(x=> x.channel)));
  ok(s[0] && /37player\.libraries|37player\.device/.test(s[0].saved), 'after the device\'s record was saved');
  ok(/Changing over/.test(await modal(p)), 'and the page says it is changing over while the app starts again');
  ok(await p.evaluate(()=> /follows the test version from now on; it starts again/.test(JSON.stringify(window.__dlogs.bg()))), 'the log says so');
  await p.close();

  // 3. A phone or tablet on the test version, going back: it closes, and the question says the released one is older.
  p = await open(b, {says: 'closes', now: 'test'});
  r = await row(p);
  ok(r && r.now === 'Test (test.pujaplayer.com)', 'an app on the test version: the row says Test');
  ok(await p.evaluate(()=> document.getElementById('appVersion').classList.contains('on-test')), 'and the top bar shows the version');
  await pick(p, 'Released (pujaplayer.com)'); await sleep(500);
  m = await modal(p);
  ok(/go back to the released version/.test(m) && /older than what is open now/.test(m) && /PujaPlayer closes to change over; open it again afterwards/.test(m) && /Change and close/.test(m), 'going back: the question says it is older, and that the app closes: ' + m.replace(/\n/g, ' | ').slice(0, 170));
  await clickText(p, '.modal button', '^Change and close$'); await sleep(900);
  s = await sets(p);
  ok(s.length === 1 && s[0].channel === 'latest', 'the shell is asked for the released channel');
  await p.close();

  // 4. The shell refuses: said, and the row shows what still is.
  alerts.length = 0;
  p = await open(b, {says: 'restarts', now: 'latest', fails: 'no data folder'});
  await pick(p, 'Test (test.pujaplayer.com)'); await sleep(500);
  await clickText(p, '.modal button', '^Change and restart$'); await sleep(900);
  r = await row(p);
  ok(alerts.some(a=> /couldn't change over \(no data folder\)/.test(a)), 'a refusal is said: ' + JSON.stringify(alerts));
  ok(r && r.now === 'Released (pujaplayer.com)' && !/Changing over/.test(await modal(p)), 'and the row says Released still, with "Changing over…" gone');
  await p.close();

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.log('FAIL (stopped): ' + (e && e.stack || e)); process.exit(1); });

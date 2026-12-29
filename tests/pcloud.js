// Shared libraries on pCloud (2.15.001, shell 2.15.0), in the apps only:
// against a fake pCloud (fake-pcloud.js), the real token.php, and the
// stand-in shell's pCloud commands (fake-shell.js, which mirror pcloud.rs).
// token.php's sign-in there and back (and Deny, a host that isn't pCloud's,
// a place to come back to that isn't the app's); a browser shows pCloud in
// the list and says it needs the app; an app with an older shell says to
// update the app; a library made (its folder and four folders, none left
// when the joining is cancelled, a taken name refused); version 1 saved as
// state/000/000001.json.gz with who and what in a name beside it; a
// recording sent from the file where it lies, a bigger one in pieces (one
// piece failing: carried on from where pCloud says it got to); a second
// device joining and receiving straight onto its disk in pieces; changes
// both ways; two saving at once, and a true tie; the sign-in ended at
// pCloud, another account refused, signing in again; pCloud full; the
// library's folder deleted; a request that never answers has an end;
// History's rows; Free up space; and the stored gzip of an old WebKit.
//   node pcloud.js        (needs the app server from serve.sh on 8861)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), zlib = require('zlib'), {spawn} = require('child_process');
const pcloud = require('./fake-pcloud');
const APP = 'http://localhost:8861/37-player.html', TOKEN = 'http://127.0.0.1:8874/token.php', PC = 'http://127.0.0.1:8873';
const SHELL = fs.readFileSync(path.join(__dirname, 'fake-shell.js'), 'utf8');
const BACK = 'http://127.0.0.1:53123/p37auth';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '');
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modal(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return await modal(p).catch(()=> ''); };
const waitIdle = async (p)=>{ for(let k=0;k<400;k++){ const s = await p.evaluate(()=>({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending()||{audio:{}}).audio).length})); if(s.st!=='syncing' && !s.tr && s.pend===0) return s; await sleep(200); } return 'timeout'; };
const names = p=> p.evaluate(()=>{ const out=[]; (function w(a){ (a||[]).forEach(n=>{ if(n.kind==='playlist') out.push(n.name); if(n.children) w(n.children); }); })(window.__dbg.getRoot().tree); return out.sort().join('|'); });
const openShared = async p=>{ await p.evaluate(()=>{ window.__dbg.setMode('editing'); if(!document.getElementById('settingsPage')) document.getElementById('btnSettings').click(); }); await sleep(400); await p.evaluate(()=> [...document.querySelectorAll('#settingsNav .settings-nav-item')].find(e=> e.textContent === 'Shared library').click()); await sleep(400); };
const settle = async p=>{ for(const x of ['^English$', '^Start a library on this device$','^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); } await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click())); };
const sync = async p=>{ await p.evaluate(()=> window.__dbg3.sync()); return waitIdle(p); };
// The sign-in the shell does in the person's browser: to token.php, on to
// pCloud's approval page, back to token.php with the code, and back to the
// shell's own address, whose "#…" is what the shell hands the page.
async function signInRoad(url){
  let at = url.replace('{return}', encodeURIComponent(BACK));
  for(let i = 0; i < 6; i++){
    const r = await fetch(at, {redirect: 'manual'});
    const to = r.headers.get('location');
    if(!to) return 'p37auth_error=' + encodeURIComponent('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 80));
    if(to.startsWith(BACK)) return to.split('#')[1] || '';
    at = to;
  }
  return 'p37auth_error=lost';
}
// o: {shell: false (a browser), pcloud: false (an app with an older shell), old: true (a WebKit without CompressionStream)}
async function device(b, name, o){
  o = o || {};
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  await p.exposeFunction('__nodeSignIn', signInRoad);
  await p.evaluateOnNewDocument((t, base, o, shell)=>{
    window.__noAutoConverter = true; window.__p37TokenUrl = t; window.__p37PcloudPiece = 256 * 1024; window.__pieceBytes = 256 * 1024; window.__pieceUpMin = 256 * 1024;
    if(o.askMs) window.__p37PcloudAskMs = o.askMs;
    if(o.old){ delete window.DecompressionStream; delete window.CompressionStream; }
    if(o.shell === false) return;
    if(o.pcloud !== false) window.__fakePcloud = {base};
    window.__fakeSignIn = (url)=> window.__nodeSignIn(url);
    (0, eval)(shell);
  }, TOKEN, PC, o, SHELL);
  p.on('pageerror', e=> console.log(name, 'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name, 'ALERT:', d.message()); d.dismiss(); });
  if(process.env.LOGC) p.on('console', m=> console.log(name, 'CONSOLE:', m.text().slice(0, 300)));
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  return p;
}
const toPcloud = async (p)=>{ await p.evaluate(()=> document.getElementById('shJoinOrCreate').click()); await sleep(300); await p.evaluate(()=>{ document.querySelector('input[name=sjWhere][value=pcloud]').click(); document.getElementById('sjNext').click(); }); await sleep(300); };
(async()=>{
  // token.php under PHP, set up for pCloud alone (Google's settings absent: either works without the other)
  const cfgFile = path.join(__dirname, 'syncdata', 'pcloud-config.php');
  fs.mkdirSync(path.dirname(cfgFile), {recursive: true});
  fs.writeFileSync(cfgFile, `<?php\ndefine('PCLOUD_CLIENT_ID', 'pc-test-client');\ndefine('PCLOUD_CLIENT_SECRET', 'pc-test-secret');\ndefine('ALLOWED_ORIGINS', ['http://localhost:8861']);\ndefine('TOKEN_URL', '${TOKEN}');\n`);
  const php = spawn('php', ['-S', '127.0.0.1:8874', '-t', '..'], {cwd: __dirname, env: Object.assign({}, process.env, {P37_GOOGLE_CONFIG: cfgFile, P37_PCLOUD_TOKEN_ENDPOINT: PC + '/oauth2_token', P37_PCLOUD_AUTH_ENDPOINT: PC + '/oauth2/authorize'}), stdio: 'ignore'});
  const g = pcloud.start(8873);
  await sleep(800);
  const lib = (name)=> g.byName(0, name), sub = (name, s)=> g.byName(lib(name).id, s);
  const versions = (name)=> g.children(sub(name, 'state').id).flatMap(b=> g.children(b.id).map(f=> b.name + '/' + f.name)).sort();
  let b = null;
  try{
    // ---- token.php
    {
      const st = await (await fetch(TOKEN + '?op=status')).json();
      ok(st.pcloud === true && st.configured === false, 'token.php: pCloud is set up, Google isn\'t, and each says so by itself: ' + JSON.stringify(st));
      ok((await fetch(TOKEN + '?op=start&return=' + encodeURIComponent(BACK) + '&nonce=abcdefgh12', {redirect: 'manual'})).status === 503, 'token.php: Google\'s sign-in says it isn\'t set up');
      const start = (ret, nonce)=> fetch(TOKEN + '?op=start&for=pcloud&return=' + encodeURIComponent(ret) + '&nonce=' + (nonce || 'abcdefgh12'), {redirect: 'manual'});
      const r = await start(BACK), to = new URL(r.headers.get('location') || 'http://x/');
      ok(r.status === 302 && to.origin + to.pathname === PC + '/oauth2/authorize' && to.searchParams.get('client_id') === 'pc-test-client' && to.searchParams.get('response_type') === 'code' && to.searchParams.get('redirect_uri') === TOKEN && !to.searchParams.has('force_reapprove'), 'token.php: pCloud\'s sign-in goes to its approval page, for a code, to come back here, never asking it to approve afresh: ' + to.pathname + to.search.slice(0, 90));
      ok(!/pc-test-secret/.test(to.href), 'and the secret isn\'t in the address');
      ok((await start('http://127.0.0.1:53123/elsewhere')).status === 400 && (await start('http://evil.example/p37auth')).status === 400 && (await start(BACK, 'short')).status === 400, 'token.php: only the app\'s own address to come back to, and a real nonce');
      const h = await signInRoad(TOKEN + '?op=start&for=pcloud&return={return}&nonce=abcdefgh12');
      const j = /^p37auth=/.test(h) ? JSON.parse(decodeURIComponent(h.slice(8))) : {};
      ok(j.pcloud === 1 && g.tokens.has(j.access_token) && j.hostname === 'api.pcloud.com' && j.nonce === 'abcdefgh12', 'token.php: there and back gives pCloud\'s token, its host and the nonce: ' + h.slice(0, 40));
      ok(g.lastToken.method === 'POST' && g.lastToken.form.client_secret === 'pc-test-secret' && Object.keys(g.lastToken.form).sort().join() === 'client_id,client_secret,code', 'the code was changed for the token by POST, with the secret in the form');
      g.deny = true;
      const d = await signInRoad(TOKEN + '?op=start&for=pcloud&return={return}&nonce=abcdefgh12');
      g.deny = false;
      ok(/^p37auth_error=access_denied/.test(d), 'Deny on pCloud\'s page comes back as an error: ' + d);
      g.sayHost = 'evil.example';
      const e = await signInRoad(TOKEN + '?op=start&for=pcloud&return={return}&nonce=abcdefgh12');
      g.sayHost = null;
      ok(/^p37auth_error=bad_host/.test(e) && g.lastToken.form.code !== undefined, 'a host that isn\'t one of pCloud\'s two is refused before the secret goes anywhere: ' + e);
    }
    b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 120000});
    // ---- a browser: shown in the list, saying it needs the app
    {
      const W = await device(b, 'web', {shell: false}); await settle(W);
      await openShared(W);
      await W.evaluate(()=> document.getElementById('shJoinOrCreate').click()); await sleep(300);
      const r = await W.evaluate(()=>{ const i = document.querySelector('input[name=sjWhere][value=pcloud]'); return {there: !!i, off: i && i.disabled, text: i && i.closest('label').innerText, order: [...document.querySelectorAll('input[name=sjWhere]')].map(x=> x.value).join(), checked: document.querySelector('input[name=sjWhere]:checked').value}; });
      ok(r.there && r.off && /pCloud/.test(r.text) && /app only, not in a browser/.test(r.text), 'in a browser pCloud is in the list, not to be chosen, saying it needs the app: ' + (r.text || '').replace(/\n/g, ' | '));
      ok(r.order === 'server,gdrive,pcloud' && r.checked === 'server', 'after the join code and Google Drive, which stay first');
      await W.screenshot({path: 'shots/pcloud-in-browser.png'});
      ok(await W.evaluate(()=> window.__pcloud.failText(Object.assign(new Error('x'), {needsApp: true}))) === 'pCloud works in the PujaPlayer app only, not in a browser.', 'a pCloud library met in a browser says the same, not "wrong join code"');
      await W.close();
    }
    // ---- an app with an older shell
    {
      const O = await device(b, 'old', {pcloud: false}); await settle(O);
      await openShared(O);
      await O.evaluate(()=> document.getElementById('shJoinOrCreate').click()); await sleep(300);
      const r = await O.evaluate(()=>{ const i = document.querySelector('input[name=sjWhere][value=pcloud]'); return {off: i && i.disabled, text: i && i.closest('label').innerText}; });
      ok(r.off && /Update the app to use pCloud\./.test(r.text), 'an app with a shell before 2.15: "Update the app to use pCloud."');
      ok(!(await O.evaluate(()=> (window.__fakeShellCalls || []).some(c=> /pcloud/.test(c)))), 'and the older shell is asked nothing about pCloud');
      await O.close();
    }
    // ---- A: a library, then onto pCloud
    const A = await device(b, 'A'); await settle(A);
    await A.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
    const tone = fs.readFileSync(path.join(__dirname, 'fixtures', 'tone.mp3')), starter = fs.readFileSync(path.join(__dirname, 'fixtures', 'starter.mp3'));
    await A.evaluate((files)=>{ const list = files.map(([rel,b64])=>{ const f = new File([Uint8Array.from(atob(b64), c=>c.charCodeAt(0))], rel.split('/').pop(), {type: 'audio/mpeg'}); Object.defineProperty(f,'webkitRelativePath',{value: rel}); return f; }); window.__dbg.bulkImportFolder(list); }, [['Pujas/Tone.mp3', tone.toString('base64')], ['Pujas/Long one.mp3', starter.toString('base64')]]);
    await sleep(2500); await A.evaluate(()=>{ const b=[...document.querySelectorAll('.modal .btn.primary')].pop(); b && b.click(); }); await sleep(4000);
    await A.evaluate(()=> document.querySelectorAll('.modal [data-close], .modal .btn.primary').forEach(b=>b.click())); await sleep(500);
    const all = await names(A), libN = await A.evaluate(()=> window.__dbg.getRoot().library.length);
    console.log('A playlists:', all, '| tracks:', libN);
    ok(libN === 2, 'A has two recordings to share');
    await openShared(A);
    await toPcloud(A);
    let sec = await modal(A);
    ok(/Use pCloud…/.test(sec) && /own folder in your pCloud/.test(sec) && /press Allow/.test(sec) && !/Google/.test(sec) && !/Join code/i.test(sec), 'choosing pCloud shows only its part, in its own words: ' + sec.slice(0, 160).replace(/\n/g, ' | '));
    await A.screenshot({path: 'shots/pcloud-step-two.png'});
    await A.evaluate(()=> document.getElementById('sjGo').click());
    let m = await waitModal(A, /PujaPlayer libraries on pCloud/);
    ok(/PujaPlayer libraries on pCloud/.test(m) && /no PujaPlayer libraries in this pCloud/.test(m) && /Signed in as centre@example\.org/.test(m), 'back from signing in: pCloud\'s chooser, nothing there yet, the account named');
    await A.screenshot({path: 'shots/pcloud-chooser-empty.png'});
    ok(g.lastAuth && g.lastAuth.response_type === 'code', 'the sign-in went by the shell, to token.php and pCloud\'s page');
    // Making one and backing out at the last step: its empty folders go.
    await A.evaluate(()=>{ document.getElementById('drName').value = 'Chicken'; document.getElementById('drDevice').value = 'Laptop'; document.getElementById('drGo').click(); });
    let backedOut = false;
    for(let k=0; k<60 && !backedOut; k++){ if(await A.evaluate(()=> [...document.querySelectorAll('.modal button')].some(b=> /^Do it now$/.test(b.textContent.trim())))){ ok(!!lib('Chicken') && ['state','audio','artwork','peaks'].every(s=> sub('Chicken', s)), 'a new library is a folder named as the library, with its four folders'); backedOut = await clickText(A, '.modal button', '^Cancel$'); } else await sleep(250); }
    await sleep(1500);
    ok(backedOut && !lib('Chicken') && g.children(0).length === 0, 'a new pCloud library whose joining was cancelled leaves nothing behind');
    ok(!(await A.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary)), 'and this device isn\'t joined');
    // A folder of the person's own with that name: not taken for a library, not touched.
    { const mine = {id: 9001, folder: true, name: 'IKRC', parent: 0, created: Date.now()}; g.nodes.set(9001, mine); g.nodes.set(9002, {id: 9002, folder: false, name: 'notes.txt', parent: 9001, data: Buffer.from('mine'), created: Date.now()}); }
    await openShared(A); await toPcloud(A);
    await A.evaluate(()=> document.getElementById('sjGo').click());
    m = await waitModal(A, /PujaPlayer libraries on pCloud/);
    ok(/no PujaPlayer libraries/.test(m), 'a folder there that isn\'t a library isn\'t listed as one');
    await A.evaluate(()=>{ document.getElementById('drName').value = 'IKRC'; document.getElementById('drDevice').value = 'Laptop'; document.getElementById('drGo').click(); });
    await sleep(1500);
    ok(/already has a folder called “IKRC”/.test(await A.evaluate(()=> document.getElementById('drMsg')?.textContent || '')) && g.children(9001).length === 1, 'a name that\'s taken there is refused, and that folder left as it was');
    g.nodes.delete(9002); g.nodes.delete(9001);
    await A.evaluate(()=>{ document.getElementById('drName').value = 'IKRC / Sound'; document.getElementById('drGo').click(); });
    for(let k=0; k<60; k++){ if(await clickText(A, '.modal button', '^Do it now$')) break; await sleep(250); }
    await sleep(1000); console.log('A:', JSON.stringify(await waitIdle(A)));
    const cfgA = await A.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary);
    const L = 'IKRC - Sound';
    ok(cfgA && cfgA.kind === 'pcloud' && cfgA.folderId && g.tokens.has(cfgA.token) && cfgA.host === 'api.pcloud.com' && cfgA.code === 'pcloud ' + cfgA.folderId, 'A is in a pCloud library, its sign-in and host kept here');
    ok(cfgA.account === 'centre@example.org', 'and remembers whose pCloud it is: ' + cfgA.account);
    ok(!!lib(L) && String(lib(L).id) === String(cfgA.folderId), 'the folder is named as the library, a "/" in the name made "-": ' + g.children(0).map(n=> n.name).join(', '));
    let vs = versions(L);
    ok(vs.includes('000/000001.json.gz') && vs.filter(n=> /\.json\.gz$/.test(n)).length === 1, 'version 1 saved as state/000/000001.json.gz: ' + vs.join(' '));
    const note = vs.find(n=> /^000\/000001\.c\./.test(n));
    const said = note ? JSON.parse(Buffer.from(note.split('.')[2], 'base64url').toString()) : {};
    ok(said.by === 'Laptop', 'who saved it is in the name of a small file beside it: ' + JSON.stringify(said));
    const v1 = g.byName(g.byName(sub(L, 'state').id, '000').id, '000001.json.gz');
    const doc1 = JSON.parse(zlib.gunzipSync(v1.data).toString());
    ok(doc1.tracks.length === 2, 'and it is real gzip of the library\'s list (' + doc1.tracks.length + ' tracks)');
    const audio = g.children(sub(L, 'audio').id);
    ok(audio.length === 2 && audio.some(f=> f.data.equals(tone)) && audio.some(f=> f.data.equals(starter)), `both recordings are in pCloud, byte for byte (${audio.map(f=> f.data.length).join(', ')})`);
    const calls = await A.evaluate(()=> window.__fakePcloudCalls.map(c=> ({cmd: c.cmd, method: c.method, root: c.root, sent: c.sent, start: c.start, end: c.end})));
    const audioPuts = calls.filter(c=> c.cmd === 'p37_pcloud_put' && c.root);
    ok(audioPuts.length >= 6 && audioPuts.every(c=> c.sent <= 256 * 1024), 'the recordings went from the files where they lie, read by the shell, none through the page (' + audioPuts.length + ' requests)');
    ok(calls.some(c=> c.method === 'upload_create') && calls.filter(c=> c.method === 'upload_write').length >= 5 && calls.some(c=> c.method === 'upload_save'), 'the one over a piece\'s size went up in pieces (' + calls.filter(c=> c.method === 'upload_write').length + ')');
    ok(g.children(sub(L, 'peaks').id).length === 2, 'and their waveforms');
    ok(g.asked.every(a=> !/access_token|auth=/.test(a)), 'no request carried the sign-in in its address');
    await A.evaluate(()=> window.__logs.send(true)); await sleep(800);
    ok(sub(L, 'logs') && g.children(sub(L, 'logs').id).some(f=> /^Laptop-[0-9a-f]{6}-background\.txt$/.test(f.name)), 'this device\'s log goes into a "logs" folder of the library');
    await openShared(A);
    for(let k = 0; k < 20; k++){ if(await A.evaluate(()=> /used/.test(document.getElementById('shDriveSpace')?.textContent || ''))) break; await sleep(250); }
    sec = await A.evaluate(()=> document.getElementById('settingsBody')?.innerText || '');
    ok(/Stored in the pCloud of centre@example\.org/.test(sec) && /pCloud: [\d.]+ MB of 10(\.\d+)? GB used \(0%\)/.test(sec) && /Free up space/.test(sec), 'Settings says whose pCloud, how full it is, and offers Free up space: ' + (/pCloud: [^\n]*/.exec(sec) || [sec.slice(0, 200)])[0]);
    ok(!/Offerings/.test(sec) && !/join code that only reads/i.test(sec), 'and offers neither offerings from the cloud nor a reading join code, which pCloud can\'t do');
    await A.screenshot({path: 'shots/pcloud-settings.png'});
    await A.evaluate(()=> document.getElementById('settingsClose')?.click());
    // ---- B: joins from the welcome, in a WebKit without (De)CompressionStream
    const B = await device(b, 'B', {old: true});
    await clickText(B, '.modal button', '^English$'); await sleep(400);
    await B.evaluate(()=> window.__joinFromWelcome()); await sleep(400);
    await B.evaluate(()=>{ document.querySelector('input[name=sjWhere][value=pcloud]').click(); document.getElementById('sjNext').click(); }); await sleep(300);
    await B.evaluate(()=> document.getElementById('sjGo').click());
    m = await waitModal(B, /PujaPlayer libraries on pCloud/);
    ok(await B.evaluate((L)=> [...document.getElementById('drLib').options].map(o=> o.textContent).join('|') === L + '|Make a new library on pCloud' && document.getElementById('drNewBox').style.display === 'none', L), 'B, signed in, sees the library in the chooser, then Make a new library');
    await B.screenshot({path: 'shots/pcloud-chooser.png'});
    await B.evaluate(()=>{ document.getElementById('drDevice').value = 'iPad'; document.getElementById('drGo').click(); });
    for(let k=0; k<60; k++){ if(await clickText(B, '.modal button', '^Do it now$') || await B.evaluate(()=> window.__radio('^Use the shared library here'))) break; await sleep(250); }
    await sleep(1000); console.log('B:', JSON.stringify(await waitIdle(B)));
    await B.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
    ok(await names(B) === all, 'B has the library: ' + await names(B));
    ok(g.tokens.has(cfgA.token) && !g.lastAuth.force_reapprove, 'B signing in left A signed in: pCloud isn\'t asked to approve afresh, which ends the sign-ins before it');
    const got = await B.evaluate(async()=>{ const out = []; for(const t of window.__dbg.getRoot().library){ const r = await window.__wk.stored(t.id).catch(()=> null); out.push(r ? r.read : 0); } return out.sort((a, b)=> a - b); });
    ok(JSON.stringify(got) === JSON.stringify([tone.length, starter.length]), 'B received both recordings whole: ' + got.join(', '));
    const gets = await B.evaluate(()=> window.__fakePcloudCalls.filter(c=> c.cmd === 'p37_pcloud_get' && c.root).map(c=> ({start: c.start, at: c.at, bytes: c.bytes})));
    ok(gets.length >= 6 && gets.every(c=> c.at === c.start && c.bytes <= 256 * 1024), 'each straight onto its disk by the shell, a piece at a time, each piece saying the file\'s size before it (' + gets.length + ' pieces)');
    ok(await B.evaluate(()=> window.__dbg.getRoot().library.every(t=> t.peaks && t.peaks.length)), 'and their waveforms');
    // ---- changes both ways
    await B.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id:'pB', kind:'playlist', name:'From iPad', order:9, items:[]}); await window.__dbg.saveState(); });
    await sync(B); await sync(A);
    ok(/From iPad/.test(await names(A)), 'a playlist made on B reaches A');
    const v2 = versions(L).filter(n=> /\.json\.gz$/.test(n)).pop(), v2f = g.byName(g.byName(sub(L, 'state').id, '000').id, v2.split('/')[1]);
    ok(JSON.parse(zlib.gunzipSync(v2f.data).toString()).tracks.length === 2, 'B, with no CompressionStream, saved real gzip all the same (' + v2 + ', ' + v2f.data.length + ' bytes)');
    ok(await B.evaluate(()=> window.__pcloud.gz('Death comes to us all. '.repeat(9000))) > 0, 'the stored gzip reads back, over more than one block');
    // ---- both save at the same moment
    await A.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id:'pA2', kind:'playlist', name:'A at once', order:10, items:[]}); await window.__dbg.saveState(); });
    await B.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id:'pB2', kind:'playlist', name:'B at once', order:11, items:[]}); await window.__dbg.saveState(); });
    await Promise.all([A.evaluate(()=> window.__dbg3.sync()), B.evaluate(()=> window.__dbg3.sync())]);
    await waitIdle(A); await waitIdle(B);
    for(let i = 0; i < 2; i++){ await sync(A); await sync(B); }
    const nA = await names(A), nB = await names(B);
    ok(nA === nB && /A at once/.test(nA) && /B at once/.test(nA), 'saving at the same moment: both changes kept, A and B agree: ' + nA);
    // ---- a true tie, and two that chose different numbers
    const tie = await A.evaluate(async()=>{
      const cur = await window.__pcloud.fetch({op: 'state'}); const v = parseInt(cur.headers.get('X-Version'), 10);
      const doc = JSON.stringify(window.__pcloud.doc());
      const rs = await Promise.all([window.__pcloud.fetch({op: 'state', base: String(v)}, {method: 'POST', headers: {}, body: doc}), window.__pcloud.fetch({op: 'state', base: String(v)}, {method: 'POST', headers: {}, body: doc})]);
      return {v, statuses: rs.map(r=> r.status).sort()};
    });
    ok(JSON.stringify(tie.statuses) === '[200,409]' || JSON.stringify(tie.statuses) === '[409,409]', 'two saves at version ' + tie.v + ' at once: at most one stands: ' + tie.statuses);
    vs = versions(L).filter(n=> /json/.test(n) && !/\.c\./.test(n));
    ok(vs.filter(n=> n.includes(String(tie.v + 1).padStart(6, '0'))).length <= 1 && !vs.some(n=> /\(\d+\)/.test(n)), 'and no second file of that number is left: ' + vs.slice(-3).join(' '));
    const fork = await A.evaluate(async()=>{
      const cur = await window.__pcloud.fetch({op: 'state'}); const v = parseInt(cur.headers.get('X-Version'), 10);
      const doc = JSON.stringify(window.__pcloud.doc());
      const rs = await Promise.all([window.__pcloud.fetch({op: 'state', base: String(v)}, {method: 'POST', headers: {}, body: doc}), window.__pcloud.fetch({op: 'state', base: String(v), next: String(v + 5)}, {method: 'POST', headers: {}, body: doc})]);
      const now = parseInt((await window.__pcloud.fetch({op: 'state'})).headers.get('X-Version'), 10);
      return {v, statuses: rs.map(r=> r.status), now};
    });
    ok(fork.statuses.filter(s=> s === 200).length <= 1 && fork.statuses.every(s=> s === 200 || s === 409), 'two saves from version ' + fork.v + ' with different numbers: not both stand (' + fork.statuses + '; newest now ' + fork.now + ')');
    vs = versions(L).filter(n=> /json\.gz$/.test(n)).map(n=> parseInt(n.split('/')[1], 10));
    ok(vs.filter(n=> n > fork.v).length <= 1, 'so at most one version above ' + fork.v + ' exists: ' + vs.filter(n=> n > fork.v));
    await sync(A); await sync(B); await sync(A);
    // ---- History
    const hist = await A.evaluate(async()=> (await window.__pcloud.fetch({op: 'history'})).json());
    ok(hist.length >= 4 && hist[0].version > hist[1].version && hist.some(r=> r.by === 'Laptop') && hist.some(r=> r.by === 'iPad') && hist.some(r=> r.what && Object.keys(r.what).length), 'History\'s rows: newest first, who saved each and what it changed, from the names alone (' + hist.length + ' rows)');
    const ch = await A.evaluate(async()=> (await window.__pcloud.fetch({op: 'changes', since: '0'})).json());
    ok(ch.kept.length === hist.length && Object.keys(ch.versions).length >= 2, 'and what each version changed, for History\'s search (' + Object.keys(ch.versions).length + ' of ' + ch.kept.length + ' versions)');
    // ---- a piece fails on its way up: carried on from where pCloud says
    {
      const big = Buffer.alloc(900 * 1024); for(let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 255;
      await A.evaluate(async (b64)=>{
        // a file on the stand-in disk, in the libraries' folder, read where it lies
        let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('fake-shell', {create: true});
        for(const x of ['Music', '37 Player Libraries']) d = await d.getDirectoryHandle(x, {create: true});
        const w = await (await d.getFileHandle('big.bin', {create: true})).createWritable(); await w.write(Uint8Array.from(atob(b64), c=> c.charCodeAt(0))); await w.close();
      }, big.toString('base64'));
      const before = await A.evaluate(()=> window.__fakePcloudCalls.length);
      g.loseNext('upload_write');
      const r = await A.evaluate(()=> window.__pcloud.sendFile('place', 'big.bin', 'big.test')).catch(e=> ({error: String(e)}));
      const these = await A.evaluate((n)=> window.__fakePcloudCalls.slice(n).map(c=> c.method + (c.params.uploadoffset != null ? '@' + c.params.uploadoffset : '')), before);
      const up = g.byName(sub(L, 'audio').id, 'big.test');
      ok(r.answer && r.answer.stored && up && up.data.equals(big), 'a 900 KB file in four pieces, the first one\'s answer lost: all of it arrives, byte for byte');
      ok(these.filter(c=> c === 'upload_write@0').length === 1 && these.includes('upload_info') && these.includes('upload_write@262144'), 'the lost piece wasn\'t sent again: pCloud was asked how much it had, and sending carried on from there: ' + these.join(' '));
      ok(JSON.stringify(r.progress) === JSON.stringify([262144, 524288, 786432, 921600]), 'and the status bar was told how much had gone: ' + JSON.stringify(r.progress));
      ok((await A.evaluate(()=> window.__pcloud.sendFile('place', 'big.bin', 'big.test'))).answer.exists === true, 'a file that is there already isn\'t sent again');
      g.nodes.delete(up.id); await A.evaluate(()=> window.__pcloud.forget());
    }
    // ---- the sign-in ended at pCloud (the app unlinked there)
    g.unlink();
    await A.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id:'pA3', kind:'playlist', name:'After unlinking', order:12, items:[]}); await window.__dbg.saveState(); });
    await A.evaluate(()=> window.__dbg3.sync()); await sleep(1500);
    await openShared(A);
    const again = await A.evaluate(()=>{ const r = document.getElementById('shDriveAgainRow'); return r && r.style.display !== 'none' && r.innerText; });
    const st = await A.evaluate(()=> document.getElementById('shStatus').textContent);
    ok(again === 'Sign in to pCloud again' && /pCloud needs you to sign in again/.test(st), 'unlinked at pCloud: Settings says so and offers "Sign in to pCloud again": ' + st);
    ok(await A.evaluate(()=> document.getElementById('btnBackup').textContent) === 'Sign in to pCloud', 'and the top bar says "Sign in to pCloud", not "In sync"');
    await A.screenshot({path: 'shots/pcloud-signin-again.png'});
    g.account = 'someone@example.com';
    await A.evaluate(()=> document.getElementById('shDriveAgain').click());
    m = await waitModal(A, /A different pCloud account/);
    ok(/A different pCloud account/.test(m) && /centre@example\.org/.test(m) && /someone@example\.com/.test(m), 'another account: it says whose pCloud the library is in and who signed in: ' + m.replace(/\n/g, ' | ').slice(0, 170));
    await clickText(A, '.modal button', '^Cancel$'); await sleep(500);
    const afterWrong = await A.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary);
    ok(afterWrong.account === 'centre@example.org' && afterWrong.token === cfgA.token, 'and keeps nothing from that sign-in');
    g.account = 'centre@example.org';
    await openShared(A);
    await A.evaluate(()=> document.getElementById('shDriveAgain').click()); await sleep(2500);
    await A.evaluate(()=> document.getElementById('settingsClose')?.click());
    await sync(A);
    const cfgA2 = await A.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary);
    ok(cfgA2.token !== cfgA.token && g.tokens.has(cfgA2.token) && await A.evaluate(()=> window.__dbg3.status().state) !== 'error', 'signed in again: a new token, and it syncs');
    // (B's sign-in ended too: it signs in again)
    await B.evaluate(()=> window.__dbg3.sync()); await sleep(1500);
    await openShared(B); await B.evaluate(()=> document.getElementById('shDriveAgain').click()); await sleep(2500);
    await B.evaluate(()=> document.getElementById('settingsClose')?.click());
    await sync(B);
    ok(/After unlinking/.test(await names(B)), 'and the change made meanwhile reaches B');
    // ---- pCloud full
    g.full = true;
    await A.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree.push({id:'pA4', kind:'playlist', name:'When full', order:13, items:[]}); await window.__dbg.saveState(); });
    await A.evaluate(()=> window.__dbg3.sync()); await sleep(2000);
    const fullMsg = await A.evaluate(()=> window.__dbg3.status().message || '');
    ok(/The pCloud of centre@example\.org is full/.test(fullMsg), 'pCloud full: it says whose pCloud is full, not this device: ' + fullMsg.slice(0, 90));
    g.full = false;
    await A.evaluate(()=> window.__dbg3.sync({force: true})); await waitIdle(A); await sync(A); await sync(B);
    ok(/When full/.test(await names(B)), 'and once there is room it goes by itself');
    // ---- a request that never answers has an end
    {
      // (One recording answers as a web page would, a Wi-Fi's sign-in page say, at the recording's own size: 2.15.006.)
      const victim = g.children(sub(L, 'audio').id).find(f=> f.data.equals(tone)), real = victim.data;
      victim.data = Buffer.concat([Buffer.from('\ufeff \n<!DOCTYPE html>\n<html><head><title>Sign in to the Wi-Fi</title></head><body>'), Buffer.alloc(real.length)]).subarray(0, real.length);
      const C = await device(b, 'C', {askMs: 2500});
      await clickText(C, '.modal button', '^English$'); await sleep(400);
      await C.evaluate(()=> window.__joinFromWelcome()); await sleep(400);
      await C.evaluate(()=>{ document.querySelector('input[name=sjWhere][value=pcloud]').click(); document.getElementById('sjNext').click(); }); await sleep(300);
      await C.evaluate(()=> document.getElementById('sjGo').click());
      await waitModal(C, /PujaPlayer libraries on pCloud/);
      await C.evaluate(()=>{ document.getElementById('drDevice').value = 'Phone'; document.getElementById('drGo').click(); });
      for(let k=0; k<60; k++){ if(await clickText(C, '.modal button', '^Do it now$') || await C.evaluate(()=> window.__radio('^Use the shared library here'))) break; await sleep(250); }
      await sleep(1000); await waitIdle(C);
      await C.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
      {
        const log = ()=> C.evaluate(()=> JSON.stringify(window.__dlogs.bg()));
        let lines = ''; for(let k = 0; k < 80; k++){ lines = await log(); if(/a web page came in place of the recording/.test(lines)) break; await sleep(250); }
        const left = await C.evaluate(()=> Object.keys((window.__dbg3.pending() || {}).audio || {}).length);
        ok(/couldn't receive [^"]*a web page came in place of the recording/.test(lines) && left === 1, 'a web page in place of a recording isn\'t kept: the log says so and the track still waits (' + left + ' to come)');
        victim.data = real;
        await C.evaluate(()=> window.__dbg3.sync({force: true}));
        let now = 1; for(let k = 0; k < 120; k++){ now = await C.evaluate(()=> Object.keys((window.__dbg3.pending() || {}).audio || {}).length); if(!now) break; await sleep(250); }
        ok(now === 0, 'and the real recording comes at the next round');
        const wrong = await C.evaluate(async()=>{ const page = new Blob(['<html><body>Sign in</body></html>']), mp3 = new Blob([new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64])]), xml = new Blob(['<?xml version="1.0"?><x/>']); return [await window.__pcloud.wrong(page), await window.__pcloud.wrong(mp3), await window.__pcloud.wrong(xml)]; });
        ok(wrong[0] === true && wrong[1] === false && wrong[2] === false, 'a web page is never sent on or exported as a recording; an MP3\'s start, or other text, isn\'t taken for one: ' + JSON.stringify(wrong));
        await waitIdle(C);
      }
      await C.evaluate(()=>{ window.__fakePcloudHold = (cmd)=> cmd === 'p37_pcloud_ask'; });
      const t0 = Date.now();
      await C.evaluate(()=> window.__dbg3.sync({force: true}));
      let held = null;
      for(let k = 0; k < 60; k++){ held = await C.evaluate(()=> window.__dbg3.status()); if(held.state === 'error') break; await sleep(250); }
      const took = Date.now() - t0;
      ok(held.state === 'error' && took < 9000 && /Offline|reach|connection/i.test(held.message || ''), 'a call to the shell that never answers ends by the page\'s own clock (' + took + ' ms), and reads as no connection: ' + (held.message || '').slice(0, 70));
      await C.evaluate(()=>{ window.__fakePcloudHold = null; });
      await C.evaluate(()=> window.__dbg3.sync({force: true})); await waitIdle(C);
      ok(await C.evaluate(()=> window.__dbg3.status().state) !== 'error' && await names(C) === await names(A), 'and the next round goes through');
      // ---- the library's folder deleted at pCloud
      await C.close();
    }
    // ---- Free up space
    {
      const before = versions(L).length;
      const plan = await A.evaluate(async()=>{ const p = await window.__pcloud.plan(0); return p && {versions: p.versions.map(f=> f.name), files: p.files.length, bytes: p.bytes}; });
      const newest = versions(L).filter(n=> /json\.gz$/.test(n)).pop().split('/')[1];
      ok(plan && plan.versions.length >= 4 && !plan.versions.includes(newest) && plan.files === 0, 'Free up space, current version only: every earlier version and its note, never the newest, no file a version names (' + plan.versions.length + ' of ' + before + ')');
      await openShared(A);
      await A.evaluate(()=> [...document.querySelectorAll('#shDriveSpace button')].find(x=> /Free up space/.test(x.textContent)).click()); await sleep(400);
      await A.evaluate(()=> document.querySelector('input[name=tidyDays][value="0"]').click());
      for(let k = 0; k < 40; k++){ if(await A.evaluate(()=> !document.getElementById('tidyGo').disabled)) break; await sleep(250); }
      await A.evaluate(()=> document.getElementById('tidyGo').click());
      for(let k = 0; k < 60; k++){ if(versions(L).filter(n=> /json\.gz$/.test(n)).length === 1) break; await sleep(250); }
      await sleep(1000); await waitIdle(A);
      vs = versions(L);
      ok(vs.filter(n=> /json\.gz$/.test(n)).length === 1 && vs.some(n=> n.endsWith(newest)) && g.children(sub(L, 'audio').id).length === 2, 'done from Settings: one version left, the recordings untouched: ' + vs.join(' '));
      await A.evaluate(()=> document.getElementById('settingsClose')?.click());
      await sync(B);
      ok(await B.evaluate(()=> window.__dbg3.status().state) !== 'error', 'and the other device goes on syncing');
    }
    // ---- a library kept somewhere this page doesn't know (2.15.006): left alone, and never "gone back"
    {
      const was = await B.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary);
      const asked = []; const onReq = r=>{ if(/[?&]op=/.test(r.url())) asked.push(r.url()); }; B.on('request', onReq);
      await waitIdle(B); await sleep(1500); // (the round before has ended, and what follows it)
      await B.evaluate((cfg)=> window.__moved.setShared(Object.assign({}, cfg, {kind: 'starcloud'})), was);
      const calls0 = await B.evaluate(()=> (window.__fakePcloudCalls || []).length);
      await B.evaluate(()=> window.__dbg3.sync({force: true})); await sleep(2000);
      const st = await B.evaluate(()=> window.__dbg3.status()), dlg = await modal(B);
      ok(st.state === 'error' && /kept somewhere this version of PujaPlayer doesn't know/.test(st.message || '') && /Update PujaPlayer/.test(st.message || ''), 'a library kept somewhere this page doesn\'t know: it says to update PujaPlayer: ' + (st.message || '').slice(0, 100));
      const since = await B.evaluate((n)=> (window.__fakePcloudCalls || []).slice(n).map(c=> c.cmd + ' ' + (c.method || '')), calls0);
      ok(!/gone back/.test(dlg) && asked.length === 0 && since.length === 0, 'never "gone back", and nothing is asked of a server, the page\'s own address or pCloud (' + asked.length + ' requests; ' + since.join(', ') + '; ' + dlg.slice(0, 60).replace(/\n/g, ' | ') + ')');
      B.off('request', onReq);
      await B.evaluate((cfg)=> window.__moved.setShared(cfg), was);
      await sync(B);
      ok(await B.evaluate(()=> window.__dbg3.status().state) !== 'error', 'and with its kind known again it syncs as before');
    }
    // ---- the library's folder deleted at pCloud
    {
      const kids = (id)=> g.children(id).forEach(n=>{ kids(n.id); g.nodes.delete(n.id); });
      kids(lib(L).id); g.nodes.delete(lib(L).id);
      await A.evaluate(()=> window.__pcloud.forget());
      await A.evaluate(()=> window.__dbg3.sync({force: true})); await sleep(2000);
      const gone = await A.evaluate(()=> window.__dbg3.status().message || '');
      ok(/folder is no longer in this pCloud/.test(gone), 'the library\'s folder deleted at pCloud: it says so, and how to get it back: ' + gone.slice(0, 80));
      ok(await A.evaluate(()=> window.__dbg.getRoot().library.length) === 2 && /A at once/.test(await names(A)), 'and nothing here was removed');
    }
  }catch(err){ console.log('FAIL (stopped):', err && err.stack || err); fails++; }
  finally{ if(b) await b.close(); php.kill(); g.close(); }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

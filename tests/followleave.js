// A followed library let go of its offering (2.17.013; docs/notes/google-drive.md,
// "Letting go"), against a fake Google (fake-google.js) and the real token.php.
// A giver's Drive library offers a folder; a taker follows it. Disconnect,
// asked from its dialog and from Settings: cancelled, nothing changes; with
// a recording still to come, that one arrives all the same; pressed, the
// library is an ordinary one, edited here, the same after a start, and also
// when the device's list still names the offering. Nothing is looked for
// any more. Joined to the giver's own shared library, nothing is fetched or
// sent: the tracks are the same ones. Followed again: a new library. An
// edition that is being read as Disconnect is pressed doesn't come in. The
// offering no longer there: only a press lets go. Turned off: by itself,
// at a look, and at a start where a version before had noted it.
//   node followleave.js   (needs the app server from serve.sh on 8861)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), {spawn} = require('child_process');
// "02 loud.mp3" as make-fixtures.sh made it here: its size differs by the ffmpeg that made it (LOUD_BYTES where this was written; not on GitHub's, 24 Dec 2026).
const LOUD_BYTES = fs.statSync(path.join(__dirname, 'www', 'ovt', 'M', 'Art', 'Alb', '02 loud.mp3')).size;
const google = require('./fake-google');
const APP = 'http://localhost:8861/37-player.html', TOKEN = 'http://127.0.0.1:8871/token.php', DRIVE = 'http://127.0.0.1:8872';
const SITE2 = 'http://localhost:8862', LINK_BASE = SITE2 + '/offering';
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modal = p=> p.evaluate(()=> document.getElementById('modalBackdrop')?.classList.contains('show') ? (document.querySelector('.modal')?.innerText || '') : '').catch(()=> '');
const waitFor = async (p, fn, ms, arg)=>{ for(let k=0; k<ms/200; k++){ try{ if(await p.evaluate(fn, arg)) return true; }catch(err){} await sleep(200); } return false; };
const waitModal = async (p, re, ms)=>{ for(let k=0; k<(ms||15000)/200; k++){ const m = await modal(p); if(re.test(m)) return m; await sleep(200); } return await modal(p); };
const waitIdle = async (p)=>{ for(let k=0;k<400;k++){ const s = await p.evaluate(()=>({st: window.__dbg3.status().state, tr: window.__dbg3.status().transfer, pend: Object.keys((window.__dbg3.pending()||{audio:{}}).audio).length})); if((s.st==='idle'||s.st==='error') && !s.tr && !s.pend) return s; await sleep(250); } return 'timeout'; };
const base = 'www/ovt'; const files = [];
(function walk(d){ for(const n of fs.readdirSync(d)){ const f = path.join(d,n); if(fs.statSync(f).isDirectory()) walk(f); else files.push([path.relative(base,f), fs.readFileSync(f).toString('base64')]); } })(base);
const EXTRA = fs.readFileSync(path.join(base, 'M/Art/Alb/01 lp.mp3')).subarray(0, 600000); // a third recording: the start of the first
files.push(['M/Art/Alb/03 extra.mp3', EXTRA.toString('base64')]);
async function device(b, name){
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
  await p.evaluateOnNewDocument((t, d, l)=>{ window.__noAutoConverter = true; window.__p37TokenUrl = t; window.__p37DriveApi = d; window.__p37OfferingBase = l; window.__p37DriveKey = 'test-key'; window.__p37DriveChunk = 64 * 1024; window.__noHeadsUp = true; window.__pressWaitMs = 6000; window.__followLookStartMs = 700; window.__offerPauseMs = 30; }, TOKEN, DRIVE, LINK_BASE);
  p.on('pageerror', e=> console.log(name, 'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name, 'ALERT:', d.message()); d.dismiss(); });
  await p.goto(APP, {waitUntil: 'networkidle0'}); await sleep(700);
  return p;
}
// The taker: no sign-in of any kind; it reads with the key.
async function taker(b, name, url){
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage(); await p.setViewport({width: 1300, height: 900});
  await p.evaluateOnNewDocument((d, l)=>{ window.__noAutoConverter = true; window.__p37DriveApi = d; window.__p37DriveKey = 'test-key'; window.__p37OfferingBase = l; window.__pressWaitMs = 6000; window.__nextReadyMs = 300; window.__playableCheckMs = 600000; window.__followLookStartMs = 700; window.__offerPauseMs = 30; /* the pause between Google's files, 1.5 s in life (gentlefetch.js is its test) */ try{ localStorage.setItem('37player.playingAutoHide', '0'); }catch(e){} }, DRIVE, LINK_BASE);
  p.on('pageerror', e=> console.log(name, 'PAGE ERROR:', e.message));
  p.on('dialog', d=>{ console.log(name, 'ALERT:', d.message()); d.dismiss(); });
  await p.goto(url, {waitUntil: 'networkidle0'}); await sleep(700);
  return p;
}
const settle = async p=>{ for(const x of ['^English$', '^Start a library on this device$','^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(250); } await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click()); };
async function signIn(p, clickFn){
  const nav = p.waitForNavigation({waitUntil: 'networkidle0', timeout: 30000});
  await p.evaluate(clickFn);
  await nav; await sleep(1200);
  for(let i = 0; i < 60; i++){ if(await p.evaluate(()=> !!(window.__dbg && document.getElementById('btnSettings'))).catch(()=> false)) break; await sleep(250); }
  await sleep(600);
}
const openShared = async p=>{ await p.evaluate(()=>{ window.__dbg.setMode('editing'); if(!document.getElementById('settingsPage')) document.getElementById('btnSettings').click(); }); await sleep(400); await p.evaluate(()=>{ const n = [...document.querySelectorAll('.settings-nav-item')].find(x=> /^Shared library$/.test(x.textContent.trim())); if(n) n.click(); }); await sleep(500); };
// A reload the page starts itself (a library switched into): waited for, then the app ready again.
async function reloaded(p, act, until){
  const nav = p.waitForNavigation({waitUntil: until || 'networkidle0', timeout: 30000});
  await act();
  await nav; await sleep(900);
  for(let i = 0; i < 60; i++){ if(await p.evaluate(()=> !!(window.__dbg && window.__follow && document.getElementById('btnSettings'))).catch(()=> false)) break; await sleep(250); }
}
const railNow = p=> p.evaluate(()=>{
  const rail = document.getElementById('rail');
  const heads = [...rail.querySelectorAll('.rail-lib-head')].map(h=>({lib: h.dataset.lib, name: h.querySelector('.rail-lib-name').textContent, open: h.classList.contains('open'), mark: !!h.querySelector('.rail-lib-mark'), bars: !!h.querySelector('.playing-marker')}));
  const body = rail.querySelector('.rail-lib-body');
  return {libs: rail.classList.contains('has-libs'), heads, bodyLib: body ? body.dataset.lib : null,
    rows: [...rail.querySelectorAll('.folder-head .fname, .playlist-row .pname')].map(x=> x.textContent), notes: [...rail.querySelectorAll('.rail-lib-note')].map(x=> x.textContent)};
});
const pressHead = (p, name)=> p.evaluate((name)=>{ const h = [...document.querySelectorAll('#rail .rail-lib-head')].find(h=> h.querySelector('.rail-lib-name').textContent === name); if(h) h.click(); return !!h; }, name);
const clickRail = (p, name)=> p.evaluate((name)=>{ const el = [...document.querySelectorAll('#rail .folder-head .fname, #rail .playlist-row .pname')].find(e=> e.textContent === name); if(!el) return false; el.parentElement.dispatchEvent(new MouseEvent('click', {bubbles: true})); return true; }, name);
const toast = p=> p.evaluate(()=> document.getElementById('toast')?.textContent || '');
const treeOf = p=> p.evaluate(()=>{ const out = []; (function w(a, d){ (a||[]).slice().sort((x, y)=> x.order - y.order).forEach(n=>{ out.push('  '.repeat(d) + n.kind[0] + ':' + n.id + ':' + n.name + (n.items ? '[' + n.items.length + ']' : '')); if(n.children) w(n.children, d + 1); }); })(window.__dbg.getRoot().tree, 0); return out.join('\n'); });
const stored = p=> p.evaluate(async()=>{ const out = []; for(const t of window.__dbg.getRoot().library){ const r = await window.__offerTake.get('audio', t.id).catch(()=> null); out.push(r && r.blob ? r.blob.size : 0); } return out; });
const cardActs = p=> p.evaluate(()=> [...document.querySelectorAll('#offerCardBody [data-act]')].map(b=> b.dataset.act + (b.classList.contains('primary') ? '*' : '') + (b.disabled ? '(off)' : '')).join(','));
const lineOf = (p, act)=> p.evaluate((act)=>{ const b = document.querySelector('#offerCardBody [data-act="' + act + '"]'); return b ? b.nextElementSibling.textContent : ''; }, act);
const SENTENCE = /This library is a read-only offering from elsewhere\./;
(async()=>{
  const cfgFile = path.join(__dirname, 'syncdata', 'google-config.php');
  fs.mkdirSync(path.dirname(cfgFile), {recursive: true});
  fs.writeFileSync(cfgFile, `<?php\ndefine('GOOGLE_CLIENT_ID', 'test-client');\ndefine('GOOGLE_CLIENT_SECRET', 'test-secret');\ndefine('ALLOWED_ORIGINS', ['http://localhost:8861']);\ndefine('TOKEN_URL', '${TOKEN}');\n`);
  const php = spawn('php', ['-S', '127.0.0.1:8871', '-t', '..'], {cwd: __dirname, env: Object.assign({}, process.env, {P37_GOOGLE_CONFIG: cfgFile, P37_GOOGLE_TOKEN_ENDPOINT: DRIVE + '/token', P37_GOOGLE_AUTH_ENDPOINT: DRIVE + '/o/oauth2/v2/auth'}), stdio: 'ignore'});
  const g = google.start(8872);
  const page2 = ()=> fs.readFileSync(path.join(__dirname, 'www', '37-player.html'));
  const site2 = require('http').createServer((req, res)=>{ const u = req.url.split('?')[0]; if(u === '/offering' || u === '/37-player.html'){ res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}); res.end(page2()); } else { res.writeHead(404); res.end(); } }).listen(8862);
  await sleep(800);
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 120000});
  const inFolder = id=> [...g.files.values()].filter(f=> f.parents.includes(id));
  const HOUR = 3600000;
  try{
    // ================= The giver: a folder and a playlist offered =================
    const A = await device(b, 'A'); await settle(A);
    await A.evaluate(async()=>{ const r = window.__dbg.getRoot(); r.tree = []; r.library = []; delete r.settings.starterPlaylistId; await window.__dbg.saveState(); });
    await A.evaluate((files)=>{ const list = files.map(([rel,b64])=>{ const f = new File([Uint8Array.from(atob(b64), c=>c.charCodeAt(0))], rel.split('/').pop()); Object.defineProperty(f,'webkitRelativePath',{value: rel}); return f; }); window.__dbg.bulkImportFolder(list); }, files);
    await sleep(2500); await A.evaluate(()=>{ const b=[...document.querySelectorAll('.modal .btn.primary')].pop(); b && b.click(); }); await sleep(4000);
    await A.evaluate(()=> document.querySelectorAll('.modal [data-close], .modal .btn.primary').forEach(b=>b.click())); await sleep(500);
    const ids = await A.evaluate(async()=>{
      const r = window.__dbg.getRoot();
      const by = (n)=> r.library.find(t=> t.fileSize === n) || null;
      const lp = r.library.find(t=> t.fileSize > 3000000), loud = r.library.find(t=> t.fileSize < 500000), extra = r.library.find(t=> t.fileSize === 600000);
      if(!lp || !loud || !extra) return {sizes: r.library.map(t=> t.fileSize)};
      r.tree = [{id: 'fRetreat', kind: 'folder', name: 'Retreat', order: 0, children: [
                  {id: 'pOne', kind: 'playlist', name: 'One', order: 0, items: [{id: 'i1', kind: 'track', refId: lp.id, order: 0}, {id: 'i2', kind: 'track', refId: loud.id, order: 1}, {id: 'sil1', kind: 'silence', seconds: 5, name: 'A breath', order: 2}]},
                  {id: 'pTwo', kind: 'playlist', name: 'Two', order: 1, items: [{id: 't1', kind: 'track', refId: loud.id, order: 0}]}]},
                {id: 'pApart', kind: 'playlist', name: 'Apart', order: 1, items: [{id: 'ap1', kind: 'track', refId: loud.id, order: 0}]},
                {id: 'pKept', kind: 'playlist', name: 'Kept at home', order: 2, items: [{id: 'k1', kind: 'track', refId: extra.id, order: 0}]}];
      await window.__dbg.saveState();
      return {lp: lp.id, loud: loud.id, extra: extra.id};
    });
    ok(ids.lp && ids.loud && ids.extra, 'the giver has three recordings: ' + JSON.stringify(ids));
    await openShared(A);
    await A.evaluate(()=> document.getElementById('shJoinOrCreate').click()); await sleep(300);
    await A.evaluate(()=>{ document.querySelector('input[name=sjWhere][value=gdrive]').click(); document.getElementById('sjNext').click(); }); await sleep(300);
    await signIn(A, ()=> document.getElementById('sjGo').click());
    await A.evaluate(()=>{ document.getElementById('drName').value = 'IKRC'; document.getElementById('drDevice').value = 'Laptop'; document.getElementById('drGo').click(); });
    for(let k=0; k<40; k++){ if(await clickText(A, '.modal button', '^Do it now$')) break; await sleep(250); }
    await sleep(1000); console.log('A:', JSON.stringify(await waitIdle(A)));
    const cfgA = await A.evaluate(()=> window.__dbg.getRoot().settings.sharedLibrary);
    const top = g.files.get(cfgA.folderId), AU = top.appProperties.au;
    ok(cfgA && cfgA.kind === 'gdrive' && top && inFolder(AU).length === 3, 'the giver\'s library is on Google Drive, its three recordings there');
    await A.evaluate(()=>{ document.getElementById('settingsClose')?.click(); localStorage.setItem(window.__offer.saidKey, '1'); });
    for(const scope of [{type: 'folder', id: 'fRetreat'}, {type: 'playlist', id: 'pApart'}]){
      A.evaluate((scope)=> window.__offer.make(scope), scope).catch(()=>{});
      const m = await waitModal(A, /The offering is ready/, 40000);
      if(!/The offering is ready/.test(m)) console.log('A, making', scope.id, ':', m.slice(0, 200));
      await clickText(A, '.modal button', '^Close$'); await sleep(500);
      if(await modal(A)){ await A.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(b=> b.click())); await sleep(400); }
    }
    const offDir = [...g.files.values()].find(f=> f.name === 'Offerings' && f.mimeType === 'application/vnd.google-apps.folder');
    const docOf = (id)=> JSON.parse(g.files.get(id).data.toString());
    const offs = offDir ? inFolder(offDir.id).map(f=> ({f, d: JSON.parse(f.data.toString())})) : [];
    const oR = offs.find(o=> o.d.name === 'Retreat'), oA = offs.find(o=> o.d.name === 'Apart');
    ok(oR && oA && oR.d.tracks.length === 2 && oA.d.tracks.length === 1, 'two offerings are made: the folder "Retreat" (two playlists, two tracks) and the playlist "Apart"');
    const tkR = 'g.' + oR.f.id, tkA = 'g.' + oA.f.id, READ_R = 'GET /drive/v3/files/' + oR.f.id + '?alt=media', READ_A = 'GET /drive/v3/files/' + oA.f.id + '?alt=media';
    const sizeOf = (p, id)=> p.evaluate(async(id)=>{ const r = await window.__offerTake.get('audio', id).catch(()=> null); return r && r.blob ? r.blob.size : 0; }, id);
    const noPending = (p, ms)=> waitFor(p, ()=>{ const x = window.__offerTake.pending(); return x && !Object.keys(x.audio).length && !Object.keys(x.art).length && !window.__offerTake.downloading(); }, ms || 40000);
    const state = p=> p.evaluate(()=>{ const e = window.__lib.list().list.find(l=> l.id === window.__lib.id()); return {info: window.__follow.info(), freed: window.__follow.freed(), why: window.__follow.why(), edit: window.__follow.canEdit(), entry: e.follows || null, needs: window.__follow.needsBackup(),
      dim: document.body.classList.contains('lib-read-only') || document.body.classList.contains('followed'), bar: document.getElementById('btnBackup').textContent, toast: document.getElementById('toast')?.textContent || '', tracks: window.__dbg.getRoot().library.length}; });
    const follow = async (p, tk)=>{
      await p.evaluate((tk)=> window.__offerTake.open(tk), tk); await waitModal(p, /Follow it/, 15000);
      await reloaded(p, ()=> p.evaluate(()=> document.querySelector('#offerCardBody [data-act="offerFollowBtn"]').click()), 'domcontentloaded');
      return waitFor(p, ()=> window.__follow && window.__follow.info() && window.__follow.info().edition, 20000);
    };
    const offeringSection = async p=>{ await p.evaluate(()=> document.getElementById('btnSettings').click()); await sleep(500); await p.evaluate(()=>{ const n = [...document.querySelectorAll('.settings-nav-item')].find(x=> /^The offering$/.test(x.textContent.trim())); n.click(); }); await sleep(400); };
    const nav = p=> p.evaluate(()=> [...document.querySelectorAll('.settings-nav-item')].map(x=> x.textContent.trim()).join('|'));

    // ================= Disconnect, asked: cancelled, then pressed with a recording still to come =================
    const C = await device(b, 'C'); await settle(C);
    const mainId = await C.evaluate(()=> window.__lib.id());
    g.keyHoldParent = AU; // no recording arrives while this is set
    ok(await follow(C, tkR), 'the taker follows the offering');
    const folId = await C.evaluate(()=> window.__lib.id()), tree0 = await treeOf(C);
    let s = await state(C);
    ok(s.why === 'follow' && !s.edit && s.entry && s.dim && s.tracks === 2, 'followed: read-only, and the device\'s list says what it follows');
    await C.evaluate(()=> document.getElementById('btnBackup').click());
    let m = await waitModal(C, SENTENCE, 8000);
    ok(/Disconnect from the offering/.test(m), 'its dialog has the way out');
    await clickText(C, '.modal button', '^Disconnect from the offering$');
    m = await waitModal(C, /becomes an ordinary library/, 5000);
    ok(/Recordings still to arrive: \d+\. They go on arriving/.test(m) && /needs a backup/.test(m) && /makes a new library/.test(m), 'it says what that means: ' + m.replace(/\n+/g, ' | '));
    await clickText(C, '.modal button', '^Cancel$'); await sleep(400);
    s = await state(C);
    ok(s.why === 'follow' && s.entry && !s.freed, 'Cancel: still followed');
    await offeringSection(C);
    ok(/becomes an ordinary library of your own: what is here stays/.test(await C.evaluate(()=> document.getElementById('settingsContent').innerText)), 'Settings → The offering says it');
    await C.screenshot({path: 'shots/followleave-settings.png'});
    await C.evaluate(()=> document.getElementById('followLeave').click()); await waitModal(C, /becomes an ordinary library/, 5000);
    await C.screenshot({path: 'shots/followleave-dialog.png'});
    await clickText(C, '.modal .modal-actions button', '^Disconnect from the offering$');
    await waitFor(C, ()=> !window.__follow.info(), 8000); await sleep(500);
    s = await state(C);
    ok(!s.info && !s.why && s.edit && !s.entry && !s.dim && s.freed && s.freed.why === 'asked' && /ordinary library of your own now/.test(s.toast), 'pressed: an ordinary library, said once: ' + s.toast);
    ok(/Shared library/.test(await nav(C)) && /Backups/.test(await nav(C)) && !/The offering/.test(await nav(C)), 'Settings has its sections back: ' + await nav(C));
    ok(/Until .* this library followed the offering “Retreat”/.test(await C.evaluate(()=> document.getElementById('settingsContent').innerText)), 'and says what it was');
    await C.screenshot({path: 'shots/followleave-after.png'});
    await C.evaluate(()=> document.getElementById('settingsClose')?.click()); await sleep(300);
    g.keyHoldParent = null; g.keyHoldRelease();
    ok(await noPending(C, 60000) && await sizeOf(C, ids.lp) > 3000000 && await sizeOf(C, ids.loud) > 0, 'the recordings that were still to come arrive all the same');
    ok(await treeOf(C) === tree0, 'its playlists are as they were');
    ok((await state(C)).needs, 'and it counts as needing a backup now');

    // ================= Ordinary: edited, and the same after a start =================
    await C.evaluate(()=> window.__dbg.setMode('editing')); await sleep(300);
    ok(await C.evaluate(()=> !document.body.classList.contains('lib-read-only')) && !(await modal(C)), 'Edit Playlists opens, with no dialog');
    await C.evaluate(async()=>{ window.__dbg.getRoot().tree[0].name = 'Retreat, mine'; await window.__dbg.saveState(); });
    // the device's list written back from before (a copy of it, or a stop between the two)
    await C.evaluate((tk)=>{ const r = window.__lib.list(); r.list.find(l=> l.id === window.__lib.id()).follows = {token: tk, from: 'IKRC', edition: 1, published: 1}; localStorage.setItem('37player.libraries', JSON.stringify(r)); }, tkR);
    ok(!!(await state(C)).entry, '(the list names the offering again)');
    g.keyReads.length = 0;
    await C.reload({waitUntil: 'networkidle0'}); await sleep(2500);
    s = await state(C);
    ok(!s.info && !s.why && s.edit && !s.entry && s.freed && await C.evaluate(()=> window.__dbg.getRoot().tree[0].name) === 'Retreat, mine', 'after a start it is still ordinary, its edit kept, and the list is put right');
    await C.evaluate(()=> window.__housekeeping.turn());
    ok(!g.keyReads.length, 'nothing of the offering is looked for any more');
    await C.evaluate(()=>{ document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()); });

    // ================= Joined to the giver's shared library: nothing fetched, nothing sent =================
    const audioThere = inFolder(AU).map(f=> f.id).sort().join();
    const got = []; C.on('request', q=>{ const u = q.url(); inFolder(AU).forEach(f=>{ if(u.includes('/files/' + f.id) && /alt=media/.test(u)) got.push(f.name); }); });
    await openShared(C);
    await C.evaluate(()=> document.getElementById('shJoinOrCreate').click()); await sleep(300);
    await C.evaluate(()=>{ document.querySelector('input[name=sjWhere][value=gdrive]').click(); document.getElementById('sjNext').click(); }); await sleep(300);
    await signIn(C, ()=> document.getElementById('sjGo').click());
    await waitFor(C, ()=> !!document.getElementById('drLib'), 15000);
    await C.evaluate(()=>{ document.getElementById('drDevice').value = 'Surface'; const sel = document.getElementById('drLib'); sel.value = [...sel.options].find(o=> o.textContent === 'IKRC').value; sel.dispatchEvent(new Event('change')); document.getElementById('drGo').click(); });
    for(let k = 0; k < 60; k++){
      m = await modal(C);
      if(/Combine/.test(m) || await C.evaluate(()=> !!window.__dbg.getRoot().settings.sharedLibrary)) break;
      await clickText(C, '.modal button', '^Next$'); await sleep(300);
    }
    console.log('joining asks:', m.replace(/\n+/g, ' | ').slice(0, 700));
    await C.evaluate(()=>{ const l = [...document.querySelectorAll('#askRadios label')].find(x=> /Combine/.test(x.textContent)); if(l) l.querySelector('input').click(); });
    await clickText(C, '.modal button', '^Do it now$');
    await waitFor(C, ()=> !!window.__dbg.getRoot().settings.sharedLibrary, 20000); await sleep(1000);
    console.log('C:', JSON.stringify(await waitIdle(C)));
    s = await C.evaluate(()=> window.__dbg.getRoot().library.map(t=> t.id).sort());
    const extraName = inFolder(AU).filter(f=> f.name.startsWith(ids.extra)).map(f=> f.name);
    ok(JSON.stringify(s) === JSON.stringify([ids.lp, ids.loud, ids.extra].sort()), 'joined: the giver\'s three tracks, each once');
    ok(got.length >= 1 && got.every(n=> extraName.includes(n)), 'only the recording it never had was fetched, neither of the two it had: ' + got.join(', '));
    ok(inFolder(AU).map(f=> f.id).sort().join() === audioThere, 'and no recording was sent');

    // ================= Followed again; an edition being read as it is let go; no longer there =================
    await C.evaluate(()=> document.getElementById('settingsClose')?.click());
    await reloaded(C, async ()=>{ C.evaluate((id)=> window.__lib.switchTo(id), mainId).catch(()=>{}); await sleep(600); await clickText(C, '.modal button', '^Switch$'); });
    ok(await follow(C, tkR), 'the offering followed again');
    const fol2 = await C.evaluate(()=> window.__lib.id()); await noPending(C);
    ok(fol2 !== folId && fol2 !== mainId && (await state(C)).why === 'follow', 'it is a new library, the freed one left alone');
    let r2 = await C.evaluate(async ()=>{ const f = window.__follow.info(); const look = window.__follow.look('asked'); const freed = await window.__follow.free('asked'); const how = await look; return {freed, how, info: window.__follow.info(), rec: (await window.__offerTake.get('state', 'follow')).value}; });
    ok(r2.freed && !r2.info && r2.rec && r2.rec.freed && !r2.rec.token, 'let go while a look is under way: it stays let go (the look said "' + r2.how + '")');
    await reloaded(C, async ()=>{ C.evaluate((id)=> window.__lib.switchTo(id), mainId).catch(()=>{}); await sleep(600); await clickText(C, '.modal button', '^Switch$'); });
    await follow(C, tkA); await noPending(C);
    const kept = g.files.get(oA.f.id); g.files.delete(oA.f.id);
    await C.evaluate(()=> window.__follow.look('asked')); await sleep(300);
    s = await state(C);
    ok(s.info && s.info.ended && s.info.ended.how === 'gone' && s.why === 'follow', 'its offering no longer there: still read-only, since it can come back');
    await offeringSection(C);
    ok(await C.evaluate(()=> !!document.getElementById('followLeave')), 'with Disconnect there to press');
    await C.evaluate(()=> document.getElementById('settingsClose')?.click()); await sleep(200);
    g.files.set(oA.f.id, kept);
    // a version before 2.17.013 had noted it turned off: let go at the next start
    await C.evaluate(()=> window.__follow.set({ended: {how: 'off', date: 1, at: 1}}));
    await C.reload({waitUntil: 'networkidle0'});
    ok(await waitFor(C, ()=> window.__follow && !window.__follow.info() && window.__follow.freed(), 15000), 'noted as turned off by a version before: let go at its start');
    s = await state(C);
    ok(/terminated by the offerer/.test(s.toast) && /ordinary library of your own now/.test(s.toast) && s.freed.why === 'off' && s.tracks === 1 && !(await modal(C)), 'and says so once, with no dialog: ' + s.toast);
  }catch(err){ console.log('FAIL the test stopped: ' + (err && err.stack || err)); fails++; }
  await b.close(); g.close ? g.close() : null; site2.close(); php.kill();
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

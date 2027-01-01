// What the page does when one of the shell's commands never answers
// (desktop/AUDIT-stability.md; NOTES.md's question 3, "nothing waits
// forever"). A measurement, with no pass or fail: through the stand-in shell
// (its __fakeHang), a library kept as files, four short recordings in a
// playlist. For each command in turn: it stops answering, then a person
// does four ordinary things at once (plays a row, changes a title, opens
// Settings, asks for a file's details to be written), and after WAIT seconds
// the script notes what came of each, what the screen and the logs say, and
// how many calls wait in the shell. Then the command answers again, and it
// notes whether everything picks up by itself.
//   node safety/noanswer.js          (with tests/serve.sh running, and CHROME set)
//   WAIT=40 CMDS=fs_stat,fs_write node safety/noanswer.js
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, '..', 'fake-shell.js'), 'utf8');
const WAIT = +(process.env.WAIT || 40);
const CMDS = (process.env.CMDS || 'fs_stat,fs_read,fs_write,fs_rename,fs_list,fs_copy,fs_remove,fs_mkdir,fs_place').split(',');
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
const modalText = (p)=> p.evaluate(()=> [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText).join(' | '));
const waitModal = async (p, re, ms)=>{ for(let i = 0; i < (ms || 15000) / 200; i++){ const tx = await modalText(p).catch(()=> ''); if(re.test(tx)) return tx; await sleep(200); } return ''; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-noanswer-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
for(const [n, hz] of [['a', 300], ['b', 600], ['c', 900], ['d', 1200]]) ff('-f', 'lavfi', '-i', 'sine=f=' + hz + ':d=40', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Tone ' + n, path.join(tmp, n + '.mp3'));

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio']});
  const rows = [];
  for(const cmd of CMDS){
    // A new library each time, so one command's leftovers don't colour the next.
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
    p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
    p.on('dialog', async d=> d.accept());
    await p.evaluateOnNewDocument((shell)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; (0, eval)(shell); }, SHELL);
    await p.goto(APP, {waitUntil: 'domcontentloaded'});
    await waitModal(p, /Where should your libraries live/);
    await clickText(p, '.modal button', '^Use this place$'); await sleep(1500);
    for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelector('.modal [data-close]')?.click());
    await sleep(1500);
    await p.evaluate(async (files)=>{
      const D = window.__disk, R = window.__dbg.getRoot();
      const un = s=> Uint8Array.from(atob(s), c=> c.charCodeAt(0));
      R.tree = R.tree.filter(x=> x.kind !== 'playlist'); delete R.settings.starterPlaylistId;
      const items = [];
      for(const [i, n] of ['a', 'b', 'c', 'd'].entries()){
        const bytes = un(files[i]);
        R.library.push({id: 't' + n, name: 'Tone ' + n, artist: '', album: 'Tones', trackNo: i + 1, filename: n + '.mp3', fileSize: bytes.length, duration: 40, addedAt: Date.now(), fileTags: {name: 'Tone ' + n, artist: null, album: null, trackNo: null, art: null}});
        await D.idbPut('audio', {id: 't' + n, blob: new File([bytes], n + '.mp3', {type: 'audio/mpeg'})});
        items.push({id: 'e' + n, kind: 'track', refId: 't' + n, order: i});
      }
      R.tree.push({id: 'plN', kind: 'playlist', name: 'No answer', order: 50, items});
      await window.__dbg.saveState(); await D.libStore().renameRecordings();
      window.__dbg.setMode('playing');
    }, ['a', 'b', 'c', 'd'].map(n=> fs.readFileSync(path.join(tmp, n + '.mp3')).toString('base64')));
    // The first track played and paused: the player works, and holds a track.
    await p.evaluate(()=> window.__play('ea')); await sleep(1500);
    const before = await p.evaluate(()=>{ const a = window.__aud(); document.getElementById('audioEl').pause(); return !a.paused; });
    await sleep(2500); // (the files' renaming pass after a save, 2.5 s)
    await sleep(1500);

    // The command stops answering; four things are asked for at once.
    const r = await p.evaluate(async (cmd, WAIT)=>{
      const D = window.__disk, R = window.__dbg.getRoot(), out = {cmd};
      const logs0 = [window.__dlogs.bg().length, window.__dlogs.play().length], calls0 = window.__fakeShellCalls.length;
      const lines = ()=> window.__dlogs.bg().slice(logs0[0]).concat(window.__dlogs.play().slice(logs0[1])).map(e=> e.l);
      const timed = (name, pr)=>{ const t0 = performance.now(); out[name] = 'still waiting'; Promise.resolve(pr).then(()=>{ out[name] = Math.round(performance.now() - t0) + ' ms'; }, e=>{ out[name] = 'refused: ' + ((e && e.message) || e); }); };
      window.__fakeHang = [cmd];
      timed('play', window.__play('ec'));                                       // a row's Play: a track the player hasn't made ready
      R.library.find(t=> t.id === 'td').name = 'Tone d, renamed'; timed('save', window.__dbg.saveState()); // a title changed
      timed('details', D.rewriteFileTagsIfPossible('td'));                      // its file's details
      try{ window.__dbg4.settings(); }catch(e){ out.settingsErr = String(e); }  // Settings opened
      await new Promise(r=> setTimeout(r, WAIT * 1000));
      const snap = ()=>({play: out.play, playing: (window.__aud().paused ? 'paused at ' : 'sounding: ') + (document.getElementById('audioEl')._levelTrack || 'nothing') + ' at ' + Math.round(window.__aud().t) + ' s', save: out.save, details: out.details,
        settings: !!document.querySelector('.settings-page') || /Settings/.test(document.body.innerText.slice(0, 4000)),
        notSaving: (()=>{ const b = document.getElementById('btnNotSaving'); return b && b.style.display !== 'none' ? b.textContent : ''; })(),
        modal: [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText.slice(0, 160)).join(' | '),
        waiting: window.__fakeShellCalls.slice(calls0).filter(c=> c === cmd).length, calls: window.__fakeShellCalls.length - calls0});
      out.during = snap(); out.duringLines = lines();
      // A second press while it waits: Play of the first row again.
      const t1 = performance.now(); let again = 'still waiting';
      Promise.resolve(window.__play('ea')).then(()=>{ again = Math.round(performance.now() - t1) + ' ms'; }, e=>{ again = 'refused'; });
      await new Promise(r=> setTimeout(r, 4000));
      out.playHeld = again + ' (' + snap().playing + ')';
      // It answers again.
      window.__fakeHang = null;
      await new Promise(r=> setTimeout(r, 8000));
      out.after = snap(); out.afterLines = lines().slice(out.duringLines.length);
      return out;
    }, cmd, WAIT);
    r.before = before; rows.push(r);
    console.log('\n== ' + cmd + ' never answers for ' + WAIT + ' s' + (before ? '' : '   (! the player did not start before the test)'));
    const show = (k, s)=> console.log('  ' + k + ': a row\'s Play ' + s.play + ' (' + s.playing + ')' + '; the save ' + s.save + '; the details write ' + s.details + '; Settings ' + (s.settings ? 'open' : 'NOT open') + (s.notSaving ? '; the top bar says "' + s.notSaving + '"' : '; nothing on the screen') + (s.modal ? '; dialog: ' + s.modal.replace(/\n/g, ' / ') : '') + '; ' + s.waiting + ' of this command asked (' + s.calls + ' calls in all)');
    show('while it waits', r.during);
    console.log('  the logs meanwhile: ' + (r.duringLines.length ? '\n    ' + r.duringLines.join('\n    ') : 'nothing'));
    console.log('  Play of the first row, pressed meanwhile: ' + r.playHeld);
    show('8 s after it answers', r.after);
    if(r.afterLines.length) console.log('  the logs then:\n    ' + r.afterLines.join('\n    '));
    await p.close();
  }
  await b.close();
})().catch(e=>{ console.error(e); process.exit(1); });

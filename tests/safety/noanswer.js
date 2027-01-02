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
// With CHECK=1 the table is checked too (the stability audit's fix 7;
// ../noanswer.js runs it so for three commands): what each thing does
// while the command is silent (EXPECT, from the report's table), that it
// is said by 12 s (Play's dialog) and by 35 s ("Still saving", the log
// naming the command), that calls don't pile up, and that everything picks
// up by itself once it answers. A new wait that says nothing fails it.
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
const SHELL = fs.readFileSync(path.join(__dirname, '..', 'fake-shell.js'), 'utf8');
const WAIT = +(process.env.WAIT || 40);
const CMDS = (process.env.CMDS || 'fs_stat,fs_read,fs_write,fs_rename,fs_list,fs_copy,fs_remove,fs_mkdir,fs_place').split(',');
const CHECK = !!process.env.CHECK;
let fails = 0; const ok = (c, m)=>{ if(!CHECK) return; console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };
// While a command is silent: does a row's Play start (its track isn't in the
// player yet), does the save finish, is the file's details write done?
const QUIET = {play: true, save: true, details: true};
const EXPECT = {fs_stat: {play: false, save: false, details: false}, fs_read: {play: false, save: false, details: false},
  fs_write: {play: true, save: false, details: false}, fs_rename: {play: true, save: true, details: false},
  fs_list: QUIET, fs_copy: QUIET, fs_remove: QUIET, fs_mkdir: QUIET, fs_place: QUIET};
const ms = v=> /^\d+ ms$/.test(v || '') ? +v.split(' ')[0] : null;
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
    await p.evaluateOnNewDocument((shell, check)=>{ window.__noAutoConverter = true; window.__fakeShellNoPlace = true; if(check) window.__detailsSlowMs = 20000; (0, eval)(shell); }, SHELL, CHECK); // (checked: a details write says it waits after 20 s, not a minute)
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
      // (What is said by 12 s and by 35 s, for the checks: ../noanswer.js.)
      const said = ()=> ({modal: [...document.querySelectorAll('.modal')].filter(m=> m.offsetParent !== null).map(m=> m.innerText.slice(0, 160)).join(' | '), notSaving: (()=>{ const b = document.getElementById('btnNotSaving'); return b && b.style.display !== 'none' ? b.textContent : ''; })(), play: out.play});
      setTimeout(()=>{ out.at12 = said(); }, 12000); setTimeout(()=>{ out.at35 = said(); }, 35000);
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
      out.after = snap(); out.afterLines = lines().filter(l=> !out.duringLines.includes(l)); // (the two logs are read one after the other, so by what is new, not by place)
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
    if(CHECK && EXPECT[cmd]){
      const e = EXPECT[cmd], d = r.during, a = r.after, at12 = r.at12 || {}, at35 = r.at35 || {}, tag = cmd + ' silent: ';
      const named = r.duringLines.some(l=> l.includes("the app's " + cmd + ' for '));
      ok(before, tag + 'the player had started before');
      if(e.play) ok(ms(d.play) !== null && ms(d.play) < 3000, tag + 'a row\'s Play starts all the same (' + d.play + ')');
      else{
        ok(at12.play !== 'still waiting' && /storage isn't responding/.test(at12.modal || ''), tag + 'a row\'s Play gives up and says so by 12 s ("' + String(at12.modal || '').slice(0, 40) + '", ' + at12.play + ')');
        ok(r.duringLines.some(l=> /didn't answer within 10 s; not started/.test(l)), tag + 'and the log says which track wasn\'t started, and what is under way');
      }
      ok(ms(r.playHeld.split(' (')[0]) !== null && ms(r.playHeld.split(' (')[0]) < 3000 && /sounding: ta/.test(r.playHeld), tag + 'the track the player holds plays at a press (' + r.playHeld + ')');
      ok(d.settings, tag + 'Settings opens');
      ok(e.save ? ms(d.save) !== null && ms(d.save) < 5000 : d.save === 'still waiting', tag + (e.save ? 'the save is done (' + d.save + ')' : 'the save waits'));
      ok(e.details ? ms(d.details) !== null && ms(d.details) < 10000 : d.details === 'still waiting', tag + (e.details ? 'the details write is done (' + d.details + ')' : 'the details write waits'));
      if(e.save && e.details) ok(!at35.notSaving && !named, tag + 'nothing is said, and nothing need be');
      else{
        ok(/Still saving/.test(at35.notSaving || ''), tag + 'the top bar says "Still saving" by 35 s ("' + (at35.notSaving || '') + '")');
        ok(named, tag + 'the log names the command and how long');
      }
      if(!e.details){
        // (2.17.025: the write names itself and the command, and says when it ended.)
        const slow = r.duringLines.find(l=> /Tone d.*its details have been going into its file for 20 s so far/.test(l)) || '';
        ok(slow.includes("(the app's " + cmd + ' for '), tag + 'the waiting details write says so by name, and names the command (' + (slow || 'no line') + ')');
        ok(r.afterLines.some(l=> /Tone d.*the write of its details ended after \d+ s/.test(l)), tag + 'and says when it ended');
      }else ok(!r.duringLines.concat(r.afterLines).some(l=> /its details have been going|the write of its details ended/.test(l)), tag + 'a details write that ended in time says nothing of waiting');
      ok(d.waiting <= 6, tag + 'its calls don\'t pile up (' + d.waiting + ' waiting)');
      ok(ms(a.save) !== null && ms(a.details) !== null && !a.notSaving, tag + 'within 8 s of its answer the save is done and the details written, nothing pressed (' + a.save + ', ' + a.details + (a.notSaving ? ', still "' + a.notSaving + '"' : '') + ')');
    }
    await p.close();
  }
  await b.close();
  if(CHECK){ console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0); }
})().catch(e=>{ console.error(e); process.exit(1); });

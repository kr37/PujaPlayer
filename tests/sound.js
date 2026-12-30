// The sound inside a recording (2.17.001; desktop/PLAN-details-alone.md,
// step 1): two copies of one recording that differ only by their details
// (a title written by PujaPlayer, tags changed by another program, the index
// of an M4A before or after its sound) are told to be the same sound, and
// two recordings are not, even of one length with the same beginning and
// end. Real files from ffmpeg, an MP3 and an M4A; the page's own writers,
// and ffmpeg's as "another program". Only the details and three samples are
// read, never the sound whole. A kind with no rule yet says nothing.
//   node sound.js      (servers from serve.sh)
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os'), {execFileSync} = require('child_process');
const sleep = ms=> new Promise(r=> setTimeout(r, ms));
const APP = process.env.APP || 'http://localhost:8861/37-player.html';
let fails = 0; const ok = (c, m)=>{ console.log((c ? 'ok   ' : 'FAIL ') + m); if(!c) fails++; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p37-sound-'));
const ff = (...a)=> execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
const T = f=> path.join(tmp, f);
const tone = f=> ['-f', 'lavfi', '-i', 'sine=f=' + f + ':d=30'];
const old = ['-metadata', 'title=Old title', '-metadata', 'artist=Old Artist', '-metadata', 'album=Old Album'];
ff(...tone(300), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', ...old, T('m.mp3'));
// Another program's tags on the same frames: none at all; others, with an ID3v1 at the end.
ff('-i', T('m.mp3'), '-c', 'copy', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0', T('m-bare.mp3'));
ff('-i', T('m.mp3'), '-c', 'copy', '-write_xing', '0', '-write_id3v1', '1', '-metadata', 'title=Another title, rather longer than the first', '-metadata', 'comment=Tagged elsewhere', T('m-other.mp3'));
ff(...tone(301), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', ...old, T('n.mp3'));
ff(...tone(300), '-ac', '2', '-c:a', 'aac', '-b:a', '128k', ...old, T('a.m4a'));
ff('-i', T('a.m4a'), '-c', 'copy', '-movflags', '+faststart', T('a-fast.m4a')); // the index before the sound
ff('-i', T('a.m4a'), '-c', 'copy', '-metadata', 'title=Another title', '-metadata', 'comment=Tagged elsewhere', T('a-other.m4a'));
ff(...tone(301), '-ac', '2', '-c:a', 'aac', '-b:a', '128k', ...old, T('b.m4a'));
ff(...tone(300), '-ac', '2', '-c:a', 'flac', ...old, T('f.flac'));
ff('-f', 'lavfi', '-i', 'testsrc=size=640x640:d=1', '-frames:v', '1', T('art.png'));
const b64 = f=> fs.readFileSync(T(f)).toString('base64');
const probe = bytes=>{ const f = T('probe-' + Math.random().toString(36).slice(2)); fs.writeFileSync(f, bytes); const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:format_tags', '-of', 'json', f])); const tags = {}; for(const k in j.format.tags || {}) tags[k.toLowerCase()] = j.format.tags[k]; let plays = false; try{ plays = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-f', 'null', '-'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim() === ''; }catch(e){} return {duration: +j.format.duration, tags, plays}; };

(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  const p = await b.newPage();
  p.on('pageerror', e=> console.log('PAGE ERROR:', e.message));
  await p.goto(APP, {waitUntil: 'domcontentloaded'}); await sleep(2500);
  const files = {}; for(const f of ['m.mp3', 'm-bare.mp3', 'm-other.mp3', 'n.mp3', 'a.m4a', 'a-fast.m4a', 'a-other.m4a', 'b.m4a', 'f.flac', 'art.png']) files[f] = b64(f);
  const r = await p.evaluate(async files=>{
    const S = window.__sound, un = b=> Uint8Array.from(atob(b), c=> c.charCodeAt(0));
    const B = {}; for(const f in files) B[f] = new Blob([un(files[f])]);
    const art = new Uint8Array(await B['art.png'].arrayBuffer());
    const meta = {name: 'A new title', artist: 'New Artist', album: 'New Album', trackNo: 7, artworkBytes: art, artworkMime: 'image/png', trackTotal: ''};
    const same = (x, y, kind)=> S.same(S.reader(x), S.reader(y), kind);
    const b64 = async blob=>{ const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for(let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    const out = {sizes: {}};
    for(const f in B) out.sizes[f] = B[f].size;
    // The page's writers: new details and a picture into each.
    const mw = await S.write('mp3', B['m.mp3'], meta), mow = await S.write('mp3', B['m-other.mp3'], meta);
    const aw = await S.write('mp4', B['a.m4a'], meta), afw = await S.write('mp4', B['a-fast.m4a'], meta);
    out.written = {mw: mw.size, mow: mow.size, aw: aw.size, afw: afw.size};
    out.files = {mw: await b64(mw), mow: await b64(mow), aw: await b64(aw), afw: await b64(afw)};
    out.mp3 = {
      written: await same(B['m.mp3'], mw, 'mp3'), bare: await same(B['m.mp3'], B['m-bare.mp3'], 'mp3'), other: await same(B['m.mp3'], B['m-other.mp3'], 'mp3'),
      otherWritten: await same(B['m-bare.mp3'], mow, 'mp3'), itself: await same(B['m.mp3'], B['m.mp3'], 'mp3'),
      another: await same(B['m.mp3'], B['n.mp3'], 'mp3'), cut: await same(B['m.mp3'], B['m.mp3'].slice(0, B['m.mp3'].size - 4096), 'mp3'),
      length: (await S.mark(S.reader(B['m.mp3']), 'mp3')).length, bareSize: B['m-bare.mp3'].size,
      parts: await S.parts(S.reader(B['m-other.mp3']), 'mp3')
    };
    out.m4a = {
      written: await same(B['a.m4a'], aw, 'mp4'), fast: await same(B['a.m4a'], B['a-fast.m4a'], 'mp4'), fastWritten: await same(B['a.m4a'], afw, 'mp4'),
      other: await same(B['a.m4a'], B['a-other.m4a'], 'mp4'), another: await same(B['a.m4a'], B['b.m4a'], 'mp4'),
      cut: await same(B['a-fast.m4a'], B['a-fast.m4a'].slice(0, B['a-fast.m4a'].size - 4096), 'mp4'),
      asMp3: await same(B['a.m4a'], aw, 'mp3')
    };
    // The middle: two sounds of one length, alike for their first and last 64 KB.
    { const sound = new Uint8Array(400000); for(let i = 0; i < sound.length; i += 417){ sound[i] = 0xFF; sound[i + 1] = 0xFB; sound[i + 2] = 0x90; sound[i + 3] = 0x64; }
      const other = sound.slice(); other[200000] ^= 0x55;
      const edge = sound.slice(); edge[100000] ^= 0x55; // outside all three samples: not seen, as a whole-file comparison wouldn't either
      out.middle = {differs: await same(new Blob([sound]), new Blob([other]), 'mp3'), unseen: await same(new Blob([sound]), new Blob([edge]), 'mp3')}; }
    // A kind with no rule yet.
    out.flac = {mark: await S.mark(S.reader(B['f.flac']), 'flac'), same: await same(B['f.flac'], B['f.flac'], 'flac')};
    // Not a recording at all, and an ID3 tag that says it is longer than its file.
    out.odd = {empty: await S.mark(S.reader(new Blob([])), 'mp3'), text: await S.mark(S.reader(new Blob(['not audio'])), 'mp4'),
      lying: await S.mark(S.reader(new Blob([Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0x7F, 0x7F, 1, 2, 3])])), 'mp3')};
    // How much is read of a long one: an MP3 of 24 MB with a 300 KB picture ahead of it.
    { const big = new Blob([await S.write('mp3', new Blob([new Uint8Array(24 * 1048576).fill(0x55)]), Object.assign({}, meta, {artworkBytes: new Uint8Array(300000).fill(9)}))]);
      let read = 0, calls = 0; const R = S.reader(big), counting = {size: R.size, read: async (a, z)=>{ const u = await R.read(a, z); read += u.length; calls++; return u; }};
      const mark = await S.mark(counting, 'mp3');
      out.big = {size: big.size, read, calls, length: mark && mark.length}; }
    { const R = S.reader(B['a-fast.m4a']); let read = 0, calls = 0; await S.mark({size: R.size, read: async (a, z)=>{ const u = await R.read(a, z); read += u.length; calls++; return u; }}, 'mp4'); out.m4aRead = {read, calls}; }
    return out;
  }, files);
  await b.close();

  const m = r.mp3, a = r.m4a;
  ok(r.written.mw > r.sizes['m.mp3'] + 1000 && r.written.aw > r.sizes['a.m4a'] + 1000, 'the page wrote new details and a picture into each: the MP3 ' + r.sizes['m.mp3'] + ' → ' + r.written.mw + ' bytes, the M4A ' + r.sizes['a.m4a'] + ' → ' + r.written.aw);
  for(const k of ['mw', 'mow', 'aw', 'afw']){ const pr = probe(Buffer.from(r.files[k], 'base64')); ok(pr.plays && Math.abs(pr.duration - 30) < 0.2 && pr.tags.title === 'A new title' && pr.tags.artist === 'New Artist', 'ffprobe reads the written file (' + k + '): it plays, ' + pr.duration.toFixed(2) + ' s, “' + pr.tags.title + '”'); }
  ok(m.itself, 'MP3: a file is the same sound as itself');
  ok(m.written, 'MP3: the same sound after the page wrote new details and a picture into it');
  ok(m.bare && m.length === m.bareSize, 'MP3: the same sound as the copy with no tags at all, and the sound is as long as that whole file (' + m.length + ' bytes)');
  ok(m.other && m.parts && m.parts[0].end === r.sizes['m-other.mp3'] - 128, 'MP3: the same sound with another program\'s tags, an ID3v1 at its end left out');
  ok(m.otherWritten, 'MP3: and after the page wrote into that one too');
  ok(!m.another, 'MP3: another recording of the same length is not the same sound');
  ok(!m.cut, 'MP3: a copy cut short is not the same sound');
  ok(a.written, 'M4A: the same sound after the page wrote new details and a picture into it');
  ok(a.fast, 'M4A: the same sound with its index moved before it (' + r.sizes['a.m4a'] + ' and ' + r.sizes['a-fast.m4a'] + ' bytes)');
  ok(a.fastWritten, 'M4A: and after the page wrote into that one, shifting the sound');
  ok(a.other, 'M4A: the same sound with another program\'s tags');
  ok(!a.another, 'M4A: another recording of the same length is not the same sound');
  ok(!a.cut, 'M4A: a copy cut short is not the same sound');
  ok(!a.asMp3, 'an M4A asked about as an MP3: not the same (the whole file would be its sound)');
  ok(!r.middle.differs, 'two sounds alike at both ends and different in the middle are not the same');
  ok(r.middle.unseen, '(a difference outside the three samples isn\'t seen: the mark is a sample, as whole files are compared now)');
  ok(r.flac.mark === null && r.flac.same === false, 'a FLAC has no rule yet: no mark, and never "the same"');
  ok(r.odd.empty === null && r.odd.text === null && r.odd.lying === null, 'an empty file, a text file and a tag longer than its file: no mark, no error');
  ok(r.big.length === 24 * 1048576 && r.big.read <= 3 * 65536 + 200 && r.big.calls <= 6, 'a 24 MB MP3 behind a 300 KB picture: ' + r.big.read + ' bytes read in ' + r.big.calls + ' reads');
  ok(r.m4aRead.read <= 3 * 65536 + 200 && r.m4aRead.calls <= 12, 'an M4A with its index first: ' + r.m4aRead.read + ' bytes read in ' + r.m4aRead.calls + ' reads');
  fs.rmSync(tmp, {recursive: true, force: true});
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();

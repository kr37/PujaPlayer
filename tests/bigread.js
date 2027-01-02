// A read WebKit refuses for its size alone (2.13.005; the Wi-Fi share's
// audit, F1). WebKit on macOS 27.3 refuses one read of a stored file past
// about 100 MB ("NotReadableError"), though every byte is there and reads
// 32 MB at a time; a 131 MB recording never arrived in Safari (report
// 2026-12-23-225828-55ae6a). So blobReadThrough, under blobReadableBytes
// and webkitOwnBytes, carries on in slices from the byte a refused read had
// reached. Here Blob.prototype.stream is made to refuse as WebKit does (any
// Blob over window.__refuseOver bytes, after window.__refuseAfter of them),
// window.__p37WebKit pretends to be Safari, and __wkReadPart makes a slice
// 1,000 bytes:
// - a read refused at once is read in slices: every byte counted, and the
//   copy WebKit stores holds the same bytes;
// - a read refused part-way carries on from there, nothing twice;
// - a recording stored and read back through the store is whole;
// - a file that ends early with no error is still found short;
// - slices refused too: the error comes out, as before;
// - not WebKit: a refused read is an error, as before, and nothing is sliced;
// - an export (2.17.024; report 2027-01-01-061815-c56d6d: "Export failed:
//   The I/O read operation failed." for a library with one recording of
//   116 MB, the Mac app): arrayBuffer() made to refuse as stream() does, the
//   library exported: the recording is in the file whole, with its right
//   checksum, and no read of it by arrayBuffer() was asked for; not WebKit,
//   refused: the error, as before; nothing refused: the same file.
// The real thing, in a Mac's own WebKit: tests/timing/wkbig/run.sh.
//   node bigread.js     (needs only the page server)
const puppeteer = require('puppeteer-core'); const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,m)=>{ console.log((c?'ok   ':'FAIL ')+m); if(!c) fails++; };
const clickText = (p, sel, src) => p.evaluate((sel, src)=>{ const re=new RegExp(src); const el=[...document.querySelectorAll(sel)].find(e=>e.offsetParent!==null && re.test(e.textContent.trim())); if(el){ el.click(); return true; } return false; }, sel, src);
(async()=>{
  const b = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']});
  for(const wk of [true, false]){
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: 1300, height: 900});
    await p.evaluateOnNewDocument((wk)=>{
      window.__noAutoConverter = true; window.__p37WebKit = wk; window.__wkReadPart = 1000;
      window.__refuseOver = Infinity; window.__refuseAfter = 0; window.__endAfter = 0; window.__streams = []; // (the sizes read as a stream, in turn)
      const real = Blob.prototype.stream;
      Blob.prototype.stream = function(){
        window.__streams.push(this.size);
        const refuse = this.size > window.__refuseOver, after = window.__refuseAfter, end = window.__endAfter;
        if(!refuse && !end) return real.call(this);
        const src = real.call(this.slice(0, refuse ? after : end)).getReader();
        return new ReadableStream({async pull(c){ const {done, value} = await src.read(); if(!done) return c.enqueue(value); if(refuse) c.error(new DOMException('The I/O read operation failed.', 'NotReadableError')); else c.close(); }});
      };
    }, wk);
    p.on('pageerror', e=>{ console.log('PAGE ERROR:', e.message); fails++; }); p.on('dialog', d=> d.dismiss());
    await p.goto('http://localhost:8861/37-player.html', {waitUntil: 'networkidle0'}); await sleep(800);
    for(const x of ['^English$', '^Start a library on this device$', '^No, just start$', '^Skip for now$', '^Finish$']){ await clickText(p, '.modal button', x); await sleep(300); }
    await p.evaluate(()=> document.querySelectorAll('.modal [data-close]').forEach(x=> x.click()));
    const tag = wk ? '(as WebKit) ' : '(not WebKit) ';
    const r = await p.evaluate(async()=>{
      const out = {}, bytes = new Uint8Array(10500); for(let i = 0; i < bytes.length; i++) bytes[i] = (i * 7 + (i >> 8)) & 255;
      const same = async (blob)=>{ window.__refuseOver = Infinity; const a = new Uint8Array(await blob.arrayBuffer()); return a.length === bytes.length && a.every((x, i)=> x === bytes[i]); };
      const tried = async (fn)=>{ window.__streams.length = 0; try{ return {got: await fn(), streams: window.__streams.slice()}; }catch(err){ return {error: err && err.name, streams: window.__streams.slice()}; } };
      const big = ()=> new Blob([bytes.slice(0, 4000), bytes.slice(4000)], {type: 'audio/mpeg'});
      // Refused at once
      window.__refuseOver = 3000; window.__refuseAfter = 0;
      out.count = await tried(()=> window.__bigread.readable(big()));
      window.__refuseOver = 3000; const own = await tried(()=> window.__bigread.own(big()));
      out.own = {error: own.error, size: own.got && own.got.size, type: own.got && own.got.type, same: own.got ? await same(own.got) : false, streams: own.streams};
      // Refused part-way
      window.__refuseOver = 3000; window.__refuseAfter = 2500;
      out.partCount = await tried(()=> window.__bigread.readable(big()));
      window.__refuseOver = 3000; const own2 = await tried(()=> window.__bigread.own(big()));
      out.partOwn = {error: own2.error, same: own2.got ? await same(own2.got) : false, streams: own2.streams};
      // Through the store: stored (WebKit copies it first) and read back
      window.__refuseOver = 3000; window.__refuseAfter = 0;
      const root = window.__dbg.getRoot(); root.tree = []; delete root.settings.starterPlaylistId;
      root.library = [{id: 't1', name: 'Long', duration: 60, filename: 'long.mp3', fileSize: bytes.length}]; await window.__dbg.saveState();
      const put = await tried(()=> window.__undo.put('audio', {id: 't1', blob: big()}));
      window.__refuseOver = 3000; const back = (await window.__undo.get('audio', 't1').catch(()=> null) || {}).blob;
      out.stored = {error: put.error, back: back ? await tried(()=> window.__bigread.readable(back)) : null, same: back ? await same(back) : false};
      // A file that ends early, with no error
      window.__refuseOver = Infinity; window.__endAfter = 4200;
      out.short = await tried(()=> window.__bigread.readable(big())); window.__endAfter = 0;
      // Slices refused too
      window.__refuseOver = 500; window.__refuseAfter = 0;
      out.none = await tried(()=> window.__bigread.readable(big()));
      window.__refuseOver = Infinity;
      return out;
    });
    console.log(tag + JSON.stringify(r));
    const whole = 10500, sliced = s=> s.length > 1 && s[0] === whole && s.slice(1).every(n=> n <= 1000);
    if(wk){
      ok(r.count.got === whole && sliced(r.count.streams) && r.count.streams.length === 12, tag + 'a read refused at once is read in slices of the size asked: every byte counted (' + r.count.streams.length + ' reads)');
      ok(!r.own.error && r.own.size === whole && r.own.same && r.own.type === 'audio/mpeg' && sliced(r.own.streams), tag + 'the copy WebKit stores holds the same bytes, and keeps its type');
      ok(r.partCount.got === whole && r.partCount.streams[1] === 1000 && r.partCount.streams.length === 9, tag + 'a read refused part-way carries on from the byte it had reached (' + r.partCount.streams.length + ' reads)');
      ok(!r.partOwn.error && r.partOwn.same, tag + 'and its copy holds each byte once, in order');
      ok(!r.stored.error && r.stored.back && r.stored.back.got === whole && r.stored.same, tag + 'a recording stored and read back is whole');
      ok(r.short.got === 4200 && r.short.streams.length === 1, tag + 'a file that ends early with no error is found short, and nothing is sliced');
      ok(r.none.error === 'NotReadableError', tag + 'slices refused too: the error comes out');
    } else {
      ok(r.count.error === 'NotReadableError' && r.count.streams.length === 1, tag + 'a refused read is an error, and nothing is sliced');
      ok(r.partCount.error === 'NotReadableError' && r.partCount.streams.length === 1, tag + 'refused part-way: the same');
      ok(r.short.got === 4200, tag + 'a file that ends early is found short');
    }
    // An export of the library (t1, 10,500 bytes, stored above)
    const e = await p.evaluate(async()=>{
      const bytes = new Uint8Array(10500); for(let i = 0; i < bytes.length; i++) bytes[i] = (i * 7 + (i >> 8)) & 255;
      const table = []; for(let n = 0; n < 256; n++){ let c = n; for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
      const crcOf = (u8)=>{ let c = -1; for(const x of u8) c = (c >>> 8) ^ table[(c ^ x) & 255]; return (c ^ -1) >>> 0; };
      const realAB = Blob.prototype.arrayBuffer; window.__buffers = [];
      window.__slices = []; // (the sizes read by arrayBuffer() that weren't refused, in turn)
      Blob.prototype.arrayBuffer = function(){ if(this.size > window.__refuseOver){ window.__buffers.push(this.size); return Promise.reject(new DOMException('The I/O read operation failed.', 'NotReadableError')); } window.__slices.push(this.size); return realAB.call(this); };
      const entry = async (zip)=>{ // the recording's entry, read from the file itself
        const u8 = new Uint8Array(await realAB.call(zip)), dv = new DataView(u8.buffer), name = new TextEncoder().encode('audio/t1');
        for(let at = 0; at + 30 < u8.length; at++){
          if(dv.getUint32(at, true) !== 0x04034b50) continue;
          const nameLen = dv.getUint16(at + 26, true), extra = dv.getUint16(at + 28, true);
          if(!name.every((x, i)=> u8[at + 30 + i] === x)) continue;
          const size = dv.getUint32(at + 18, true), data = u8.subarray(at + 30 + nameLen + extra, at + 30 + nameLen + extra + size);
          return {size, crc: dv.getUint32(at + 14, true), same: data.length === bytes.length && data.every((x, i)=> x === bytes[i])};
        }
        return null;
      };
      const run = async (over)=>{ window.__refuseOver = over; window.__refuseAfter = 0; window.__buffers.length = 0; window.__streams.length = 0; window.__slices.length = 0;
        let zip = null, error = null; try{ zip = await window.__bigread.nativeZip(); }catch(err){ error = (err && err.name) + ': ' + (err && err.message); }
        const buffers = window.__buffers.slice(), streams = window.__streams.slice(), slices = window.__slices.slice(); window.__refuseOver = Infinity;
        return {error, buffers, streams: streams.length, whole: streams.filter(n=> n >= 10500).length, slices: slices.filter(n=> n === 1000 || n === 500).length, skipped: window.__bigread.skipped(), entry: zip ? await entry(zip) : null}; };
      return {want: crcOf(bytes), refused: await run(3000), free: await run(Infinity)};
    });
    console.log(tag + JSON.stringify(e));
    const whole10 = x=> x && x.size === 10500 && x.same && x.crc === e.want;
    if(wk){
      ok(!e.refused.error && whole10(e.refused.entry), tag + 'an export with a recording past what one read may be: made, the recording in it whole, its checksum right' + (e.refused.error ? ' (' + e.refused.error + ')' : ''));
      // (2.17.026: in WebKit its checksum is read a slice at a time by arrayBuffer(), never as one stream, which WebKit holds whole in the page.)
      ok(e.refused.buffers.length === 0 && e.refused.slices >= 11, tag + 'no read of it whole by arrayBuffer() was asked for; it was read in slices (' + e.refused.slices + ' reads of a slice)');
      ok(e.refused.whole === 0 && e.free.whole === 0 && e.free.slices >= 11, tag + 'and never as one stream, refused or not (' + e.free.slices + ' reads of a slice with nothing refused)');
      ok(e.refused.skipped.length === 0, tag + 'and nothing was left out of the file');
    } else {
      ok(/NotReadableError/.test(e.refused.error || '') && !e.refused.entry, tag + 'an export refused its read: the error, as before');
    }
    ok(!e.free.error && whole10(e.free.entry) && e.free.skipped.length === 0, tag + 'nothing refused: the same file, the checksum right');
    await p.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e=>{ console.error('ERR', e); process.exit(1); });

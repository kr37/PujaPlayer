// A fake pCloud, for tests only: its approval page, its token endpoint, the
// methods PujaPlayer's shell asks (pcloud.rs: ASK and PUT), getfilelink and
// a file server, all on one port. It answers as pCloud itself was seen to on
// 28 Dec 2026 (desktop/PLAN-pcloud.md, step 1's results): refusals as HTTP
// 200 with a `result` number (2094 a token that isn't one, 2095 one that
// was revoked: the app unlinked, or approved afresh, 2009 no such
// file, 2005 no such folder, 2006 a folder that isn't empty, 2001 a bad
// name, 2008 full, 2068 a piece that isn't the next), the same name sent
// again replacing the file unless renameifexists, which gives "name (2).ext",
// a stretch past a file's end as 206 and nothing, and a token that reaches
// only the app's own folder, which is folder 0.
//   const pc = require('./fake-pcloud'); const srv = pc.start(8873);
//   srv.nodes (Map id → node), srv.tokens (Set), srv.account (the address
//   userinfo gives), srv.quota, srv.used(), srv.asked (each request's method
//   and query), srv.unlink() (every token ends), srv.full = true (2008 to
//   whatever is sent), srv.deny = true (the approval page's Deny),
//   srv.holdNext(method) (that method's next request is never answered),
//   srv.failNext(method, result) (its next answer is that result),
//   srv.loseNext('upload_write') (the next piece lands and the connection
//   closes with no answer),
//   srv.cutNext = n (the next download sends n bytes and closes),
//   srv.byName(folderId, name), srv.children(folderId).
const http = require('http'), url = require('url'), crypto = require('crypto');
function start(port){
  const nodes = new Map(); let seq = 100;
  const tokens = new Set(), revoked = new Set(), codes = new Map(), uploads = new Map(), links = new Map();
  const asked = [], hold = new Set(), fail = new Map(), lose = new Set();
  const srv = {nodes, tokens, asked, account: 'centre@example.org', quota: 10 * 1024 * 1024 * 1024, full: false, deny: false, cutNext: 0, clientId: 'pc-test-client', clientSecret: 'pc-test-secret', host: '127.0.0.1:' + port};
  nodes.set(0, {id: 0, folder: true, name: '/', parent: null, created: Date.now()});
  const children = (id)=> [...nodes.values()].filter(n=> n.parent === id);
  const byName = (parent, name)=> children(parent).find(n=> n.name === name) || null;
  srv.children = children; srv.byName = byName;
  srv.used = ()=> [...nodes.values()].reduce((n, f)=> n + (f.data ? f.data.length : 0), 0);
  srv.unlink = ()=>{ tokens.forEach(t=> revoked.add(t)); tokens.clear(); }; srv.revoked = revoked;
  srv.holdNext = (m)=> hold.add(m);
  srv.failNext = (m, result)=> fail.set(m, result);
  srv.loseNext = (m)=> lose.add(m); // (upload_write: the piece lands, its answer never comes)
  const stamp = (ms)=> Math.floor(ms / 1000);
  const meta = (n, fields, ts)=>{
    const when = ts ? stamp(n.created) : new Date(n.created).toUTCString();
    const all = n.folder ? {name: n.name, created: when, modified: when, isfolder: true, folderid: n.id, id: 'd' + n.id, parentfolderid: n.parent, ismine: true, isshared: false, icon: 'folder', thumb: false}
      : {name: n.name, created: when, modified: when, isfolder: false, fileid: n.id, id: 'f' + n.id, parentfolderid: n.parent, size: n.data.length, hash: n.id * 7919, contenttype: 'application/octet-stream', category: 0, ismine: true, isshared: false, icon: 'file', thumb: false};
    if(!fields) return all;
    const out = {}; fields.forEach(k=>{ if(k in all) out[k] = all[k]; }); return out;
  };
  const badName = (s)=> !s || s === '.' || s === '..' || s.includes('/') || s.length > 1024;
  // "name (2).ext": before the last extension, as pCloud does it.
  const renamed = (parent, name)=>{
    const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    for(let i = 2; ; i++){ const n = stem + ' (' + i + ')' + ext; if(!byName(parent, n)) return n; }
  };
  const put = (parent, name, data, rename)=>{
    const was = byName(parent, name);
    if(was && !was.folder && !rename){ was.data = data; was.created = Date.now(); return was; } // the same file, its contents replaced
    const n = {id: ++seq, folder: false, name: was ? renamed(parent, name) : name, parent, data, created: Date.now() + seq};
    nodes.set(n.id, n); return n;
  };
  const server = http.createServer((req, res)=>{
    const u = url.parse(req.url, true), q = u.query, method = u.pathname.slice(1);
    const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length'};
    const send = (status, body, headers)=>{ res.writeHead(status, Object.assign({}, cors, headers || {})); res.end(body); };
    const json = (v)=> send(200, JSON.stringify(v), {'Content-Type': 'application/json'});
    const no = (result, error)=> json({result, error});
    if(req.method === 'OPTIONS') return send(204, '');
    const chunks = [];
    req.on('data', c=> chunks.push(c));
    req.on('end', ()=>{
      const body = Buffer.concat(chunks);
      // ---- the approval page: straight back with a code (or Deny)
      if(u.pathname === '/oauth2/authorize'){
        srv.lastAuth = q;
        if(q.client_id !== srv.clientId || q.response_type !== 'code' || !q.redirect_uri) return send(400, 'bad request');
        const back = q.redirect_uri + (q.redirect_uri.includes('?') ? '&' : '?');
        if(srv.deny) return send(302, '', {Location: back + 'error=access_denied&state=' + encodeURIComponent(q.state || '')});
        // Asked to approve afresh, pCloud ends the sign-ins the account gave
        // the app before (seen on 28 Dec 2026: a second device signing in
        // with force_reapprove=1 left the first with result 2095).
        if(q.force_reapprove) srv.unlink();
        const code = 'code' + crypto.randomBytes(6).toString('hex'); codes.set(code, true);
        return send(302, '', {Location: back + 'code=' + code + '&state=' + encodeURIComponent(q.state || '') + '&locationid=1&hostname=' + (srv.sayHost || 'api.pcloud.com')});
      }
      if(method === 'oauth2_token'){
        const f = req.method === 'POST' ? Object.fromEntries(new url.URLSearchParams(body.toString())) : q;
        srv.lastToken = {method: req.method, form: f};
        if(f.client_id !== srv.clientId || f.client_secret !== srv.clientSecret) return no(2012, 'Invalid \'client_secret\' provided.');
        if(!codes.has(f.code)) return no(2014, 'Invalid \'code\' provided.');
        codes.delete(f.code);
        const t = 'tok' + crypto.randomBytes(20).toString('hex'); tokens.add(t);
        return json({result: 0, access_token: t, token_type: 'bearer', userid: 4242, locationid: 1});
      }
      // ---- the file server (a link's path; no token)
      if(u.pathname.startsWith('/dl/')){
        const n = nodes.get(links.get(u.pathname));
        if(!n) return send(410, 'gone');
        const all = n.data, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
        const part = (status, buf, headers)=>{
          if(srv.cutNext){ const k = srv.cutNext; srv.cutNext = 0; res.writeHead(status, Object.assign({}, cors, headers, {'Content-Length': buf.length})); res.write(buf.subarray(0, k)); return setTimeout(()=> res.destroy(), 50); }
          send(status, buf, headers);
        };
        if(!m) return part(200, all, {'Content-Type': 'application/octet-stream'});
        const s = +m[1], e = Math.min(m[2] === '' ? all.length : +m[2] + 1, all.length);
        if(s >= all.length) return send(206, '', {'Content-Range': 'bytes ' + all.length + '-' + (all.length - 1) + '/' + all.length});
        return part(206, all.subarray(s, e), {'Content-Type': 'application/octet-stream', 'Content-Range': 'bytes ' + s + '-' + (e - 1) + '/' + all.length});
      }
      // ---- the API
      asked.push(method + (u.search || ''));
      if(hold.has(method)){ hold.delete(method); return; } // never answered
      if(fail.has(method)){ const r = fail.get(method); fail.delete(method); return no(r, 'Failed for the test.'); }
      const tok = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      if(q.access_token || q.auth) return no(1000, 'Log in required.'); // (PujaPlayer never signs in by the address)
      if(tok && revoked.has(tok[1])) return no(2095, 'Revoked \'access_token\' provided, you need to re-authorize the application.');
      if(!tok || !tokens.has(tok[1])) return no(2094, 'Invalid \'access_token\' provided.');
      const fields = q.filtermeta ? String(q.filtermeta).split(',') : null, ts = q.timeformat === 'timestamp';
      const folder = (id)=>{ const n = nodes.get(+id); return n && n.folder ? n : null; };
      const file = (id)=>{ const n = nodes.get(+id); return n && !n.folder ? n : null; };
      if(method === 'userinfo') return json({result: 0, email: srv.account, userid: 4242, quota: srv.quota, usedquota: srv.used(), premium: false});
      if(method === 'listfolder'){
        const f = folder(q.folderid); if(!f) return no(2005, 'Directory does not exist.');
        const kids = children(f.id).filter(n=> !(q.nofiles && !n.folder)).sort((a, b)=> a.name < b.name ? -1 : 1);
        return json({result: 0, metadata: Object.assign(meta(f, fields, ts), {contents: kids.map(n=> meta(n, fields, ts))})});
      }
      if(method === 'stat'){ const n = file(q.fileid); return n ? json({result: 0, metadata: meta(n, fields, ts)}) : no(2009, 'File not found.'); }
      if(method === 'createfolderifnotexists'){
        const f = folder(q.folderid); if(!f) return no(2005, 'Directory does not exist.');
        if(badName(q.name)) return no(2001, 'Invalid file/folder name.');
        const was = byName(f.id, q.name);
        if(was && was.folder) return json({result: 0, created: false, metadata: meta(was, fields, ts)});
        const n = {id: ++seq, folder: true, name: q.name, parent: f.id, created: Date.now()}; nodes.set(n.id, n);
        return json({result: 0, created: true, metadata: meta(n, fields, ts)});
      }
      if(method === 'deletefile'){ const n = file(q.fileid); if(!n) return no(2009, 'File not found.'); nodes.delete(n.id); return json({result: 0, metadata: Object.assign(meta(n, fields, ts), {isdeleted: true})}); }
      if(method === 'deletefolder'){
        const f = folder(q.folderid); if(!f || f.id === 0) return no(2005, 'Directory does not exist.');
        if(children(f.id).length) return no(2006, 'Folder is not empty.');
        nodes.delete(f.id); return json({result: 0, metadata: Object.assign(meta(f, fields, ts), {isdeleted: true})});
      }
      if(method === 'getfilelink'){
        const n = file(q.fileid); if(!n) return no(2009, 'File not found.');
        const p = '/dl/' + crypto.randomBytes(12).toString('hex') + '/' + encodeURIComponent(n.name); links.set(p, n.id);
        return json({result: 0, hosts: [srv.host], path: p, size: n.data.length, expires: new Date(Date.now() + 6 * 3600000).toUTCString()});
      }
      if(method === 'uploadfile'){
        if(req.headers['transfer-encoding']) return no(2041, 'Connection broken.'); // (pCloud takes no chunked encoding)
        const f = folder(q.folderid); if(!f) return no(2005, 'Directory does not exist.');
        if(badName(q.filename)) return no(2001, 'Invalid file/folder name.');
        if(srv.full || srv.used() + body.length > srv.quota) return no(2008, 'User is over quota.');
        const n = put(f.id, q.filename, body, q.renameifexists === '1');
        return json({result: 0, fileids: [n.id], metadata: [meta(n, fields, ts)]});
      }
      if(method === 'upload_create'){ const id = ++seq; uploads.set(id, []); return json({result: 0, uploadid: id}); }
      if(method === 'upload_write'){
        const up = uploads.get(+q.uploadid); if(!up) return no(1900, 'Upload not found.');
        const have = up.reduce((n, b)=> n + b.length, 0);
        if(+q.uploadoffset !== have) return no(2068, 'Error writing to upload.');
        if(srv.full) return no(2008, 'User is over quota.');
        up.push(body);
        if(lose.has(method)){ lose.delete(method); return res.destroy(); }
        return json({result: 0});
      }
      if(method === 'upload_info'){ const up = uploads.get(+q.uploadid); if(!up) return no(1900, 'Upload not found.'); return json({result: 0, size: up.reduce((n, b)=> n + b.length, 0)}); }
      if(method === 'upload_save'){
        const up = uploads.get(+q.uploadid); if(!up) return no(1900, 'Upload not found.');
        const f = folder(q.folderid); if(!f) return no(2005, 'Directory does not exist.');
        if(badName(q.name)) return no(2001, 'Invalid file/folder name.');
        const data = Buffer.concat(up);
        if(srv.full || srv.used() + data.length > srv.quota) return no(2008, 'User is over quota.');
        uploads.delete(+q.uploadid);
        return json({result: 0, metadata: meta(put(f.id, q.name, data, false), fields, ts)});
      }
      return no(1000, 'Log in required.'); // (as pCloud answers a method an app's token may not use)
    });
  });
  server.listen(port, '127.0.0.1');
  srv.close = ()=> server.close();
  return srv;
}
module.exports = {start};

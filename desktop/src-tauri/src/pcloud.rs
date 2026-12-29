// A shared library kept in pCloud (shell 2.15.0; desktop/PLAN-pcloud.md on
// dev). pCloud answers a web page's requests only on its own terms: the
// apps' page (tauri://localhost) isn't an address it lets fetch a file, and
// WebKit can't send a big recording in one request. So the page asks
// nothing of pCloud itself: everything goes through here, with offering.rs's
// habits.
//  - Three commands. p37_pcloud_ask: one of a short list of pCloud's methods
//    (ASK), its answer handed to the page as it came. p37_pcloud_get: a file
//    or a stretch of it, onto the end of a file in the library's folder, or
//    to the page when small. p37_pcloud_put: bytes from a file in a folder on
//    the list, or from the page when small, as one file (uploadfile) or as
//    one piece of a big one (upload_write).
//  - What to do with an answer is the page's business, so it can change
//    without a new app: pCloud's refusals come as HTTP 200 with a `result`
//    number, and the page reads them (2094 and 1000: sign in again; 2008:
//    full; 2009, 2005: not there). The page drives a big recording's pieces
//    too (upload_create, each upload_write, upload_info after an answer that
//    didn't come, upload_save).
//  - The token is the page's (it lies in the library's settings, as Drive's
//    does) and comes with each call. It goes to pCloud in a header, never in
//    an address, and is taken out of every error handed back, as a download
//    link's path is: the page logs errors. A link never reaches the page.
//  - Only pCloud's two API hosts are asked, and a file is fetched only from
//    a host under pcloud.com that a link names.
//  - Every wait has an end: 30 s to connect, 60 s with nothing arriving or
//    nothing going, 60 s to an answer once the request is sent, half an hour
//    in all.
use std::collections::{BTreeMap, HashMap};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use base64::Engine;

pub const HOSTS: [&str; 2] = ["api.pcloud.com", "eapi.pcloud.com"];
// What the page may ask. Nothing that shares, moves, or deletes a folder
// with what's in it.
pub const ASK: [&str; 9] = ["userinfo", "listfolder", "stat", "createfolderifnotexists", "deletefile", "deletefolder", "upload_create", "upload_info", "upload_save"];
pub const PUT: [&str; 2] = ["uploadfile", "upload_write"];
// An answer handed to the page (a folder's list with some thousands of files
// is a few MB), a file handed to the page (a library's document), and the
// bytes of one request sent (a piece is 8 MB; the page chooses).
pub const SAID_MAX: u64 = 64 << 20;
pub const TO_PAGE_MAX: u64 = 64 << 20;
pub const PUT_MAX: u64 = 64 << 20;
// A link is good for six hours (step 1 of the plan); one is used for an hour.
const LINK_FOR: Duration = Duration::from_secs(3600);
const LINKS_KEPT: usize = 200;

// Where pCloud is. Only the tests have another answer.
pub struct Where { api: String, link_scheme: &'static str, any_link_host: bool }
impl Where {
    pub fn real(host: &str) -> Result<Where, String> {
        if !HOSTS.contains(&host) { return Err("not one of pCloud's hosts".into()); }
        Ok(Where { api: format!("https://{}", host), link_scheme: "https", any_link_host: false })
    }
    #[cfg(test)]
    fn test(base: &str) -> Where { Where { api: base.to_string(), link_scheme: "http", any_link_host: true } }
}

#[derive(serde::Serialize, Debug, Default, PartialEq)]
pub struct Said { pub status: u16, pub body: String }

#[derive(serde::Serialize, Debug, Default, PartialEq)]
pub struct Got {
    // Of the download; 0 when pCloud gave no link.
    pub status: u16,
    // pCloud's refusal to give a link (its `result`, never 0 here) and its words.
    pub result: Option<i64>,
    pub error: Option<String>,
    // The whole file's size.
    pub total: Option<u64>,
    // How many bytes came: written to the file, or in `body`.
    pub bytes: u64,
    // For the page: the bytes, base64 (not when they went to a file).
    pub body: Option<String>,
}

#[derive(Clone)]
struct Link { hosts: Vec<String>, path: String, size: Option<u64>, at: Instant }
static LINKS: Mutex<Option<HashMap<(String, u64), Link>>> = Mutex::new(None);
fn link_kept(api: &str, file: u64) -> Option<Link> {
    let mut g = LINKS.lock().unwrap();
    let m = g.get_or_insert_with(HashMap::new);
    let k = (api.to_string(), file);
    match m.get(&k) { Some(l) if l.at.elapsed() < LINK_FOR => Some(l.clone()), Some(_) => { m.remove(&k); None } None => None }
}
fn link_keep(api: &str, file: u64, l: &Link) {
    let mut g = LINKS.lock().unwrap();
    let m = g.get_or_insert_with(HashMap::new);
    if m.len() >= LINKS_KEPT { m.clear(); }
    m.insert((api.to_string(), file), l.clone());
}
fn link_drop(api: &str, file: u64) { if let Some(m) = LINKS.lock().unwrap().as_mut() { m.remove(&(api.to_string(), file)); } }

// Safe in a header, and nothing like a sentence.
pub fn token_ok(t: &str) -> bool { (8..=512).contains(&t.len()) && t.bytes().all(|b| (0x21..=0x7e).contains(&b)) }
// A parameter's name: pCloud's are lower-case words. Never a way to sign in
// by the address, or to have the answer in another shape.
pub fn param_ok(k: &str, v: &str) -> bool {
    (1..=40).contains(&k.len()) && k.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        && !["access_token", "auth", "username", "password", "passworddigest", "getauth", "logout", "callback", "authexpire", "authinactiveexpire"].contains(&k)
        && v.len() <= 4096
}
// A host a link names: under pcloud.com, and nothing but a host's name.
pub fn link_host_ok(h: &str) -> bool {
    h.len() <= 100 && h.ends_with(".pcloud.com") && !h.starts_with('.') && h.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
}
fn link_path_ok(p: &str) -> bool {
    p.starts_with('/') && p.len() <= 2000 && p.bytes().all(|b| (0x21..=0x7e).contains(&b) && !b"?#\\\"<>".contains(&b))
}

// "bytes 0-9/2560": the first byte, one past the last, and the whole size.
// ("bytes 2560-2559/2560" is nothing: one past its last is its first.)
fn stretch_said(content_range: &str) -> Option<(u64, u64, Option<u64>)> {
    let (range, total) = content_range.trim().strip_prefix("bytes ")?.split_once('/')?;
    let (s, last) = range.split_once('-')?;
    let (s, last): (u64, u64) = (s.trim().parse().ok()?, last.trim().parse().ok()?);
    Some((s, last + 1, total.trim().parse().ok()))
}

fn query(params: &BTreeMap<String, String>) -> Result<String, String> {
    let mut q = String::new();
    for (k, v) in params {
        if !param_ok(k, v) { return Err(format!("not a parameter to ask pCloud with: {}", k.chars().take(40).collect::<String>())); }
        q.push(if q.is_empty() { '?' } else { '&' });
        q.push_str(k); q.push('='); q.push_str(&crate::oauth::percent_encode(v));
    }
    Ok(q)
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .tls_config(crate::net::tls())
        .timeout_connect(Some(Duration::from_secs(30)))
        .timeout_recv_response(Some(Duration::from_secs(60)))
        .timeout_per_read(Some(Duration::from_secs(60)))
        .timeout_per_write(Some(Duration::from_secs(60)))
        .timeout_global(Some(Duration::from_secs(1800)))
        .http_status_as_error(false)
        .user_agent("PujaPlayer")
        .build().into()
}

fn scrub(s: String, token: &str, path: Option<&str>) -> String {
    let s = s.replace(token, "…");
    match path { Some(p) if !p.is_empty() => s.replace(p, "…"), _ => s }
}

fn said(mut res: ureq::http::Response<ureq::Body>, token: &str) -> Result<Said, String> {
    let status = res.status().as_u16();
    let mut b = Vec::new();
    res.body_mut().as_reader().take(SAID_MAX + 1).read_to_end(&mut b).map_err(|e| scrub(e.to_string(), token, None))?;
    if b.len() as u64 > SAID_MAX { return Err("pCloud's answer is too big to hand to the page".into()); }
    Ok(Said { status, body: scrub(String::from_utf8_lossy(&b).into_owned(), token, None) })
}

// One of pCloud's methods, asked; its answer as it came.
pub fn ask(w: &Where, token: &str, method: &str, params: &BTreeMap<String, String>) -> Result<Said, String> {
    if !ASK.contains(&method) { return Err("not something PujaPlayer asks of pCloud".into()); }
    if !token_ok(token) { return Err("no sign-in to ask pCloud with".into()); }
    let url = format!("{}/{}{}", w.api, method, query(params)?);
    let res = agent().get(&url).header("Authorization", &format!("Bearer {}", token)).call().map_err(|e| scrub(e.to_string(), token, None))?;
    said(res, token)
}

// Bytes sent: one file whole, or one piece of a big one.
pub fn put(w: &Where, token: &str, method: &str, params: &BTreeMap<String, String>, body: &[u8]) -> Result<Said, String> {
    if !PUT.contains(&method) { return Err("not a way PujaPlayer sends to pCloud".into()); }
    if !token_ok(token) { return Err("no sign-in to ask pCloud with".into()); }
    if body.len() as u64 > PUT_MAX { return Err("too much for one request".into()); }
    let url = format!("{}/{}{}", w.api, method, query(params)?);
    // (A slice is sent with its length said: pCloud takes no chunked encoding.)
    let res = agent().put(&url).header("Authorization", &format!("Bearer {}", token)).send(body).map_err(|e| scrub(e.to_string(), token, None))?;
    said(res, token)
}

fn link_of(w: &Where, token: &str, file: u64) -> Result<Result<Link, (i64, String)>, String> {
    let url = format!("{}/getfilelink?fileid={}&forcedownload=1", w.api, file);
    let mut res = agent().get(&url).header("Authorization", &format!("Bearer {}", token)).call().map_err(|e| scrub(e.to_string(), token, None))?;
    let status = res.status().as_u16();
    let mut b = Vec::new();
    res.body_mut().as_reader().take(1 << 20).read_to_end(&mut b).map_err(|e| scrub(e.to_string(), token, None))?;
    let j: serde_json::Value = serde_json::from_slice(&b).map_err(|_| format!("pCloud answered HTTP {} and no JSON", status))?;
    let result = j.get("result").and_then(|v| v.as_i64()).unwrap_or(-1);
    if result != 0 {
        let why: String = j.get("error").and_then(|v| v.as_str()).unwrap_or("").chars().take(200).collect();
        return Ok(Err((result, scrub(why, token, None))));
    }
    let hosts: Vec<String> = j.get("hosts").and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|h| h.as_str()).filter(|h| w.any_link_host || link_host_ok(h)).map(str::to_string).collect()).unwrap_or_default();
    let path = j.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if hosts.is_empty() || !link_path_ok(&path) { return Err("pCloud's link isn't one to follow".into()); }
    Ok(Ok(Link { hosts, path, size: j.get("size").and_then(|v| v.as_u64()), at: Instant::now() }))
}

// A file, or the stretch start..end of it (`end` one past the last byte
// wanted, as fs_read's is). `into`: the file the bytes go onto the end of,
// which must be `at` bytes long before (files::size_is: a piece can't land
// twice); looked at before anything is asked of pCloud. Without `into`, the
// bytes are handed back for the page.
pub fn get(w: &Where, token: &str, file: u64, start: Option<u64>, end: Option<u64>, into: Option<(&Path, &str, Option<u64>)>) -> Result<Got, String> {
    if !token_ok(token) { return Err("no sign-in to ask pCloud with".into()); }
    let dest = match into {
        Some((root, rel, at)) => {
            if rel.is_empty() { return Err("no file name".into()); }
            let p = crate::files::resolve(root, rel)?;
            crate::files::size_is(&p, at)?;
            if let Some(dir) = p.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
            Some(crate::files::resolve(root, rel)?) // the folders just made are still inside
        }
        None => None,
    };
    let range = crate::offering::range_header(start, end);
    let mut last = String::from("pCloud gave no link that answers");
    // A link that is refused (or whose hosts don't answer) is asked for once
    // more, then given up.
    for round in 0..2 {
        let link = match link_kept(&w.api, file).filter(|_| round == 0) {
            Some(l) => l,
            None => match link_of(w, token, file)? {
                Ok(l) => { link_keep(&w.api, file, &l); l }
                Err((result, why)) => return Ok(Got { result: Some(result), error: Some(why), ..Default::default() }),
            },
        };
        let clean = |e: String| scrub(e, token, Some(&link.path));
        for host in &link.hosts {
            let mut req = agent().get(&format!("{}://{}{}", w.link_scheme, host, link.path));
            if let Some(r) = &range { req = req.header("Range", r); }
            let mut res = match req.call() { Ok(r) => r, Err(e) => { last = clean(e.to_string()); continue; } };
            let status = res.status().as_u16();
            let mut out = Got { status, total: link.size, ..Default::default() };
            // Past the end of the file: the page's answer, not the link's fault.
            if status == 416 { return Ok(out); }
            if !(200..300).contains(&status) { last = format!("pCloud's file server answered HTTP {}", status); continue; }
            // The stretch asked for, or nothing: a whole file in answer to a
            // stretch would land on the end of the file as if it were the piece.
            if range.is_some() && status != 206 { return Err("pCloud sent the whole file for a stretch of it".into()); }
            // pCloud's file server answers a stretch past the file's end with
            // 206 and nothing ("bytes N-(N-1)/N", seen 28 Dec 2026), not 416:
            // said here as 416, which is what it is. And a stretch that
            // starts somewhere else never lands as the piece asked for.
            if range.is_some() {
                let said = res.headers().get("content-range").and_then(|v| v.to_str().ok()).and_then(stretch_said);
                match said {
                    Some((s, e, total)) => {
                        out.total = total.or(out.total);
                        if e <= s { out.status = 416; return Ok(out); }
                        if s != start.unwrap_or(0) { return Err("pCloud sent another stretch than the one asked for".into()); }
                    }
                    None => return Err("pCloud didn't say which stretch it sent".into()),
                }
            }
            let mut reader = res.body_mut().as_reader();
            match &dest {
                Some(p) => {
                    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(p).map_err(|e| e.to_string())?;
                    let mut buf = vec![0u8; 256 << 10];
                    loop {
                        // (What came before a failure stays on the file: the
                        // page looks at its size and carries on from there.)
                        let n = reader.read(&mut buf).map_err(|e| clean(e.to_string()))?;
                        if n == 0 { break; }
                        f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                        out.bytes += n as u64;
                    }
                }
                None => {
                    let mut b = Vec::new();
                    reader.take(TO_PAGE_MAX + 1).read_to_end(&mut b).map_err(|e| clean(e.to_string()))?;
                    if b.len() as u64 > TO_PAGE_MAX { return Err("too big to hand to the page".into()); }
                    out.bytes = b.len() as u64;
                    out.body = Some(base64::engine::general_purpose::STANDARD.encode(&b));
                }
            }
            return Ok(out);
        }
        link_drop(&w.api, file);
    }
    Err(last)
}

// host: one of pCloud's two. token: the library's. method: one of ASK.
#[tauri::command]
pub async fn p37_pcloud_ask(host: String, token: String, method: String, params: Option<BTreeMap<String, String>>) -> Result<Said, String> {
    crate::blocking(move || ask(&Where::real(&host)?, &token, &method, &params.unwrap_or_default())).await
}

// file: pCloud's fileid. start, end: a stretch of it. root, path, at: onto
// the end of that file in a folder on the list, which is `at` bytes long.
#[tauri::command]
pub async fn p37_pcloud_get(app: tauri::AppHandle, host: String, token: String, file: u64, start: Option<u64>, end: Option<u64>, root: Option<String>, path: Option<String>, at: Option<u64>) -> Result<Got, String> {
    use tauri::Manager;
    crate::blocking(move || {
        let w = Where::real(&host)?;
        match (root, path) {
            (Some(root), Some(path)) => {
                crate::files::may_change(&root)?;
                let base = app.state::<crate::files::Roots>().get(&root)?;
                get(&w, &token, file, start, end, Some((&base, &path, at)))
            }
            (None, None) => get(&w, &token, file, start, end, None),
            _ => Err("a root and a path, or neither".into()),
        }
    }).await
}

// The bytes start..end of a file in a folder on the list, at most PUT_MAX.
pub fn stretch(base: &Path, rel: &str, start: Option<u64>, end: Option<u64>) -> Result<Vec<u8>, String> {
    let len = std::fs::metadata(crate::files::resolve(base, rel)?).map_err(|e| e.to_string())?.len();
    let (s, e) = (start.unwrap_or(0), end.unwrap_or(len).min(len));
    if s > e { return Err("that stretch isn't in the file".into()); }
    if e - s > PUT_MAX { return Err("too much for one request".into()); }
    let b = crate::files::read(base, rel, s, Some(e))?;
    // (The file may have changed between the two looks.)
    if b.len() as u64 != e - s { return Err("the file changed while it was read".into()); }
    Ok(b)
}

// method: uploadfile or upload_write. The bytes: start..end of the file at
// root and path, or `body` (base64) from the page.
#[tauri::command]
pub async fn p37_pcloud_put(app: tauri::AppHandle, host: String, token: String, method: String, params: Option<BTreeMap<String, String>>, root: Option<String>, path: Option<String>, start: Option<u64>, end: Option<u64>, body: Option<String>) -> Result<Said, String> {
    use tauri::Manager;
    crate::blocking(move || {
        let w = Where::real(&host)?;
        let bytes = match (root, path, body) {
            (Some(root), Some(path), None) => stretch(&app.state::<crate::files::Roots>().get_read(&root, &path)?, &path, start, end)?,
            (None, None, Some(b)) => base64::engine::general_purpose::STANDARD.decode(b.as_bytes()).map_err(|_| "the bytes aren't base64".to_string())?,
            _ => return Err("a root and a path, or the bytes".into()),
        };
        put(&w, &token, &method, &params.unwrap_or_default(), &bytes)
    }).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    // A stand-in for pCloud, its API and its file server in one: answers each
    // request with what `answer` makes of it, and keeps what was asked.
    struct Asked { line: String, auth: String, range: String, length: String, chunked: bool, body: Vec<u8> }
    struct Fake { base: String, host: String, asked: Arc<Mutex<Vec<Asked>>> }
    type Reply = (u16, Vec<(&'static str, String)>, Vec<u8>);
    fn fake(answer: impl Fn(&Asked, &str) -> Reply + Send + 'static) -> Fake {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let host = format!("127.0.0.1:{}", l.local_addr().unwrap().port());
        let base = format!("http://{}", host);
        let asked = Arc::new(Mutex::new(Vec::new()));
        let (asked2, host2) = (asked.clone(), host.clone());
        std::thread::spawn(move || for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            let mut all = Vec::new();
            let mut buf = [0u8; 65536];
            let (mut head_end, mut want) = (None, 0usize);
            loop {
                let n = s.read(&mut buf).unwrap_or(0);
                if n == 0 { break; }
                all.extend_from_slice(&buf[..n]);
                if head_end.is_none() {
                    if let Some(i) = all.windows(4).position(|w| w == b"\r\n\r\n") {
                        head_end = Some(i + 4);
                        let head = String::from_utf8_lossy(&all[..i]).to_ascii_lowercase();
                        want = head.lines().find_map(|l| l.strip_prefix("content-length: ")).and_then(|v| v.trim().parse().ok()).unwrap_or(0);
                    }
                }
                if let Some(h) = head_end { if all.len() >= h + want { break; } }
            }
            let h = head_end.unwrap_or(all.len());
            let head = String::from_utf8_lossy(&all[..h]).into_owned();
            let of = |name: &str| head.lines().find_map(|l| { let (k, v) = l.split_once(':')?; k.eq_ignore_ascii_case(name).then(|| v.trim().to_string()) }).unwrap_or_default();
            let a = Asked { line: head.lines().next().unwrap_or("").to_string(), auth: of("authorization"), range: of("range"), length: of("content-length"), chunked: of("transfer-encoding").to_ascii_lowercase().contains("chunked"), body: all[h..].to_vec() };
            let (status, headers, body) = answer(&a, &host2);
            asked2.lock().unwrap().push(a);
            let mut out = format!("HTTP/1.1 {} X\r\nContent-Length: {}\r\nConnection: close\r\n", status, body.len());
            for (k, v) in headers { out.push_str(&format!("{}: {}\r\n", k, v)); }
            out.push_str("\r\n");
            let _ = s.write_all(out.as_bytes());
            let _ = s.write_all(&body);
        });
        Fake { base, host, asked }
    }
    fn json(v: serde_json::Value) -> Reply { (200, vec![("Content-Type", "application/json".into())], v.to_string().into_bytes()) }
    fn tmpdir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("p37-pcloud-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap(); d
    }
    fn body_of(g: &Got) -> Vec<u8> { base64::engine::general_purpose::STANDARD.decode(g.body.as_deref().unwrap()).unwrap() }
    fn params(list: &[(&str, &str)]) -> BTreeMap<String, String> { list.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect() }
    const TOKEN: &str = "SECRETtoken0123456789";
    const LINK: &str = "/cBZsecretLINK/pieces.bin";
    // The whole "file" is 0..=255, ten times over.
    fn whole() -> Vec<u8> { (0..2560u32).map(|i| (i % 256) as u8).collect() }
    // getfilelink names this stand-in as its host; the file is at LINK.
    fn files(a: &Asked, host: &str) -> Reply {
        if a.line.starts_with("GET /getfilelink?") { return json(serde_json::json!({"result": 0, "hosts": [host], "path": LINK, "size": 2560, "expires": "x"})); }
        if !a.line.starts_with(&format!("GET {} ", LINK)) { return (404, vec![], vec![]); }
        let all = whole();
        if a.range.is_empty() { return (200, vec![], all); }
        match crate::files::parse_range(&a.range, all.len() as u64) {
            Some((s, e)) => (206, vec![("Content-Range", format!("bytes {}-{}/{}", s, e - 1, all.len()))], all[s as usize..e as usize].to_vec()),
            // (As pCloud's file server does it: 206 and nothing.)
            None => (206, vec![("Content-Range", format!("bytes {}-{}/{}", all.len(), all.len() - 1, all.len()))], vec![]),
        }
    }

    #[test]
    fn only_pclouds_two_hosts() {
        assert!(Where::real("api.pcloud.com").is_ok() && Where::real("eapi.pcloud.com").is_ok());
        for bad in ["", "evil.com", "api.pcloud.com.evil.com", "api.pcloud.com/x", "api.pcloud.com:8443", "API.pcloud.com", "xapi.pcloud.com"] { assert!(Where::real(bad).is_err(), "{bad}"); }
        assert_eq!(Where::real("eapi.pcloud.com").unwrap().api, "https://eapi.pcloud.com");
    }
    #[test]
    fn a_links_host_is_under_pcloud() {
        for ok in ["c123.pcloud.com", "p-def4.pcloud.com", "vc1.eu.pcloud.com"] { assert!(link_host_ok(ok), "{ok}"); }
        for bad in ["pcloud.com", ".pcloud.com", "evil.com", "pcloud.com.evil.com", "xpcloud.com", "c1.pcloud.com:81", "c1.pcloud.com/x", "c1.pcloud.com@evil.com", "user:pw@c1.pcloud.com", "c1 .pcloud.com", ""] { assert!(!link_host_ok(bad), "{bad}"); }
        for bad in ["", "x/y", "/a?b", "/a#b", "/a b", "/a\nb"] { assert!(!link_path_ok(bad), "{bad:?}"); }
        assert!(link_path_ok(LINK));
        // A link to somewhere else is never followed.
        let f = fake(|a, _| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": ["evil.example.com", "pcloud.com.evil.example"], "path": "/x"})) } else { (200, vec![], b"never".to_vec()) });
        let w = Where { api: f.base.clone(), link_scheme: "http", any_link_host: false };
        let e = get(&w, TOKEN, 71, None, None, None).unwrap_err();
        assert!(e.contains("isn't one to follow"), "{e}");
        assert_eq!(f.asked.lock().unwrap().len(), 1);
    }
    #[test]
    fn only_the_short_list_is_asked() {
        let f = fake(|_, _| json(serde_json::json!({"result": 0})));
        let w = Where::test(&f.base);
        for bad in ["deletefolderrecursive", "sharefolder", "getfilelink", "uploadfile", "logout", "oauth2_token", "listfolder/../x", "listfolder?x=1", ""] {
            assert!(ask(&w, TOKEN, bad, &BTreeMap::new()).is_err(), "{bad}");
        }
        for bad in ["listfolder", "deletefile", "upload_save", "uploadfile?x", ""] { assert!(put(&w, TOKEN, bad, &BTreeMap::new(), b"x").is_err(), "{bad}"); }
        for (k, v) in [("access_token", "x"), ("auth", "x"), ("password", "x"), ("callback", "x"), ("Folderid", "1"), ("folder id", "1"), ("a&b", "1"), ("", "1"), ("folderid=0&x", "1")] {
            assert!(ask(&w, TOKEN, "listfolder", &params(&[(k, v)])).is_err(), "{k}");
        }
        for bad in ["", "short", "has space in it", "line\nbreak-in-a-token", "tökentökentöken"] { assert!(ask(&w, bad, "userinfo", &BTreeMap::new()).is_err(), "{bad:?}"); }
        assert!(f.asked.lock().unwrap().is_empty());
    }
    #[test]
    fn asked_with_the_token_in_a_header_and_never_in_the_address() {
        let f = fake(|_, _| json(serde_json::json!({"result": 0, "metadata": {"name": "a b&c", "contents": []}})));
        let a = ask(&Where::test(&f.base), TOKEN, "listfolder", &params(&[("folderid", "0"), ("filtermeta", "name,fileid"), ("name", "a b&c=d/é")])).unwrap();
        assert_eq!(a.status, 200);
        assert_eq!(serde_json::from_str::<serde_json::Value>(&a.body).unwrap()["metadata"]["name"], "a b&c");
        let asked = f.asked.lock().unwrap();
        assert_eq!(asked[0].line, "GET /listfolder?filtermeta=name%2Cfileid&folderid=0&name=a%20b%26c%3Dd%2F%C3%A9 HTTP/1.1");
        assert_eq!(asked[0].auth, format!("Bearer {TOKEN}"));
        assert!(!asked[0].line.contains(TOKEN));
    }
    #[test]
    fn pclouds_refusals_reach_the_page_as_they_came() {
        // HTTP 200 with a result number: the page's to read.
        let f = fake(|_, _| json(serde_json::json!({"result": 2094, "error": "Invalid 'access_token' provided."})));
        let a = ask(&Where::test(&f.base), TOKEN, "userinfo", &BTreeMap::new()).unwrap();
        assert_eq!((a.status, serde_json::from_str::<serde_json::Value>(&a.body).unwrap()["result"].as_i64()), (200, Some(2094)));
        // Its own trouble, with no JSON: the status, and the token not in what's said.
        let f = fake(|a, _| (502, vec![], format!("<html>bad gateway {}</html>", a.auth).into_bytes()));
        let a = ask(&Where::test(&f.base), TOKEN, "userinfo", &BTreeMap::new()).unwrap();
        assert_eq!(a.status, 502);
        assert!(a.body.contains("bad gateway") && !a.body.contains(TOKEN), "{}", a.body);
    }
    #[test]
    fn nothing_answering_is_an_error_without_the_token() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}/{}", l.local_addr().unwrap().port(), TOKEN);
        drop(l);
        let w = Where::test(&base);
        for e in [ask(&w, TOKEN, "userinfo", &BTreeMap::new()).unwrap_err(), put(&w, TOKEN, "uploadfile", &BTreeMap::new(), b"x").unwrap_err(), get(&w, TOKEN, 72, None, None, None).unwrap_err()] {
            assert!(!e.contains(TOKEN), "{e}");
        }
    }
    #[test]
    fn a_file_for_the_page_and_a_stretch_of_it() {
        let f = fake(files);
        let w = Where::test(&f.base);
        let g = get(&w, TOKEN, 1001, None, None, None).unwrap();
        assert_eq!((g.status, g.result, g.total, g.bytes), (200, None, Some(2560), 2560));
        assert_eq!(body_of(&g), whole());
        let g = get(&w, TOKEN, 1001, Some(2560 - 64), Some(2560), None).unwrap();
        assert_eq!((g.status, g.total, g.bytes), (206, Some(2560), 64));
        assert_eq!(body_of(&g), whole()[2560 - 64..]);
        let asked = f.asked.lock().unwrap();
        // The link was asked for once, with the token; the file's host got no token.
        assert_eq!(asked.iter().filter(|a| a.line.starts_with("GET /getfilelink?fileid=1001&")).count(), 1);
        assert_eq!(asked[0].auth, format!("Bearer {TOKEN}"));
        assert!(asked.iter().filter(|a| a.line.starts_with(&format!("GET {LINK}"))).all(|a| a.auth.is_empty()));
        assert_eq!(asked[2].range, "bytes=2496-2559");
    }
    #[test]
    fn pieces_go_onto_the_end_of_a_file() {
        let (f, d) = (fake(files), tmpdir("pieces"));
        let w = Where::test(&f.base);
        let rel = "37 Player's own files/receiving/t1.1.part";
        let g = get(&w, TOKEN, 1002, Some(0), Some(1000), Some((&d, rel, Some(0)))).unwrap();
        assert_eq!((g.status, g.total, g.bytes, g.body.is_none()), (206, Some(2560), 1000, true));
        // The same piece again (a call that came twice): refused before anything is asked.
        let before = f.asked.lock().unwrap().len();
        let e = get(&w, TOKEN, 1002, Some(0), Some(1000), Some((&d, rel, Some(0)))).unwrap_err();
        assert!(e.contains("a piece is missing or came twice"), "{e}");
        assert_eq!(f.asked.lock().unwrap().len(), before);
        let g = get(&w, TOKEN, 1002, Some(1000), Some(4000), Some((&d, rel, Some(1000)))).unwrap();
        assert_eq!((g.status, g.bytes), (206, 1560));
        assert_eq!(std::fs::read(d.join(rel)).unwrap(), whole());
        // Past the end (pCloud says 206 and sends nothing): 416, and the file as it was.
        let g = get(&w, TOKEN, 1002, Some(2560), Some(5000), Some((&d, rel, Some(2560)))).unwrap();
        assert_eq!((g.status, g.bytes), (416, 0));
        assert_eq!(std::fs::read(d.join(rel)).unwrap().len(), 2560);
        // Never outside the folder, and nothing asked.
        let before = f.asked.lock().unwrap().len();
        for rel in ["../x.part", "/tmp/x.part", "a/../../x.part", ""] { assert!(get(&w, TOKEN, 1002, Some(0), Some(10), Some((&d, rel, None))).is_err(), "{rel}"); }
        assert_eq!(f.asked.lock().unwrap().len(), before);
    }
    #[test]
    fn the_whole_file_for_a_stretch_never_lands_as_a_piece() {
        let f = fake(|a, host| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": [host], "path": LINK})) } else { (200, vec![], whole()) });
        let d = tmpdir("whole");
        let e = get(&Where::test(&f.base), TOKEN, 1003, Some(0), Some(100), Some((&d, "x.part", Some(0)))).unwrap_err();
        assert!(e.contains("whole file"), "{e}");
        assert!(!d.join("x.part").exists() || std::fs::read(d.join("x.part")).unwrap().is_empty());
        // Nor another stretch than the one asked for, nor one it doesn't name.
        for (said, why) in [(Some("bytes 0-99/2560"), "another stretch"), (None, "didn't say"), (Some("nonsense"), "didn't say")] {
            let f = fake(move |a, host| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": [host], "path": LINK})) } else { (206, said.map(|s| vec![("Content-Range", s.to_string())]).unwrap_or_default(), whole()[..100].to_vec()) });
            let e = get(&Where::test(&f.base), TOKEN, 1009, Some(500), Some(600), Some((&d, "y.part", Some(0)))).unwrap_err();
            assert!(e.contains(why), "{e}");
            assert!(!d.join("y.part").exists() || std::fs::read(d.join("y.part")).unwrap().is_empty());
        }
        assert_eq!(stretch_said("bytes 0-9/2560"), Some((0, 10, Some(2560))));
        assert_eq!(stretch_said("bytes 2560-2559/2560"), Some((2560, 2560, Some(2560))));
        assert_eq!(stretch_said("bytes 5-9/*"), Some((5, 10, None)));
        assert_eq!(stretch_said("items 0-9/10"), None);
    }
    #[test]
    fn no_link_is_pclouds_answer_for_the_page() {
        let f = fake(|_, _| json(serde_json::json!({"result": 2009, "error": "File not found."})));
        let d = tmpdir("nolink");
        let g = get(&Where::test(&f.base), TOKEN, 1004, Some(0), Some(10), Some((&d, "x.part", Some(0)))).unwrap();
        assert_eq!((g.status, g.result, g.error.as_deref(), g.bytes), (0, Some(2009), Some("File not found."), 0));
        assert_eq!(f.asked.lock().unwrap().len(), 1);
    }
    #[test]
    fn a_link_that_is_refused_is_asked_for_once_more_then_given_up() {
        // The first link is refused (as one past its time would be), the second is good.
        let n = Arc::new(Mutex::new(0));
        let n2 = n.clone();
        let f = fake(move |a, host| {
            if a.line.starts_with("GET /getfilelink") { let mut n = n2.lock().unwrap(); *n += 1; return json(serde_json::json!({"result": 0, "hosts": [host], "path": format!("/link{}/f", *n), "size": 2560})); }
            if a.line.starts_with("GET /link2/f ") { (200, vec![], whole()) } else { (410, vec![], b"gone".to_vec()) }
        });
        let w = Where::test(&f.base);
        let g = get(&w, TOKEN, 1005, None, None, None).unwrap();
        assert_eq!((g.status, g.bytes), (200, 2560));
        assert_eq!(*n.lock().unwrap(), 2);
        // Kept: the next read asks for no link.
        get(&w, TOKEN, 1005, None, None, None).unwrap();
        assert_eq!(*n.lock().unwrap(), 2);
        // Always refused: two links asked for, then an error with no link in it.
        let f = fake(|a, host| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": [host], "path": LINK})) } else { (403, vec![], vec![]) });
        let e = get(&Where::test(&f.base), TOKEN, 1006, None, None, None).unwrap_err();
        assert!(e.contains("HTTP 403") && !e.contains(LINK) && !e.contains(TOKEN), "{e}");
        assert_eq!(f.asked.lock().unwrap().iter().filter(|a| a.line.starts_with("GET /getfilelink")).count(), 2);
    }
    #[test]
    fn a_links_second_host_is_tried_when_the_first_doesnt_answer() {
        let dead = { let l = TcpListener::bind("127.0.0.1:0").unwrap(); format!("127.0.0.1:{}", l.local_addr().unwrap().port()) };
        let f = fake(move |a, host| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": [dead, host], "path": LINK, "size": 2560})) } else { files(a, host) });
        let g = get(&Where::test(&f.base), TOKEN, 1007, Some(0), Some(10), None).unwrap();
        assert_eq!((g.status, g.bytes), (206, 10));
        let _ = &f.host;
    }
    #[test]
    fn bytes_are_sent_with_their_length_said() {
        let f = fake(|a, _| json(serde_json::json!({"result": 0, "got": a.body.len()})));
        let w = Where::test(&f.base);
        let bytes = whole();
        let a = put(&w, TOKEN, "uploadfile", &params(&[("folderid", "12"), ("filename", "000002.json.gz"), ("nopartial", "1"), ("renameifexists", "1")]), &bytes).unwrap();
        assert_eq!(serde_json::from_str::<serde_json::Value>(&a.body).unwrap()["got"], 2560);
        let a = put(&w, TOKEN, "upload_write", &params(&[("uploadid", "77"), ("uploadoffset", "8388608")]), &bytes[..100]).unwrap();
        assert_eq!(a.status, 200);
        let asked = f.asked.lock().unwrap();
        assert_eq!(asked[0].line, "PUT /uploadfile?filename=000002.json.gz&folderid=12&nopartial=1&renameifexists=1 HTTP/1.1");
        assert_eq!((asked[0].length.as_str(), asked[0].chunked, asked[0].body == bytes, asked[0].auth.as_str()), ("2560", false, true, &*format!("Bearer {TOKEN}")));
        assert_eq!(asked[1].line, "PUT /upload_write?uploadid=77&uploadoffset=8388608 HTTP/1.1");
        assert_eq!((asked[1].length.as_str(), asked[1].body.len()), ("100", 100));
        // Nothing at all: still a length (an empty file is a file).
        drop(asked);
        put(&w, TOKEN, "uploadfile", &params(&[("folderid", "12"), ("filename", "empty")]), b"").unwrap();
        let asked = f.asked.lock().unwrap();
        assert!(!asked[2].chunked);
    }
    #[test]
    fn a_stretch_of_a_file_to_send() {
        let d = tmpdir("stretch");
        std::fs::create_dir_all(d.join("audio")).unwrap();
        std::fs::write(d.join("audio/t1.1"), whole()).unwrap();
        assert_eq!(stretch(&d, "audio/t1.1", None, None).unwrap(), whole());
        assert_eq!(stretch(&d, "audio/t1.1", Some(100), Some(300)).unwrap(), whole()[100..300]);
        assert_eq!(stretch(&d, "audio/t1.1", Some(2500), Some(9999)).unwrap(), whole()[2500..]);
        assert!(stretch(&d, "audio/t1.1", Some(3000), Some(4000)).is_err());
        assert!(stretch(&d, "audio/none", None, None).is_err());
        for rel in ["../x", "/etc/passwd", "audio/../../x"] { assert!(stretch(&d, rel, None, None).is_err(), "{rel}"); }
        // More than one request takes is refused before it's read.
        let big = std::fs::File::create(d.join("audio/big")).unwrap();
        big.set_len(PUT_MAX + 1).unwrap();
        assert!(stretch(&d, "audio/big", None, None).unwrap_err().contains("too much"));
        assert_eq!(stretch(&d, "audio/big", Some(10), Some(20)).unwrap().len(), 10);
    }
    // Against pCloud itself, when someone has signed in for it: `cargo test
    // --lib pcloud::tests::real -- --ignored --nocapture`, with
    // P37_PCLOUD_TOKEN_FILE naming a JSON file with `hostname` and
    // `access_token`. Everything in a folder of its own, deleted at the end.
    // Nothing of the token or a link is printed.
    #[test]
    #[ignore]
    fn real_pcloud() {
        let Ok(file) = std::env::var("P37_PCLOUD_TOKEN_FILE") else { println!("no P37_PCLOUD_TOKEN_FILE: nothing tried"); return };
        let t: serde_json::Value = serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
        let (host, token) = (t["hostname"].as_str().unwrap().to_string(), t["access_token"].as_str().unwrap().to_string());
        let w = Where::real(&host).unwrap();
        let j = |a: Said| -> serde_json::Value { assert_eq!(a.status, 200); assert!(!a.body.contains(&token)); serde_json::from_str(&a.body).unwrap() };
        let s = |v: &serde_json::Value| v.as_u64().map(|n| n.to_string()).unwrap();
        let u = j(ask(&w, &token, "userinfo", &BTreeMap::new()).unwrap());
        assert_eq!(u["result"], 0);
        let made = j(ask(&w, &token, "createfolderifnotexists", &params(&[("folderid", "0"), ("name", "PujaPlayer shell test (delete me)")])).unwrap());
        assert_eq!(made["result"], 0, "{made}");
        let folder = s(&made["metadata"]["folderid"]);
        // (What an earlier run that failed left there.)
        let left = j(ask(&w, &token, "listfolder", &params(&[("folderid", &folder)])).unwrap());
        for c in left["metadata"]["contents"].as_array().unwrap() { j(ask(&w, &token, "deletefile", &params(&[("fileid", &s(&c["fileid"]))])).unwrap()); }
        // A small file, whole; the same name again with renameifexists gets another name.
        let small = b"{\"p37\":\"test\"}".to_vec();
        let up = |rename: bool| j(put(&w, &token, "uploadfile", &params(&[("folderid", &folder), ("filename", "000001.json"), ("nopartial", "1"), ("renameifexists", if rename { "1" } else { "0" })]), &small).unwrap());
        let (one, two) = (up(true), up(true));
        assert_eq!((one["result"].as_i64(), two["result"].as_i64()), (Some(0), Some(0)));
        println!("the same name twice: {:?} then {:?}", one["metadata"][0]["name"].as_str(), two["metadata"][0]["name"].as_str());
        assert_eq!(one["metadata"][0]["name"], "000001.json");
        assert_ne!(two["metadata"][0]["name"], "000001.json");
        // A bigger one in three pieces, from a file on disk.
        let d = tmpdir("real");
        let data: Vec<u8> = (0..(5usize << 19)).map(|i| ((i * 31 + i / 977) % 251) as u8).collect(); // 2.5 MB
        std::fs::write(d.join("out.bin"), &data).unwrap();
        let id = s(&j(ask(&w, &token, "upload_create", &BTreeMap::new()).unwrap())["uploadid"]);
        let piece = 1usize << 20;
        let mut at = 0usize;
        while at < data.len() {
            let end = (at + piece).min(data.len());
            let r = j(put(&w, &token, "upload_write", &params(&[("uploadid", &id), ("uploadoffset", &at.to_string())]), &stretch(&d, "out.bin", Some(at as u64), Some(end as u64)).unwrap()).unwrap());
            assert_eq!(r["result"], 0, "{r}");
            at = end;
        }
        let info = j(ask(&w, &token, "upload_info", &params(&[("uploadid", &id)])).unwrap());
        assert_eq!(info["size"].as_u64(), Some(data.len() as u64), "{info}");
        // A piece sent again is refused, and what is there stays as it was.
        let again = j(put(&w, &token, "upload_write", &params(&[("uploadid", &id), ("uploadoffset", "0")]), &data[..1000]).unwrap());
        println!("a piece sent again: result {}", again["result"]);
        assert_ne!(again["result"], 0);
        let saved = j(ask(&w, &token, "upload_save", &params(&[("uploadid", &id), ("folderid", &folder), ("name", "pieces: a name?.bin")])).unwrap());
        assert_eq!(saved["result"], 0, "{saved}");
        let fileid = saved["metadata"]["fileid"].as_u64().unwrap();
        assert_eq!(saved["metadata"]["size"].as_u64(), Some(data.len() as u64));
        // The list, trimmed to what the page reads.
        let list = j(ask(&w, &token, "listfolder", &params(&[("folderid", &folder), ("filtermeta", "name,fileid,size,isfolder,created"), ("timeformat", "timestamp")])).unwrap());
        let names: Vec<&str> = list["metadata"]["contents"].as_array().unwrap().iter().filter_map(|c| c["name"].as_str()).collect();
        println!("listed: {names:?}");
        assert!(names.contains(&"pieces: a name?.bin") && names.contains(&"000001.json"));
        // Back in pieces onto a file, and the end of it for the page.
        let mut at = 0u64;
        while at < data.len() as u64 {
            let g = get(&w, &token, fileid, Some(at), Some(at + (1 << 20)), Some((&d, "back.part", Some(at)))).unwrap();
            assert_eq!((g.status, g.total), (206, Some(data.len() as u64)));
            at += g.bytes;
        }
        assert!(std::fs::read(d.join("back.part")).unwrap() == data);
        let tail = get(&w, &token, fileid, Some(data.len() as u64 - 64), Some(data.len() as u64), None).unwrap();
        assert_eq!(body_of(&tail), data[data.len() - 64..]);
        let past = get(&w, &token, fileid, Some(data.len() as u64), Some(data.len() as u64 + 10), None).unwrap();
        assert_eq!((past.status, past.bytes, past.total), (416, 0, Some(data.len() as u64)));
        let whole = get(&w, &token, one["metadata"][0]["fileid"].as_u64().unwrap(), None, None, None).unwrap();
        assert_eq!((whole.status, body_of(&whole)), (200, small.clone()));
        // No such file; a token that isn't one.
        let none = get(&w, &token, 1, None, None, None).unwrap();
        println!("no such file: result {:?} {:?}", none.result, none.error);
        assert!(none.result.is_some() && none.status == 0);
        let bad = j(ask(&w, "notatokennotatokennotatoken", "userinfo", &BTreeMap::new()).unwrap());
        println!("a made-up token: result {}", bad["result"]);
        assert_eq!(bad["result"], 2094);
        // Tidy: the files, then the folder, which must be empty to go.
        for c in list["metadata"]["contents"].as_array().unwrap() {
            let r = j(ask(&w, &token, "deletefile", &params(&[("fileid", &s(&c["fileid"]))])).unwrap());
            assert_eq!(r["result"], 0, "{r}");
        }
        let gone = j(ask(&w, &token, "deletefolder", &params(&[("folderid", &folder)])).unwrap());
        assert_eq!(gone["result"], 0, "{gone}");
        println!("ALL OK against {host}");
    }
    #[test]
    fn an_answer_too_big_for_the_page() {
        let f = fake(|a, host| if a.line.starts_with("GET /getfilelink") { json(serde_json::json!({"result": 0, "hosts": [host], "path": LINK})) } else { (200, vec![], vec![0u8; (TO_PAGE_MAX + 2) as usize]) });
        assert!(get(&Where::test(&f.base), TOKEN, 1008, None, None, None).unwrap_err().contains("too big"));
    }
}

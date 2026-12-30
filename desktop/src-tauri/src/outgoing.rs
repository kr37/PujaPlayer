// Recordings on their way out of the window under names of their own (shell
// 2.17.0; kr37, 30 Dec 2026, of whole artists and albums dragged out or
// copied: "is it possible to send them out with a substructure of
// artist/album/track? Otherwise for NKT libraries, there might be a bunch of
// false duplicates"). A drag and the clipboard carry files and folders that
// are there, and nothing else every program takes; so the folders are made,
// and each recording appears in them without its bytes being copied: a clone
// on a Mac's own disk, elsewhere a hard link, a second name for the same
// file. Hundreds take a moment and no room.
// They lie in a folder of their own, by the time it was made: in the app's
// cache, or, for a library on another drive, among that library's own files,
// since a link can't cross drives. One can't be made on a drive that has no
// links (exFAT, a network's): then the files go as they are, and the page is
// told (`folders`: false). Kept for a day, for a paste later on or a program
// still copying, then removed: the names only, never what they name.
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const KEPT_MS: u128 = 24 * 3600 * 1000;
pub const FOLDER: &str = "going out";

// A recording, and the path it goes under (None: as it is).
pub type Item = (PathBuf, Option<PathBuf>);

fn now_ms() -> u128 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0) }

#[cfg(target_os = "macos")]
fn same_file(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::unix::ffi::OsStrExt;
    let c = |p: &Path| std::ffi::CString::new(p.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput));
    let (a, b) = (c(from)?, c(to)?);
    // SAFETY: two NUL-terminated paths, alive for the call.
    if unsafe { libc::clonefile(a.as_ptr(), b.as_ptr(), 0) } == 0 { return Ok(()); }
    let e = io::Error::last_os_error();
    if e.kind() == io::ErrorKind::AlreadyExists { return Err(e); }
    fs::hard_link(from, to) // (a disk of the older kind, HFS+)
}
#[cfg(not(target_os = "macos"))]
fn same_file(from: &Path, to: &Path) -> io::Result<()> { fs::hard_link(from, to) }

// Under its path in `dir`, or "Name (2).mp3" when another took that name.
fn put(dir: &Path, from: &Path, rel: &Path) -> io::Result<PathBuf> {
    let to = dir.join(rel);
    if let Some(d) = to.parent() { fs::create_dir_all(d)?; }
    let stem = to.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = to.extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
    let mut at = to.clone();
    for n in 2..1000 {
        match same_file(from, &at) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => at = to.with_file_name(format!("{} ({}){}", stem, n, ext)),
            Err(e) => return Err(e),
            Ok(()) => return Ok(at),
        }
    }
    Err(io::Error::from(io::ErrorKind::AlreadyExists))
}

fn all_in(dir: &Path, items: &[Item]) -> io::Result<Vec<PathBuf>> {
    let mut tops: Vec<PathBuf> = vec![];
    let mut seen = std::collections::HashSet::new();
    for (from, rel) in items {
        let top = match rel {
            None => from.clone(),
            Some(rel) => {
                let at = put(dir, from, rel)?;
                match at.strip_prefix(dir).ok().and_then(|r| r.components().next()) { Some(Component::Normal(first)) => dir.join(first), _ => return Err(io::Error::from(io::ErrorKind::InvalidInput)) }
            }
        };
        if seen.insert(top.clone()) { tops.push(top); }
    }
    Ok(tops)
}

pub struct Made { pub tops: Vec<PathBuf>, pub folders: bool, pub dir: Option<PathBuf> }
impl Made { pub fn undo(&self) { if let Some(d) = &self.dir { let _ = fs::remove_dir_all(d); } } }

// What to hand over: the files, or the folders and names made for them in
// the first of `bases` where that can be done.
pub fn make(bases: &[PathBuf], items: &[Item]) -> Made {
    if items.iter().any(|(_, rel)| rel.is_some()) {
        for base in bases {
            tidy(base, now_ms());
            let dir = base.join(now_ms().to_string());
            if fs::create_dir_all(base).is_err() || fs::create_dir(&dir).is_err() { continue; }
            match all_in(&dir, items) {
                Ok(tops) => return Made { tops, folders: true, dir: Some(dir) },
                Err(_) => { let _ = fs::remove_dir_all(&dir); }
            }
        }
        return Made { tops: items.iter().map(|(f, _)| f.clone()).collect(), folders: false, dir: None };
    }
    Made { tops: items.iter().map(|(f, _)| f.clone()).collect(), folders: true, dir: None }
}

// Those more than a day old, by the time in their name: only folders of the
// kind made here, and none reached through a link.
pub fn tidy(base: &Path, now: u128) -> usize {
    let Ok(rd) = fs::read_dir(base) else { return 0 };
    rd.flatten().filter(|e| {
        let made = e.file_name().to_str().filter(|n| n.len() >= 13 && n.bytes().all(|b| b.is_ascii_digit())).and_then(|n| n.parse::<u128>().ok());
        e.file_type().is_ok_and(|t| t.is_dir()) && made.is_some_and(|m| now > m && now - m > KEPT_MS) && fs::remove_dir_all(e.path()).is_ok()
    }).count()
}
pub fn tidy_now(bases: &[PathBuf]) { for b in bases { tidy(b, now_ms()); } }

#[cfg(test)]
mod tests {
    use super::*;
    fn fresh(name: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("p37-out-{}-{}", name, std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap(); d }

    #[test]
    fn folders_are_made_and_the_same_name_twice_is_kept_apart() {
        let d = fresh("make");
        let f = |n: &str| { let p = d.join(n); fs::write(&p, n).unwrap(); p };
        let (a, b, c, e) = (f("a.mp3"), f("b.mp3"), f("c.mp3"), f("e.mp3"));
        let base = d.join("base");
        let some = |s: &str| Some(PathBuf::from(s));
        let m = make(&[base.clone()], &[(a.clone(), some("Sangha/One/01 Dedication.mp3")), (b, some("Sangha/Two/01 Dedication.mp3")), (c, some("Sangha/One/01 Dedication.mp3")), (e.clone(), None)]);
        assert!(m.folders);
        let dir = m.dir.clone().unwrap();
        assert_eq!(m.tops, [dir.join("Sangha"), e]);
        let read = |r: &str| fs::read_to_string(dir.join(r)).unwrap();
        assert_eq!((read("Sangha/One/01 Dedication.mp3"), read("Sangha/Two/01 Dedication.mp3"), read("Sangha/One/01 Dedication (2).mp3")), ("a.mp3".into(), "b.mp3".into(), "c.mp3".into()));
        // The library's file replaced, as an edit does: what went out stays.
        fs::write(d.join("new"), "edited").unwrap(); fs::rename(d.join("new"), &a).unwrap();
        assert_eq!(read("Sangha/One/01 Dedication.mp3"), "a.mp3");
        m.undo();
        assert!(!dir.exists() && a.is_file());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn where_no_link_can_be_made_the_files_go_as_they_are() {
        let d = fresh("flat");
        let gone = d.join("not there.mp3");
        let m = make(&[d.join("base")], &[(gone.clone(), Some("A/B/x.mp3".into()))]);
        assert!(!m.folders && m.dir.is_none() && m.tops == [gone]);
        assert_eq!(fs::read_dir(d.join("base")).unwrap().count(), 0, "nothing left behind");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn only_folders_of_ours_a_day_old_are_removed() {
        let d = fresh("tidy");
        let now: u128 = 1_798_000_000_000;
        for n in [(now - KEPT_MS - 1).to_string(), (now - 1000).to_string(), "Photos".into(), "2025".into()] { fs::create_dir_all(d.join(n).join("x")).unwrap(); }
        fs::write(d.join("1000000000000"), "a file").unwrap();
        assert_eq!(tidy(&d, now), 1);
        assert_eq!(fs::read_dir(&d).unwrap().count(), 4);
        fs::remove_dir_all(&d).unwrap();
    }
}

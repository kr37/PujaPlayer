// Android: a second copy of each library's records, in the app's own data
// folder (shell 2.14.5; kr37, 26 Dec 2026: "Records in both is great.
// Keeping the present functionality, plus the hidden record.").
//
// Why: a library is a folder in Android › media, whole as on every other
// system. Android's copy to a new phone brings from there only what it takes
// for audio and pictures (kr37's new Pixel 6a, 26 Dec 2026: every .mp3, .m4a
// and .jpg, and no other file), so a library arrived with no marker, no
// records and no playlists, and wasn't one. The app's own data folder does
// travel, phone to phone and in Google's backup. So the small files of each
// library are kept there too, and put back into a library's folder that
// arrives without them.
//
// What is kept: every .json, .m3u8 and .txt of a library's folder outside
// music/ (the marker, the README, playlists/, and the records under
// "37 Player's own files"), except two records that can be made again and
// are most of the size: the waveforms (made again from the recordings) and
// the spare of the library record (backups.md, "The spare"). A library of
// 2,057 tracks came to about 3 MB that way (25 MB with the two); Google's
// backup takes at most 25 MB for the whole app.
//
// How it's kept: after every change the shell makes in a library's folder,
// the copy's entry for that path is made to match the folder's (`sync`:
// copied if it's there, removed if it isn't), under one lock, reading the
// folder's file again, so two changes one after the other can't leave the
// older one in the copy. At each start the whole of each library is gone
// through once on a thread of its own (`fill`), which fills the copy the
// first time and mends anything missed. A failure here never fails the write
// it follows: the folder is the library; this is only its second copy.
//
// Put back (`at_start`), before the page can ask about a folder: only on a
// phone this copy wasn't made on. A mark kept where Android's copy and backup
// never look (the app's no_backup folder) says the copy was made here; with
// the mark missing and a copy there, the app's data came from another phone,
// and each listed library whose folder has no marker gets its records back
// (the folder is made if Android hasn't brought it yet; nothing that is there
// is replaced). On the phone the copy was made on, nothing is ever put back:
// a folder deleted or moved by hand is asked about as before, never made again.
//
// Only Android has it (`Spare::off` elsewhere): an iPhone's or iPad's
// libraries are in the app's own Documents, which Apple copies whole.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// What `at_start` put back, for the page to say (p37_shell_info's `spare`).
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Restored {
    /// The library's root on the list ("lib-<id>").
    pub root: String,
    /// How many files were put into its folder.
    pub files: u64,
    /// Whether the folder was there already (Android had brought recordings).
    pub folder: bool,
}

#[derive(Default)]
pub struct Spare { dir: Option<PathBuf>, lock: Mutex<()>, restored: Mutex<Vec<Restored>> }

/// Whether a path in a library's folder is one the copy keeps.
pub fn keeps(rel: &str) -> bool {
    let rel = rel.replace('\\', "/");
    if rel.is_empty() || rel.starts_with("music/") || rel == "music" { return false; }
    let name = rel.rsplit('/').next().unwrap_or("");
    if crate::files::is_leftover(name) { return false; }
    // Made again where they're missing, and most of the records' size.
    if rel.ends_with("state/waveforms.json") || rel.ends_with("state/root%0053pare.json") { return false; }
    let lower = name.to_lowercase();
    [".json", ".m3u8", ".txt"].iter().any(|e| lower.ends_with(e))
}

fn copy_file(from: &Path, to: &Path) -> std::io::Result<()> {
    if let Some(d) = to.parent() { fs::create_dir_all(d)?; }
    let name = to.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = to.with_file_name(format!("{}.p37tmp-{}", name, std::process::id()));
    let r = fs::copy(from, &tmp).and_then(|_| { if let Ok(f) = fs::File::open(&tmp) { f.sync_all().ok(); } fs::rename(&tmp, to) });
    if r.is_err() { let _ = fs::remove_file(&tmp); }
    r
}
// Every file under `dir`, as paths from `dir` with "/", music/ at the top left out.
fn walk(dir: &Path) -> Vec<String> {
    fn go(base: &Path, rel: &str, out: &mut Vec<String>) {
        let Ok(rd) = fs::read_dir(if rel.is_empty() { base.to_path_buf() } else { base.join(rel) }) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if r == "music" { continue; }
            match e.file_type() {
                Ok(t) if t.is_dir() => go(base, &r, out),
                Ok(t) if t.is_file() => out.push(r),
                _ => {}
            }
        }
    }
    let mut out = vec![];
    go(dir, "", &mut out);
    out
}
fn same(a: &Path, b: &Path) -> bool {
    match (fs::metadata(a), fs::metadata(b)) {
        (Ok(x), Ok(y)) => x.len() == y.len() && match (x.modified(), y.modified()) { (Ok(s), Ok(t)) => t >= s, _ => false },
        _ => false,
    }
}

#[allow(dead_code)] // made and put back on Android only
impl Spare {
    /// No copy kept: every system but Android.
    pub fn off() -> Spare { Spare::default() }
    pub fn at(dir: PathBuf) -> Spare { Spare { dir: Some(dir), ..Spare::default() } }
    fn of(&self, root: &str) -> Option<PathBuf> {
        if !root.starts_with("lib-") || root.contains('/') || root.contains("..") { return None; }
        Some(self.dir.as_ref()?.join(root))
    }

    /// After a change at `rel` in a library's folder: the copy's entry is made
    /// to match (a file kept is copied, one gone is removed; a folder is gone
    /// through, or removed with everything under it).
    pub fn sync(&self, root: &str, lib: &Path, rel: &str) {
        let Some(base) = self.of(root) else { return };
        let rel = rel.replace('\\', "/");
        let Ok(safe) = crate::files::safe_rel(&rel) else { return };
        if rel.is_empty() || rel == "music" || rel.starts_with("music/") { return; }
        let (here, there) = (lib.join(&safe), base.join(&safe));
        let _g = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let r: std::io::Result<()> = (|| {
            match fs::metadata(&here) {
                Ok(m) if m.is_file() => { if keeps(&rel) { copy_file(&here, &there)?; } }
                Ok(m) if m.is_dir() => {
                    for f in walk(&here) { let r = format!("{rel}/{f}"); if keeps(&r) && !same(&here.join(&f), &there.join(&f)) { copy_file(&here.join(&f), &there.join(&f))?; } }
                    for f in walk(&there) { if !here.join(&f).is_file() { let _ = fs::remove_file(there.join(&f)); } }
                }
                _ => match fs::symlink_metadata(&there) {
                    Ok(m) if m.is_dir() => fs::remove_dir_all(&there)?,
                    Ok(_) => fs::remove_file(&there)?,
                    Err(_) => {}
                },
            }
            Ok(())
        })();
        if let Err(e) = r { eprintln!("PujaPlayer: the second copy of {rel}: {e}"); }
    }

    /// The whole of a library gone through once: what the copy lacks or holds
    /// older is copied, and what the folder no longer has is removed. Only
    /// for a folder that is a library (its marker is there): one that came
    /// without its records must not empty the copy that can rebuild it.
    /// Returns (copied, removed).
    pub fn fill(&self, root: &str, lib: &Path) -> (u64, u64) {
        let Some(base) = self.of(root) else { return (0, 0) };
        if !lib.join(crate::files::MARKER).is_file() { return (0, 0); }
        let (mut copied, mut removed) = (0, 0);
        for f in walk(lib) {
            if !keeps(&f) { continue; }
            // One file at a time under the lock, so a save isn't kept waiting for the whole library.
            let _g = self.lock.lock().unwrap_or_else(|e| e.into_inner());
            if same(&lib.join(&f), &base.join(&f)) { continue; }
            match copy_file(&lib.join(&f), &base.join(&f)) { Ok(()) => copied += 1, Err(e) => eprintln!("PujaPlayer: the second copy of {f}: {e}") }
        }
        for f in walk(&base) {
            let _g = self.lock.lock().unwrap_or_else(|e| e.into_inner());
            if !keeps(&f) || !lib.join(&f).is_file() { if fs::remove_file(base.join(&f)).is_ok() { removed += 1; } }
        }
        (copied, removed)
    }

    /// A library taken off the list: its copy goes.
    pub fn forget(&self, root: &str) {
        let Some(base) = self.of(root) else { return };
        let _g = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let _ = fs::remove_dir_all(base);
    }

    /// The copy's files put into a library's folder that has no marker,
    /// nothing there replaced. None when there's no copy of it, or the folder
    /// is a library already.
    pub fn restore(&self, root: &str, lib: &Path) -> Option<Restored> {
        let base = self.of(root)?;
        if !base.join(crate::files::MARKER).is_file() || lib.join(crate::files::MARKER).exists() { return None; }
        let folder = lib.is_dir();
        let _g = self.lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut files = 0;
        // The marker last: with it there, everything before it is (a restore
        // cut short starts again at the next start).
        let mut all = walk(&base);
        all.retain(|f| keeps(f) && f != crate::files::MARKER);
        all.push(crate::files::MARKER.to_string());
        for f in all {
            let to = lib.join(&f);
            if to.exists() { continue; }
            match copy_file(&base.join(&f), &to) {
                Ok(()) => files += 1,
                Err(e) => { eprintln!("PujaPlayer: putting back {f}: {e}"); if f == crate::files::MARKER { return None; } }
            }
        }
        Some(Restored { root: root.to_string(), files, folder })
    }

    /// What `at_start` put back in this run.
    pub fn report(&self) -> Vec<Restored> { self.restored.lock().unwrap_or_else(|e| e.into_inner()).clone() }

    /// At the app's start, before the page can ask about a folder: on a phone
    /// the copy wasn't made on (no `mark`), each listed library whose folder
    /// has no marker gets its records back. Then the mark is made.
    pub fn at_start(&self, roots: &std::collections::BTreeMap<String, String>, mark: &Path) {
        if self.dir.is_none() { return; }
        if !mark.exists() {
            let mut done = vec![];
            for (id, path) in roots {
                if let Some(r) = self.restore(id, Path::new(path)) {
                    eprintln!("PujaPlayer: {} files of {} put back from the app's own copy", r.files, id);
                    done.push(r);
                }
            }
            *self.restored.lock().unwrap_or_else(|e| e.into_inner()) = done;
            if let Some(d) = mark.parent() { let _ = fs::create_dir_all(d); }
            if let Err(e) = fs::write(mark, b"The second copy of the libraries' records was made on this device.\n") { eprintln!("PujaPlayer: the second copy's mark: {e}"); }
        }
    }

    /// After the start, on a thread of its own: every listed library gone
    /// through (`fill`), and the copies of libraries no longer listed removed.
    pub fn fill_all(&self, roots: &std::collections::BTreeMap<String, String>) {
        let Some(dir) = self.dir.as_ref() else { return };
        for (id, path) in roots { self.fill(id, Path::new(path)); }
        let Ok(rd) = fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if !roots.contains_key(&name) { self.forget(&name); if !name.starts_with("lib-") { let _ = fs::remove_dir_all(e.path()); } }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::MARKER;
    use std::collections::BTreeMap;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("p37-spare-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn put(base: &Path, rel: &str, text: &str) {
        let p = base.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }
    const OWN: &str = "37 Player's own files";
    fn library(d: &Path) -> PathBuf {
        let lib = d.join("media/My library");
        put(&lib, MARKER, "{\"format\":\"37player-library\",\"id\":\"abc\",\"name\":\"My library\"}");
        put(&lib, "README.txt", "read me");
        put(&lib, "music/Album/01 One.mp3", "sound");
        put(&lib, "music/notes.txt", "a person's own file");
        put(&lib, "playlists/Morning.m3u8", "#EXTM3U");
        put(&lib, &format!("{OWN}/state/root.json"), "{\"library\":[]}");
        put(&lib, &format!("{OWN}/state/waveforms.json"), "big");
        put(&lib, &format!("{OWN}/state/root%0053pare.json"), "big too");
        put(&lib, &format!("{OWN}/audio/t1.json"), "{\"$path\":\"music/Album/01 One.mp3\"}");
        put(&lib, &format!("{OWN}/artwork/t1.json"), "{\"$blob\":\"t1-1.jpg\"}");
        put(&lib, &format!("{OWN}/artwork/t1-1.jpg"), "picture");
        put(&lib, &format!("{OWN}/local.json"), "{}");
        lib
    }

    #[test]
    fn what_is_kept() {
        for yes in [MARKER, "README.txt", "playlists/Morning.m3u8", "playlists/Retreat/Day 1.M3U8", "37 Player's own files/state/root.json",
            "37 Player's own files/audio/t1.json", "37 Player's own files/local.json", "state/root.json", "37 Player's own files/state/shared%0042ase.json"] {
            assert!(keeps(yes), "{yes}");
        }
        for no in ["", "music", "music/Album/01 One.mp3", "music/notes.txt", "music/x.json", "37 Player's own files/artwork/t1-1.jpg", "37 Player's own files/artwork/t1-1.img",
            "37 Player's own files/audio/t1.mp3", "37 Player's own files/state/waveforms.json", "state/waveforms.json", "37 Player's own files/state/root%0053pare.json",
            "37 Player's own files/state/root.json.p37tmp-12", "playlists/a.m3u8.p37part", "37 Player's own files/state"] {
            assert!(!keeps(no), "{no}");
        }
    }

    #[test]
    fn filled_and_kept_in_step() {
        let d = tmp("step");
        let lib = library(&d);
        let s = Spare::at(d.join("data/spare"));
        let base = d.join("data/spare/lib-abc");
        // Nothing for a root that isn't a library's, or with no copy kept.
        assert_eq!(s.fill("in-1", &lib), (0, 0));
        assert_eq!(Spare::off().fill("lib-abc", &lib), (0, 0));
        Spare::off().sync("lib-abc", &lib, MARKER);
        // The first fill: the records, the playlists, the README and the marker; no sound, pictures, waveforms or spare.
        assert_eq!(s.fill("lib-abc", &lib), (7, 0));
        let mut got = walk(&base); got.sort();
        let mut want = vec![format!("{OWN}/artwork/t1.json"), format!("{OWN}/audio/t1.json"), format!("{OWN}/local.json"), format!("{OWN}/state/root.json"), MARKER.to_string(), "README.txt".to_string(), "playlists/Morning.m3u8".to_string()];
        want.sort();
        assert_eq!(got, want);
        assert_eq!(s.fill("lib-abc", &lib), (0, 0), "nothing to do the second time");
        // A record written: the copy follows.
        let root = format!("{OWN}/state/root.json");
        put(&lib, &root, "{\"library\":[1]}");
        s.sync("lib-abc", &lib, &root);
        assert_eq!(fs::read_to_string(base.join(&root)).unwrap(), "{\"library\":[1]}");
        // Sound, a picture and the waveforms written: nothing copied.
        put(&lib, "music/Album/02 Two.mp3", "more");
        s.sync("lib-abc", &lib, "music/Album/02 Two.mp3");
        s.sync("lib-abc", &lib, &format!("{OWN}/artwork/t1-1.jpg"));
        s.sync("lib-abc", &lib, &format!("{OWN}/state/waveforms.json"));
        assert_eq!(walk(&base).len(), 7);
        // A record removed, and one renamed (both ends told).
        fs::remove_file(lib.join(format!("{OWN}/audio/t1.json"))).unwrap();
        s.sync("lib-abc", &lib, &format!("{OWN}/audio/t1.json"));
        assert!(!base.join(format!("{OWN}/audio/t1.json")).exists());
        fs::rename(lib.join("playlists/Morning.m3u8"), lib.join("playlists/Evening.m3u8")).unwrap();
        s.sync("lib-abc", &lib, "playlists/Morning.m3u8");
        s.sync("lib-abc", &lib, "playlists/Evening.m3u8");
        assert!(!base.join("playlists/Morning.m3u8").exists() && base.join("playlists/Evening.m3u8").is_file());
        // A folder renamed: what is under it follows; a folder removed: gone from the copy.
        put(&lib, "playlists/Retreat/Day 1.m3u8", "#EXTM3U");
        s.sync("lib-abc", &lib, "playlists/Retreat/Day 1.m3u8");
        fs::rename(lib.join("playlists/Retreat"), lib.join("playlists/Retreat 2026")).unwrap();
        s.sync("lib-abc", &lib, "playlists/Retreat");
        s.sync("lib-abc", &lib, "playlists/Retreat 2026");
        assert!(!base.join("playlists/Retreat").exists() && base.join("playlists/Retreat 2026/Day 1.m3u8").is_file());
        fs::remove_dir_all(lib.join("playlists/Retreat 2026")).unwrap();
        s.sync("lib-abc", &lib, "playlists/Retreat 2026");
        assert!(!base.join("playlists/Retreat 2026").exists());
        // A path that climbs out is refused.
        s.sync("lib-abc", &lib, "../../data/spare/lib-abc/README.txt");
        assert!(base.join("README.txt").is_file());
        // A change the shell wasn't told of is mended by the next fill; a stray file in the copy goes.
        put(&lib, &format!("{OWN}/state/view.json"), "{}");
        fs::remove_file(lib.join("README.txt")).unwrap();
        put(&base, &format!("{OWN}/state/waveforms.json"), "from an older shell");
        assert_eq!(s.fill("lib-abc", &lib), (1, 2));
        assert!(base.join(format!("{OWN}/state/view.json")).is_file() && !base.join("README.txt").exists());
        // Off the list: the copy goes.
        s.forget("lib-abc");
        assert!(!base.exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn put_back_on_another_phone_only() {
        let d = tmp("back");
        let lib = library(&d);
        let s = Spare::at(d.join("data/spare"));
        let mark = d.join("data/no_backup/spare-here");
        let roots: BTreeMap<String, String> = [("lib-abc".to_string(), lib.to_string_lossy().into_owned()), ("place".to_string(), d.join("media").to_string_lossy().into_owned())].into_iter().collect();
        // The phone the copy is made on: the mark is made, nothing put back.
        s.at_start(&roots, &mark);
        assert!(mark.is_file() && s.report().is_empty());
        s.fill_all(&roots);
        // Its folder deleted by hand there: never made again.
        let kept = d.join("kept");
        fs::rename(&lib, &kept).unwrap();
        s.at_start(&roots, &mark);
        assert!(!lib.exists() && s.report().is_empty());
        // A fill then must not empty the copy.
        s.fill_all(&roots);
        assert!(d.join("data/spare/lib-abc").join(MARKER).is_file());

        // Another phone: Android brought the app's data (no mark) and, of the
        // folder, the sound and the pictures only.
        fs::remove_file(&mark).unwrap();
        put(&lib, "music/Album/01 One.mp3", "sound");
        put(&lib, &format!("{OWN}/artwork/t1-1.jpg"), "picture");
        put(&lib, "README.txt", "one that is there stays");
        let s2 = Spare::at(d.join("data/spare"));
        s2.at_start(&roots, &mark);
        assert_eq!(s2.report(), vec![Restored { root: "lib-abc".into(), files: 6, folder: true }]);
        assert!(lib.join(MARKER).is_file() && lib.join(format!("{OWN}/state/root.json")).is_file() && lib.join("playlists/Morning.m3u8").is_file());
        assert_eq!(fs::read_to_string(lib.join("README.txt")).unwrap(), "one that is there stays");
        assert!(!lib.join(format!("{OWN}/state/waveforms.json")).exists());
        assert!(mark.is_file());
        // The next start there: nothing more.
        let s3 = Spare::at(d.join("data/spare"));
        s3.at_start(&roots, &mark);
        assert!(s3.report().is_empty());

        // Another phone, and the folder not brought yet (or Google's backup, which brings no sound): made, with its records.
        fs::remove_file(&mark).unwrap();
        fs::remove_dir_all(&lib).unwrap();
        let s4 = Spare::at(d.join("data/spare"));
        s4.at_start(&roots, &mark);
        assert_eq!(s4.report(), vec![Restored { root: "lib-abc".into(), files: 7, folder: false }]);
        assert!(lib.join(MARKER).is_file());
        // A library off the list by then: its copy is removed by the fill, not put back.
        let none: BTreeMap<String, String> = BTreeMap::new();
        s4.fill_all(&none);
        assert!(!d.join("data/spare/lib-abc").exists());
        // No copy kept (every other system): no mark, nothing done.
        let off = d.join("data/no_backup/off");
        Spare::off().at_start(&roots, &off);
        assert!(!off.exists());
        let _ = fs::remove_dir_all(&d);
    }
}

// Which pages and app updates this app follows: main's ("latest") or the
// test site's ("test") (shell 2.15.1; kr37, 28 Dec 2026: "a switch in All
// Settings to go back and forth between test (for apps)").
//
// A build is made for one channel (BUILT: P37_PAGE_CHANNEL at build time; a
// "d" build is test's, an "m" build main's), and until 2.15.1 that was all
// there was to it. Now a line in the app's data folder (channel.txt) says
// otherwise when the person has chosen so in All settings. It is read once,
// at the start, before the page is chosen: the pages' folder
// (pages/<channel>), where newer pages come from (page-<channel>) and where
// a newer app is looked for (updates.rs) all follow it. So changing it
// takes a start: p37_channel_set (lib.rs) writes the line, fetches the new
// channel's newest page so the next start opens straight into it, and the
// app starts again.
//
// Only the two names are taken. Anything else in the file, or no file, is
// the build's own channel.
use std::path::Path;
use std::sync::OnceLock;

// An iOS build takes it as TAURI_P37_PAGE_CHANNEL (shell 2.10.3): Tauri's
// build inside Xcode passes on only TAURI_… settings (desktop/ios-run.sh).
pub const BUILT: &str = match option_env!("P37_PAGE_CHANNEL") { Some(c) => c, None => match option_env!("TAURI_P37_PAGE_CHANNEL") { Some(c) => c, None => "latest" } };
const FILE: &str = "channel.txt";
static CHOSEN: OnceLock<&'static str> = OnceLock::new();

pub fn known(name: &str) -> Option<&'static str> {
    match name.trim() { "latest" => Some("latest"), "test" => Some("test"), _ => None }
}

/// What the file in the data folder says, if it says one of the two.
pub fn saved(data_dir: &Path) -> Option<&'static str> {
    // (A few bytes: a file of any size put there isn't read whole.)
    use std::io::Read;
    let mut text = String::new();
    std::fs::File::open(data_dir.join(FILE)).ok()?.take(64).read_to_string(&mut text).ok()?;
    known(&text)
}

/// Written beside, then renamed into place.
pub fn save(data_dir: &Path, name: &str) -> Result<(), String> {
    let name = known(name).ok_or("no such channel")?;
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let tmp = data_dir.join(format!(".{FILE}.{}.part", std::process::id()));
    std::fs::write(&tmp, name).and_then(|_| std::fs::rename(&tmp, data_dir.join(FILE))).map_err(|e| { let _ = std::fs::remove_file(&tmp); e.to_string() })
}

/// At the start, once: the saved choice, or the build's own.
pub fn at_start(data_dir: Option<&Path>) -> &'static str {
    CHOSEN.get_or_init(|| data_dir.and_then(saved).unwrap_or(BUILT))
}

/// The channel this run follows (the build's own before at_start).
pub fn current() -> &'static str { CHOSEN.get().copied().unwrap_or(BUILT) }

pub fn page_source(name: &str) -> String { format!("https://github.com/kr37/PujaPlayer/releases/download/page-{name}") }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_two_names_are_taken() {
        let d = std::env::temp_dir().join(format!("p37-channel-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        assert_eq!(saved(&d), None, "no folder, no file: the build's own");
        assert!(save(&d, "test").is_ok());
        assert_eq!(saved(&d), Some("test"));
        assert!(save(&d, "latest").is_ok());
        assert_eq!(saved(&d), Some("latest"));
        for bad in ["", "main", "../test", "test/../..", "TEST", "page-test", "test\nlatest"] {
            assert!(save(&d, bad).is_err(), "{bad:?} isn't written");
            assert_eq!(saved(&d), Some("latest"), "and what was there stays");
        }
        std::fs::write(d.join(FILE), " test \n").unwrap();
        assert_eq!(saved(&d), Some("test"), "space around it doesn't matter");
        for junk in ["nightly", "", "test2", "latest test"] {
            std::fs::write(d.join(FILE), junk).unwrap();
            assert_eq!(saved(&d), None, "{junk:?} in the file: the build's own");
        }
        std::fs::write(d.join(FILE), vec![b't'; 1 << 20]).unwrap();
        assert_eq!(saved(&d), None, "a big file isn't read whole, and isn't a name");
        std::fs::remove_file(d.join(FILE)).unwrap();
        std::fs::create_dir(d.join(FILE)).unwrap();
        assert_eq!(saved(&d), None, "a folder of that name: the build's own");
        let _ = std::fs::remove_dir_all(&d);
        assert!(known(BUILT).is_some(), "this build's own channel is one of the two");
    }
}

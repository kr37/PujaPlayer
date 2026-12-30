// Recordings dragged out of the window as files (shell 2.16.0; kr37, 30 Dec
// 2026: "drag-to-the-OS capability from Library", first asked for Music.app
// and iTunes). The page can't do it: WebKit gives a drag no files at all, and
// WebView2 only a promise of one file that a file manager knows how to keep.
// So the page stops its own drag as it starts and asks for this one
// (`fs_drag_out`), which is the system's own, with the real files:
// - Mac: an AppKit dragging session of file URLs, from the window's view;
// - Windows: the shell's data object for the files (what Explorer drags) and
//   SHDoDragDrop, which brings its own picture and drop source;
// - Linux: a GTK drag of text/uri-list.
// Only ever a copy (the one operation offered), so nothing the files are
// dropped on can take them out of the library, and dropped on the Trash
// nothing happens. Each file is found and checked as a read is, inside a
// folder on the list, and has to be there (files::file_to_show): the page
// names a root and a path, never a path of its own. One that isn't (a drive
// unplugged) is left out, and the answer says how many went.
// Nothing here may end the app (panic = "abort"): every step that can fail
// answers with an error, and the page goes on. The answer comes when the
// drag is over: whether the files were dropped somewhere that took them.
// The same files on the clipboard, to be pasted, are `fs_clip_files` (shell
// 2.17.0): a finger can't drag them out on Windows, whose drag follows only
// the mouse. Either can go in folders and under names made for them (`as`;
// outgoing.rs).
use std::path::PathBuf;
#[cfg(desktop)]
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(serde::Deserialize)]
pub struct DragFile { root: String, path: String, #[serde(default, rename = "as")] under: Option<String> }
#[derive(serde::Serialize)]
pub struct Dragged { taken: bool, files: usize, folders: bool }

// One at a time: a second one asked for while the first goes on is refused.
#[cfg(desktop)]
static GOING: AtomicBool = AtomicBool::new(false);

// Told once how the drag ended; dropped without a word (a start that
// failed after all), it counts as nowhere.
#[cfg(desktop)]
struct Ended(Option<tauri::async_runtime::Sender<bool>>);
#[cfg(desktop)]
impl Ended {
    fn say(&mut self, taken: bool) { if let Some(tx) = self.0.take() { let _ = tx.try_send(taken); } }
}
#[cfg(desktop)]
impl Drop for Ended { fn drop(&mut self) { self.say(false); } }

#[cfg(desktop)]
fn checked(app: &tauri::AppHandle, files: &[DragFile]) -> Result<Vec<crate::outgoing::Item>, String> {
    use tauri::Manager;
    let roots = app.state::<crate::files::Roots>();
    let (mut there, mut why) = (Vec::with_capacity(files.len()), "no files".to_string());
    for f in files {
        match roots.get_read(&f.root, &f.path).and_then(|base| crate::files::file_to_show(&base, &f.path)) { Ok(p) => there.push((p, match f.under.as_deref() { Some(u) if !u.is_empty() => Some(crate::files::safe_rel_with(u, false)?), _ => None })), Err(e) => why = e }
    }
    if there.is_empty() { Err(why) } else { Ok(there) }
}
// Where names and folders can be made for files: the app's cache, or among
// the own files of the libraries they're in.
#[cfg(desktop)]
fn bases(app: &tauri::AppHandle, ids: &mut dyn Iterator<Item = &str>) -> Vec<PathBuf> {
    use tauri::Manager;
    let roots = app.state::<crate::files::Roots>();
    let mut out: Vec<PathBuf> = app.path().app_cache_dir().into_iter().collect();
    for id in ids {
        if !id.starts_with("lib-") { continue; } // (never a folder used in place)
        if let Ok(own) = roots.get(id).map(|p| p.join("37 Player's own files")) { if own.is_dir() && !out.contains(&own) { out.push(own); } }
    }
    out.into_iter().map(|p| p.join(crate::outgoing::FOLDER)).collect()
}
#[cfg(desktop)]
fn made(app: &tauri::AppHandle, files: &[DragFile]) -> Result<(crate::outgoing::Made, usize), String> {
    let items = checked(app, files)?;
    Ok((crate::outgoing::make(&bases(app, &mut files.iter().map(|f| f.root.as_str())), &items), items.len()))
}
// What went out more than a day ago, at the app's start (lib.rs).
#[cfg(desktop)]
pub fn tidy_at_start(app: &tauri::AppHandle) {
    use tauri::Manager;
    let list = app.state::<crate::files::Roots>().list();
    crate::outgoing::tidy_now(&bases(app, &mut list.keys().map(String::as_str)));
}

#[cfg(desktop)]
#[tauri::command]
pub async fn fs_drag_out(window: tauri::WebviewWindow, files: Vec<DragFile>) -> Result<Dragged, String> {
    use tauri::Manager;
    let app = window.app_handle().clone();
    if GOING.swap(true, Ordering::SeqCst) { return Err("another drag is going on".into()); }
    let (out, files) = match crate::blocking(move || made(&app, &files)).await { Ok(x) => x, Err(e) => { GOING.store(false, Ordering::SeqCst); return Err(e); } };
    let (paths, folders) = (out.tops.clone(), out.folders);
    let (tx, mut rx) = tauri::async_runtime::channel::<bool>(1);
    let (say, mut said) = tauri::async_runtime::channel::<Result<(), String>>(1);
    let asked = window.app_handle().run_on_main_thread({
        let window = window.clone();
        move || { let _ = say.try_send(system::start(&window, &paths, Ended(Some(tx)))); }
    });
    let started = match asked { Ok(()) => said.recv().await.unwrap_or_else(|| Err("the window is closing".into())), Err(e) => Err(e.to_string()) };
    let taken = match started { Ok(()) => Ok(Dragged { taken: rx.recv().await.unwrap_or(false), files, folders }), Err(e) => Err(e) };
    // (One that ended nowhere is left for a day too: not every program says it took something.)
    if taken.is_err() { let _ = crate::blocking(move || { out.undo(); Ok(()) }).await; }
    GOING.store(false, Ordering::SeqCst);
    taken
}
#[cfg(desktop)]
#[tauri::command]
pub async fn fs_clip_files(window: tauri::WebviewWindow, files: Vec<DragFile>) -> Result<Dragged, String> {
    use tauri::Manager;
    let app = window.app_handle().clone();
    let (out, files) = crate::blocking(move || made(&app, &files)).await?;
    let (paths, folders) = (out.tops.clone(), out.folders);
    let (say, mut said) = tauri::async_runtime::channel::<Result<(), String>>(1);
    let asked = window.app_handle().run_on_main_thread({ let window = window.clone(); move || { let _ = say.try_send(system::clip(&window, &paths)); } });
    let put = match asked { Ok(()) => said.recv().await.unwrap_or_else(|| Err("the window is closing".into())), Err(e) => Err(e.to_string()) };
    if let Err(e) = put { let _ = crate::blocking(move || { out.undo(); Ok(()) }).await; return Err(e); }
    Ok(Dragged { taken: true, files, folders })
}
#[cfg(mobile)]
#[tauri::command]
pub async fn fs_clip_files(files: Vec<DragFile>) -> Result<Dragged, String> { fs_drag_out(files).await }
#[cfg(mobile)]
#[tauri::command]
pub async fn fs_drag_out(files: Vec<DragFile>) -> Result<Dragged, String> {
    let _ = Dragged { taken: false, folders: false, files: files.iter().map(|f| PathBuf::from(&f.root).join(&f.path).join(f.under.as_deref().unwrap_or(""))).count() };
    Err("not on a phone or tablet".into())
}

// The button was let go while the page was asking: there is nothing to drag.
#[cfg(desktop)]
const LET_GO: &str = "let go";

#[cfg(target_os = "macos")]
mod system {
    use super::{Ended, LET_GO};
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send};
    use objc2_app_kit::{NSApplication, NSDragOperation, NSDraggingContext, NSDraggingItem, NSDraggingSession, NSDraggingSource, NSEvent, NSEventModifierFlags, NSEventType, NSPasteboard, NSPasteboardWriting, NSWindow, NSWorkspace};
    use objc2_foundation::{NSArray, NSPoint, NSRect, NSSize, NSString, NSURL};
    use std::cell::RefCell;
    use std::path::PathBuf;

    define_class!(
        // SAFETY: NSObject has no rules for its subclasses; no Drop here.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "PujaPlayerDragSource"]
        #[ivars = RefCell<Ended>]
        struct Source;

        unsafe impl NSObjectProtocol for Source {}

        unsafe impl NSDraggingSource for Source {
            #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
            fn mask(&self, _session: &NSDraggingSession, _context: NSDraggingContext) -> NSDragOperation { NSDragOperation::Copy }

            #[unsafe(method(draggingSession:endedAtPoint:operation:))]
            fn ended(&self, _session: &NSDraggingSession, _at: NSPoint, operation: NSDragOperation) {
                if let Ok(mut e) = self.ivars().try_borrow_mut() { e.say(operation != NSDragOperation::None); }
            }
        }
    );
    impl Source {
        fn new(ended: Ended, mtm: MainThreadMarker) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(RefCell::new(ended));
            // SAFETY: NSObject's init.
            unsafe { msg_send![super(this), init] }
        }
    }
    // The last drag's source, kept until the next: the session is the
    // system's, and says it ended after `start` has returned.
    thread_local! { static SOURCE: RefCell<Option<Retained<Source>>> = const { RefCell::new(None) }; }

    pub fn start(window: &tauri::WebviewWindow, paths: &[PathBuf], ended: Ended) -> Result<(), String> {
        let mtm = MainThreadMarker::new().ok_or("not on the main thread")?;
        if NSEvent::pressedMouseButtons() & 1 == 0 { return Err(LET_GO.into()); }
        let ns = window.ns_window().map_err(|e| e.to_string())?;
        // SAFETY: the window's own NSWindow, on the main thread, alive while `window` is.
        let ns = unsafe { (ns as *const NSWindow).as_ref() }.ok_or("no window")?;
        let view = ns.contentView().ok_or("no view")?;
        let at = ns.mouseLocationOutsideOfEventStream();
        let mut items = Vec::with_capacity(paths.len());
        let mut icon = None;
        for p in paths {
            let name = NSString::from_str(p.to_str().ok_or("a name that can't be read")?);
            let url = NSURL::fileURLWithPath(&name);
            let item = NSDraggingItem::initWithPasteboardWriter(NSDraggingItem::alloc(), ProtocolObject::from_ref(&*url));
            // Finder's own picture of the first one, for them all (the same kind, and asked once).
            let icon = icon.get_or_insert_with(|| NSWorkspace::sharedWorkspace().iconForFile(&name));
            let frame = NSRect::new(NSPoint::new(at.x - 16.0, at.y - 16.0), NSSize::new(32.0, 32.0));
            let picture: &AnyObject = icon;
            // SAFETY: an NSImage is one of the kinds a frame's contents may be.
            unsafe { item.setDraggingFrame_contents(frame, Some(picture)) };
            items.push(item);
        }
        // A drag has to start from a mouse event of the window's; by now the
        // app's current event may be another, so one is made for where the pointer is.
        let time = NSApplication::sharedApplication(mtm).currentEvent().map(|e| e.timestamp()).unwrap_or(0.0);
        let event = NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
            NSEventType::LeftMouseDragged, at, NSEventModifierFlags::empty(), time, ns.windowNumber(), None, 0, 1, 1.0,
        ).ok_or("no mouse event")?;
        let source = Source::new(ended, mtm);
        view.beginDraggingSessionWithItems_event_source(&NSArray::from_retained_slice(&items), &event, ProtocolObject::from_ref(&*source));
        SOURCE.with(|s| { if let Ok(mut s) = s.try_borrow_mut() { *s = Some(source); } });
        Ok(())
    }

    pub fn clip(_: &tauri::WebviewWindow, paths: &[PathBuf]) -> Result<(), String> {
        let mut urls: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>> = Vec::with_capacity(paths.len());
        for p in paths { urls.push(ProtocolObject::from_retained(NSURL::fileURLWithPath(&NSString::from_str(p.to_str().ok_or("a name that can't be read")?)))); }
        let board = NSPasteboard::generalPasteboard();
        board.clearContents();
        if board.writeObjects(&NSArray::from_retained_slice(&urls)) { Ok(()) } else { Err("the clipboard didn't take them".into()) }
    }
}

// The drag runs in a loop of its own on the main thread until the button is
// let go, and that loop has to go on handing out the window's messages:
// recordings are served through them. Called from here it would run inside
// tao's own handling of an event, which holds back every other one until it
// ends; so a timer of no length starts it, from the message loop itself.
#[cfg(windows)]
mod system {
    use super::{Ended, LET_GO};
    use std::cell::RefCell;
    use std::path::PathBuf;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{DROPEFFECT_COPY, DROPEFFECT_NONE, IDropSource, OleInitialize};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{BHID_DataObject, ILCreateFromPathW, ILFree, SHCreateShellItemArrayFromIDLists, SHDoDragDrop};
    use windows::Win32::UI::WindowsAndMessaging::{KillTimer, SetTimer};
    use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData};
    use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
    use windows::Win32::System::Ole::CF_HDROP;
    use windows::core::{HSTRING, w};

    struct Waiting { hwnd: isize, data: IDataObject, ended: Ended }
    thread_local! { static WAITING: RefCell<Option<Waiting>> = const { RefCell::new(None) }; }

    // Either button: with the two swapped, the one that drags is the right.
    fn pressed() -> bool { unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0 || GetAsyncKeyState(VK_RBUTTON.0 as i32) < 0 } }

    fn data_object(paths: &[PathBuf]) -> Result<IDataObject, String> {
        let mut ids: Vec<*const ITEMIDLIST> = Vec::with_capacity(paths.len());
        let mut all = true;
        for p in paths {
            // SAFETY: a NUL-terminated wide string; the list is freed below.
            let id = unsafe { ILCreateFromPathW(&HSTRING::from(p.as_os_str())) };
            if id.is_null() { all = false; break; }
            ids.push(id.cast_const());
        }
        let made = if all {
            // SAFETY: every entry is a list made above, alive until freed below.
            unsafe { SHCreateShellItemArrayFromIDLists(&ids).and_then(|a| a.BindToHandler::<_, IDataObject>(None, &BHID_DataObject)) }.map_err(|e| e.to_string())
        } else { Err("Windows doesn't know one of the files".into()) };
        for id in ids { unsafe { ILFree(Some(id)) }; }
        made
    }

    unsafe extern "system" fn go(_: HWND, _: u32, timer: usize, _: u32) {
        let _ = unsafe { KillTimer(None, timer) };
        let Some(mut w) = WAITING.with(|w| w.try_borrow_mut().ok().and_then(|mut w| w.take())) else { return };
        if !pressed() { return; } // (told as nowhere, by Ended's drop)
        // SAFETY: the app's own window, on its thread; no drop source of ours (the shell's own is used).
        let effect = unsafe { SHDoDragDrop(Some(HWND(w.hwnd as *mut _)), &w.data, None::<&IDropSource>, DROPEFFECT_COPY) };
        w.ended.say(effect.is_ok_and(|e| e != DROPEFFECT_NONE));
    }

    pub fn start(window: &tauri::WebviewWindow, paths: &[PathBuf], ended: Ended) -> Result<(), String> {
        if !pressed() { return Err(LET_GO.into()); }
        let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
        // (tao has done this for its own drops; again is harmless.)
        let _ = unsafe { OleInitialize(None) };
        let data = data_object(paths)?;
        WAITING.with(|w| w.try_borrow_mut().map(|mut w| *w = Some(Waiting { hwnd, data, ended })).map_err(|_| "busy".to_string()))?;
        if unsafe { SetTimer(None, 0, 0, Some(go)) } == 0 {
            WAITING.with(|w| if let Ok(mut w) = w.try_borrow_mut() { *w = None; });
            return Err("no timer to start it from".into());
        }
        Ok(())
    }

    // CF_HDROP: a header of 20 bytes (where the names begin, a point, two
    // yes-or-nos, the second "wide"), the names, each ended by a zero, and
    // one zero more.
    pub fn hdrop(paths: &[PathBuf]) -> Vec<u8> {
        use std::os::windows::ffi::OsStrExt;
        let mut b = vec![0u8; 20];
        b[0] = 20; b[16] = 1;
        for p in paths { for u in p.as_os_str().encode_wide().chain([0]) { b.extend_from_slice(&u.to_le_bytes()); } }
        b.extend_from_slice(&[0, 0]);
        b
    }
    // The clipboard takes the memory over; if it doesn't, it's freed here.
    fn give(format: u32, bytes: &[u8]) -> windows::core::Result<()> {
        // SAFETY: a block of the size written, locked while it is.
        unsafe {
            let h: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
            let at = GlobalLock(h);
            if at.is_null() { let e = windows::core::Error::from_thread(); let _ = GlobalFree(Some(h)); return Err(e); }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), at.cast::<u8>(), bytes.len());
            let _ = GlobalUnlock(h);
            if let Err(e) = SetClipboardData(format, Some(HANDLE(h.0))) { let _ = GlobalFree(Some(h)); return Err(e); }
        }
        Ok(())
    }
    // Put there whole, not promised, so it can be pasted after the app closes.
    pub fn clip(window: &tauri::WebviewWindow, paths: &[PathBuf]) -> Result<(), String> {
        let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0 as isize as *mut _);
        // Another program may hold it for a moment.
        let mut opened = unsafe { OpenClipboard(Some(hwnd)) };
        for _ in 0..5 { if opened.is_ok() { break; } std::thread::sleep(std::time::Duration::from_millis(20)); opened = unsafe { OpenClipboard(Some(hwnd)) }; }
        opened.map_err(|e| e.to_string())?;
        let put = unsafe { EmptyClipboard() }.and_then(|_| give(CF_HDROP.0 as u32, &hdrop(paths)));
        // A copy, as Explorer's own Ctrl+C says (1; a cut is 2).
        if put.is_ok() { let f = unsafe { RegisterClipboardFormatW(w!("Preferred DropEffect")) }; if f != 0 { let _ = give(f, &1u32.to_le_bytes()); } }
        let _ = unsafe { CloseClipboard() };
        put.map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "linux")]
mod system {
    use super::{Ended, LET_GO};
    use gtk::prelude::*;
    use gtk::{gdk, glib};
    use std::cell::{Cell, RefCell};
    use std::path::PathBuf;
    use std::rc::Rc;

    // The files' addresses, as a file manager gives them: spaces and letters
    // beyond ASCII percent-encoded.
    pub fn addresses(paths: &[PathBuf]) -> Result<Vec<String>, String> {
        paths.iter().map(|p| glib::filename_to_uri(p, None).map(|u| u.to_string()).map_err(|e| e.to_string())).collect()
    }

    pub fn start(window: &tauri::WebviewWindow, paths: &[PathBuf], ended: Ended) -> Result<(), String> {
        let uris = addresses(paths)?;
        let win = window.gtk_window().map_err(|e| e.to_string())?;
        let pressed = win.window().zip(win.display().default_seat().and_then(|s| s.pointer())).is_some_and(|(w, p)| w.device_position(&p).3.contains(gdk::ModifierType::BUTTON1_MASK));
        if !pressed { return Err(LET_GO.into()); }
        let targets = gtk::TargetList::new(&[]);
        targets.add_uri_targets(0);
        let ids: Rc<RefCell<Vec<glib::SignalHandlerId>>> = Rc::default();
        let failed = Rc::new(Cell::new(false));
        let mut on = vec![win.connect_drag_data_get(move |_, _, data, _, _| { data.set_uris(&uris.iter().map(String::as_str).collect::<Vec<_>>()); })];
        on.push(win.connect_drag_failed({ let failed = failed.clone(); move |_, _, _| { failed.set(true); glib::Propagation::Proceed } }));
        let ended = RefCell::new(ended);
        on.push(win.connect_drag_end({
            let ids = ids.clone();
            move |w, _| {
                if let Ok(mut e) = ended.try_borrow_mut() { e.say(!failed.get()); }
                for id in ids.take() { w.disconnect(id); }
            }
        }));
        ids.replace(on);
        if win.drag_begin_with_coordinates(&targets, gdk::DragAction::COPY, 1, None, -1, -1).is_none() {
            for id in ids.take() { win.disconnect(id); }
            return Err("GTK didn't start it".into());
        }
        Ok(())
    }

    // Two ways of saying it: the common one, and GNOME's (and its kin's) own,
    // without which Files pastes nothing.
    pub fn clip(_: &tauri::WebviewWindow, paths: &[PathBuf]) -> Result<(), String> {
        let uris = addresses(paths)?;
        let own = format!("copy\n{}", uris.join("\n"));
        let kinds = [gtk::TargetEntry::new("text/uri-list", gtk::TargetFlags::empty(), 0), gtk::TargetEntry::new("x-special/gnome-copied-files", gtk::TargetFlags::empty(), 1)];
        let put = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD).set_with_data(&kinds, move |_, data, kind| {
            if kind == 1 { data.set(&data.target(), 8, own.as_bytes()); } else { data.set_uris(&uris.iter().map(String::as_str).collect::<Vec<_>>()); }
        });
        if put { Ok(()) } else { Err("the clipboard didn't take them".into()) }
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    #[test]
    fn a_names_spaces_and_letters_are_encoded() {
        let a = super::system::addresses(&["/tmp/Old Album/01 Ōṃ #1 50%.mp3".into()]).unwrap();
        assert_eq!(a, ["file:///tmp/Old%20Album/01%20%C5%8C%E1%B9%83%20%231%2050%25.mp3"]);
    }
}
#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn the_clipboards_list_of_files() {
        let b = super::system::hdrop(&["C:\\é".into(), "D:\\b".into()]);
        let mut want = vec![20u8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
        for c in "C:\\é\0D:\\b\0\0".encode_utf16() { want.extend(c.to_le_bytes()); }
        assert_eq!(b, want);
    }
}
#[cfg(all(test, desktop))]
mod ends {
    use super::Ended;
    #[test]
    fn an_end_is_told_once_and_a_lost_one_counts_as_nowhere() {
        let (tx, mut rx) = tauri::async_runtime::channel::<bool>(1);
        let mut e = Ended(Some(tx)); e.say(true); e.say(false); drop(e);
        assert_eq!(rx.try_recv().ok(), Some(true)); assert!(rx.try_recv().is_err());
        let (tx, mut rx) = tauri::async_runtime::channel::<bool>(1);
        drop(Ended(Some(tx)));
        assert_eq!(rx.try_recv().ok(), Some(false));
    }
}

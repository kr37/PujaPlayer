// The iOS and Android apps' own player. The Swift half
// (ios/Sources/NativeAudio/NativeAudioPlugin.swift) plays on iOS, the
// Kotlin one (android/src/main/java/NativeAudioPlugin.kt) on Android; this only
// registers it and hands the shell a way to call it.
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_p37_native_audio);

/// The player says when its state changes other than by its clock (shell
/// 2.17.4; the stability audit's fix 4): passed on to the page as
/// "p37-native-changed", with nothing in it, and the page looks (`state`).
/// So it needn't ask twice a second while nothing plays. A player that
/// couldn't be told so sends nothing and says so (`events` in its state): the
/// page asks as before.
#[cfg(mobile)]
fn tell_page<R: Runtime>(app: &tauri::AppHandle<R>, handle: &PluginHandle<R>) {
    use tauri::{ipc::Channel, Emitter};
    #[derive(serde::Serialize)]
    struct Args { handler: Channel }
    let app = app.clone();
    let handler = Channel::new(move |_| { let _ = app.emit("p37-native-changed", ()); Ok(()) });
    let _ = handle.run_mobile_plugin::<()>("tellChanges", Args { handler });
}

/// The Swift plugin, for the shell's calls (`run_mobile_plugin`).
pub struct NativeAudio<R: Runtime>(pub PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    let b = Builder::new("p37-native-audio");
    // Before any of the page's scripts: the page's main player is this
    // player (the page's `iosNativeElement`), which it must know as it
    // starts, before it can ask the shell anything. And that this player has
    // a speed (shell 2.14.6: `rate`, and `rate` with `play`), which the
    // page's speed control waits for. And that it can be told whether to
    // wait for a press of play after an interruption (shell 2.14.9:
    // `waits`, and `waits` with `play`; the page's Use of this device).
    // And that it can play on under the page's other players (shell 2.17.8:
    // `over`; the page's iosNativeOver).
    #[cfg(mobile)]
    let b = b.js_init_script("window.__p37NativeAudio = true; window.__p37NativeSpeed = true; window.__p37NativeWaits = true; window.__p37NativeOver = true;".to_string());
    b
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            {
                let handle = api.register_ios_plugin(init_plugin_p37_native_audio)?;
                tell_page(app, &handle);
                app.manage(NativeAudio(handle));
            }
            #[cfg(target_os = "android")]
            {
                let handle = api.register_android_plugin("com.player37.nativeaudio", "NativeAudioPlugin")?;
                tell_page(app, &handle);
                app.manage(NativeAudio(handle));
            }
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            { let _ = (app, api); }
            Ok(())
        })
        .build()
}

package com.pujaplayer.app

import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.player37.nativeaudio.PageEnds

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // The app's folder in Android › media, where the libraries live
    // (files.rs, android_home): Android makes it when it's asked for, and the
    // shell, which starts in super.onCreate, can't make it itself.
    try { externalMediaDirs } catch (e: Exception) {}
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Tauri makes the page's one web view for the first screen of a run and
    // never another: a second screen in the same run stayed white (kr37's
    // Pixel 6a, 18 Dec 2026: Back closed the screen, the app kept running
    // for its player, and opening it again made a new, empty screen). If a
    // screen is made after the web view was, the app starts afresh.
    if (madeOnce) {
      Log.i("p37", "a second screen in this run (activity ${hashCode()}): starting the app afresh")
      val i = packageManager.getLaunchIntentForPackage(packageName)
      if (i != null) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        startActivity(i)
      }
      finish()
      Runtime.getRuntime().exit(0)
    }
    // Drawn edge to edge (Android 15 on), the page went under the status bar
    // (kr37's Pixel 6a, 18 Dec 2026: the clock over the top bar). The page is
    // kept clear of the status and navigation bars, a notch and the
    // on-screen keyboard: its view is padded by what Android says they take.
    val root = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  // Back on screen, the web view told again that it's shown. The screen went
  // off with PujaPlayer in front, and woken and unlocked, the app had the
  // focus but its page still thought itself hidden (document.hidden) and
  // drew nothing: a white screen (kr37's Pixel 6a, 18 Dec 2026). The web
  // view hides its page while it's paused or its window isn't visible; both
  // are said again here, which does nothing when they're already so.
  override fun onResume() {
    super.onResume()
    window.decorView.post { showPage() }
  }

  // Off screen while busy (an import, an export, converting: the plugin's
  // BusyService, with its notification), the page is kept shown to the web
  // view. Hidden, Chromium froze it 60 s after it left the screen, notification
  // or not (kr37's Pixel 6a, 18 Dec 2026: an import waited four minutes
  // while he looked at folders in the Files app). When the work ends off
  // screen, the page is hidden again, as it would have been.
  private var offScreen = false

  override fun onStop() {
    super.onStop()
    offScreen = true
    if (com.player37.nativeaudio.BusyService.text != null) keepShownOffScreen()
    com.player37.nativeaudio.BusyService.onChange = { busy ->
      runOnUiThread { if (offScreen) { if (busy) keepShownOffScreen() else hideOffScreen() } }
    }
  }

  override fun onStart() {
    super.onStart()
    offScreen = false
    if (pageGone) pageAgain()
  }

  // The page's process ended: it crashed, or Android ended it for memory
  // (shell 2.17.1; desktop/AUDIT-stability.md on dev, S1). Unanswered, Android
  // ended the whole app, and a puja stopped in the middle of a prayer (tried
  // on kr37's Pixel 6a, 31 Dec 2026). The app's player lives in this process,
  // not the page's, so it plays on untouched, and the page alone is made
  // again: at once if PujaPlayer is on screen, else when it's next opened,
  // since memory was most likely short and the player needs no page to go on
  // through its playlist (a stop waits, as does a recording not here yet).
  // The new page takes up the player where it is (the page's iosNativeSync).
  private var pageGone = false
  private var asking: AlertDialog? = null

  override fun onPageProcessGone(webView: WebView, crashed: Boolean): Boolean {
    Log.i("p37", "the page's process ended (crashed: $crashed, off screen: $offScreen)")
    made = null
    (webView.parent as? ViewGroup)?.removeView(webView)
    webView.destroy()
    // What the page was busy with went with it: its notification too.
    com.player37.nativeaudio.BusyService.say(applicationContext, null)
    PageEnds.ended(applicationContext, crashed, offScreen)
    if (isFinishing || isDestroyed) return true
    pageGone = true
    if (!offScreen) pageAgain()
    return true
  }

  // Made again by itself, but after a third end within two minutes the person
  // is asked, as on a computer (page_process_ended in lib.rs), so a page that
  // dies at every start isn't made again without end.
  private fun pageAgain() {
    if (asking != null) return
    if (PageEnds.byItself()) { makePage(); return }
    asking = AlertDialog.Builder(this).setCancelable(false)
      .setTitle(R.string.page_ended_title).setMessage(R.string.page_ended_body)
      .setPositiveButton(R.string.page_ended_reload) { _, _ -> asking = null; PageEnds.forget(); makePage() }
      .setNegativeButton(R.string.page_ended_quit) { _, _ -> asking = null; finishAndRemoveTask(); Runtime.getRuntime().exit(0) }
      .show()
  }

  private fun makePage() {
    pageGone = false
    val made = remakeWebView()
    PageEnds.madeAgain(made)
    Log.i("p37", "the page made again: $made")
  }

  override fun onDestroy() {
    asking?.dismiss()
    asking = null
    super.onDestroy()
  }

  private fun keepShownOffScreen() {
    val wv = findWebView(window.decorView) ?: made ?: return
    Log.i("p37", "off screen while busy: the page kept shown")
    wv.onResume()
    wv.dispatchWindowVisibilityChanged(View.VISIBLE)
  }

  private fun hideOffScreen() {
    val wv = findWebView(window.decorView) ?: made ?: return
    Log.i("p37", "no longer busy, off screen: the page hidden")
    wv.dispatchWindowVisibilityChanged(View.GONE)
    wv.onPause()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) showPage()
  }

  private fun describe(wv: WebView?): String =
    if (wv == null) "no web view in the window" else "web view ${wv.width}x${wv.height}, attached ${wv.isAttachedToWindow}, visibility ${wv.visibility}, window visibility ${wv.windowVisibility}, shown ${wv.isShown}, parent ${wv.parent?.javaClass?.simpleName}"

  companion object { @Volatile var madeOnce = false }

  private var made: WebView? = null

  // Back with nothing to go back to in the page: PujaPlayer goes to the
  // background, as music players do, rather than its screen being closed
  // (which, with the app still running for its player, left a white screen
  // when it was opened again).
  @Deprecated("Called by Tauri's own Back handling")
  override fun onBackPressed() {
    // (Tauri asks the first web view whether the page can go back; one made
    // after it, above, is asked here.)
    made?.let { if (it.canGoBack()) { it.goBack(); return } }
    moveTaskToBack(true)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    made = webView
    madeOnce = true
    Log.i("p37", "web view made (activity ${hashCode()}): " + describe(webView))
    webView.post { Log.i("p37", "web view a moment later: " + describe(webView)) }
  }

  private fun showPage() {
    val wv = findWebView(window.decorView) ?: made
    Log.i("p37", "back on screen (activity ${hashCode()}, in its window: ${findWebView(window.decorView) != null}): " + describe(wv))
    if (wv == null) return
    wv.onResume()
    if (wv.visibility != View.VISIBLE) wv.visibility = View.VISIBLE
    wv.dispatchWindowVisibilityChanged(View.VISIBLE)
    wv.invalidate()
  }

  private fun findWebView(v: View): WebView? {
    if (v is WebView) return v
    if (v is ViewGroup) for (i in 0 until v.childCount) findWebView(v.getChildAt(i))?.let { return it }
    return null
  }
}

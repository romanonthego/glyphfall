package com.example.glyphfall

import android.os.Build
import android.view.WindowInsets
import android.view.WindowInsetsController
import com.margelo.reactnitro.runtime.NitroActivity

// Immersive: status and navigation bars hidden (swipe from an edge shows them briefly), so
// screen recordings show only app content.
class MainActivity : NitroActivity() {
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.insetsController?.let {
        it.hide(WindowInsets.Type.systemBars())
        it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      }
    }
  }
}

package com.example.glyphfall

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.view.WindowInsets
import android.view.WindowInsetsController
import com.margelo.reactnitro.runtime.NitroActivity

// Immersive: status and navigation bars hidden (swipe from an edge shows them briefly), so
// screen recordings show only app content.
class MainActivity : NitroActivity() {
  // The game lays text out in fixed cells (0.6 em per monospace letter), so pin the system font size
  // to 100%. With it at 110%, as on a Galaxy A51, Android scaled every Text and the wave letters
  // drifted off their gaps in the sentence.
  override fun attachBaseContext(base: Context) {
    val config = Configuration(base.resources.configuration).apply { fontScale = 1f }
    super.attachBaseContext(base.createConfigurationContext(config))
  }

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

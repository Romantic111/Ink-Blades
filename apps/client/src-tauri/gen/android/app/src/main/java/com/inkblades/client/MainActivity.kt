package com.inkblades.client

import android.content.res.Configuration
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  private var activeWebView: WebView? = null

  private var pendingVersion: String? = null

  override fun onResume() {
    super.onResume()
    pendingVersion?.let {
      pendingVersion = null
      installPackageUpdate(it, false)
    }
  }

  private fun installPackageUpdate(version: String, requestPermission: Boolean) {
    try {
      require(Regex("""\d+\.\d+\.\d+""").matches(version))
      val apk = java.io.File(cacheDir, "updates/InkBlades_${version}_android.apk")
      val archive = packageManager.getPackageArchiveInfo(apk.absolutePath, 0)
      require(archive != null && archive.packageName == packageName && archive.versionName == version)
      if (android.os.Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
        if (!requestPermission) error("未允许安装此来源的应用，请授权后重试")
        pendingVersion = version
        startActivity(android.content.Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          android.net.Uri.parse("package:$packageName")))
        return
      }
      val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.fileprovider", apk)
      startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION))
    } catch (e: Exception) {
      pendingVersion = null
      android.widget.Toast.makeText(this, "更新安装失败，${e.message}", android.widget.Toast.LENGTH_LONG).show()
    }
  }

  private inner class InkAndroidBridge {
    @JavascriptInterface
    fun installUpdate(version: String) {
      runOnUiThread { installPackageUpdate(version, true) }
    }

    @JavascriptInterface
    fun setTheme(isDark: Boolean) {
      runOnUiThread {
        applySystemBarAppearance(isDark)
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val initialNight =
      (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    applySystemBarAppearance(initialNight)

    val contentView = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val insets = windowInsets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(contentView)

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val webView = activeWebView
          if (webView == null) {
            isEnabled = false
            onBackPressedDispatcher.onBackPressed()
            isEnabled = true
            return
          }
          webView.evaluateJavascript(
            "(function(){ return typeof window.__inkHandleAndroidBack === 'function' ? Boolean(window.__inkHandleAndroidBack()) : false; })()"
          ) { result ->
            if (result != "true") {
              isEnabled = false
              onBackPressedDispatcher.onBackPressed()
              isEnabled = true
            }
          }
        }
      }
    )
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    activeWebView = webView
    webView.addJavascriptInterface(InkAndroidBridge(), "__INK_ANDROID_UI__")
  }

  private fun applySystemBarAppearance(isDark: Boolean) {
    val bgColor = if (isDark) 0xFF17171A.toInt() else 0xFFFFFFFF.toInt()
    window.decorView.setBackgroundColor(bgColor)
    findViewById<View>(android.R.id.content)?.setBackgroundColor(bgColor)
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.isAppearanceLightStatusBars = !isDark
    controller.isAppearanceLightNavigationBars = !isDark
  }
}

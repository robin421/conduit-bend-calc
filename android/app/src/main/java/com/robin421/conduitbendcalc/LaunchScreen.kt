package com.robin421.conduitbendcalc

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.SystemClock
import android.view.View
import android.view.ViewTreeObserver
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * 让系统启动图一直盖到首屏排好版：在 JS 通知 contentReady 之前不画窗口内容。
 * 超过 MAX_HOLD_MS 一律放行，避免 JS 异常时停在启动图。
 */
object LaunchScreen {
  private const val MAX_HOLD_MS = 3_000L

  // 与 src/theme.ts 的 background 保持一致。
  private val BACKGROUND_LIGHT = Color.parseColor("#F4F7FA")
  private val BACKGROUND_DARK = Color.parseColor("#0F151D")

  @Volatile
  private var ready = false

  fun hold(activity: Activity) {
    ready = false
    val content = activity.findViewById<View>(android.R.id.content) ?: return
    val deadline = SystemClock.uptimeMillis() + MAX_HOLD_MS
    content.viewTreeObserver.addOnPreDrawListener(
      object : ViewTreeObserver.OnPreDrawListener {
        override fun onPreDraw(): Boolean {
          if (!ready && SystemClock.uptimeMillis() < deadline) {
            // 没有新的重绘请求时也要按时再检查一次。
            content.postInvalidateOnAnimation()
            return false
          }
          content.viewTreeObserver.removeOnPreDrawListener(this)
          return true
        }
      },
    )
  }

  fun markReady() {
    ready = true
  }

  /** 窗口底色跟随应用背景：默认主题的灰色会在页面还没盖上时露出来。 */
  fun applyWindowBackground(activity: Activity, configuration: Configuration) {
    val night =
      configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    activity.window.setBackgroundDrawable(
      ColorDrawable(if (night) BACKGROUND_DARK else BACKGROUND_LIGHT),
    )
  }
}

class LaunchScreenModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "LaunchScreenModule"

  @ReactMethod
  fun contentReady() {
    LaunchScreen.markReady()
  }
}

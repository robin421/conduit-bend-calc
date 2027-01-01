package com.robin421.conduitbendcalc

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference
import java.util.Calendar

object JobReminderScheduler {
  private const val PREFS_NAME = "conduit_job_reminder"
  private const val KEY_ENABLED = "enabled"
  private const val KEY_TRIGGER_MS = "triggerAtMs"
  private const val KEY_ROUTE = "route"
  private const val KEY_SUMMARY = "summary"
  private const val REQUEST_CODE = 42101

  fun computeNextMorning0730(nowMs: Long = System.currentTimeMillis()): Long {
    val cal = Calendar.getInstance().apply {
      timeInMillis = nowMs
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 7)
      set(Calendar.MINUTE, 30)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    return cal.timeInMillis
  }

  private fun buildAlarmPendingIntent(
    context: Context,
    route: String,
    summary: String,
  ): PendingIntent {
    val intent = Intent(context, JobReminderReceiver::class.java).apply {
      putExtra(ConduitWidgetProvider.EXTRA_ROUTE, route)
      putExtra("summary", summary)
    }
    return PendingIntent.getBroadcast(
      context,
      REQUEST_CODE,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun scheduleForTomorrow0730(context: Context, route: String, summary: String): Long {
    val safeRoute = route.ifBlank { "Offset" }
    val triggerAtMs = computeNextMorning0730()
    scheduleAt(context, safeRoute, summary, triggerAtMs)
    return triggerAtMs
  }

  fun scheduleAt(context: Context, route: String, summary: String, triggerAtMs: Long) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit()
      .putBoolean(KEY_ENABLED, true)
      .putLong(KEY_TRIGGER_MS, triggerAtMs)
      .putString(KEY_ROUTE, route)
      .putString(KEY_SUMMARY, summary)
      .apply()

    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pendingIntent = buildAlarmPendingIntent(context, route, summary)
    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
  }

  fun cancel(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val route = prefs.getString(KEY_ROUTE, "Offset") ?: "Offset"
    val summary = prefs.getString(KEY_SUMMARY, "") ?: ""
    prefs.edit()
      .putBoolean(KEY_ENABLED, false)
      .putLong(KEY_TRIGGER_MS, 0L)
      .apply()

    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pendingIntent = buildAlarmPendingIntent(context, route, summary)
    alarmManager.cancel(pendingIntent)
  }

  fun clearTriggeredState(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit()
      .putBoolean(KEY_ENABLED, false)
      .putLong(KEY_TRIGGER_MS, 0L)
      .apply()
  }

  fun getStatus(context: Context): ReminderStatusData {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val enabled = prefs.getBoolean(KEY_ENABLED, false)
    val triggerAtMs = prefs.getLong(KEY_TRIGGER_MS, 0L)
    val route = prefs.getString(KEY_ROUTE, "Offset") ?: "Offset"
    val summary = prefs.getString(KEY_SUMMARY, "") ?: ""
    if (!enabled || triggerAtMs <= System.currentTimeMillis()) {
      if (enabled) {
        clearTriggeredState(context)
      }
      return ReminderStatusData(false, 0L, route, summary)
    }
    return ReminderStatusData(true, triggerAtMs, route, summary)
  }

  data class ReminderStatusData(
    val enabled: Boolean,
    val triggerAtMs: Long,
    val route: String,
    val summary: String,
  )
}

class JobReminderModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  init {
    activeContextRef = WeakReference(reactContext)
  }

  override fun getName(): String = "JobReminderModule"

  @ReactMethod
  fun scheduleNextMorning(route: String?, summary: String?, promise: Promise) {
    try {
      val safeRoute = route?.trim().orEmpty().ifEmpty { "Offset" }
      val safeSummary = summary?.trim().orEmpty()
      val triggerAtMs = JobReminderScheduler.scheduleForTomorrow0730(
        reactContext.applicationContext,
        safeRoute,
        safeSummary,
      )
      val map = Arguments.createMap().apply {
        putBoolean("enabled", true)
        putDouble("triggerAtMs", triggerAtMs.toDouble())
        putString("route", safeRoute)
        putString("summary", safeSummary)
      }
      promise.resolve(map)
    } catch (t: Throwable) {
      promise.reject("REMINDER_SCHEDULE_ERROR", t)
    }
  }

  @ReactMethod
  fun cancelReminder(promise: Promise) {
    try {
      JobReminderScheduler.cancel(reactContext.applicationContext)
      val map = Arguments.createMap().apply {
        putBoolean("enabled", false)
        putNull("triggerAtMs")
        putNull("route")
        putNull("summary")
      }
      promise.resolve(map)
    } catch (t: Throwable) {
      promise.reject("REMINDER_CANCEL_ERROR", t)
    }
  }

  @ReactMethod
  fun getReminderStatus(promise: Promise) {
    try {
      val status = JobReminderScheduler.getStatus(reactContext.applicationContext)
      val map = Arguments.createMap().apply {
        putBoolean("enabled", status.enabled)
        if (status.enabled) {
          putDouble("triggerAtMs", status.triggerAtMs.toDouble())
          putString("route", status.route)
          putString("summary", status.summary)
        } else {
          putNull("triggerAtMs")
          putNull("route")
          putNull("summary")
        }
      }
      promise.resolve(map)
    } catch (t: Throwable) {
      promise.reject("REMINDER_STATUS_ERROR", t)
    }
  }

  @ReactMethod
  fun consumePendingRoute(promise: Promise) {
    val route = pendingDeepLinkRoute
    pendingDeepLinkRoute = null
    promise.resolve(route)
  }

  @ReactMethod
  fun isFirebaseTestLab(promise: Promise) {
    try {
      val setting = Settings.System.getString(
        reactContext.contentResolver,
        "firebase.test.lab",
      )
      promise.resolve("true".equals(setting, ignoreCase = true))
    } catch (_: Throwable) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getRuntimeEnvironment(promise: Promise) {
    try {
      val testLabSetting = try {
        Settings.System.getString(
          reactContext.contentResolver,
          "firebase.test.lab",
        )
      } catch (_: Throwable) {
        null
      }
      val isTestLab = "true".equals(testLabSetting, ignoreCase = true)

      val installerPackage: String? = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          reactContext.packageManager.getInstallSourceInfo(reactContext.packageName).installingPackageName
        } else {
          @Suppress("DEPRECATION")
          reactContext.packageManager.getInstallerPackageName(reactContext.packageName)
        }
      } catch (_: Throwable) {
        null
      }
      val installerSource = when (installerPackage) {
        "com.android.vending" -> "google_play"
        null, "", "com.android.shell", "com.google.android.packageinstaller", "com.android.packageinstaller" -> "sideload"
        else -> "other_store"
      }

      val isAutomation = try {
        ActivityManager.isUserAMonkey() ||
          (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && ActivityManager.isRunningInUserTestHarness())
      } catch (_: Throwable) {
        false
      }

      val map = Arguments.createMap().apply {
        putString("appVersion", BuildConfig.VERSION_NAME)
        putString("buildId", BuildConfig.VERSION_CODE.toString())
        putString("buildType", if (BuildConfig.DEBUG) "debug" else "release")
        putString("installerSource", installerSource)
        putBoolean("isTestLab", isTestLab)
        putBoolean("isAutomation", isAutomation)
        putString("deviceModel", Build.MODEL ?: "")
        putString("deviceBrand", Build.BRAND ?: "")
        putString("deviceManufacturer", Build.MANUFACTURER ?: "")
        putString("osVersion", Build.VERSION.RELEASE ?: "")
      }
      promise.resolve(map)
    } catch (_: Throwable) {
      val fallback = Arguments.createMap().apply {
        putString("appVersion", BuildConfig.VERSION_NAME)
        putString("buildId", BuildConfig.VERSION_CODE.toString())
        putString("buildType", if (BuildConfig.DEBUG) "debug" else "release")
        putString("installerSource", "unknown")
        putBoolean("isTestLab", false)
        putBoolean("isAutomation", false)
      }
      promise.resolve(fallback)
    }
  }

  companion object {
    @Volatile
    private var pendingDeepLinkRoute: String? = null

    @Volatile
    private var activeContextRef: WeakReference<ReactApplicationContext>? = null

    fun recordDeepLinkFromIntent(intent: Intent?, isNewIntent: Boolean) {
      if (intent == null) return
      val extraRoute = intent.getStringExtra(ConduitWidgetProvider.EXTRA_ROUTE)?.trim()
      val dataRoute = intent.data?.lastPathSegment?.trim()
      val resolved = extraRoute?.takeIf { it.isNotEmpty() } ?: dataRoute?.takeIf { it.isNotEmpty() }
      if (resolved.isNullOrEmpty()) return

      if (isNewIntent) {
        val ctx = activeContextRef?.get()
        if (ctx != null && ctx.hasActiveReactInstance()) {
          ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("conduitDeepLink", resolved)
          return
        }
      }
      pendingDeepLinkRoute = resolved
    }
  }
}

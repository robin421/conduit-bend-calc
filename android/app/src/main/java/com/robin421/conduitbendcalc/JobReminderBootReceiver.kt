package com.robin421.conduitbendcalc

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class JobReminderBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
      return
    }
    val status = JobReminderScheduler.getStatus(context.applicationContext)
    if (status.enabled && status.triggerAtMs > System.currentTimeMillis()) {
      JobReminderScheduler.scheduleAt(
        context.applicationContext,
        status.route,
        status.summary,
        status.triggerAtMs,
      )
    }
  }
}

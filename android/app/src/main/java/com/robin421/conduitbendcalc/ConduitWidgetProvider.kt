package com.robin421.conduitbendcalc

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class ConduitWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    for (appWidgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, appWidgetId)
    }
  }

  companion object {
    const val EXTRA_ROUTE = "conduit_route"

    private fun buildLaunchIntent(
      context: Context,
      route: String,
      requestCode: Int,
    ): PendingIntent {
      val intent = Intent(context, MainActivity::class.java).apply {
        action = Intent.ACTION_VIEW
        data = Uri.parse("conduitbendcalc://tool/$route")
        putExtra(EXTRA_ROUTE, route)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_CLEAR_TOP or
          Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
      return PendingIntent.getActivity(
        context,
        requestCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int,
    ) {
      val views = RemoteViews(context.packageName, R.layout.widget_conduit_ref)
      views.setOnClickPendingIntent(R.id.widget_header, buildLaunchIntent(context, "Offset", 100))
      views.setOnClickPendingIntent(R.id.btn_offset, buildLaunchIntent(context, "Offset", 101))
      views.setOnClickPendingIntent(R.id.btn_stub, buildLaunchIntent(context, "Stub", 102))
      views.setOnClickPendingIntent(R.id.btn_saddle, buildLaunchIntent(context, "ThreePointSaddle", 103))
      views.setOnClickPendingIntent(R.id.btn_fill, buildLaunchIntent(context, "ConduitFill", 104))
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }
  }
}

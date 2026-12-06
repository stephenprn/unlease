package com.stephenprn.tasks.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.stephenprn.tasks.BuildConfig
import com.stephenprn.tasks.MainActivity

/** Where a widget's taps go: a place of the app, the quick window, or a tick. */
internal object WidgetIntents {
  private const val IMMUTABLE = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
  /**
   * A list's template takes each row's fill-in, so it must be mutable. It is explicit, so its target
   * stays ours; but the launcher holding it may fill in data and extras of its own, so where it lands
   * checks them: the tick receiver ticks only a task the widget shows, the router opens only a place of the app.
   */
  private const val MUTABLE = PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

  /** `unlease-tasks://…` in the app: its navigator answers it (RootNavigator's linking). */
  fun open(context: Context, path: String): PendingIntent {
    val intent =
        Intent(Intent.ACTION_VIEW, Uri.parse("${BuildConfig.APP_SCHEME}://$path"), context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, path.hashCode(), intent, IMMUTABLE)
  }

  /** The quick window over the home screen, for `mode` (`add`: a task to `target`; `list`: which list to show): the app never opens. */
  fun quick(context: Context, mode: String, widgetId: Int, target: String = ""): PendingIntent {
    val intent =
        Intent(context, QuickActivity::class.java)
            .setData(Uri.parse("${BuildConfig.APP_SCHEME}://quick/$mode/$widgetId/${Uri.encode(target)}"))
            .putExtra(QuickActivity.EXTRA_MODE, mode)
            .putExtra(QuickActivity.EXTRA_TARGET, target)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
    return PendingIntent.getActivity(context, widgetId * 4 + mode.length, intent, IMMUTABLE)
  }

  /** A list's rows open what their fill-in names, through the router: a place of the app. */
  fun routeTemplate(context: Context, widgetId: Int): PendingIntent =
      PendingIntent.getActivity(context, widgetId, Intent(context, WidgetRouterActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION), MUTABLE)

  fun routeFill(path: String): Intent = Intent().setData(Uri.parse("${BuildConfig.APP_SCHEME}://$path"))

  /** A list's rows tick through this broadcast; each fill-in names its task and what it becomes. */
  fun tickTemplate(context: Context, widgetId: Int): PendingIntent =
      PendingIntent.getBroadcast(context, widgetId, tickIntent(context, widgetId), MUTABLE)

  fun tick(context: Context, widgetId: Int, taskId: String, checked: Boolean): PendingIntent =
      PendingIntent.getBroadcast(
          context,
          widgetId,
          tickIntent(context, widgetId).setData(Uri.parse("${BuildConfig.APP_SCHEME}://tick/$taskId/$checked")).putExtras(tickFill(taskId, checked)),
          IMMUTABLE,
      )

  fun tickFill(taskId: String, checked: Boolean): Intent =
      Intent().putExtra(WidgetTickReceiver.EXTRA_TASK, taskId).putExtra(WidgetTickReceiver.EXTRA_CHECKED, checked)

  private fun tickIntent(context: Context, widgetId: Int): Intent =
      Intent(context, WidgetTickReceiver::class.java)
          .setAction(WidgetTickReceiver.ACTION)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
}

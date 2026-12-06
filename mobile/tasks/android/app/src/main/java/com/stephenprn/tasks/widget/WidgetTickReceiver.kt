package com.stephenprn.tasks.widget

import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * A task ticked on a widget (only one the widget shows). It shows at once (`tickLocally`), waits in the
 * store, and the app's JavaScript writes it as the app would (one write, synced; a task that comes back
 * keeps the day), in a headless task if the app is closed. A tick the task could not take is written
 * the next time the app runs.
 */
class WidgetTickReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION) return
    val taskId = intent.getStringExtra(EXTRA_TASK) ?: return
    val checked = intent.getBooleanExtra(EXTRA_CHECKED, false)
    // The launcher may fill in the list's mutable template with any task: only one the widget shows is
    // ticked. The widget's id is the template's own extra, which a fill-in cannot replace.
    val widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    if (!TaskRows.shows(context, widgetId, taskId)) return
    WidgetStore(context).addTick(taskId, checked)
    TaskRows.tickLocally(context, taskId, checked)
    val pending = goAsync()
    WidgetTasks.run(context) { pending.finish() }
  }

  companion object {
    const val ACTION = "com.stephenprn.tasks.widget.TICK"
    const val EXTRA_TASK = "com.stephenprn.tasks.widget.TASK"
    const val EXTRA_CHECKED = "com.stephenprn.tasks.widget.CHECKED"
  }
}

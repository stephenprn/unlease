package com.stephenprn.tasks.widget

import android.app.PendingIntent
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.stephenprn.tasks.R
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tasks drawn on a widget: the open ones first in the day's or the list's order, the whole row ticking
 * its task (as a checklist's on Carnet's widgets); the ones done today gathered under a hairline, counted.
 * The widget's head opens the app.
 *
 * The launcher reuses a row drawn for one task to draw another: every row sets all it shows, its box,
 * its inks and its words, or a task left open would keep the box of the done one drawn there before.
 */
internal object TaskRows {
  /** A task, the done ones' head. */
  const val VIEW_TYPES = 2

  fun rows(context: Context, widgetId: Int, payload: JSONObject): List<Pair<Long, RemoteViews>> {
    val rows = payload.optJSONArray("rows") ?: return emptyList()
    val all = (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
    val open = all.filter { !it.optBoolean("checked") }
    val done = all.filter { it.optBoolean("checked") }
    val out = open.map { WidgetKit.key(it.optString("id")) to row(context, widgetId, it, false) }.toMutableList()
    if (done.isNotEmpty()) {
      out +=
          WidgetKit.key("done") to
              widgetViews(context, R.layout.widget_tasks_done).apply {
                setTextViewText(R.id.done_count, context.resources.getQuantityString(R.plurals.widget_done, done.size, done.size))
              }
      out += done.map { WidgetKit.key(it.optString("id")) to row(context, widgetId, it, true) }
    }
    return out
  }

  /** The template a list's taps fill in: each row's tick. */
  fun template(context: Context, widgetId: Int): PendingIntent = WidgetIntents.tickTemplate(context, widgetId)

  private fun row(context: Context, widgetId: Int, task: JSONObject, checked: Boolean): RemoteViews =
      widgetViews(context, R.layout.widget_task_row).apply {
        val title = task.optString("title")
        val id = task.optString("id")
        setTextViewText(R.id.task_title, title)
        WidgetKit.textColor(context, this, R.id.task_title, if (checked) R.color.wgen_ink_muted else R.color.wgen_ink)
        setImageViewResource(R.id.task_box, if (checked) R.drawable.wgen_check_done else R.drawable.wgen_check_open)
        val meta = task.optString("meta")
        setViewVisibility(R.id.task_meta, if (meta.isEmpty()) View.GONE else View.VISIBLE)
        setTextViewText(R.id.task_meta, meta)
        WidgetKit.textColor(context, this, R.id.task_meta, if (task.optBoolean("late")) R.color.wgen_link else R.color.wgen_ink_muted)
        setContentDescription(R.id.task, context.getString(if (checked) R.string.widget_untick else R.string.widget_tick, title))
        if (WidgetKit.listsTakeFillIns) setOnClickFillInIntent(R.id.task, WidgetIntents.tickFill(id, !checked))
        else setOnClickPendingIntent(R.id.task, WidgetIntents.tick(context, widgetId, id, !checked))
      }

  private fun rowsOf(payload: JSONObject): JSONArray? = payload.optJSONArray("rows")

  /** True when widget `widgetId` shows task `taskId` now: a tick names nothing else (`WidgetTickReceiver`). */
  fun shows(context: Context, widgetId: Int, taskId: String): Boolean {
    if (taskId.isEmpty()) return false
    val rows = WidgetStore(context).payload(widgetId)?.let { rowsOf(it) } ?: return false
    return (0 until rows.length()).any { rows.optJSONObject(it)?.optString("id") == taskId }
  }

  /** A tick drawn at once on every widget showing that task, before the app has written it. */
  fun tickLocally(context: Context, taskId: String, checked: Boolean) {
    val store = WidgetStore(context)
    for ((_, provider) in Widgets.DATA_KINDS) {
      for (id in Widgets.ids(context, provider)) {
        val data = store.payload(id) ?: continue
        val rows = rowsOf(data) ?: continue
        var found = false
        for (i in 0 until rows.length()) {
          val row = rows.optJSONObject(i) ?: continue
          if (row.optString("id") == taskId) {
            row.put("checked", checked)
            found = true
          }
        }
        if (!found) continue
        store.setPayload(id, data.toString())
        Widgets.redraw(context, id)
      }
    }
  }
}

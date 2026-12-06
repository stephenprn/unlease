package com.stephenprn.tasks.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.stephenprn.tasks.R

/**
 * Ma journée: a slab of the ground. Its head (the mark and the day in Signika, how much is done; a tap
 * opens the day; « + » a task for today over the home screen), then the day's tasks, each ticked right
 * here (`TaskRows`), those done gathered under a hairline. Nothing planned: « Planifier » opens the plan.
 */
class TodayWidgetProvider : TasksWidgetProvider() {

  override fun draw(context: Context, manager: AppWidgetManager, id: Int): RemoteViews {
    val data = WidgetStore(context).payload(id) ?: return WidgetMessage.waiting(context)
    val views = widgetViews(context, R.layout.widget_today)
    // Its paddings, the mark (26 and 10) and « + » (48) aside.
    WidgetType.title(context, views, R.id.today_title_image, R.id.today_title, data.optString("day"), WidgetType.Face.TITLE, WidgetType.widthDp(manager, id) - 112f, 1, R.color.wgen_ink)
    val progress = data.optString("progress")
    views.setViewVisibility(R.id.today_progress, if (progress.isEmpty()) View.GONE else View.VISIBLE)
    views.setTextViewText(R.id.today_progress, progress)
    views.setOnClickPendingIntent(R.id.today_open, WidgetIntents.open(context, ""))
    views.setOnClickPendingIntent(R.id.today_add, WidgetIntents.quick(context, "add", id, "today"))

    val unplanned = data.optBoolean("unplanned")
    views.setViewVisibility(R.id.today_plan, if (unplanned) View.VISIBLE else View.GONE)
    if (unplanned) views.setOnClickPendingIntent(R.id.today_plan, WidgetIntents.open(context, "plan"))
    val rows = TaskRows.rows(context, id, data)
    WidgetKit.list(views, R.id.today_list, R.id.today_static, R.id.today_empty, if (unplanned) emptyList() else rows, TaskRows.VIEW_TYPES, TaskRows.template(context, id))
    if (unplanned) views.setViewVisibility(R.id.today_empty, View.GONE)
    return views
  }
}

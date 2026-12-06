package com.stephenprn.tasks.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.widget.RemoteViews
import com.stephenprn.tasks.R

/**
 * Liste: one list, or « Suivies », on a slab of the ground. Its head is the selector (its glyph, its
 * name and a chevron: another list over the home screen), its count under it, « + » a task to it;
 * then its open tasks, each ticked right here (`TaskRows`).
 */
class ListWidgetProvider : TasksWidgetProvider() {

  override fun draw(context: Context, manager: AppWidgetManager, id: Int): RemoteViews {
    val store = WidgetStore(context)
    val target = store.target(id)
    if (target.isEmpty()) return WidgetMessage.choose(context, id)
    val data = store.payload(id) ?: return WidgetMessage.waiting(context)
    if (data.optBoolean("gone")) return WidgetMessage.gone(context, id)

    val views = widgetViews(context, R.layout.widget_list)
    // Its paddings, the glyph (20 and 10), the chevron (18) and « + » (48) aside.
    WidgetType.title(context, views, R.id.list_title_image, R.id.list_title, data.optString("title"), WidgetType.Face.TITLE, WidgetType.widthDp(manager, id) - 132f, 1, R.color.wgen_ink, R.id.list_title_emoji)
    views.setImageViewResource(R.id.list_glyph, if (data.optBoolean("starred")) R.drawable.wgen_g_star_ink_muted else R.drawable.wgen_g_list_ink_muted)
    views.setTextViewText(R.id.list_count, data.optString("count"))
    views.setOnClickPendingIntent(R.id.list_pick, WidgetIntents.quick(context, "list", id, target))
    views.setOnClickPendingIntent(R.id.list_add, WidgetIntents.quick(context, "add", id, target))

    val rows = TaskRows.rows(context, id, data)
    WidgetKit.list(views, R.id.list_list, R.id.list_static, R.id.list_empty, rows, TaskRows.VIEW_TYPES, TaskRows.template(context, id))
    return views
  }
}

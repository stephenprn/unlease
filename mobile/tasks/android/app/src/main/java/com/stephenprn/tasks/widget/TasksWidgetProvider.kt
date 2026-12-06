package com.stephenprn.tasks.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import android.widget.RemoteViews

/**
 * A home-screen widget: it draws from what the store holds (JavaScript hands it over, `WidgetsModule`)
 * and has no update period; the launcher asks again when it is placed, resized or the app updated, and
 * the app hands it a new picture as the tasks change and as the day turns.
 */
abstract class TasksWidgetProvider : AppWidgetProvider() {
  internal abstract fun draw(context: Context, manager: AppWidgetManager, id: Int): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    for (id in widgetIds) manager.updateAppWidget(id, draw(context, manager, id))
    // A widget just placed, or the launcher asking again: the app hands over a fresh picture (a new day's too).
    WidgetTasks.run(context) {}
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    manager.updateAppWidget(id, draw(context, manager, id))
  }

  override fun onDeleted(context: Context, widgetIds: IntArray) {
    WidgetStore(context).forget(widgetIds)
  }
}

/** Every widget, by what it shows: the kinds JavaScript knows them as, and how to draw any one again. */
internal object Widgets {
  val DATA_KINDS: List<Pair<String, Class<out TasksWidgetProvider>>> =
      listOf(
          "today" to TodayWidgetProvider::class.java,
          "list" to ListWidgetProvider::class.java,
      )

  private val PROVIDERS: List<TasksWidgetProvider> = listOf(TodayWidgetProvider(), ListWidgetProvider())

  fun ids(context: Context, provider: Class<out TasksWidgetProvider>): IntArray =
      AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, provider))

  /** The kind (`today`, `list`) of a placed widget, or null when it is not one of those. */
  fun kindOf(context: Context, id: Int): String? {
    val name = AppWidgetManager.getInstance(context).getAppWidgetInfo(id)?.provider?.className ?: return null
    return DATA_KINDS.firstOrNull { it.second.name == name }?.first
  }

  fun redraw(context: Context, id: Int) {
    val manager = AppWidgetManager.getInstance(context)
    val name = manager.getAppWidgetInfo(id)?.provider?.className ?: return
    val provider = PROVIDERS.firstOrNull { it.javaClass.name == name } ?: return
    manager.updateAppWidget(id, provider.draw(context, manager, id))
  }

  fun redrawEverything(context: Context) {
    for (provider in PROVIDERS) for (id in ids(context, provider.javaClass)) redraw(context, id)
  }
}

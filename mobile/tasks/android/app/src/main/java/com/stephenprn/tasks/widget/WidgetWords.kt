package com.stephenprn.tasks.widget

import android.content.Context
import android.widget.RemoteViews
import com.stephenprn.tasks.R

/**
 * The words a widget's layout writes itself (a hint, a short label, a button's description). The
 * launcher resolves a layout's `@string` in the phone's language, not the app's: each is written
 * again here from the app's own context, which speaks the language chosen in Réglages (the app's
 * language for Android, set by WidgetsModule). Every layout is built through [widgetViews].
 */
internal object WidgetWords {
  private enum class Kind { TEXT, DESCRIPTION }

  private data class Word(val view: Int, val kind: Kind, val string: Int)

  private fun text(view: Int, string: Int) = Word(view, Kind.TEXT, string)

  private fun said(view: Int, string: Int) = Word(view, Kind.DESCRIPTION, string)

  private val LAYOUTS: Map<Int, List<Word>> = mapOf(
    R.layout.widget_today to listOf(
      said(R.id.today_open, R.string.widget_today_open),
      said(R.id.today_add, R.string.widget_add_today),
      text(R.id.today_empty, R.string.widget_today_empty),
      text(R.id.w_today_plan_text, R.string.widget_today_unplanned),
      text(R.id.w_today_plan_action, R.string.widget_plan),
    ),
    R.layout.widget_list to listOf(
      said(R.id.list_pick, R.string.widget_list_pick),
      said(R.id.list_add, R.string.widget_add),
      text(R.id.list_empty, R.string.widget_list_empty),
    ),
  )

  fun write(context: Context, views: RemoteViews, layout: Int) {
    for (word in LAYOUTS[layout] ?: return) {
      val words = context.getString(word.string)
      when (word.kind) {
        Kind.TEXT -> views.setTextViewText(word.view, words)
        Kind.DESCRIPTION -> views.setContentDescription(word.view, words)
      }
    }
  }
}

/** A widget's layout, its own words in the app's language. */
internal fun widgetViews(context: Context, layout: Int): RemoteViews =
  RemoteViews(context.packageName, layout).also { WidgetWords.write(context, it, layout) }

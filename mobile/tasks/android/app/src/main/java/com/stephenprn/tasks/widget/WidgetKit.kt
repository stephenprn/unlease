package com.stephenprn.tasks.widget

import android.app.PendingIntent
import android.content.Context
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import com.stephenprn.tasks.R

/** What every widget draws with: tints by day and at night, a scrolling list. */
internal object WidgetKit {
  /** Rows a list shows at most where it cannot scroll (Android 11 and older). */
  private const val STILL_ROWS = 6

  /** Tints an image with a colour resource, as the launcher shows it: by day or at night. */
  fun tint(context: Context, views: RemoteViews, viewId: Int, color: Int) {
    if (Build.VERSION.SDK_INT >= 31) views.setColorStateList(viewId, "setImageTintList", color)
    else views.setInt(viewId, "setColorFilter", context.getColor(color))
  }

  /** A text's colour from a resource, so it follows the launcher from day to night. */
  fun textColor(context: Context, views: RemoteViews, viewId: Int, color: Int) {
    if (Build.VERSION.SDK_INT >= 31) views.setColorStateList(viewId, "setTextColor", color)
    else views.setTextColor(viewId, context.getColor(color))
  }

  /** Stable ids for a list's rows, from the records' own. */
  fun key(id: String): Long = id.hashCode().toLong() and 0xffffffffL

  /**
   * Hands `rows` to the list `listId` (its taps on `template`), then a clear foot, so what it shows last
   * scrolls up out of the fade at the slab's foot; before Android 12, the first ones to `stillId`.
   */
  fun list(views: RemoteViews, listId: Int, stillId: Int, emptyId: Int, rows: List<Pair<Long, RemoteViews>>, viewTypes: Int, template: PendingIntent) {
    views.setViewVisibility(emptyId, if (rows.isEmpty()) View.VISIBLE else View.GONE)
    if (Build.VERSION.SDK_INT >= 31) {
      val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(viewTypes + 1)
      for ((key, row) in rows) items.addItem(key, row)
      if (rows.isNotEmpty()) items.addItem(key("foot"), RemoteViews(views.`package`, R.layout.widget_list_foot))
      views.setRemoteAdapter(listId, items.build())
      views.setPendingIntentTemplate(listId, template)
      views.setViewVisibility(listId, if (rows.isEmpty()) View.GONE else View.VISIBLE)
      views.setViewVisibility(stillId, View.GONE)
    } else {
      views.setViewVisibility(listId, View.GONE)
      views.removeAllViews(stillId)
      for ((_, row) in rows.take(STILL_ROWS)) views.addView(stillId, row)
      views.setViewVisibility(stillId, if (rows.isEmpty()) View.GONE else View.VISIBLE)
    }
  }

  /** Whether a row's taps are fill-ins on its list's template (Android 12 and later) or PendingIntents of their own. */
  val listsTakeFillIns: Boolean
    get() = Build.VERSION.SDK_INT >= 31
}

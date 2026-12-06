package com.stephenprn.tasks.widget

import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.stephenprn.tasks.R

/** A widget that cannot show its tasks: not chosen yet, not handed over yet, or its list gone. One line and what a tap does. */
internal object WidgetMessage {
  /** No list chosen: a tap opens the picker. */
  fun choose(context: Context, id: Int): RemoteViews =
      message(context, context.getString(R.string.widget_choose_list), null).apply {
        setOnClickPendingIntent(android.R.id.background, WidgetIntents.quick(context, "list", id))
      }

  /** Chosen, but the app has not drawn it yet (just placed, or never opened since): a tap opens the app, which hands it over. */
  fun waiting(context: Context): RemoteViews =
      message(context, context.getString(R.string.widget_waiting), null).apply {
        setOnClickPendingIntent(android.R.id.background, WidgetIntents.open(context, ""))
      }

  /** Its list is gone: another one is a tap away. */
  fun gone(context: Context, id: Int): RemoteViews =
      message(context, context.getString(R.string.widget_gone_list), context.getString(R.string.widget_choose_other)).apply {
        setOnClickPendingIntent(android.R.id.background, WidgetIntents.quick(context, "list", id))
      }

  private fun message(context: Context, text: String, action: String?): RemoteViews =
      widgetViews(context, R.layout.widget_message).apply {
        setTextViewText(R.id.message_text, text)
        setViewVisibility(R.id.message_action, if (action == null) View.GONE else View.VISIBLE)
        if (action != null) setTextViewText(R.id.message_action, action)
      }
}

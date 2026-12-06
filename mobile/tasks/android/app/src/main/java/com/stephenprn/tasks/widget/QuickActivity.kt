package com.stephenprn.tasks.widget

import android.animation.ValueAnimator
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.stephenprn.tasks.R
import java.lang.ref.WeakReference

/**
 * The quick window: a sheet over the home screen, drawn by the app's JavaScript (`quickWindow`, see
 * `src/app/providers/QuickProviders.tsx`), without opening the app. It holds the field a widget's « + »
 * adds tasks with, and the picker a list widget is pointed with, as it is placed (the launcher's
 * configuration step) or later from its head. Its window is the scrim, so a tap on a widget answers
 * before JavaScript has drawn anything.
 */
class QuickActivity : ReactActivity() {
  private val configuring: Boolean
    get() = intent?.action == AppWidgetManager.ACTION_APPWIDGET_CONFIGURE

  private val widgetId: Int
    get() = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID

  override fun getMainComponentName(): String = COMPONENT

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName) {
        override fun getLaunchOptions(): Bundle = launch()
      }

  /** What JavaScript opens on: the mode, the widget, what it shows now, and whether it is being placed. */
  private fun launch(): Bundle {
    val id = widgetId
    val mode = if (configuring) Widgets.kindOf(this, id) else intent?.getStringExtra(EXTRA_MODE)
    val target = intent?.getStringExtra(EXTRA_TARGET) ?: if (configuring) "" else WidgetStore(this).target(id)
    return Bundle().apply {
      putString("mode", mode ?: "add")
      putInt("widgetId", id)
      putString("target", target)
      putBoolean("configuring", configuring)
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // A quick window brought back after the process died starts over; it is never restored.
    super.onCreate(null)
    current = WeakReference(this)
    if (configuring) {
      // Leaving without a choice cancels the placing: the launcher does not add the widget.
      setResult(Activity.RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
      if (Widgets.kindOf(this, widgetId) == null) finish()
    }
  }

  override fun onDestroy() {
    if (current?.get() === this) current = null
    super.onDestroy()
  }

  /** Left for anything else (Home, the app, the screen going off): it is gone, as noHistory would have it. */
  override fun onStop() {
    super.onStop()
    if (!isFinishing) finish()
  }

  /** The scrim fades away, leaving the home screen under the slip that confirms what was saved. */
  fun clearScrim() {
    val drawable = ColorDrawable(getColor(R.color.wgen_scrim))
    window.setBackgroundDrawable(drawable)
    ValueAnimator.ofInt(drawable.alpha, 0).apply {
      duration = 200
      addUpdateListener { drawable.alpha = it.animatedValue as Int }
      start()
    }
  }

  fun close(done: Boolean) {
    if (done && configuring) setResult(Activity.RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    finish()
  }

  companion object {
    /** Registered in index.js under the same name. */
    const val COMPONENT = "quickWindow"
    const val EXTRA_MODE = "com.stephenprn.tasks.quick.MODE"
    const val EXTRA_TARGET = "com.stephenprn.tasks.quick.TARGET"

    @Volatile private var current: WeakReference<QuickActivity>? = null

    /** The quick window, on the main thread, if it is up. */
    internal fun withCurrent(action: (QuickActivity) -> Unit) {
      Handler(Looper.getMainLooper()).post { current?.get()?.let(action) }
    }
  }
}

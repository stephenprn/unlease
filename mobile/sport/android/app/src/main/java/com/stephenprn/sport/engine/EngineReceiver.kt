package com.stephenprn.sport.engine

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The session notification's buttons (« +15 s », « Passer »), handed to the service. */
class EngineReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action == SessionService.ACTION_NUDGE || action == SessionService.ACTION_SKIP) SessionService.follow(context, action)
  }
}

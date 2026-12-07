package com.stephenprn.tasks

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.stephenprn.tasks.intake.IntakeModule
import com.stephenprn.unlease.launch.LaunchIntents

class MainActivity : ReactActivity() {

  /** Brought back (Recents, or Android recreating it), the link that first opened the task is not followed again. */
  override fun onCreate(savedInstanceState: Bundle?) {
    val replayed = LaunchIntents.forgetReplayed(this, savedInstanceState)
    // react-native-screens' fragments are never restored: Android bringing the activity back from a saved
    // state would crash it (« Screen fragments should never be restored »); React Navigation restores the screens.
    super.onCreate(null)
    if (!replayed) IntakeModule.receive(intent)
  }

  /** singleTask: a link (`unlease-tasks://task/<id>`) tapped, text shared or words selected while the app is open arrive here. */
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    IntakeModule.receive(intent)
  }

  /** The root `index.js` registers (`app.json`). */
  override fun getMainComponentName(): String = "Tasks"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}

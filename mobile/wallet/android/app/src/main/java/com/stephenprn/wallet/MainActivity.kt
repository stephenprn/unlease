package com.stephenprn.wallet

import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.stephenprn.unlease.launch.LaunchIntents
import com.stephenprn.wallet.intake.IntakeModule

class MainActivity : ReactActivity() {

  /**
   * Brought back (Recents, or Android recreating it), the link that first opened the task is not
   * followed again, and a pass that opened it is not parked twice.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    val replayed = LaunchIntents.forgetReplayed(this, savedInstanceState)
    // react-native-screens' fragments are never restored: Android bringing the activity back from a saved
    // state would crash it (« Screen fragments should never be restored »); React Navigation restores the screens.
    super.onCreate(null)
    if (!replayed) IntakeModule.receive(this, intent)
  }

  /** singleTask: a link (`unlease-wallet://cards`) tapped, or a pass opened, while the app is open arrives here. */
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    IntakeModule.receive(this, intent)
  }

  /** The root `index.js` registers (`app.json`). */
  override fun getMainComponentName(): String = "Wallet"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}

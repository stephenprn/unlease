package com.stephenprn.wallet.tile

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.stephenprn.wallet.BuildConfig
import com.stephenprn.wallet.MainActivity

/**
 * Wallet's Quick Settings tile, as Google Wallet's: a tap opens « Cartes » (the app's own scheme,
 * path `cards`, as its launcher shortcut), the shade closing. On a locked phone Android asks to unlock
 * first: the cards open without asking once in the app, so they are never shown over the lock screen.
 * It holds no state, so it stays inactive.
 */
class CardsTileService : TileService() {

  override fun onStartListening() {
    super.onStartListening()
    qsTile?.apply {
      state = Tile.STATE_INACTIVE
      updateTile()
    }
  }

  override fun onClick() {
    super.onClick()
    if (isLocked) unlockAndRun { openCards() } else openCards()
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  private fun openCards() {
    val intent =
        Intent(Intent.ACTION_VIEW, Uri.parse("${BuildConfig.APP_SCHEME}://cards"))
            .setClass(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(intent)
    }
  }
}

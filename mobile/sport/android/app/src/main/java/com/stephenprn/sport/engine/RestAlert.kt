package com.stephenprn.sport.engine

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * A rest's end said, step by step (`AlertSteps`), a pulse each 600 ms: the flash is a heads-up the
 * service shows (`onFlash`) and the app's own wash when it is in front; the vibration harder each
 * pulse (its amplitude where the vibrator has one, else longer); the sound louder each pulse, other
 * audio ducked while it plays. It stops at its end, or on `stop`.
 */
class RestAlert(private val context: Context, private val settings: EnginePlan.AlertSettings, private val endedAt: Long, private val onFlash: (Boolean) -> Unit, private val onDone: () -> Unit) {
  private val handler = Handler(Looper.getMainLooper())
  private val steps = AlertSteps(settings.flashFor, settings.vibrateFor, settings.soundFor)
  private val audio = context.getSystemService(AudioManager::class.java)
  private var tones: Tones? = null
  private var focus: AudioFocusRequest? = null
  private var flashing = false
  private var running = false

  private val vibrator: Vibrator? =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
      else @Suppress("DEPRECATION") context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator

  private val tick =
      object : Runnable {
        override fun run() {
          if (!running) return
          val elapsed = (System.currentTimeMillis() - endedAt) / 1000.0
          if (elapsed >= steps.length) {
            stop()
            onDone()
            return
          }
          val now = steps.at(elapsed)
          if ((now.flash > 0) != flashing) {
            flashing = now.flash > 0
            onFlash(flashing)
          }
          if (now.vibrate > 0) buzz(now.vibrate)
          if (now.sound > 0) sound(now.sound)
          handler.postDelayed(this, PULSE_MS)
        }
      }

  fun start() {
    if (steps.length <= 0) {
      onDone()
      return
    }
    running = true
    handler.post(tick)
  }

  fun stop() {
    if (!running) return
    running = false
    handler.removeCallbacks(tick)
    vibrator?.cancel()
    tones?.close()
    tones = null
    focus?.let { audio?.abandonAudioFocusRequest(it) }
    focus = null
    if (flashing) {
      flashing = false
      onFlash(false)
    }
  }

  private fun buzz(strength: Double) {
    val vibrator = vibrator ?: return
    if (!vibrator.hasVibrator()) return
    val amplitude = (40 + 215 * strength).toInt().coerceIn(1, 255)
    val length = if (vibrator.hasAmplitudeControl()) 260L else (120 + 300 * strength).toLong()
    val effect = VibrationEffect.createOneShot(length, if (vibrator.hasAmplitudeControl()) amplitude else VibrationEffect.DEFAULT_AMPLITUDE)
    // An alarm's vibration, as a timer's: a touch's would go silent with the phone's touch feedback turned off, or in battery saver.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    else @Suppress("DEPRECATION") vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
  }

  private fun sound(strength: Double) {
    val audio = audio ?: return
    val tones = tones ?: Tones(audio, settings.sound).also {
      it.open(settings.output)
      tones = it
      // Music under the sound steps aside while it plays.
      val request =
          AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
              .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
              .build()
      audio.requestAudioFocus(request)
      focus = request
    }
    tones.pulse(strength)
  }

  companion object {
    const val PULSE_MS = 600L
  }
}

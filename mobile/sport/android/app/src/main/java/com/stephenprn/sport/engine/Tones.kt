package com.stephenprn.sport.engine

import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

/**
 * The rest's sounds, made on the phone (no file): a soft chime (two notes, a fifth apart), a short
 * beep, a bell (a note and its overtones, ringing out). One pulse is played again and again, louder
 * each time, on the outputs the settings name: the headphones only (nothing without them), the
 * phone's speaker only (even with headphones in), or both (a track for each).
 */
class Tones(private val audio: AudioManager, sound: String) {
  private val pcm: ShortArray = pulse(sound)
  private val tracks = mutableListOf<AudioTrack>()

  /** The outputs `output` names now: headphones connected, the speaker, or both. */
  fun open(output: String) {
    close()
    val devices = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    val headphones = devices.firstOrNull { it.type in HEADPHONES }
    val speaker = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
    when (output) {
      "speaker" -> speaker?.let { tracks += track(it, AudioAttributes.USAGE_ASSISTANCE_SONIFICATION) }
      "both" -> {
        speaker?.let { tracks += track(it, AudioAttributes.USAGE_ASSISTANCE_SONIFICATION) }
        headphones?.let { tracks += track(it, AudioAttributes.USAGE_MEDIA) }
      }
      else -> headphones?.let { tracks += track(it, AudioAttributes.USAGE_MEDIA) }
    }
  }

  /** One pulse at `strength` (0 to 1) on every output opened. */
  fun pulse(strength: Double) {
    val gain = (0.12 + 0.88 * strength).toFloat().coerceIn(0f, 1f)
    for (track in tracks) {
      try {
        if (track.playState == AudioTrack.PLAYSTATE_PLAYING) track.stop()
        track.reloadStaticData()
        track.setVolume(gain)
        track.play()
      } catch (_: IllegalStateException) {
        // A track the system took back (an output gone): the next pulse tries the others.
      }
    }
  }

  fun close() {
    for (track in tracks) {
      try {
        track.stop()
      } catch (_: IllegalStateException) {}
      track.release()
    }
    tracks.clear()
  }

  private fun track(device: AudioDeviceInfo, usage: Int): AudioTrack {
    val attributes = AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    val format = AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
    val track =
        AudioTrack.Builder()
            .setAudioAttributes(attributes)
            .setAudioFormat(format)
            .setBufferSizeInBytes(pcm.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()
    track.write(pcm, 0, pcm.size)
    track.preferredDevice = device
    return track
  }

  companion object {
    private const val RATE = 44_100

    /** What counts as headphones: wired, USB, Bluetooth (A2DP, LE Audio). */
    val HEADPHONES: Set<Int> =
        buildSet {
          add(AudioDeviceInfo.TYPE_WIRED_HEADSET)
          add(AudioDeviceInfo.TYPE_WIRED_HEADPHONES)
          add(AudioDeviceInfo.TYPE_BLUETOOTH_A2DP)
          add(AudioDeviceInfo.TYPE_USB_HEADSET)
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(AudioDeviceInfo.TYPE_BLE_HEADSET)
        }

    fun headphonesConnected(audio: AudioManager): Boolean = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in HEADPHONES }

    /** One pulse of `sound`, a little under half a second, faded in and out so it never clicks. */
    fun pulse(sound: String): ShortArray {
      val seconds = if (sound == "bell") 0.55 else if (sound == "beep") 0.18 else 0.42
      val count = (RATE * seconds).toInt()
      val out = ShortArray(count)
      for (i in 0 until count) {
        val t = i.toDouble() / RATE
        val value =
            when (sound) {
              "beep" -> 0.55 * squareish(t, 1046.5) * envelope(t, seconds, 0.004, 0.03)
              "bell" -> (0.6 * sin(2 * PI * 660 * t) * exp(-t * 5.5) + 0.25 * sin(2 * PI * 1320 * t) * exp(-t * 9) + 0.12 * sin(2 * PI * 1980 * t) * exp(-t * 14)) * envelope(t, seconds, 0.003, 0.05)
              // The chime: A, then E a fifth above 120 ms later.
              else -> (0.55 * sin(2 * PI * 880 * t) * exp(-t * 7) + (if (t > 0.12) 0.4 * sin(2 * PI * 1318.5 * (t - 0.12)) * exp(-(t - 0.12) * 7) else 0.0)) * envelope(t, seconds, 0.004, 0.06)
            }
        out[i] = (value.coerceIn(-1.0, 1.0) * Short.MAX_VALUE * 0.9).toInt().toShort()
      }
      return out
    }

    /** A square softened by its first harmonics: a beep that is heard through a gym's noise without biting. */
    private fun squareish(t: Double, freq: Double): Double = sin(2 * PI * freq * t) + sin(2 * PI * 3 * freq * t) / 3 + sin(2 * PI * 5 * freq * t) / 5

    private fun envelope(t: Double, length: Double, attack: Double, release: Double): Double =
        when {
          t < attack -> t / attack
          t > length - release -> ((length - t) / release).coerceAtLeast(0.0)
          else -> 1.0
        }
  }
}

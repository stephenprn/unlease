package com.stephenprn.sport.engine

/**
 * A rest's end in rising steps, number for number as `@unlease/sport/services/rest` counts it
 * (`alertPlan`, `alertAt`): the flash, then the vibration, then the sound, each starting when the one
 * before has run its seconds and going on under the next, each rising from a quarter of its strength
 * to the whole over its own seconds; nothing once the last one is over. A step of 0 is left out.
 */
class AlertSteps(flashFor: Int, vibrateFor: Int, soundFor: Int) {
  /** Each step's start and end, in seconds after the rest's end; null when left out. */
  val flash: Pair<Double, Double>?
  val vibrate: Pair<Double, Double>?
  val sound: Pair<Double, Double>?
  /** Seconds from the rest's end to the alert's end. */
  val length: Double

  init {
    var at = 0.0
    fun take(seconds: Int): Pair<Double, Double>? {
      if (seconds <= 0) return null
      val span = at to at + seconds
      at += seconds
      return span
    }
    flash = take(flashFor)
    vibrate = take(vibrateFor)
    sound = take(soundFor)
    length = at
  }

  data class Strength(val flash: Double, val vibrate: Double, val sound: Double)

  fun at(elapsed: Double): Strength {
    if (elapsed < 0 || elapsed >= length) return Strength(0.0, 0.0, 0.0)
    return Strength(strength(flash, elapsed), strength(vibrate, elapsed), strength(sound, elapsed))
  }

  private fun strength(span: Pair<Double, Double>?, elapsed: Double): Double {
    if (span == null || elapsed < span.first) return 0.0
    val rise = ((elapsed - span.first) / (span.second - span.first)).coerceAtMost(1.0)
    return FLOOR + (1 - FLOOR) * rise
  }

  companion object {
    const val FLOOR = 0.25
  }
}

package com.stephenprn.sport.engine

import org.json.JSONObject

/**
 * What JavaScript hands the engine (`src/app/engine.ts`'s `EnginePlan`): the session running, its
 * rest, how a rest's end is said, the notifications' words. Read leniently: a field missing takes
 * its default, a plan that does not parse is no session.
 */
data class EnginePlan(
    val sessionId: String,
    val title: String,
    val startedAt: Long,
    /** The rest's start and end, 0 for none; the set it follows (`key:index`). */
    val restStartedAt: Long,
    val restEndsAt: Long,
    val after: String,
    val alert: AlertSettings,
    val nudge: Int,
    val words: Words,
) {
  data class AlertSettings(val flashFor: Int, val vibrateFor: Int, val soundFor: Int, val output: String, val sound: String)

  data class Words(val channel: String, val alertChannel: String, val session: String, val resting: String, val restOver: String, val add: String, val skip: String)

  fun toJson(): String =
      JSONObject()
          .put("sessionId", sessionId)
          .put("title", title)
          .put("startedAt", startedAt)
          .put(
              "rest",
              // A rest skipped from the notification keeps the set it followed (its end 0), so the app knows which rest it was.
              if (restEndsAt > 0 || after.isNotEmpty()) JSONObject().put("startedAt", restStartedAt).put("endsAt", restEndsAt).put("after", after) else JSONObject.NULL,
          )
          .put("alert", JSONObject().put("flashFor", alert.flashFor).put("vibrateFor", alert.vibrateFor).put("soundFor", alert.soundFor).put("output", alert.output).put("sound", alert.sound))
          .put("nudge", nudge)
          .put(
              "words",
              JSONObject()
                  .put("channel", words.channel)
                  .put("alertChannel", words.alertChannel)
                  .put("session", words.session)
                  .put("resting", words.resting)
                  .put("restOver", words.restOver)
                  .put("add", words.add)
                  .put("skip", words.skip),
          )
          .toString()

  companion object {
    fun parse(json: String?): EnginePlan? {
      if (json.isNullOrBlank()) return null
      return try {
        val root = JSONObject(json)
        val sessionId = root.optString("sessionId")
        if (sessionId.isEmpty()) return null
        val rest = root.optJSONObject("rest")
        val alert = root.optJSONObject("alert") ?: JSONObject()
        val words = root.optJSONObject("words") ?: JSONObject()
        EnginePlan(
            sessionId = sessionId,
            title = root.optString("title"),
            startedAt = root.optLong("startedAt", System.currentTimeMillis()),
            restStartedAt = rest?.optLong("startedAt") ?: 0L,
            restEndsAt = rest?.optLong("endsAt") ?: 0L,
            after = rest?.optString("after") ?: "",
            alert =
                AlertSettings(
                    flashFor = alert.optInt("flashFor", 3).coerceIn(0, 30),
                    vibrateFor = alert.optInt("vibrateFor", 3).coerceIn(0, 30),
                    soundFor = alert.optInt("soundFor", 3).coerceIn(0, 30),
                    output = alert.optString("output", "headphones"),
                    sound = alert.optString("sound", "chime"),
                ),
            nudge = root.optInt("nudge", 15),
            words =
                Words(
                    channel = words.optString("channel", "Session"),
                    alertChannel = words.optString("alertChannel", "End of the rest"),
                    session = words.optString("session", "Session under way"),
                    resting = words.optString("resting", "Rest"),
                    restOver = words.optString("restOver", "Rest over"),
                    add = words.optString("add", "+15 s"),
                    skip = words.optString("skip", "Skip"),
                ),
        )
      } catch (_: Exception) {
        null
      }
    }
  }
}

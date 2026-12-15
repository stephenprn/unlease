package com.stephenprn.sport.engine

import android.content.Context

/** The plan the engine holds (`EnginePlan` as JSON), kept so a service started again finds it. */
class EngineStore(context: Context) {
  private val prefs = context.getSharedPreferences("sport.engine", Context.MODE_PRIVATE)

  fun plan(): EnginePlan? = EnginePlan.parse(prefs.getString(PLAN, null))

  fun save(plan: EnginePlan?) {
    prefs.edit().putString(PLAN, plan?.toJson()).apply()
  }

  fun saveJson(json: String) {
    prefs.edit().putString(PLAN, json.ifBlank { null }).apply()
  }

  companion object {
    private const val PLAN = "plan"
  }
}

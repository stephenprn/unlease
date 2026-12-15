package com.stephenprn.sport.engine

import android.media.AudioManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.stephenprn.unlease.specs.NativeSportEngineSpec

/** Sport's engine, as JavaScript reaches it (`specs/NativeSportEngine.ts`). */
class SportEngineModule(private val context: ReactApplicationContext) : NativeSportEngineSpec(context) {
  private var trying: RestAlert? = null
  private val listener: (EngineEvents.Event) -> Unit = { event ->
    emitOnEvent(Arguments.createMap().apply {
      putString("kind", event.kind)
      putDouble("endsAt", event.endsAt.toDouble())
      putDouble("at", event.at.toDouble())
    })
  }

  init {
    EngineEvents.add(listener)
  }

  override fun invalidate() {
    EngineEvents.remove(listener)
    trying?.stop()
    super.invalidate()
  }

  override fun setPlan(plan: String) {
    val store = EngineStore(context)
    val parsed = EnginePlan.parse(plan)
    if (parsed == null) store.saveJson("") else store.save(parsed)
    SessionService.follow(context)
  }

  override fun state(promise: Promise) {
    val plan = EngineStore(context).plan()
    promise.resolve(Arguments.createMap().apply {
      putString("sessionId", plan?.sessionId ?: "")
      putDouble("endsAt", (plan?.restEndsAt ?: 0L).toDouble())
      putString("after", plan?.after ?: "")
    })
  }

  override fun quiet() {
    trying?.stop()
    SessionService.follow(context, SessionService.ACTION_QUIET)
  }

  override fun tryAlert(plan: String) {
    val parsed = EnginePlan.parse(plan) ?: return
    trying?.stop()
    trying = RestAlert(context, parsed.alert, System.currentTimeMillis(), onFlash = {}, onDone = { trying = null }).also { it.start() }
  }

  override fun headphones(promise: Promise) {
    val audio = context.getSystemService(AudioManager::class.java)
    promise.resolve(audio != null && Tones.headphonesConnected(audio))
  }
}

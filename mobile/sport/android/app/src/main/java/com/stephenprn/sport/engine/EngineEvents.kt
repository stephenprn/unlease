package com.stephenprn.sport.engine

/** What the engine did, told to JavaScript while it runs (`SportEngineModule`'s `onEvent`). */
object EngineEvents {
  data class Event(val kind: String, val endsAt: Long, val at: Long)

  private val listeners = mutableSetOf<(Event) -> Unit>()

  @Synchronized fun add(listener: (Event) -> Unit) = listeners.add(listener)

  @Synchronized fun remove(listener: (Event) -> Unit) = listeners.remove(listener)

  fun emit(kind: String, endsAt: Long = 0L) {
    val event = Event(kind, endsAt, System.currentTimeMillis())
    val now = synchronized(this) { listeners.toList() }
    for (listener in now) listener(event)
  }
}

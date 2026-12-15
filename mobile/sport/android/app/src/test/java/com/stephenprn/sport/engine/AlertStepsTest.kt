package com.stephenprn.sport.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The same instants as `packages/sport/src/services/__tests__/sport.test.ts` (« the rest »): the two must agree. */
class AlertStepsTest {
  @Test
  fun risesInStepsThatPileUpAndStopAfterTheLast() {
    val steps = AlertSteps(3, 3, 3)
    assertEquals(9.0, steps.length, 0.0)
    assertEquals(AlertSteps.Strength(0.25, 0.0, 0.0), steps.at(0.0))
    assertEquals(AlertSteps.Strength(1.0, 0.625, 0.0), steps.at(4.5))
    assertEquals(true, steps.at(8.9).sound > 0.9)
    assertEquals(AlertSteps.Strength(0.0, 0.0, 0.0), steps.at(9.0))
  }

  @Test
  fun leavesOutAStepOfNoSeconds() {
    val loud = AlertSteps(0, 0, 5)
    assertNull(loud.flash)
    assertNull(loud.vibrate)
    assertEquals(0.0 to 5.0, loud.sound)
    assertEquals(AlertSteps.Strength(0.0, 0.0, 0.25), loud.at(0.0))
  }

  @Test
  fun readsAPlanLeniently() {
    val plan = EnginePlan.parse("""{"sessionId":"s1","title":"Jambes","startedAt":1000,"rest":{"startedAt":2000,"endsAt":92000,"after":"a:0"},"alert":{"flashFor":99,"output":"both"}}""")!!
    assertEquals(92000L, plan.restEndsAt)
    assertEquals(30, plan.alert.flashFor)
    assertEquals(3, plan.alert.vibrateFor)
    assertEquals("both", plan.alert.output)
    assertEquals(plan, EnginePlan.parse(plan.toJson()))
    assertNull(EnginePlan.parse("""{"title":"no session"}"""))
    assertNull(EnginePlan.parse("not json"))
  }
}

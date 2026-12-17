package expo.modules.autopilotengine

import java.util.Calendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The scheduling rules the alarms depend on: which occurrence is next, and which one was missed. */
class RuleTest {
  @Before fun zone() = TimeZone.setDefault(TimeZone.getTimeZone("Asia/Karachi"))

  /** 2026-06-15 is a Monday. */
  private fun at(day: Int, hour: Int, minute: Int = 0): Long =
    Calendar.getInstance().apply { clear(); set(2026, Calendar.JUNE, day, hour, minute) }.timeInMillis

  private fun rule(trigger: String, conditions: String = "null") =
    Rule.parseAll("""[{"id":"r","name":"R","enabled":true,"trigger":$trigger,"conditions":$conditions,"actions":[]}]""").single()

  @Test fun `a daily time runs later today, or tomorrow once it has passed`() {
    val nine = rule("""{"type":"time","hour":9,"minute":0,"days":[]}""")
    assertEquals(at(15, 9), nine.nextFireAt(at(15, 8)))
    assertEquals(at(16, 9), nine.nextFireAt(at(15, 9)))
  }

  @Test fun `weekday rules skip the weekend`() {
    val weekdays = rule("""{"type":"time","hour":7,"minute":0,"days":[1,2,3,4,5]}""")
    assertEquals(at(22, 7), weekdays.nextFireAt(at(19, 8)))
  }

  @Test fun `the next run respects the rule's own days`() {
    val times = (15..21).joinToString(",") { at(it, 12, 5).toString() }
    val friday = rule("""{"type":"prayer","prayer":"dhuhr","offsetMinutes":0,"times":[$times]}""", """{"days":[5]}""")
    assertEquals(at(19, 12, 5), friday.nextFireAt(at(15, 8)))
    // Monday's Dhuhr is not a missed run for a rule that only works on Fridays.
    assertNull(friday.latestOccurrence(at(15, 12), at(15, 13)))
    assertEquals(at(19, 12, 5), friday.latestOccurrence(at(19, 12), at(19, 13)))
  }

  @Test fun `a time outside the rule's hours never becomes the next run`() {
    val never = rule("""{"type":"time","hour":12,"minute":0,"days":[]}""", """{"window":{"start":1320,"end":420}}""")
    assertNull(never.nextFireAt(at(15, 8)))
  }

  @Test fun `hours can cross midnight`() {
    val night = rule("""{"type":"unlock"}""", """{"window":{"start":1320,"end":420}}""")
    assertTrue(night.conditionsMet(at(15, 23)))
    assertTrue(night.conditionsMet(at(15, 6, 59)))
    assertFalse(night.conditionsMet(at(15, 7)))
    assertFalse(night.conditionsMet(at(15, 21, 59)))
  }

  @Test fun `a late alarm still finds the run it missed`() {
    val nine = rule("""{"type":"time","hour":9,"minute":0,"days":[]}""")
    assertEquals(at(15, 9), nine.latestOccurrence(at(15, 8), at(15, 9, 40)))
    assertNull(nine.latestOccurrence(at(15, 9), at(15, 9, 40)))
  }

  @Test fun `broken rules are ignored instead of crashing the engine`() {
    assertTrue(Rule.parseAll("not json").isEmpty())
    assertNull(rule("""{"type":"time","days":[]}""").nextFireAt(at(15, 8)))
  }
}

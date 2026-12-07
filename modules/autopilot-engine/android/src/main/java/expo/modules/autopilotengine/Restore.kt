package expo.modules.autopilotengine

import android.app.NotificationManager
import android.content.Context
import android.media.AudioManager
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

/**
 * "Put things back afterwards": just before a rule runs, the settings its actions touch are read;
 * after it runs they are read again. When the time is up, each setting still at the value the rule
 * left it at goes back to how it was. A setting the person changed in the meantime is left alone.
 */
object Restore {
  /** Settings a rule can change and Autopilot can put back. */
  private val KINDS = setOf("ringer", "dnd", "mediaVolume", "ringVolume", "brightness", "flashlight", "autoRotate")

  fun kindsIn(actions: JSONArray): List<String> =
    (0 until actions.length()).mapNotNull { actions.optJSONObject(it)?.optString("type") }.filter { it in KINDS }.distinct()

  /** The current value of each kind (flashlight cannot be read on Android, so it is not captured). */
  fun read(context: Context, kinds: List<String>): JSONObject {
    val audio = context.getSystemService(AudioManager::class.java)
    val nm = context.getSystemService(NotificationManager::class.java)
    val out = JSONObject()
    for (kind in kinds) {
      runCatching {
        when (kind) {
          "ringer" -> out.put(kind, audio.ringerMode)
          "dnd" -> out.put(kind, nm.currentInterruptionFilter)
          "mediaVolume" -> out.put(kind, audio.getStreamVolume(AudioManager.STREAM_MUSIC))
          "ringVolume" -> out.put(kind, audio.getStreamVolume(AudioManager.STREAM_RING))
          "brightness" -> out.put(kind, JSONObject()
            .put("mode", Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, 0))
            .put("value", Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128)))
          "autoRotate" -> out.put(kind, Settings.System.getInt(context.contentResolver, Settings.System.ACCELEROMETER_ROTATION, 1))
          else -> Unit
        }
      }
    }
    return out
  }

  /**
   * Builds the pending restore for a rule run. If an earlier restore for the same rule is still
   * waiting, its "before" values win, so the phone goes back to how it was before the first run.
   */
  fun plan(previous: JSONObject?, before: JSONObject, after: JSONObject, flashlightSetTo: Boolean?, ruleName: String, at: Long): JSONObject {
    val items = JSONObject()
    val oldItems = previous?.optJSONObject("items")
    for (key in after.keys()) {
      val old = oldItems?.optJSONObject(key)
      val prev = old?.opt("prev") ?: before.opt(key) ?: continue
      items.put(key, JSONObject().put("prev", prev).put("set", after.opt(key)))
    }
    if (flashlightSetTo != null) {
      val old = oldItems?.optJSONObject("flashlight")
      items.put("flashlight", JSONObject().put("prev", old?.opt("prev") ?: !flashlightSetTo).put("set", flashlightSetTo))
    }
    return JSONObject().put("at", at).put("ruleName", ruleName).put("items", items)
  }

  /** The ringer mode and Do Not Disturb filter the actions set, as Android will report them. */
  fun expectedFromActions(actions: JSONArray): Map<String, Int> {
    val out = mutableMapOf<String, Int>()
    for (i in 0 until actions.length()) {
      val a = actions.optJSONObject(i) ?: continue
      when (a.optString("type")) {
        "ringer" -> when (a.optString("mode")) {
          "silent" -> out["ringer"] = AudioManager.RINGER_MODE_SILENT
          "vibrate" -> out["ringer"] = AudioManager.RINGER_MODE_VIBRATE
          "normal" -> out["ringer"] = AudioManager.RINGER_MODE_NORMAL
        }
        "dnd" -> out["dnd"] = if (a.optBoolean("on")) NotificationManager.INTERRUPTION_FILTER_PRIORITY else NotificationManager.INTERRUPTION_FILTER_ALL
      }
    }
    return out
  }

  /** Same value, comparing nested brightness objects by content. */
  private fun same(a: Any?, b: Any?): Boolean = when {
    a is JSONObject && b is JSONObject -> a.optInt("mode") == b.optInt("mode") && a.optInt("value") == b.optInt("value")
    else -> a?.toString() == b?.toString()
  }

  /**
   * Puts back each setting that is still where the rule left it. Returns (applied results, kinds the
   * person changed themselves and that were left alone).
   */
  fun apply(context: Context, pending: JSONObject): Pair<List<Pair<String, String?>>, List<String>> {
    val items = pending.optJSONObject("items") ?: return emptyList<Pair<String, String?>>() to emptyList()
    val kinds = items.keys().asSequence().toList()
    val now = read(context, kinds.filter { it != "flashlight" })
    val results = mutableListOf<Pair<String, String?>>()
    val kept = mutableListOf<String>()
    for (kind in kinds) {
      val item = items.optJSONObject(kind) ?: continue
      if (kind != "flashlight" && now.has(kind) && !same(now.opt(kind), item.opt("set"))) {
        kept.add(kind)
        continue
      }
      val error = try {
        put(context, kind, item.opt("prev"))
      } catch (e: SecurityException) {
        "Permission missing"
      } catch (e: Exception) {
        e.message ?: "Failed"
      }
      results.add(kind to error)
    }
    return results to kept
  }

  private fun policyAccess(context: Context) = context.getSystemService(NotificationManager::class.java).isNotificationPolicyAccessGranted

  private fun put(context: Context, kind: String, prev: Any?): String? {
    val audio = context.getSystemService(AudioManager::class.java)
    return when (kind) {
      "ringer" -> {
        val target = (prev as? Number)?.toInt() ?: return "Nothing to put back"
        if ((target == AudioManager.RINGER_MODE_SILENT || audio.ringerMode == AudioManager.RINGER_MODE_SILENT) && !policyAccess(context)) return "Needs Do Not Disturb access"
        audio.ringerMode = target
        null
      }
      "dnd" -> {
        val filter = (prev as? Number)?.toInt() ?: return "Nothing to put back"
        if (!policyAccess(context)) return "Needs Do Not Disturb access"
        context.getSystemService(NotificationManager::class.java).setInterruptionFilter(filter)
        null
      }
      "mediaVolume" -> {
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, (prev as? Number)?.toInt() ?: return "Nothing to put back", 0)
        null
      }
      "ringVolume" -> {
        val level = (prev as? Number)?.toInt() ?: return "Nothing to put back"
        if (!policyAccess(context) && (level == 0 || audio.ringerMode != AudioManager.RINGER_MODE_NORMAL)) return "Needs Do Not Disturb access"
        audio.setStreamVolume(AudioManager.STREAM_RING, level, 0)
        null
      }
      "brightness" -> {
        val b = prev as? JSONObject ?: return "Nothing to put back"
        if (!Settings.System.canWrite(context)) return "Needs Modify system settings access"
        Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, b.optInt("value", 128))
        Settings.System.putInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, b.optInt("mode", 0))
        null
      }
      "autoRotate" -> {
        if (!Settings.System.canWrite(context)) return "Needs Modify system settings access"
        Settings.System.putInt(context.contentResolver, Settings.System.ACCELEROMETER_ROTATION, (prev as? Number)?.toInt() ?: 1)
        null
      }
      "flashlight" -> {
        val camera = context.getSystemService(android.hardware.camera2.CameraManager::class.java)
        val id = camera.cameraIdList.firstOrNull {
          camera.getCameraCharacteristics(it).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        } ?: return "This phone has no flashlight"
        camera.setTorchMode(id, prev == true)
        null
      }
      else -> "Unknown setting"
    }
  }

  /** Human names for the activity log. */
  fun label(kind: String): String = when (kind) {
    "ringer" -> "ringer"
    "dnd" -> "Do Not Disturb"
    "mediaVolume" -> "media volume"
    "ringVolume" -> "ring volume"
    "brightness" -> "brightness"
    "autoRotate" -> "auto-rotate"
    "flashlight" -> "flashlight"
    else -> kind
  }
}

package expo.modules.autopilotengine

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.app.Activity
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AutopilotError(message: String) : CodedException("ERR_AUTOPILOT", message, null)

class AutopilotEngineModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var pendingPick: Promise? = null

  private fun pick(intent: Intent, promise: Promise) {
    val activity = appContext.currentActivity ?: return promise.reject(AutopilotError("Autopilot is not in the foreground."))
    pendingPick?.resolve(null)
    pendingPick = promise
    try {
      activity.startActivityForResult(intent, PICK_REQUEST)
    } catch (e: Exception) {
      pendingPick = null
      promise.reject(AutopilotError("No file app on this phone can open a backup."))
    }
  }

  private fun openSettings(intent: Intent): Boolean = try {
    context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (e: Exception) {
    context.startActivity(
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    )
    false
  }

  override fun definition() = ModuleDefinition {
    Name("AutopilotEngine")

    Events("onRun")

    OnCreate {
      Engine.listener = { body -> runCatching { sendEvent("onRun", body) } }
    }

    OnDestroy {
      Engine.listener = null
    }

    Function("setRules") { json: String -> Engine.setRules(context, json) }

    Function("setPaused") { paused: Boolean -> Engine.setPaused(context, paused) }

    Function("isPaused") { Engine.isPaused(context) }

    Function("pauseUntil") { until: Double -> Engine.pauseUntil(context, until.toLong()) }

    /** When a timed pause ends (epoch ms), or 0 when not paused for a while. */
    Function("pausedUntil") { Engine.pausedUntil(context).toDouble() }

    Function("getLog") { Engine.readLog(context) }

    Function("clearLog") { Engine.clearLog(context) }

    Function("runNow") { ruleJson: String ->
      Engine.runNow(context, ruleJson).map { (action, error) -> mapOf("action" to action, "error" to error) }
    }

    Function("nextAlarm") {
      val now = System.currentTimeMillis()
      if (Engine.isPaused(context)) null
      else Engine.rules(context).filter { it.enabled }.mapNotNull { it.nextFireAt(now) }.minOrNull()?.toDouble()
    }

    /** What the rules need from Android, so the app can show what is missing. */
    Function("getPermissions") {
      val nm = context.getSystemService(NotificationManager::class.java)
      val power = context.getSystemService(PowerManager::class.java)
      mapOf(
        "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
        "doNotDisturb" to nm.isNotificationPolicyAccessGranted,
        "writeSettings" to Settings.System.canWrite(context),
        "exactAlarms" to Engine.exactAlarmsAllowed(context),
        "batteryUnrestricted" to power.isIgnoringBatteryOptimizations(context.packageName),
        "locationServices" to (Build.VERSION.SDK_INT < 28 || context.getSystemService(android.location.LocationManager::class.java).isLocationEnabled)
      )
    }

    Function("openPermission") { which: String ->
      val pkg = Uri.parse("package:${context.packageName}")
      when (which) {
        "notifications" -> openSettings(
          if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        )
        "doNotDisturb" -> openSettings(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
        "writeSettings" -> openSettings(Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, pkg))
        "exactAlarms" -> openSettings(
          if (Build.VERSION.SDK_INT >= 31) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        )
        "batteryUnrestricted" -> openSettings(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
        "locationServices" -> openSettings(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
        else -> openSettings(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg))
      }
    }

    /** Re-arm alarms and the watcher, e.g. after the user grants a permission. */
    Function("refresh") { Engine.refresh(context) }

    OnActivityResult { _, payload ->
      if (payload.requestCode != PICK_REQUEST) return@OnActivityResult
      val promise = pendingPick ?: return@OnActivityResult
      pendingPick = null
      val uri = payload.data?.data
      promise.resolve(if (payload.resultCode == Activity.RESULT_OK && uri != null) uri.toString() else null)
    }

    /** Android's "Save to" screen (Downloads, Drive...). Resolves to a content URI, or null if cancelled. */
    AsyncFunction("pickBackupDestination") { name: String, promise: Promise ->
      pick(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), promise)
    }

    /** Android's file picker. Resolves to a content URI, or null if cancelled. */
    AsyncFunction("pickBackupFile") { promise: Promise ->
      pick(
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
          .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "application/octet-stream", "text/plain")),
        promise
      )
    }

    AsyncFunction("writeText") { uri: String, text: String ->
      val target = Uri.parse(uri)
      // Some providers (cloud drives) reject the truncate mode; a freshly created file is empty anyway.
      val out = runCatching { context.contentResolver.openOutputStream(target, "wt") }.getOrNull()
        ?: context.contentResolver.openOutputStream(target, "w")
        ?: throw AutopilotError("Could not write to that place.")
      out.use { it.write(text.toByteArray(Charsets.UTF_8)) }
    }

    /** Reads a small text file (a backup is a few kilobytes; anything over 5 MB is refused). */
    AsyncFunction("readText") { uri: String ->
      val input = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw AutopilotError("Could not open that file.")
      input.use { stream ->
        val bytes = stream.readNBytesCompat(5 * 1024 * 1024 + 1)
        if (bytes.size > 5 * 1024 * 1024) throw AutopilotError("That file is too large to be an Autopilot backup.")
        String(bytes, Charsets.UTF_8)
      }
    }

    /**
     * The phone's position for prayer times: the freshest last-known fix, or one new fix (up to
     * 20 seconds). Resolves to null when location is off or not allowed.
     */
    AsyncFunction("currentLocation") { promise: Promise ->
      val lm = context.getSystemService(android.location.LocationManager::class.java)
      val fine = context.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
      val coarse = context.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
      if (lm == null || (!fine && !coarse)) return@AsyncFunction promise.resolve(null)
      fun out(l: android.location.Location) = mapOf("lat" to l.latitude, "lng" to l.longitude)
      val providers = lm.getProviders(true)
      @Suppress("MissingPermission")
      val last = providers.mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }
      if (last != null && System.currentTimeMillis() - last.time < 6 * 60 * 60 * 1000L) return@AsyncFunction promise.resolve(out(last))
      val provider = listOf(android.location.LocationManager.NETWORK_PROVIDER, android.location.LocationManager.GPS_PROVIDER).firstOrNull { it in providers }
      if (provider == null) return@AsyncFunction promise.resolve(last?.let { out(it) })
      val done = java.util.concurrent.atomic.AtomicBoolean(false)
      val handler = android.os.Handler(android.os.Looper.getMainLooper())
      val timeout = Runnable { if (done.compareAndSet(false, true)) promise.resolve(last?.let { out(it) }) }
      handler.postDelayed(timeout, 20_000)
      val deliver: (android.location.Location?) -> Unit = { location ->
        if (done.compareAndSet(false, true)) {
          handler.removeCallbacks(timeout)
          promise.resolve((location ?: last)?.let { out(it) })
        }
      }
      try {
        if (Build.VERSION.SDK_INT >= 30) {
          @Suppress("MissingPermission")
          lm.getCurrentLocation(provider, null, context.mainExecutor) { deliver(it) }
        } else {
          @Suppress("MissingPermission", "DEPRECATION")
          lm.requestSingleUpdate(provider, { deliver(it) }, android.os.Looper.getMainLooper())
        }
      } catch (e: Exception) {
        deliver(null)
      }
    }

    /** Long-press shortcuts on the launcher icon: New rule and Recipes. */
    Function("installShortcuts") {
      if (Build.VERSION.SDK_INT < 25) return@Function false
      val manager = context.getSystemService(android.content.pm.ShortcutManager::class.java) ?: return@Function false
      fun shortcut(id: String, path: String, label: String, icon: Int) =
        android.content.pm.ShortcutInfo.Builder(context, id)
          .setShortLabel(label)
          .setIcon(android.graphics.drawable.Icon.createWithResource(context, icon))
          .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse("autopilot://$path")).setPackage(context.packageName))
          .build()
      runCatching {
        manager.dynamicShortcuts = listOf(
          shortcut("new-rule", "rule/new", "New rule", R.drawable.ic_autopilot_shortcut_new),
          shortcut("recipes", "recipes", "Recipes", R.drawable.ic_autopilot_shortcut_recipes),
        )
        true
      }.getOrDefault(false)
    }
  }

  companion object {
    private const val PICK_REQUEST = 0x4A11
  }
}

/** Reads up to [limit] bytes (InputStream.readNBytes needs API 33). */
private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
  val out = java.io.ByteArrayOutputStream()
  val buffer = ByteArray(16 * 1024)
  while (out.size() < limit) {
    val n = read(buffer, 0, minOf(buffer.size, limit - out.size()))
    if (n < 0) break
    out.write(buffer, 0, n)
  }
  return out.toByteArray()
}

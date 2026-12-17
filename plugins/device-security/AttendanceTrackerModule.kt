package com.mediatehealthcare.mrapp.security

import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** JS bridge for [AttendanceTrackerService] (the "On duty" ongoing notification). */
class AttendanceTrackerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "AttendanceTracker"

  /** Starts (or updates) the duty indicator. Idempotent: calling it again only refreshes the notification. */
  @ReactMethod
  fun start(punchInMs: Double, title: String?, subtitle: String?, promise: Promise) {
    try {
      val intent = Intent(reactContext, AttendanceTrackerService::class.java)
        .setAction(AttendanceTrackerService.ACTION_START)
        .putExtra(AttendanceTrackerService.EXTRA_PUNCH_IN_MS, punchInMs.toLong())
        .putExtra(AttendanceTrackerService.EXTRA_TITLE, title)
        .putExtra(AttendanceTrackerService.EXTRA_SUBTITLE, subtitle)
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_TRACKER_START", e.message, e)
    }
  }

  /** Stops the service and removes the notification. Safe to call when nothing is running. */
  @ReactMethod
  fun stop(promise: Promise) {
    try {
      AttendanceTrackerService.clearState(reactContext)
      NotificationManagerCompat.from(reactContext).cancel(AttendanceTrackerService.NOTIFICATION_ID)
      if (AttendanceTrackerService.running) {
        reactContext.startService(
          Intent(reactContext, AttendanceTrackerService::class.java)
            .setAction(AttendanceTrackerService.ACTION_STOP),
        )
      }
      reactContext.stopService(Intent(reactContext, AttendanceTrackerService::class.java))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("E_TRACKER_STOP", e.message, e)
    }
  }

  @ReactMethod
  fun getStatus(promise: Promise) {
    val map = Arguments.createMap()
    map.putBoolean("running", AttendanceTrackerService.running)
    map.putBoolean("active", AttendanceTrackerService.isActiveInPrefs(reactContext))
    map.putDouble("punchInMs", AttendanceTrackerService.storedPunchIn(reactContext).toDouble())
    map.putBoolean("notificationsEnabled", NotificationManagerCompat.from(reactContext).areNotificationsEnabled())
    map.putBoolean("channelEnabled", channelEnabled())
    promise.resolve(map)
  }

  /** Whether the user can see app notifications at all (app-level switch and, on 13+, the runtime permission). */
  @ReactMethod
  fun areNotificationsEnabled(promise: Promise) {
    promise.resolve(NotificationManagerCompat.from(reactContext).areNotificationsEnabled() && channelEnabled())
  }

  private fun channelEnabled(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    val nm = reactContext.getSystemService(android.app.NotificationManager::class.java)
    val ch = nm?.getNotificationChannel(AttendanceTrackerService.CHANNEL_ID) ?: return true
    return ch.importance != android.app.NotificationManager.IMPORTANCE_NONE
  }

  /** Opens this app's notification settings page. */
  @ReactMethod
  fun openNotificationSettings(promise: Promise) {
    try {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
          .setData(android.net.Uri.parse("package:${reactContext.packageName}"))
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }
}

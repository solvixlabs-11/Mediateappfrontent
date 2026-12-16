package com.mediatehealthcare.mrapp.security

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * "On duty" foreground service shown while the user's attendance is active (punched in, not punched out).
 *
 * It shows an ongoing notification with the punch-in time and a live elapsed-time chronometer that the
 * system renders itself, so the service does no periodic work, holds no wake lock and does NOT read the
 * location: it is a visible duty indicator, not a location tracker. It is started after a successful
 * punch-in and stopped after a successful punch-out (both decided by the server's response in JS).
 *
 * State is kept in SharedPreferences so the indicator survives process death and reboots
 * (see [TrackerBootReceiver]); the JS layer re-syncs it with the server on every app start.
 */
class AttendanceTrackerService : Service() {

  companion object {
    const val CHANNEL_ID = "attendance_tracker"
    const val NOTIFICATION_ID = 41_001
    const val ACTION_START = "com.mediatehealthcare.mrapp.tracker.START"
    const val ACTION_STOP = "com.mediatehealthcare.mrapp.tracker.STOP"
    const val ACTION_REPOST = "com.mediatehealthcare.mrapp.tracker.REPOST"
    const val EXTRA_PUNCH_IN_MS = "punchInMs"
    const val EXTRA_TITLE = "title"
    const val EXTRA_SUBTITLE = "subtitle"

    private const val PREFS = "attendance_tracker"
    private const val K_ACTIVE = "active"
    private const val K_PUNCH_IN = "punchInMs"
    private const val K_TITLE = "title"
    private const val K_SUBTITLE = "subtitle"

    @Volatile
    var running: Boolean = false
      private set

    fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun saveState(ctx: Context, punchInMs: Long, title: String?, subtitle: String?) {
      prefs(ctx).edit()
        .putBoolean(K_ACTIVE, true)
        .putLong(K_PUNCH_IN, punchInMs)
        .putString(K_TITLE, title)
        .putString(K_SUBTITLE, subtitle)
        .apply()
    }

    fun clearState(ctx: Context) {
      prefs(ctx).edit().clear().apply()
    }

    fun isActiveInPrefs(ctx: Context): Boolean = prefs(ctx).getBoolean(K_ACTIVE, false)

    fun storedPunchIn(ctx: Context): Long = prefs(ctx).getLong(K_PUNCH_IN, 0L)

    /** A duty session older than this is stale (the server is the source of truth; JS re-syncs on launch). */
    fun isFresh(punchInMs: Long): Boolean =
      punchInMs > 0 && System.currentTimeMillis() - punchInMs < 20L * 60 * 60 * 1000

    fun ensureChannel(ctx: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(CHANNEL_ID) != null) return
      val channel = NotificationChannel(CHANNEL_ID, "On-duty status", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shows that your attendance is active while you are punched in."
        setShowBadge(false)
        enableVibration(false)
        setSound(null, null)
        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(channel)
    }
  }

  private var punchInMs: Long = 0L
  private var title: String = "You're on duty"
  private var subtitle: String? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopTracker()
        return START_NOT_STICKY
      }
      ACTION_START -> {
        punchInMs = intent.getLongExtra(EXTRA_PUNCH_IN_MS, System.currentTimeMillis())
        intent.getStringExtra(EXTRA_TITLE)?.let { title = it }
        subtitle = intent.getStringExtra(EXTRA_SUBTITLE)
        saveState(this, punchInMs, title, subtitle)
      }
      else -> {
        // REPOST (user swiped the notification away on Android 14+) or a sticky restart with a null intent:
        // restore from the saved state, or stop if there is no active duty session any more.
        if (!restoreFromPrefs()) {
          // We may have been started with startForegroundService(): Android requires startForeground()
          // before stopping, otherwise it crashes the app. Go foreground briefly, then stop.
          punchInMs = System.currentTimeMillis()
          goForeground()
          stopTracker()
          return START_NOT_STICKY
        }
      }
    }
    goForeground()
    return START_STICKY
  }

  private fun restoreFromPrefs(): Boolean {
    val p = prefs(this)
    if (!p.getBoolean(K_ACTIVE, false)) return false
    punchInMs = p.getLong(K_PUNCH_IN, 0L)
    if (!isFresh(punchInMs)) return false
    title = p.getString(K_TITLE, null) ?: title
    subtitle = p.getString(K_SUBTITLE, null)
    return true
  }

  private fun goForeground() {
    ensureChannel(this)
    val notification = buildNotification()
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
    } else {
      0
    }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
      running = true
    } catch (e: Exception) {
      // Starting a foreground service can be refused (e.g. from the background on Android 12+).
      // Fall back to a plain ongoing notification so the user still sees the duty status.
      running = false
      try {
        NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, notification)
      } catch (_: SecurityException) {
        // POST_NOTIFICATIONS not granted: nothing can be shown.
      }
      stopSelf()
    }
  }

  private fun buildNotification(): android.app.Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val contentIntent = launch?.let { PendingIntent.getActivity(this, 0, it, piFlags) }
    // Android 14+ lets users swipe foreground-service notifications away; put it straight back (silently).
    val repost = PendingIntent.getService(
      this, 1, Intent(this, AttendanceTrackerService::class.java).setAction(ACTION_REPOST), piFlags,
    )

    val text = subtitle ?: "Punched in ${describePunchIn(punchInMs)} · Attendance active"

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(resources.getIdentifier("ic_stat_attendance", "drawable", packageName)
        .takeIf { it != 0 } ?: applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setSubText("On duty")
      .setWhen(punchInMs)
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setColor(Color.parseColor("#1B2470"))
      .setColorized(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(contentIntent)
      .setDeleteIntent(repost)
      .build()
  }

  private fun describePunchIn(ms: Long): String {
    val time = SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(ms))
    val then = Calendar.getInstance().apply { timeInMillis = ms }
    val now = Calendar.getInstance()
    val sameDay = then.get(Calendar.YEAR) == now.get(Calendar.YEAR) &&
      then.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)
    return if (sameDay) "at $time" else "on ${SimpleDateFormat("d MMM", Locale.getDefault()).format(Date(ms))} at $time"
  }

  private fun stopTracker() {
    clearState(this)
    running = false
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    NotificationManagerCompat.from(this).cancel(NOTIFICATION_ID)
    stopSelf()
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }
}

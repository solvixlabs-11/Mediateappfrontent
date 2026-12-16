package com.mediatehealthcare.mrapp.security

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

/**
 * Restores the "On duty" indicator after a reboot or an app update, but only when a duty session was
 * active and is recent. The JS layer re-checks with the server on the next app start and stops it if the
 * attendance has been closed in the meantime.
 */
class TrackerBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (!AttendanceTrackerService.isActiveInPrefs(context)) return
    if (!AttendanceTrackerService.isFresh(AttendanceTrackerService.storedPunchIn(context))) {
      AttendanceTrackerService.clearState(context)
      return
    }
    try {
      ContextCompat.startForegroundService(
        context,
        Intent(context, AttendanceTrackerService::class.java).setAction(AttendanceTrackerService.ACTION_REPOST),
      )
    } catch (_: Exception) {
      // Not allowed right now; the app restores it on next launch.
    }
  }
}

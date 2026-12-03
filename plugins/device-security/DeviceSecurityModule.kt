package com.mediatehealthcare.mrapp.security

import android.content.Intent
import android.os.Build
import android.os.Debug
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

/**
 * Reports the security posture of the Android device to JavaScript.
 *
 * These checks are SIGNALS, not proof: on a rooted or tampered device an attacker can hide them, which is
 * why the server also validates GPS plausibility and keeps its own evidence.
 */
class DeviceSecurityModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "DeviceSecurity"

  private fun globalInt(name: String): Int =
    try {
      Settings.Global.getInt(reactContext.contentResolver, name, 0)
    } catch (e: Exception) {
      0
    }

  /** "Developer options" master switch (Settings > System > Developer options). */
  private fun developerOptionsEnabled(): Boolean =
    globalInt(Settings.Global.DEVELOPMENT_SETTINGS_ENABLED) == 1

  private fun usbDebuggingEnabled(): Boolean = globalInt(Settings.Global.ADB_ENABLED) == 1

  private fun isRooted(): Boolean {
    if (Build.TAGS?.contains("test-keys") == true) return true
    val paths = arrayOf(
      "/system/app/Superuser.apk", "/sbin/su", "/system/bin/su", "/system/xbin/su",
      "/data/local/xbin/su", "/data/local/bin/su", "/system/sd/xbin/su",
      "/system/bin/failsafe/su", "/data/local/su", "/su/bin/su", "/system/xbin/daemonsu",
      "/sbin/magisk", "/data/adb/magisk"
    )
    return paths.any { File(it).exists() }
  }

  private fun isEmulator(): Boolean {
    val fp = Build.FINGERPRINT ?: ""
    val model = Build.MODEL ?: ""
    val product = Build.PRODUCT ?: ""
    val hardware = Build.HARDWARE ?: ""
    return fp.startsWith("generic") || fp.startsWith("unknown") ||
      model.contains("google_sdk") || model.contains("Emulator") ||
      model.contains("Android SDK built for") ||
      Build.MANUFACTURER == "Genymotion" ||
      (Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic")) ||
      product == "google_sdk" || product.contains("sdk_gphone") || product.contains("emulator") ||
      hardware.contains("goldfish") || hardware.contains("ranchu")
  }

  @ReactMethod
  fun getStatus(promise: Promise) {
    try {
      val map = Arguments.createMap()
      map.putBoolean("developerOptions", developerOptionsEnabled())
      map.putBoolean("usbDebugging", usbDebuggingEnabled())
      map.putBoolean("isRooted", isRooted())
      map.putBoolean("isEmulator", isEmulator())
      map.putBoolean("debuggerAttached", Debug.isDebuggerConnected() || Debug.waitingForDebugger())
      map.putString("osVersion", Build.VERSION.RELEASE)
      map.putString("model", "${Build.MANUFACTURER} ${Build.MODEL}")
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("E_DEVICE_SECURITY", e.message, e)
    }
  }

  /** Opens Settings > Developer options so the user can switch it off. */
  @ReactMethod
  fun openDeveloperSettings(promise: Promise) {
    try {
      val intent = Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      try {
        val fallback = Intent(Settings.ACTION_SETTINGS)
        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        reactContext.startActivity(fallback)
        promise.resolve(true)
      } catch (e2: Exception) {
        promise.resolve(false)
      }
    }
  }
}

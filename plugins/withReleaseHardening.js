/**
 * Expo config plugin: Android release hardening (applied on every prebuild / EAS build).
 *
 *   1. R8 code/resource shrinking: switched OFF for now. A minified release build crashed at launch on a real
 *      device (2026-12-16, Vivo I2403 / Android 16): R8 broke WorkManager's Room database lookup
 *      ("Failed to create an instance of class androidx.work.impl.WorkDatabase..."). Re-enable only together
 *      with keep rules that are proven on a device: set ENABLE_R8 below to true and test a release build.
 *   2. A keep rule for the hand-written native modules in `<package>.security` (DeviceSecurity,
 *      AttendanceTracker): JS reaches them by name, so R8 must not rename or strip them.
 *   3. android:allowBackup="false": tokens, the device binding, the local database and the on-duty tracker
 *      state must not travel to another phone through a cloud/adb backup (one-device login).
 *
 * Debug builds are unaffected (minify only applies to the release build type).
 */
const fs = require("fs");
const path = require("path");
const { withGradleProperties, withDangerousMod, withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

const ENABLE_R8 = false;
const GRADLE_SWITCHES = {
  "android.enableMinifyInReleaseBuilds": String(ENABLE_R8),
  "android.enableShrinkResourcesInReleaseBuilds": String(ENABLE_R8),
};

const MARKER = "# --- Mediate release hardening (plugins/withReleaseHardening.js) ---";
const keepRules = (pkg) => `
${MARKER}
# Hand-written native modules: JS calls them by name, the manifest names the service and receiver.
-keep class ${pkg}.security.** { *; }
`;

const withMinify = (config) =>
  withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(GRADLE_SWITCHES)) {
      const existing = cfg.modResults.find((item) => item.type === "property" && item.key === key);
      if (existing) existing.value = value;
      else cfg.modResults.push({ type: "property", key, value });
    }
    return cfg;
  });

const withKeepRules = (config) =>
  withDangerousMod(config, [
    "android",
    async (cfg) => {
      const pkg = cfg.android?.package;
      if (!pkg) throw new Error("[withReleaseHardening] android.package is not set in app.json");
      const file = path.join(cfg.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      if (!current.includes(MARKER)) fs.writeFileSync(file, current.trimEnd() + "\n" + keepRules(pkg));
      return cfg;
    },
  ]);

const withNoBackup = (config) =>
  withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$["android:allowBackup"] = "false";
    // Libraries may declare allowBackup too; ours must win the manifest merge.
    const replace = new Set((app.$["tools:replace"] || "").split(",").map((s) => s.trim()).filter(Boolean));
    replace.add("android:allowBackup");
    app.$["tools:replace"] = [...replace].join(",");
    cfg.modResults.manifest.$["xmlns:tools"] = cfg.modResults.manifest.$["xmlns:tools"] || "http://schemas.android.com/tools";
    return cfg;
  });

module.exports = (config) => withNoBackup(withKeepRules(withMinify(config)));

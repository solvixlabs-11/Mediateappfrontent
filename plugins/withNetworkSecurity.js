/**
 * Expo config plugin: ties plain-HTTP (cleartext) permission to the API address the build is made for.
 *
 * Why: the app used to allow cleartext HTTP to any host on every build (Android `usesCleartextTraffic=true`,
 * iOS `NSAllowsArbitraryLoads=true`), so a store build could send login tokens and field data unencrypted.
 *
 * Rules (evaluated at prebuild time, i.e. on every EAS build):
 *   - EXPO_PUBLIC_API_URL is https://  -> cleartext OFF on Android, arbitrary loads OFF on iOS.
 *   - EXPO_PUBLIC_API_URL is http://   -> cleartext allowed (LAN / development backends).
 *   - EAS "development" profile         -> always allowed (the dev client talks to Metro over plain HTTP).
 *   - EAS "production" profile without an https:// API URL -> the build FAILS, so an HTTP build cannot ship.
 * The Android debug variant keeps cleartext via its own debug manifest regardless (Metro needs it).
 */
const { withAndroidManifest, withInfoPlist, AndroidConfig } = require("expo/config-plugins");

function apiUrl() {
  return (process.env.EXPO_PUBLIC_API_URL || "").trim();
}

function isHttps(url) {
  return /^https:\/\//i.test(url);
}

function allowCleartext() {
  const url = apiUrl();
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile === "production" && !isHttps(url)) {
    throw new Error(
      `[withNetworkSecurity] The production build needs an https:// EXPO_PUBLIC_API_URL (got "${url || "unset"}"). ` +
        'Set it in the EAS "production" environment (expo.dev > Project > Environment variables).'
    );
  }
  if (profile === "development") return true;
  return !isHttps(url);
}

const withNetworkSecurity = (config) => {
  const cleartext = allowCleartext();

  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$["android:usesCleartextTraffic"] = cleartext ? "true" : "false";
    return cfg;
  });

  config = withInfoPlist(config, (cfg) => {
    const ats = { ...(cfg.modResults.NSAppTransportSecurity || {}) };
    ats.NSAllowsArbitraryLoads = cleartext;
    if (!cleartext) delete ats.NSExceptionDomains; // no plain-HTTP exceptions in an HTTPS build
    cfg.modResults.NSAppTransportSecurity = ats;
    return cfg;
  });

  return config;
};

module.exports = withNetworkSecurity;
module.exports.allowCleartext = allowCleartext;

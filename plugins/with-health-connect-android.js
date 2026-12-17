const { withAndroidManifest } = require("@expo/config-plugins");

const PRIVACY_URL = "https://danatstores-wq.github.io/fitness-pro-mobile/privacy-policy.html";

module.exports = function withHealthConnectAndroid(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const permission = "android.permission.health.READ_STEPS";
    if (!manifest["uses-permission"].some((item) => item.$?.["android:name"] === permission)) {
      manifest["uses-permission"].push({ $: { "android:name": permission } });
    }
    const application = manifest.application?.[0];
    if (!application) throw new Error("Android application element is missing.");
    application["meta-data"] = application["meta-data"] || [];
    const name = "expo.modules.healthkit.HEALTH_CONNECT_PRIVACY_POLICY_URL";
    const existing = application["meta-data"].find((item) => item.$?.["android:name"] === name);
    if (existing) existing.$["android:value"] = PRIVACY_URL;
    else application["meta-data"].push({ $: { "android:name": name, "android:value": PRIVACY_URL } });
    return mod;
  });
};

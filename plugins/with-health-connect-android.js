const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withHealthConnectAndroid(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const permission = "android.permission.health.READ_STEPS";
    if (!manifest["uses-permission"].some((item) => item.$?.["android:name"] === permission)) {
      manifest["uses-permission"].push({ $: { "android:name": permission } });
    }
    return mod;
  });
};

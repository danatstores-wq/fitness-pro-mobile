const { withAndroidManifest, withAppBuildGradle } = require("@expo/config-plugins");

module.exports = function withHealthConnectAndroid(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const permission = "android.permission.health.READ_STEPS";
    if (!manifest["uses-permission"].some((item) => item.$?.["android:name"] === permission)) {
      manifest["uses-permission"].push({ $: { "android:name": permission } });
    }
    return mod;
  });

  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    // Health Connect client 1.1.0 requires Android API 26 or newer.
    if (!/^\s*minSdkVersion\s+26\s*$/m.test(contents)) {
      const minSdkLine = /^([ \t]*)minSdkVersion[ \t]+[^\r\n]+/m;
      if (minSdkLine.test(contents)) {
        contents = contents.replace(minSdkLine, "$1minSdkVersion 26");
      } else {
        const defaultConfig = /^([ \t]*)defaultConfig[ \t]*\{/m;
        const match = contents.match(defaultConfig);
        if (!match) {
          throw new Error("Could not find defaultConfig in android/app/build.gradle");
        }
        const indent = match[1] + "    ";
        contents = contents.replace(defaultConfig, (line) => line + "\n" + indent + "minSdkVersion 26");
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
};

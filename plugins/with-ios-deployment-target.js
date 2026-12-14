const { createRunOncePlugin, withXcodeProject } = require("@expo/config-plugins");

const MIN_IOS_VERSION = "16.4";

function withIosDeploymentTarget(config) {
  return withXcodeProject(config, (config) => {
    const buildConfigurations = config.modResults.pbxXCBuildConfigurationSection();

    for (const [key, value] of Object.entries(buildConfigurations)) {
      if (key.endsWith("_comment") || !value || typeof value !== "object") continue;
      if (!value.buildSettings) continue;
      value.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = MIN_IOS_VERSION;
    }

    return config;
  });
}

module.exports = createRunOncePlugin(
  withIosDeploymentTarget,
  "with-ios-deployment-target",
  "1.0.0"
);

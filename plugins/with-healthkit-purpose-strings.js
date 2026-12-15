const { withInfoPlist } = require("@expo/config-plugins");

const HEALTHKIT_UPDATE_DESCRIPTION =
  "Fitness Pro does not write or modify Apple Health data. It only reads your daily step count to display your activity progress.";

module.exports = function withHealthKitPurposeStrings(config) {
  return withInfoPlist(config, (config) => {
    config.modResults.NSHealthUpdateUsageDescription =
      HEALTHKIT_UPDATE_DESCRIPTION;
    return config;
  });
};

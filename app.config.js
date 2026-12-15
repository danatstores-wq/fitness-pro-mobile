const appJson = require("./app.json");

module.exports = ({ config }) => {
  const expoConfig = config ?? appJson.expo;
  const useTestAds = process.env.EXPO_PUBLIC_ADMOB_USE_TEST_ADS === "true";
  const testIosAppId = "ca-app-pub-3940256099942544~1458002511";

  return {
    ...expoConfig,
    plugins: (expoConfig.plugins ?? []).map((plugin) => {
      if (Array.isArray(plugin) && plugin[0] === "react-native-google-mobile-ads") {
        return [
          plugin[0],
          {
            ...plugin[1],
            iosAppId: useTestAds ? testIosAppId : plugin[1]?.iosAppId,
          },
        ];
      }
      return plugin;
    }),
  };
};

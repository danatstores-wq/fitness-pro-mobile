# Fitness Pro by Danat — iOS App Store release preparation

## Repository configuration already present

- iOS bundle identifier: `com.danat.fitnesspro`
- Expo app version: `1.0.0`
- iOS AdMob app ID and iOS banner/interstitial unit IDs are configured.
- Firebase Email/Password Authentication is configured through the Actions secret `EXPO_PUBLIC_FIREBASE_API_KEY`.
- HealthKit requests read access to daily step count only. The app does not request HealthKit write access.
- The app has a privacy policy and a public account-deletion request page.
- The app's in-app account deletion flow records a request, clears local fitness data where possible and signs the user out. DANAT must still process the Firebase account and server-side records using the documented deletion procedure.
- The repository validation workflow generates the iOS native project and checks the generated Info.plist, HealthKit entitlement and deployment target.
- `.github/workflows/build-ios-simulator.yml` compiles the native iOS app on a GitHub-hosted macOS runner without requiring a personal Mac.

## Apple Developer account actions

Complete these items in the Apple Developer and App Store Connect websites using the same team:

1. Confirm the Apple Developer Program membership is active.
2. Register an App ID with the exact bundle identifier `com.danat.fitnesspro`. Enable the HealthKit capability for this identifier.
3. In App Store Connect, create the app record using the same bundle identifier, the name **Fitness Pro by Danat**, and the intended primary language.
4. Complete the app privacy questionnaire accurately. Disclose Firebase Authentication account data, advertising/consent data, barcode lookup data and HealthKit step-count access as described in the published privacy policy. Do not declare locally stored fitness records as collected by DANAT unless the implementation changes.
5. Add the privacy policy URL: https://danatstores-wq.github.io/fitness-pro-mobile/privacy-policy.html
6. Add the account deletion URL: https://danatstores-wq.github.io/fitness-pro-mobile/account-deletion.html
7. Configure App Store screenshots, description, keywords, support URL and age rating.
8. In AdMob, confirm that the iOS app is registered and that the configured iOS ad unit IDs belong to that app. Confirm the app-ads.txt setup for the publisher account if required by AdMob.
9. Review the Apple HealthKit and advertising consent flows on a real iPhone before submission.

## GitHub validation and build

- The validation workflow checks TypeScript, dependency compatibility, generated Android/iOS native configuration and JS bundling.
- The iOS Simulator workflow runs on macOS hosted by GitHub. It creates the iOS project, installs CocoaPods and compiles the app for the iOS Simulator without signing. It is a native compile check, not an App Store IPA.
- An App Store distribution build additionally requires Apple signing credentials and a provisioning profile or App Store Connect API-based automatic signing. Never commit certificates, private keys, provisioning profiles or API private keys to the repository.

## Remaining release gates

- Dependency security advisories were repaired with compatible lockfile updates on 14 December 2026; `npm audit --audit-level=low` reports zero vulnerabilities.
- Expo SDK package versions were aligned using `npx expo install --fix`; TypeScript, `npx expo install --check` and the dependency audit all passed after the alignment.
- Obtain a successful iOS Simulator build.
- Confirm the registered App ID, HealthKit capability and App Store Connect app record.
- Complete a signed distribution archive and upload it to App Store Connect.
- Test installation, sign-in/registration, policy acceptance, account deletion, UMP consent, banner/interstitial behavior, barcode scanning, reminders and HealthKit step reading on a physical iPhone.
- Complete App Store Connect privacy, metadata and review-information forms.

A GitHub-hosted macOS runner can compile and archive the project; a local Mac is not required for those CI tasks. Real-device testing and final App Store review checks remain necessary.

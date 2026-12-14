# Fitness Pro by Danat — iOS App Store release preparation

## Repository configuration already present

- iOS bundle identifier: `com.danat.fitnesspro`
- Expo app version: `1.0.0`
- iOS AdMob app ID and iOS banner/interstitial unit IDs are configured.
- Firebase Email/Password Authentication is configured through the Actions secret `EXPO_PUBLIC_FIREBASE_API_KEY`.
- HealthKit requests read access to daily step count only. The app does not request HealthKit write access.
- Profile-photo selection uses the iOS system Photos picker. It does not request broad photo-library authorization; Apple documents that apps using the system picker do not need photo-library permission.
- The camera is used for barcode scanning only. Microphone access is disabled, and the native configuration checks enforce that no microphone permission is requested.
- The app has a privacy policy and a public account-deletion request page.
- `app.json` now generates an app-level `PrivacyInfo.xcprivacy` declaration for Firebase account email/user ID and the required-reason API categories used by the native dependencies (UserDefaults and file timestamps). The main-branch validation workflow checks that this manifest is generated and contains the expected declarations. The final iOS archive still needs an Xcode privacy report review to confirm every embedded SDK manifest/signature and its data collection inventory.
- The native ad hook refreshes UMP consent, checks `canRequestAds`, and exposes the required privacy-options entry point. On iOS, it also requests App Tracking Transparency authorization when the status is still undetermined, after UMP consent and before initializing Google Mobile Ads. UMP consent and ATT authorization are separate. Before release, configure and verify the corresponding IDFA message in AdMob Privacy & messaging if used, confirm the ATT purpose string matches the actual ad configuration, and test both Allow and Ask App Not to Track outcomes on a physical iPhone. Google Mobile Ads can continue serving ads when ATT is denied; the SDK does not send IDFA in that case. The App Store privacy answers must reflect the SDK's actual data collection and any tracking that occurs.

- **AdMob privacy-label inventory:** Google's iOS disclosure for the Google Mobile Ads SDK lists crash logs, performance data, device ID, advertising data, coarse location (including IP-derived location), and product interactions. These partner-collected data types must be considered in App Store Connect even though the app-level `PrivacyInfo.xcprivacy` manifest only declares data collected by the app itself; the embedded Google SDK supplies its own privacy manifest. Google says diagnostics and performance information may also support advertising/analytics, device ID may support third-party advertising and analytics, and ad/product-interaction data may support advertising and analytics. Verify each category and purpose against the exact SDK version, the final Xcode privacy report, and the configured AdMob features. ATT permission is not itself the definition of tracking: tracking depends on whether app/device data is linked with third-party data for targeted advertising or advertising measurement, or shared with a data broker. If ATT is denied, Google says it does not send IDFA in the ad request. Do not mark every data category as tracking solely because the app displays the ATT prompt.
- Android and iOS share the same React Native application screens and local data layer. The feature set includes the dashboard, profile and body metrics, calorie/macronutrient estimates, food diary and food catalogue, custom meals, meal planning, barcode product lookup, weight history/progress, activity tracking, goals, challenges, and meal/water reminders in English, Arabic and French.
- Platform-specific integrations preserve the same user-facing functionality: iOS uses Apple HealthKit for read-only step counts; Android uses Health Connect for read-only step counts. Both use the same JavaScript health API and request only step-count read access.
- Both platforms use the same banner/interstitial ad placements and consent logic, with separate platform-specific AdMob app and ad-unit IDs.
- Fitness features are available without creating an account. Firebase registration/sign-in is optional and is used for account management and account-deletion requests, not to unlock the local fitness features.
- The app's in-app account deletion flow records a request, clears local fitness data where possible and signs the user out. DANAT must still process the Firebase account and server-side records using the documented deletion procedure.
- The repository validation workflow generates the iOS native project and checks the generated Info.plist, HealthKit entitlement and deployment target.
- Export-compliance review of the current source and dependency inventory found no app-implemented or bundled non-exempt cryptography; network security uses the platform's HTTPS/TLS stack for Firebase and product lookups. `app.json` therefore sets `ITSAppUsesNonExemptEncryption` to `false`, and CI verifies that the generated iOS Info.plist preserves this Boolean. Reassess this declaration if a future dependency or feature adds its own encryption implementation or uses non-exempt cryptography. Apple's guidance allows `NO` when the app uses no encryption or only exempt forms such as system-provided HTTPS/TLS.
- `.github/workflows/build-ios-simulator.yml` compiles the native iOS app on a GitHub-hosted macOS runner without requiring a personal Mac.

## Apple Developer account actions

Complete these items in the Apple Developer and App Store Connect websites using the same team:

1. Confirm the Apple Developer Program membership is active.
2. Register an App ID with the exact bundle identifier `com.danat.fitnesspro`. Enable the HealthKit capability for this identifier.
3. In App Store Connect, create the app record using the same bundle identifier, the name **Fitness Pro by Danat**, and the intended primary language.
4. Complete the App Privacy questionnaire from the final SDK inventory and actual data flows. Disclose account data and any advertising/consent data that the app or its partners collect and retain. Check the barcode provider's retention practices before deciding whether barcode lookup data is reportable. HealthKit/Health Connect step counts and the local fitness database stay on-device in the current implementation; Apple defines on-device-only processing as not collected for the privacy label, unless any derived data is sent off-device. Continue to explain the step-count permission and its use in the privacy policy, and never use health data for advertising.
5. Add the privacy policy URL: https://danatstores-wq.github.io/fitness-pro-mobile/privacy-policy.html
6. Add the account deletion URL: https://danatstores-wq.github.io/fitness-pro-mobile/account-deletion.html
7. Configure App Store screenshots, description, keywords and age rating. After the GitHub Pages deployment succeeds, use this support page as the Support URL: https://danatstores-wq.github.io/fitness-pro-mobile/support.html.
8. In AdMob, confirm that the iOS app is registered and that the configured iOS ad unit IDs belong to that app. Set the maximum ad content rating to match the App Store age rating, verify AdChoices/report-ad controls, and confirm the app-ads.txt setup for the publisher account if required by AdMob.
9. Review the Apple HealthKit and advertising consent flows on a real iPhone before submission.

## GitHub validation and build

- The validation workflow checks TypeScript, dependency compatibility, generated Android/iOS native configuration and JS bundling.
- The iOS Simulator workflow runs on a GitHub-hosted macOS 26 / Xcode 26 runner. This is required by the current Expo native dependency that uses Swift tools 6.2. It creates the iOS project, installs CocoaPods and compiles the app for the iOS Simulator without signing. It is a native compile check, not an App Store IPA.
- An App Store distribution build additionally requires Apple signing credentials and a provisioning profile or App Store Connect API-based automatic signing. Never commit certificates, private keys, provisioning profiles or API private keys to the repository.

## Remaining release gates

- Dependency security advisories were repaired with compatible lockfile updates on 14 December 2026; `npm audit --audit-level=low` reports zero vulnerabilities.
- Expo SDK package versions were aligned using `npx expo install --fix`; TypeScript, `npx expo install --check` and the dependency audit all passed after the alignment.
- Obtain a successful iOS Simulator build.
- Confirm the registered App ID, HealthKit capability and App Store Connect app record.
- Complete a signed distribution archive and upload it to App Store Connect.
- Test installation, sign-in/registration, policy acceptance, account deletion, UMP consent, banner/interstitial behavior, barcode scanning, reminders and HealthKit step reading on a physical iPhone.
- Complete App Store Connect privacy, metadata and review-information forms.
- Set and publish a deletion-completion timeframe that DANAT can reliably meet. The in-app confirmation and account-deletion page must tell users how long manual processing takes, and the operator must send confirmation when deletion is complete.
- Prepare a verified App Review account for optional account-management features, or provide clear review notes explaining that the complete fitness feature set is available without login. Do not make reviewers depend on an unverified email flow.

A GitHub-hosted macOS runner can compile and archive the project; a local Mac is not required for those CI tasks. Real-device testing and final App Store review checks remain necessary.

## Signed App Store build from GitHub

A manual workflow is now available at **Actions → Build Fitness Pro App Store IPA → Run workflow**. It uses GitHub-hosted macOS, automatic Apple signing and the App Store Connect API. It produces a signed IPA artifact. The manual workflow has an optional `upload_to_app_store` input; leave it false to keep the IPA as an artifact, or set it true to upload the IPA to App Store Connect for TestFlight processing. Uploading does not submit the app for App Review.

Before running it, add these repository Actions secrets under Settings → Secrets and variables → Actions:

- `APPLE_TEAM_ID`: the 10-character Team ID shown in Apple Developer → Membership details.
- `APP_STORE_CONNECT_API_KEY_ID`: the Key ID of an App Store Connect API key.
- `APP_STORE_CONNECT_API_ISSUER_ID`: the Issuer ID shown on the App Store Connect API keys page.
- `APP_STORE_CONNECT_API_PRIVATE_KEY`: the complete contents of the downloaded `.p8` private-key file. Keep it in GitHub Secrets; never commit it or paste it into chat.
- `EXPO_PUBLIC_FIREBASE_API_KEY`: already used by the repository's validation and Android workflows.

Create the App Store Connect API key from App Store Connect → Users and Access → Integrations → App Store Connect API. Use an access role that can manage app signing and provisioning (Admin is the least ambiguous choice for the automatic-signing workflow). Download the `.p8` file once and store its contents as the secret above.

The App ID must be registered for `com.danat.fitnesspro` under the same Apple Developer team, with HealthKit enabled. Create the matching App Store Connect app record before the first upload. Once the secrets and identifier are ready, run the workflow and download the IPA artifact from its successful run.

The app currently schedules local reminders only; remote push notifications are disabled. An APNs push key is therefore not required for the current feature set. If remote push notifications are added later, APNs configuration will be a separate task.

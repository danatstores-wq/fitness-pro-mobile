# Fitness Pro account deletion using Cloudflare Workers

## Architecture and cost

The in-app deletion endpoint runs on Cloudflare Workers Free. It does not use Firebase Cloud Functions and does not require upgrading Firebase to Blaze. Cloudflare currently includes 100,000 Worker requests per day on its Free plan, subject to platform limits.

The Worker verifies the Firebase ID token, checks that the signed-in user has a pending deletion request, deletes the user's accepted-policy record, deletes the Firebase Authentication account through Google's Identity Toolkit API, and finally removes the request record. A dedicated Google service-account key is stored only as a Cloudflare Worker secret. It is never included in the mobile app, source control, or GitHub Actions.

## One-time Google service-account setup (no Firebase Blaze upgrade)

1. Open Google Cloud Console for project `fitness-pro-by-danat`.
2. Ensure the Identity Toolkit API is enabled.
3. Create a dedicated service account named `fitness-pro-account-deletion`.
4. Grant the service account a project-level custom IAM role with only these three permissions:
   - `firebaseauth.users.delete` — delete the Firebase Authentication account.
   - `datastore.entities.get` — verify the signed-in user's pending deletion request.
   - `datastore.entities.delete` — delete the user's policy-acceptance and request documents.

   Avoid granting Project Owner, Editor, Firebase Admin, or other broad roles. The Worker does not need permission to read other users' records or modify app data.
5. Create a JSON key for this service account and download it securely. Add its complete contents to Cloudflare as the Worker secret `GOOGLE_SERVICE_ACCOUNT_JSON`. Never commit it to GitHub, put it in app configuration, or send it in chat. Restrict access to the Cloudflare account and rotate the key immediately if it is exposed.

These IAM roles provide the permissions used by the APIs; they do not require Cloud Functions, a Firebase Blaze upgrade, or a Cloudflare paid plan. Do not enable billing or upgrade the Firebase plan for this setup. Google Cloud IAM role details: https://cloud.google.com/iam/docs/roles-permissions/firebaseauth and https://cloud.google.com/iam/docs/roles-permissions/firestore.

## Cloudflare Worker deployment

1. Add GitHub Actions secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit permission) and `CLOUDFLARE_ACCOUNT_ID`.
2. Deploy `cloudflare/account-deletion-worker/src/index.js` using `cloudflare/account-deletion-worker/wrangler.toml` and the manual GitHub Actions workflow **Deploy Fitness Pro account-deletion Worker**.
3. The deployment workflow copies the existing `EXPO_PUBLIC_FIREBASE_API_KEY` GitHub secret into the Worker as `FIREBASE_API_KEY` automatically.
4. Set the Cloudflare Worker secret `GOOGLE_SERVICE_ACCOUNT_JSON` to the complete JSON key downloaded above. This is the only Firebase administrator credential and must stay in Cloudflare's encrypted Worker secrets.
5. Keep `APP_ORIGIN` set to `https://danatstores-wq.github.io`. Native iOS/Android requests do not send a browser Origin header; the endpoint still requires a valid Firebase bearer token and a matching pending request.
6. Copy the deployed Worker URL and add it to GitHub Actions secrets as `EXPO_PUBLIC_ACCOUNT_DELETION_WORKER_URL`. Both the GitHub Pages web build and App Store IPA workflow read this secret at build time.

## What is deleted

- Firebase Authentication account.
- Firestore policy acceptance at `policyAcceptances/{uid}/versions/1.0`.
- Firestore request record at `accountDeletionRequests/{uid}`.

The app clears its local profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins, profile photo, user-entered foods and scanned-food cache, and cancels scheduled local reminders. The bundled food catalogue and translations remain so the app can still open as a guest.

The current app does not upload the profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins or profile photo to this Firebase project. If future app versions add cloud collections or Firebase Storage uploads containing user data, extend the Worker to delete those records before release.

## Requests outside the app

The public deletion page accepts email requests at IT@danat-gulf.com. Those requests still require DANAT support to verify account ownership and process the Firebase account and records. Do not ask for or accept account passwords.

## Required release tests

Before submitting an App Store build:
- Create a disposable test account and accept policy version 1.0.
- Submit an in-app deletion request.
- Confirm the Worker returns success.
- Confirm the Firebase Authentication user no longer exists.
- Confirm both Firestore documents are gone.
- Confirm the app clears local data and signs out.
- Test an expired/invalid token and confirm the account is not falsely reported as deleted.

Do not release the app until the Worker is deployed and these tests pass.

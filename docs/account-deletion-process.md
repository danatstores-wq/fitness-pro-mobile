# Fitness Pro account deletion (Firebase Spark plan)

Fitness Pro currently uses Firebase Authentication and Firestore on the free Spark plan. Firebase Cloud Functions are not used because deploying them requires upgrading the project to Blaze billing. No billing upgrade is authorized.

## Current in-app request process

1. The signed-in user creates `accountDeletionRequests/{uid}` for their own UID.
2. The app clears locally stored personal fitness data and signs the user out.
3. The request remains in Firestore for an authorized operator to process.
4. Within 30 days, an authorized operator must verify the request, delete the Firebase Authentication user, and delete `policyAcceptances/{uid}` including its `versions` subcollection.
5. The operator then deletes `accountDeletionRequests/{uid}` and sends confirmation to the account email address.

The app checks this request record at sign-in and blocks access while the request is pending.

## What is stored in Firebase

The current cloud account data consists of the Firebase Authentication account, the terms-acceptance record under `policyAcceptances/{uid}/versions/1.0`, and the deletion request. Profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins and profile photo are stored locally and are not uploaded to this Firebase project.

If future versions add cloud-stored personal data, update this process before release.

## Requests outside the app

The public deletion page accepts email requests at IT@danat-gulf.com. Verify account ownership before deleting the Authentication user and associated server-side records. Do not ask for or accept account passwords.

## Local device data

The app attempts to erase local profile and fitness data, user-entered foods and scanned-food cache, and scheduled reminders when an in-app request is submitted. The bundled food catalogue and translations remain so the app can open as a guest. If local erasure fails, ask the user to clear app storage or uninstall the app.

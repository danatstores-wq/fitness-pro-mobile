# Fitness Pro account deletion

## Automatic in-app deletion

The signed-in app creates `accountDeletionRequests/{uid}` using the authenticated user's own UID. Firestore rules permit the user to create only their own request. The trusted Cloud Function `processAccountDeletion` runs when that request is created and:

1. Validates that the request UID matches the document path and that its status is `pending`.
2. Recursively deletes the user's terms-acceptance record at `policyAcceptances/{uid}`, including its version subcollection.
3. Deletes the Firebase Authentication user. A retry treats an already-deleted Auth user as success.
4. Deletes `accountDeletionRequests/{uid}`, which also clears the pending-deletion sign-in block.

The function uses Firebase Admin privileges; the mobile app never receives administrator credentials. It is safe to retry after partial completion.

## Deployment requirements

- Firebase project: `fitness-pro-by-danat`.
- Cloud Functions deployment requires the project to use the **Blaze (pay-as-you-go)** billing plan. Enabling Blaze can incur charges; review Firebase pricing and budget alerts before upgrading.
- Configure a Google service-account JSON key as the GitHub Actions secret `FIREBASE_SERVICE_ACCOUNT_FITNESS_PRO_BY_DANAT`. The service account must have permission to deploy Cloud Functions and access the project's resources.
- In GitHub Actions, run the manual workflow **Deploy Fitness Pro Firebase Functions** only after billing and the secret are configured.
- After deployment, verify that `processAccountDeletion` is active in Firebase Console → Functions and review its logs.

Do not deploy from a developer's personal Firebase login or put service-account credentials in the app.

## What data is in Firebase

The current app stores the Firebase Authentication account, the terms-acceptance record under `policyAcceptances/{uid}/versions/1.0`, and the deletion-request record. The fitness profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins and profile photo are stored locally and are not uploaded to this Firebase project.

If new cloud collections or Storage uploads are added later, update the deletion function to remove those user-owned records before release.

## Requests made outside the app

The public account-deletion webpage currently accepts requests by email. Those requests still require an authorized operator to verify account ownership and create the same pending request document in Firebase, or to delete the account through an approved backend process. The automatic trigger handles requests created in Firestore; it does not read the support mailbox.

## Local device data

When an in-app deletion request is submitted, the app attempts to erase the local profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins, meal-plan import markers, profile photo, user-entered foods and scanned-food cache, and cancel scheduled mobile reminders. The bundled food catalogue and translations remain so the app can open as a guest. If local erasure fails, the user must clear the app's storage or uninstall the app. These local records are not uploaded to this Firebase project.

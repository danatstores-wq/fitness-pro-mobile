# Fitness Pro account deletion

## In-app deletion

Fitness Pro deletes accounts directly through the Firebase client SDK. It does not use Firebase Cloud Functions, a Cloudflare Worker, a Google service account, a custom Google Cloud IAM role, or a paid Firebase plan.

The same flow is implemented for native mobile and web:

1. The signed-in user chooses **Delete account permanently**.
2. The app asks for the current account password.
3. Firebase reauthenticates the signed-in user with email and password.
4. The app deletes that user's policy-acceptance document at `policyAcceptances/{uid}/versions/1.0`.
5. The app removes any legacy pending-deletion request document at `accountDeletionRequests/{uid}`, if one exists.
6. The app deletes the currently authenticated Firebase Authentication user.
7. The app clears the fitness data stored locally on that device and cancels scheduled local reminders.

The Firestore rules permit a signed-in user to delete only the policy-acceptance and legacy deletion-request documents under their own UID. Users cannot read or change another user's records. Policy acceptance can still be created only through the registration flow and cannot be updated.

Firebase requires recent authentication for account deletion. Re-entering the current password performs that reauthentication. If the password is incorrect or the account cannot be reauthenticated, the deletion stops before the Firestore records or Authentication account are deleted.

## Data stored by the app

The profile, food diary, measurements, goals, meal plans, reminders, activity logs, challenge check-ins, profile photo, and user-created/scanned food entries are stored in the app's local SQLite database. They are cleared on the device where deletion is initiated. The bundled food catalogue and translations are retained so the app can still be used as a guest.

The current app does not upload those fitness records or profile photos to Firebase. If future versions add cloud collections or Firebase Storage uploads containing user data, the deletion flow and security rules must be extended before those features are released.

## Requests outside the app

The public account-deletion webpage remains available for users who have uninstalled the app. Those requests are handled by DANAT support after verifying account ownership. Users must never be asked to send their account password.

## Release verification

Before release, test with a disposable email/password account:

- Register and accept policy version 1.0.
- Confirm the policy-acceptance document exists in Firestore.
- Try deletion with an incorrect password; verify the account and policy record remain.
- Delete with the correct password.
- Confirm the Firebase Authentication user and policy-acceptance document are gone.
- Confirm any legacy `accountDeletionRequests/{uid}` document is gone.
- Confirm local fitness data and scheduled reminders are cleared.
- Test on both native mobile and web.

Do not claim deletion succeeded unless Firebase confirms the Auth deletion. If local cleanup fails after Auth deletion, clearly tell the user that the account is deleted but local device data may need to be cleared manually.

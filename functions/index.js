const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const logger = require("firebase-functions/logger");

initializeApp();

const auth = getAuth();
const db = getFirestore();

/**
 * The client can only create its own accountDeletionRequests/{uid} document.
 * This trusted backend trigger then removes that account's server-side data
 * and Firebase Authentication identity. The operation is intentionally
 * idempotent so a retried event can finish after a partial failure.
 */
exports.processAccountDeletion = onDocumentCreated(
  {
    document: "accountDeletionRequests/{uid}",
    retry: true,
    region: "us-central1",
  },
  async (event) => {
    const uid = event.params.uid;
    const requestSnapshot = event.data;

    if (!requestSnapshot) {
      logger.warn("Deletion event did not contain a request snapshot", { uid });
      return;
    }

    const request = requestSnapshot.data() || {};
    if (request.uid !== uid || request.status !== "pending") {
      logger.error("Rejected malformed account deletion request", {
        uid,
        requestUid: request.uid || null,
        status: request.status || null,
      });
      throw new Error("Invalid account deletion request.");
    }

    // Current Firebase user data is limited to this policy-acceptance tree
    // and the deletion request. Local fitness records never leave the device.
    const policyAcceptanceRef = db
      .collection("policyAcceptances")
      .doc(uid);

    // Remove the parent document and every descendant version document.
    await db.recursiveDelete(policyAcceptanceRef);

    // A retry may run after Authentication deletion already succeeded.
    // Treat auth/user-not-found as success so the request can be finalized.
    try {
      await auth.deleteUser(uid);
    } catch (error) {
      if (error && error.code !== "auth/user-not-found") {
        logger.error("Firebase Authentication account deletion failed", {
          uid,
          code: error.code || "unknown",
        });
        throw error;
      }
    }

    // Deleting this request also removes the pending-deletion sign-in block.
    await db.collection("accountDeletionRequests").doc(uid).delete();

    logger.info("Fitness Pro account deletion completed", { uid });
  }
);

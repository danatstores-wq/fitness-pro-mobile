const PROJECT_ID = "fitness-pro-by-danat";
const AUTH_API = "https://identitytoolkit.googleapis.com/v1";
const FIRESTORE_API = "https://firestore.googleapis.com/v1";

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function corsHeaders(origin, allowedOrigin) {
  const headers = {
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
  if (origin && origin === allowedOrigin) headers["access-control-allow-origin"] = origin;
  return headers;
}

function base64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToBytes(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function googleAccessToken(serviceAccountJson) {
  const account = JSON.parse(serviceAccountJson);
  if (!account.client_email || !account.private_key) throw new Error("Invalid service-account JSON.");

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = header + "." + claims;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = unsigned + "." + base64url(signature);

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) {
    throw new Error("Google service-account authorization failed.");
  }
  return result.access_token;
}

async function googleJson(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      authorization: "Bearer " + token,
      ...(options.headers || {}),
    },
  });
  const body = await response.text();
  if (!response.ok) {
    const error = new Error("Google API request failed (" + response.status + ").");
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body ? JSON.parse(body) : null;
}

async function deleteFirestoreDocument(path, accessToken) {
  const url = FIRESTORE_API + "/projects/" + PROJECT_ID +
    "/databases/(default)/documents/" + path;
  const response = await fetch(url, {
    method: "DELETE",
    headers: { authorization: "Bearer " + accessToken },
  });
  if (response.ok || response.status === 404) return;
  const details = await response.text();
  throw new Error("Could not delete Firestore record (" + response.status + "): " + details);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin, env.APP_ORIGIN);

    if (request.method === "OPTIONS") {
      if (origin && origin !== env.APP_ORIGIN) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
    if (origin && origin !== env.APP_ORIGIN) return json({ error: "Origin not allowed." }, 403, headers);

    const authorization = request.headers.get("Authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!idToken) return json({ error: "A Firebase sign-in token is required." }, 401, headers);

    try {
      // Firebase validates the user's ID token and returns the immutable UID.
      const lookupResponse = await fetch(
        AUTH_API + "/accounts:lookup?key=" + encodeURIComponent(env.FIREBASE_API_KEY),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken }),
        },
      );
      const lookup = await lookupResponse.json();
      const user = lookup.users && lookup.users[0];
      if (!lookupResponse.ok || !user || !user.localId) {
        return json({ error: "Your sign-in has expired. Sign in again and retry account deletion." }, 401, headers);
      }

      const uid = user.localId;
      const accessToken = await googleAccessToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);

      // Require the user's own pending request. This prevents the endpoint
      // from being used as an arbitrary account-deletion API.
      const requestPath = "accountDeletionRequests/" + encodeURIComponent(uid);
      const requestUrl = FIRESTORE_API + "/projects/" + PROJECT_ID +
        "/databases/(default)/documents/" + requestPath;
      const requestRecord = await googleJson(requestUrl, accessToken);
      if (!requestRecord || requestRecord.fields?.uid?.stringValue !== uid ||
          requestRecord.fields?.status?.stringValue !== "pending") {
        return json({ error: "No valid pending deletion request was found." }, 409, headers);
      }

      // Delete the accepted-policy version record and the user's Auth account.
      // The pending request is removed last so it remains available for retries
      // if either deletion operation fails.
      await deleteFirestoreDocument(
        "policyAcceptances/" + encodeURIComponent(uid) + "/versions/1.0",
        accessToken,
      );

      const authDelete = await fetch(
        AUTH_API + "/projects/" + PROJECT_ID + "/accounts:delete",
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + accessToken,
            "content-type": "application/json",
          },
          body: JSON.stringify({ localId: uid, targetProjectId: PROJECT_ID }),
        },
      );
      if (!authDelete.ok) {
        const details = await authDelete.text();
        console.error("Firebase Authentication deletion failed", authDelete.status, details);
        return json({
          error: authDelete.status === 403
            ? "The deletion service is missing Firebase Authentication administrator permission."
            : "Firebase could not delete the account. The request remains pending; please retry or contact support.",
        }, 502, headers);
      }

      // This record contains the email address and is removed only after Auth deletion succeeds.
      await deleteFirestoreDocument(requestPath, accessToken);
      return json({ success: true, message: "Account and server-side records deleted." }, 200, headers);
    } catch (error) {
      console.error("Account deletion worker error", error);
      return json({
        error: "Account deletion could not be completed. Your request remains available for retry; please contact support if the problem continues.",
      }, 502, headers);
    }
  },
};

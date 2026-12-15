/**
 * Danat shared advertising media Worker
 *
 * R2 binding required:
 *   DANAT_ADVERTISING -> the danat-advertising R2 bucket
 *
 * Current app registration:
 *   fitness-pro -> Firebase project fitness-pro-by-danat
 *                -> admin danatstores@gmail.com
 *
 * Public media:
 *   GET  /media/{appId}/{objectKey}
 *
 * Admin media management (Firebase ID token required):
 *   PUT    /v1/{appId}/objects/{objectKey}
 *   DELETE /v1/{appId}/objects/{objectKey}
 *
 * Upload request body is the raw file bytes. Send Content-Type and
 * Authorization: Bearer <Firebase ID token>.
 */

const GOOGLE_SECURETOKEN_JWKS =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const APP_REGISTRY = Object.freeze({
  "fitness-pro": {
    firebaseProjectId: "fitness-pro-by-danat",
    adminEmails: ["danatstores@gmail.com"],
    allowedOrigins: ["https://danatstores-wq.github.io"],
  },

  // Register future apps here with their own Firebase project ID,
  // administrator email allowlist, and allowed web origins.
  // Do not add another app until its project and admin account are confirmed.
});

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
]);

const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const VIDEO_MAX_BYTES = 100 * 1024 * 1024;

let jwksCache = {
  keys: [],
  expiresAt: 0,
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function corsHeaders(origin, app) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, HEAD, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  });

  if (origin && app && app.allowedOrigins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }

  return headers;
}

function isAllowedOrigin(request, app) {
  const origin = request.headers.get("Origin");
  // Native mobile requests may not send Origin. Authentication is still
  // mandatory for every write operation.
  return !origin || app.allowedOrigins.includes(origin);
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJwtPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function loadJwks(forceRefresh = false) {
  const now = Date.now();

  if (!forceRefresh && jwksCache.keys.length && jwksCache.expiresAt > now) {
    return jwksCache.keys;
  }

  const response = await fetch(GOOGLE_SECURETOKEN_JWKS, {
    headers: { "Accept": "application/json" },
  });

  if (!response.ok) {
    throw new Error("Unable to retrieve Firebase signing keys");
  }

  const body = await response.json();
  if (!Array.isArray(body.keys)) {
    throw new Error("Invalid Firebase signing-key response");
  }

  const cacheControl = response.headers.get("Cache-Control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch
    ? Math.max(60, Math.min(Number(maxAgeMatch[1]), 86400))
    : 3600;

  jwksCache = {
    keys: body.keys,
    expiresAt: now + maxAgeSeconds * 1000,
  };

  return jwksCache.keys;
}

async function verifyFirebaseAdmin(request, app) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const token = match[1].trim();
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  try {
    const header = decodeJwtPart(parts[0]);
    const claims = decodeJwtPart(parts[1]);

    if (header.alg !== "RS256" || !header.kid) return false;

    let keys = await loadJwks();
    let jwk = keys.find((key) => key.kid === header.kid);

    // Google can rotate signing keys. Refresh once if the token's key
    // is not present in the cached set.
    if (!jwk) {
      keys = await loadJwks(true);
      jwk = keys.find((key) => key.kid === header.kid);
    }
    if (!jwk) return false;

    const publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      {
        name: "RSASSA-PKCS1-v1_5",
        hash: "SHA-256",
      },
      false,
      ["verify"],
    );

    const signedContent = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const signature = decodeBase64Url(parts[2]);
    const signatureIsValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      signature,
      signedContent,
    );

    if (!signatureIsValid) return false;

    const nowSeconds = Math.floor(Date.now() / 1000);
    const expectedIssuer = "https://securetoken.google.com/" + app.firebaseProjectId;
    const email = typeof claims.email === "string"
      ? claims.email.toLowerCase()
      : "";

    return (
      claims.aud === app.firebaseProjectId &&
      claims.iss === expectedIssuer &&
      typeof claims.sub === "string" &&
      claims.sub.length > 0 &&
      typeof claims.exp === "number" &&
      claims.exp > nowSeconds &&
      typeof claims.iat === "number" &&
      claims.iat <= nowSeconds + 60 &&
      claims.email_verified === true &&
      app.adminEmails.includes(email)
    );
  } catch (error) {
    console.warn("Firebase admin token verification failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });
    return false;
  }
}

function getObjectKey(pathname, prefix) {
  if (!pathname.startsWith(prefix)) return null;

  const encodedKey = pathname.slice(prefix.length);
  if (!encodedKey || encodedKey.length > 700) return null;

  let key;
  try {
    key = decodeURIComponent(encodedKey);
  } catch {
    return null;
  }

  if (
    key.startsWith("/") ||
    key.includes("\\") ||
    key.includes("//") ||
    key.split("/").some((part) => !part || part === "." || part === "..") ||
    !/^[A-Za-z0-9._/-]+$/.test(key)
  ) {
    return null;
  }

  return key;
}

function withCors(response, headers) {
  const merged = new Headers(response.headers);
  for (const [name, value] of headers.entries()) {
    merged.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

async function serveMedia(request, env, appId, app, pathname) {
  const prefix = "/media/" + appId + "/";
  const objectKey = getObjectKey(pathname, prefix);
  if (!objectKey) return json({ error: "Invalid media path" }, 400);

  const key = appId + "/" + objectKey;
  const object = request.method === "HEAD"
    ? await env.DANAT_ADVERTISING.head(key)
    : await env.DANAT_ADVERTISING.get(key);

  if (!object) return json({ error: "Media not found" }, 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=3600");
  headers.set("X-Content-Type-Options", "nosniff");

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  return new Response(object.body, { status: 200, headers });
}

async function handleAdminMedia(request, env, appId, app, pathname) {
  const prefix = "/v1/" + appId + "/objects/";
  const objectKey = getObjectKey(pathname, prefix);
  if (!objectKey) return json({ error: "Invalid object path" }, 400);

  const authorized = await verifyFirebaseAdmin(request, app);
  if (!authorized) {
    return json({ error: "Administrator authentication required" }, 401);
  }

  const storageKey = appId + "/" + objectKey;

  if (request.method === "DELETE") {
    await env.DANAT_ADVERTISING.delete(storageKey);
    return json({ success: true, deleted: objectKey });
  }

  if (request.method !== "PUT") {
    return json({ error: "Method not allowed" }, 405);
  }

  const contentType = (request.headers.get("Content-Type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  const isImage = IMAGE_TYPES.has(contentType);
  const isVideo = VIDEO_TYPES.has(contentType);
  if (!isImage && !isVideo) {
    return json({
      error: "Unsupported file type. Allowed: JPEG, PNG, WebP, GIF, MP4 and WebM.",
    }, 415);
  }

  const contentLength = Number(request.headers.get("Content-Length"));
  const maxBytes = isImage ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES;

  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return json({ error: "A valid Content-Length header is required" }, 411);
  }
  if (contentLength > maxBytes) {
    return json({
      error: isImage
        ? "Image exceeds the 8 MB limit"
        : "Video exceeds the 100 MB limit",
    }, 413);
  }
  if (!request.body) {
    return json({ error: "Upload body is empty" }, 400);
  }

  await env.DANAT_ADVERTISING.put(storageKey, request.body, {
    httpMetadata: {
      contentType,
      cacheControl: "public, max-age=3600",
    },
    customMetadata: {
      appId,
      uploadedBy: "fitness-pro-admin",
    },
  });

  const mediaUrl = new URL(
    "/media/" + appId + "/" + objectKey
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/"),
    request.url,
  ).toString();

  return json({
    success: true,
    app: appId,
    key: objectKey,
    url: mediaUrl,
    contentType,
    size: contentLength,
  }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        worker: "danat-media-worker",
        registeredApps: Object.keys(APP_REGISTRY),
      });
    }

    if (pathParts.length < 2) {
      return json({
        error: "Not found",
        endpoints: [
          "GET /health",
          "GET /media/{appId}/{objectKey}",
          "PUT /v1/{appId}/objects/{objectKey}",
          "DELETE /v1/{appId}/objects/{objectKey}",
        ],
      }, 404);
    }

    const appId = pathParts[1];
    const app = APP_REGISTRY[appId];
    if (!app) return json({ error: "App is not registered" }, 404);

    const origin = request.headers.get("Origin");
    if (!isAllowedOrigin(request, app)) {
      return json({ error: "Origin not allowed" }, 403);
    }

    const headers = corsHeaders(origin, app);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    let response;

    if (
      (pathParts[0] === "media") &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      response = await serveMedia(request, env, appId, app, url.pathname);
    } else if (
      pathParts[0] === "v1" &&
      (request.method === "PUT" || request.method === "DELETE")
    ) {
      response = await handleAdminMedia(request, env, appId, app, url.pathname);
    } else {
      response = json({ error: "Method not allowed or route not found" }, 404);
    }

    return withCors(response, headers);
  },
};

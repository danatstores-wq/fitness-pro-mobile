/**
 * Danat shared advertising media Worker
 *
 * R2 binding required:
 *   DANAT_ADVERTISING -> the danat-advertising R2 bucket
 *
 * App registrations:
 *   fitness-pro -> Firebase project fitness-pro-by-danat
 *                -> admin danatstores@gmail.com
 *   danat-build -> Firebase project danat-build
 *                -> admin danatstores@gmail.com
 *
 * Each app uses a separate R2 object-key prefix and campaign manifest.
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
  "danat-build": {
    firebaseProjectId: "danat-build",
    adminEmails: ["danatstores@gmail.com"],
    allowedOrigins: ["https://danatstores-wq.github.io"],
  },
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


const CAMPAIGN_MANIFEST_MAX_BYTES = 256 * 1024;
const CAMPAIGN_MANIFEST_KEY = (appId) => appId + "/_config/campaigns.json";
const CAMPAIGN_LANGUAGES = ["en", "ar", "fr"];

async function readCampaignManifest(env, appId) {
  const object = await env.DANAT_ADVERTISING.get(CAMPAIGN_MANIFEST_KEY(appId));
  if (!object) return { version: 1, campaigns: [] };
  const manifest = await object.json();
  if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.campaigns)) {
    throw new Error("Campaign manifest is invalid");
  }
  return manifest;
}

const DANAT_BUILD_COUNTRIES = new Set(["LB", "AE", "SA", "QA", "KW", "OM", "BH", "EG", "IQ"]);

function validateDanatBuildCampaignManifest(input, request, appId) {
  if (!input || typeof input !== "object" || input.version !== 1 || !Array.isArray(input.campaigns)) {
    return { error: "Manifest must contain version 1 and a campaigns array" };
  }
  if (input.campaigns.length > 100) return { error: "A maximum of 100 campaigns is allowed" };

  const seen = new Set();
  const campaigns = [];
  const workerOrigin = new URL(request.url).origin;

  for (const item of input.campaigns) {
    if (!item || typeof item !== "object") return { error: "Invalid campaign entry" };
    const id = typeof item.id === "string" ? item.id : "";
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || seen.has(id)) {
      return { error: "Campaign IDs must be unique and contain only letters, numbers, _ or -" };
    }
    seen.add(id);

    if (!DANAT_BUILD_COUNTRIES.has(item.countryCode)) {
      return { error: "Campaign countryCode must be one of LB, AE, SA, QA, KW, OM, BH, EG or IQ" };
    }
    if (typeof item.advertiserName !== "string" || !item.advertiserName.trim() || item.advertiserName.length > 120) {
      return { error: "A valid advertiserName is required (maximum 120 characters)" };
    }
    if (item.mediaType !== "image") return { error: "Danat Build sponsored campaigns must use image media" };

    let media;
    try { media = new URL(item.mediaUrl); } catch { return { error: "Campaign mediaUrl is invalid" }; }
    if (media.origin !== workerOrigin || !getObjectKey(media.pathname, "/media/" + appId + "/")) {
      return { error: "Campaign media must be hosted in this app's R2 media path" };
    }

    let destination;
    try { destination = new URL(item.destinationUrl); } catch { return { error: "Campaign destinationUrl is invalid" }; }
    if (destination.protocol !== "https:") return { error: "Campaign destination links must use HTTPS" };

    const startsAt = Date.parse(item.startsAt);
    const endsAt = Date.parse(item.endsAt);
    if (typeof item.startsAt !== "string" || typeof item.endsAt !== "string" ||
        !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt > endsAt) {
      return { error: "Campaign start and end dates must be valid, with start before end" };
    }
    if (item.status !== "active" && item.status !== "paused") {
      return { error: "Campaign status must be active or paused" };
    }

    const duration = Number(item.displayDurationSeconds);
    if (!Number.isInteger(duration) || duration < 1 || duration > 300) {
      return { error: "displayDurationSeconds must be a whole number from 1 to 300" };
    }

    campaigns.push({
      id,
      countryCode: item.countryCode,
      advertiserName: item.advertiserName.trim(),
      mediaType: "image",
      mediaUrl: media.toString(),
      destinationUrl: destination.toString(),
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      status: item.status,
      displayDurationSeconds: duration,
    });
  }

  return { manifest: { version: 1, updatedAt: new Date().toISOString(), campaigns } };
}

function validateCampaignManifest(input, request, appId) {
  if (appId === "danat-build") {
    return validateDanatBuildCampaignManifest(input, request, appId);
  }
  if (!input || typeof input !== "object" || input.version !== 1 || !Array.isArray(input.campaigns)) {
    return { error: "Manifest must contain version 1 and a campaigns array" };
  }
  if (input.campaigns.length > 100) return { error: "A maximum of 100 campaigns is allowed" };

  const seen = new Set();
  const campaigns = [];
  const workerOrigin = new URL(request.url).origin;

  for (const item of input.campaigns) {
    if (!item || typeof item !== "object") return { error: "Invalid campaign entry" };
    const id = typeof item.id === "string" ? item.id : "";
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || seen.has(id)) {
      return { error: "Campaign IDs must be unique and contain only letters, numbers, _ or -" };
    }
    seen.add(id);

    if (!item.title || typeof item.title !== "object" ||
        CAMPAIGN_LANGUAGES.some((lang) => typeof item.title[lang] !== "string" ||
          !item.title[lang].trim() || item.title[lang].length > 120)) {
      return { error: "Each campaign needs a title in English, Arabic and French (max 120 characters each)" };
    }
    if (item.description !== undefined &&
        (!item.description || typeof item.description !== "object" ||
          CAMPAIGN_LANGUAGES.some((lang) => item.description[lang] !== undefined &&
            (typeof item.description[lang] !== "string" || item.description[lang].length > 500)))) {
      return { error: "Campaign descriptions must be text (max 500 characters per language)" };
    }

    if (item.mediaType !== "image" && item.mediaType !== "video") {
      return { error: "Campaign mediaType must be image or video" };
    }
    if (typeof item.mediaUrl !== "string") return { error: "Campaign mediaUrl is required" };
    let media;
    try { media = new URL(item.mediaUrl); } catch { return { error: "Campaign mediaUrl is invalid" }; }
    if (media.origin !== workerOrigin || !getObjectKey(media.pathname, "/media/" + appId + "/")) {
      return { error: "Campaign media must be hosted in this app's R2 media path" };
    }

    let destinationUrl = "";
    if (item.destinationUrl !== undefined && item.destinationUrl !== null && item.destinationUrl !== "") {
      if (typeof item.destinationUrl !== "string") return { error: "Campaign destinationUrl must be a URL or empty" };
      let destination;
      try { destination = new URL(item.destinationUrl); } catch { return { error: "Campaign destinationUrl is invalid" }; }
      if (destination.protocol !== "https:") return { error: "Campaign destination links must use HTTPS" };
      destinationUrl = destination.toString();
    }

    const startsAt = Date.parse(item.startsAt);
    const endsAt = Date.parse(item.endsAt);
    if (typeof item.startsAt !== "string" || typeof item.endsAt !== "string" ||
        !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt > endsAt) {
      return { error: "Campaign start and end dates must be valid, with start before end" };
    }
    if (item.status !== "active" && item.status !== "paused") {
      return { error: "Campaign status must be active or paused" };
    }

    campaigns.push({
      id,
      title: Object.fromEntries(CAMPAIGN_LANGUAGES.map((lang) => [lang, item.title[lang].trim()])),
      description: Object.fromEntries(CAMPAIGN_LANGUAGES.map((lang) => [lang,
        typeof item.description?.[lang] === "string" ? item.description[lang].slice(0, 500) : ""
      ])),
      mediaType: item.mediaType,
      mediaUrl: media.toString(),
      destinationUrl,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      status: item.status,
    });
  }

  return { manifest: { version: 1, updatedAt: new Date().toISOString(), campaigns } };
}

async function handleCampaigns(request, env, appId, app, adminMode) {
  if (adminMode && !(await verifyFirebaseAdmin(request, app))) {
    return json({ error: "Administrator authentication required" }, 401);
  }

  if (request.method === "GET") {
    let manifest;
    try {
      manifest = await readCampaignManifest(env, appId);
    } catch {
      return json({ error: "Campaign configuration could not be read" }, 500);
    }

    if (adminMode) return json(manifest);

    const now = Date.now();
    const requestedCountry = appId === "danat-build"
      ? new URL(request.url).searchParams.get("country")
      : null;
    if (appId === "danat-build" && requestedCountry && !DANAT_BUILD_COUNTRIES.has(requestedCountry)) {
      return json({ error: "Unsupported country code" }, 400);
    }
    const activeCampaigns = manifest.campaigns.filter((campaign) =>
      campaign && campaign.status === "active" &&
      Date.parse(campaign.startsAt) <= now && Date.parse(campaign.endsAt) >= now &&
      (!requestedCountry || campaign.countryCode === requestedCountry)
    );
    return json({ version: 1, campaigns: activeCampaigns }, 200, {
      "Cache-Control": "public, max-age=60",
    });
  }

  if (!adminMode || request.method !== "PUT") {
    return json({ error: "Method not allowed" }, 405);
  }

  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > CAMPAIGN_MANIFEST_MAX_BYTES) {
    return json({ error: "Campaign configuration exceeds the 256 KB limit" }, 413);
  }

  let input;
  try {
    const body = await request.text();
    if (!body || new TextEncoder().encode(body).byteLength > CAMPAIGN_MANIFEST_MAX_BYTES) {
      return json({ error: "Campaign configuration is empty or exceeds the 256 KB limit" }, 413);
    }
    input = JSON.parse(body);
  } catch {
    return json({ error: "Campaign configuration must be valid JSON" }, 400);
  }

  const validation = validateCampaignManifest(input, request, appId);
  if (validation.error) return json({ error: validation.error }, 400);

  const serialized = JSON.stringify(validation.manifest);
  await env.DANAT_ADVERTISING.put(CAMPAIGN_MANIFEST_KEY(appId), serialized, {
    httpMetadata: {
      contentType: "application/json; charset=utf-8",
      cacheControl: "no-store",
    },
    customMetadata: { appId, purpose: "campaign-manifest" },
  });

  return json({ success: true, campaignCount: validation.manifest.campaigns.length,
    updatedAt: validation.manifest.updatedAt });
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
          "GET /v1/{appId}/campaigns",
          "GET|PUT /v1/{appId}/admin/campaigns",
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
      pathParts[0] === "v1" && pathParts.length === 3 &&
      pathParts[2] === "campaigns" && request.method === "GET"
    ) {
      response = await handleCampaigns(request, env, appId, app, false);
    } else if (
      pathParts[0] === "v1" && pathParts.length === 4 &&
      pathParts[2] === "admin" && pathParts[3] === "campaigns" &&
      (request.method === "GET" || request.method === "PUT")
    ) {
      response = await handleCampaigns(request, env, appId, app, true);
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

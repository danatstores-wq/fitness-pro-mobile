# Danat shared media Worker

This directory contains the source for the shared Cloudflare Worker used to store and serve advertising media for Danat apps.

## Current registration

- Worker: `danat-media-worker`
- R2 bucket binding variable: `DANAT_ADVERTISING`
- R2 bucket: `danat-advertising`
- Worker URL: `https://danat-media-worker.danatstores.workers.dev`

Registered applications are isolated by app ID and R2 object-key prefix:

| App ID | Firebase project | Authorized admin | R2 prefix |
| --- | --- | --- | --- |
| `fitness-pro` | `fitness-pro-by-danat` | `danatstores@gmail.com` | `fitness-pro/` |
| `danat-build` | `danat-build` | `danatstores@gmail.com` | `danat-build/` |

Both apps use the existing Pages origin `https://danatstores-wq.github.io`. Native mobile requests may omit Origin, but every write still requires a valid, verified Firebase ID token for the matching app's Firebase project and administrator email.

## Cloudflare setup

1. Open Workers & Pages and select `danat-media-worker`.
2. Open **Edit Code**.
3. Replace the deployed code with the complete contents of `worker.js` from this directory.
4. Confirm the R2 binding is named exactly `DANAT_ADVERTISING` and points to `danat-advertising`.
5. Review and deploy. Do not create another Worker or change the existing bucket binding.

No R2 access keys, Firebase passwords, or service-account secrets belong in this source file.

## API

- `GET /health` — health check and registered app IDs.
- `GET /media/{appId}/{objectKey}` — public media delivery.
- `PUT /v1/{appId}/objects/{objectKey}` — authenticated upload or replacement.
- `DELETE /v1/{appId}/objects/{objectKey}` — authenticated deletion.
- `GET /v1/{appId}/campaigns` — public list of active campaigns within their scheduled dates.
- `GET /v1/{appId}/admin/campaigns` — authenticated admin view of all campaigns.
- `PUT /v1/{appId}/admin/campaigns` — authenticated admin save/replace of the campaign manifest.

Danat Build country-specific public campaign reads use:

`GET /v1/danat-build/campaigns?country=LB`

Supported Danat Build country codes: `LB`, `AE`, `SA`, `QA`, `KW`, `OM`, `BH`, `EG`, `IQ`.

For PUT and DELETE, send a valid Firebase ID token in
`Authorization: Bearer <Firebase ID token>`. The token must belong to the
registered Firebase project, have a verified email, and match the app's
administrator allowlist.

Uploads use raw file bytes as the request body and a matching
`Content-Type` header. Allowed files are JPEG, PNG, WebP, GIF, MP4 and WebM.
Images are limited to 8 MB; videos are limited to 100 MB.

## Campaign manifests

Campaign metadata is stored in R2, not Firestore:

- Fitness Pro: `fitness-pro/_config/campaigns.json`
- Danat Build: `danat-build/_config/campaigns.json`

Each app has independent validation and campaign data. Fitness Pro retains its multilingual image/video campaign format. Danat Build campaigns require a supported `countryCode`, `advertiserName`, an image hosted in the Danat Build R2 prefix, an HTTPS destination URL, valid start/end dates, active/paused status, and a display duration from 1 to 300 seconds.

The manifest is limited to 256 KB and 100 campaigns. Public Danat Build campaign reads can be filtered by country and return only active campaigns within their scheduled dates. App media is isolated by prefix; one app cannot read or delete another app's objects through these routes.

Impression/click analytics and payment processing are not included. Advertiser payments are handled outside the app.

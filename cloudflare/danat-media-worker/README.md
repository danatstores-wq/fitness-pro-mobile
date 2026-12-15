# Danat shared media Worker

This directory contains the source for the shared Cloudflare Worker used to store and serve advertising media for Danat apps.

## Current registration

- Worker: `danat-media-worker`
- R2 bucket binding variable: `DANAT_ADVERTISING`
- R2 bucket: `danat-advertising`
- Active app ID: `fitness-pro`
- Firebase project: `fitness-pro-by-danat`
- Authorized admin email: `danatstores@gmail.com`
- Allowed browser origin: `https://danatstores-wq.github.io`

The Worker currently registers Fitness Pro only. Future apps are intentionally not enabled yet. To add an app later, add its app ID, Firebase project ID, admin email allowlist, and allowed web origins to `APP_REGISTRY` in `worker.js`. The app's media is isolated under its own R2 object-key prefix.

## Cloudflare setup

1. Open Workers & Pages and select `danat-media-worker`.
2. Open **Edit Code**.
3. Replace the starter code with the complete contents of `worker.js`.
4. Confirm the R2 binding is named exactly `DANAT_ADVERTISING` and points to `danat-advertising`.
5. Save and deploy only after reviewing the code.

No R2 access keys, Firebase passwords, or service-account secrets belong in this source file.

## API

- `GET /health` — basic health check.
- `GET /media/fitness-pro/{objectKey}` — public media delivery.
- `PUT /v1/fitness-pro/objects/{objectKey}` — authenticated upload or replacement.
- `DELETE /v1/fitness-pro/objects/{objectKey}` — authenticated deletion.

For PUT and DELETE, send a valid Firebase ID token in
`Authorization: Bearer <Firebase ID token>`. The token must belong to the
registered Firebase project, have a verified email, and match the app's
administrator allowlist.

Uploads use the raw file bytes as the request body and a matching
`Content-Type` header. Allowed files are JPEG, PNG, WebP, GIF, MP4, and WebM.
Images are limited to 8 MB; videos are limited to 100 MB.

## Important

The Worker source is prepared for the initial Fitness Pro integration. The
advertising campaign metadata, admin dashboard, scheduling, impression/click
tracking, and app launch advertising pages are separate application features
and are not implemented by this media API.

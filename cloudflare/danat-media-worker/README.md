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
- `GET /v1/fitness-pro/campaigns` — public list of campaigns active within their scheduled dates.
- `GET /v1/fitness-pro/admin/campaigns` — authenticated admin view of all campaigns.
- `PUT /v1/fitness-pro/admin/campaigns` — authenticated admin save/replace of the campaign manifest.

For PUT and DELETE, send a valid Firebase ID token in
`Authorization: Bearer <Firebase ID token>`. The token must belong to the
registered Firebase project, have a verified email, and match the app's
administrator allowlist.

Uploads use the raw file bytes as the request body and a matching
`Content-Type` header. Allowed files are JPEG, PNG, WebP, GIF, MP4, and WebM.
Images are limited to 8 MB; videos are limited to 100 MB.

## Campaign manifest

Campaign metadata is stored as one JSON object in R2 at
`fitness-pro/_config/campaigns.json`; it does not use Firestore.

The manifest format is:

```json
{
  "version": 1,
  "campaigns": [
    {
      "id": "campaign-001",
      "title": { "en": "Campaign title", "ar": "عنوان الإعلان", "fr": "Titre de la campagne" },
      "description": { "en": "Optional text", "ar": "نص اختياري", "fr": "Texte facultatif" },
      "mediaType": "image",
      "mediaUrl": "https://danat-media-worker.danatstores.workers.dev/media/fitness-pro/ads/example.jpg",
      "destinationUrl": "https://advertiser.example/",
      "startsAt": "2026-12-15T00:00:00.000Z",
      "endsAt": "2027-01-15T23:59:59.000Z",
      "status": "active"
    }
  ]
}
```

The manifest is limited to 256 KB and 100 campaigns. Titles are required in
English, Arabic and French. Media must use this app's own public R2 media path;
destination links are optional; when supplied, they must use HTTPS. Campaigns without a destination link display without a Visit advertiser / Learn more button. The public endpoint returns only campaigns
whose status is active and whose schedule includes the current time. The
admin endpoint requires a verified Firebase ID token from the registered
administrator.

The app-side advertising page and campaign manager are separate from this API.
Impression/click analytics and payment processing are not included. Advertiser
payments are handled outside the app.

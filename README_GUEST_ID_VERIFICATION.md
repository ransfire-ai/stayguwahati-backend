# StayGuwahati – Airbnb iCal + Guest ID verification update

This package is based on the supplied StayGuwahati backend and the supplied booking and host dashboard pages. It adds the guest ID upload and private host-verification flow while retaining the existing booking request/host approval process and the earlier room-category Airbnb iCal integration.

## What changed

- Booking form: mandatory ID type, one ID file, and explicit consent. Accepts JPG, PNG, and PDF up to 5 MB. Masked Aadhaar is offered; do not request an unmasked Aadhaar copy.
- Booking API: receives the existing booking fields as `multipart/form-data`; validates the file signature and declared MIME type; encrypts the file using AES-256-GCM; stores encrypted bytes in MongoDB, not in the public `/uploads` directory.
- Booking model: stores the document reference, document type, and verification status (`pending`, `verified`, `rejected`). Existing booking status values and host accept/reject flow remain unchanged.
- Host dashboard: displays ID status and provides authenticated View ID, Verify, and Reject ID actions.
- Private document endpoint: only the host who owns the property or an admin can retrieve the decrypted document. No public ID URL is created.
- Retention: encrypted ID files are scheduled for deletion 90 days after checkout by default. Configure `GUEST_ID_RETENTION_DAYS` to the retention period approved for your business.

## Required Render environment variables

Add this new secret to the backend Render service:

- `GUEST_ID_ENCRYPTION_KEY` – exactly 64 hexadecimal characters (32 random bytes). Generate it once with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Optional:

- `GUEST_ID_RETENTION_DAYS=90` – number of days after checkout before the ID document is deleted.

**Critical:** Store the encryption key securely and keep a protected backup. Do not rotate or regenerate it casually: previously uploaded ID documents cannot be decrypted with a different key. Never commit the key to Git or put it in frontend environment variables.

## Deployment order

1. Back up the current backend source and MongoDB database.
2. Add `GUEST_ID_ENCRYPTION_KEY` (and optionally `GUEST_ID_RETENTION_DAYS`) to Render before deploying.
3. Deploy the updated backend source. No new npm dependency is required. Mongoose will create the new collection/indexes when the model is first used.
4. Replace the existing frontend `app/book-stay/page.tsx` with `frontend/app/book-stay/page.tsx` from this package.
5. Replace the existing frontend `app/dashboard/page.tsx` with `frontend/app/dashboard/page.tsx` from this package.
6. Deploy the frontend. Test using a new booking with a non-sensitive test document, then sign in as the host and verify that View ID and Verify/Reject work.

## API additions

- `POST /api/bookings` – existing route, now accepts multipart form fields plus `identityDocument` file and `identityDocumentType` / `identityConsent`.
- `GET /api/bookings/:id/identity-document` – authenticated host/admin-only document retrieval.
- `PATCH /api/bookings/:id/identity-verification` – authenticated host/admin-only status update (`verified` or `rejected`).

## Important operational and privacy notes

- This is sensitive identity data. Publish a clear privacy notice explaining why the ID is collected, who can access it, and the deletion schedule. Collect only what the host genuinely needs. Consider whether every listing legally/operationally requires upload at booking time before making the field mandatory across the whole platform.
- Hosts should inspect the document and compare it with the guest at check-in; the software does not perform OCR, authenticity checks, or government database verification. The `verified` label records the host's review only.
- The retention job runs daily after the MongoDB connection is established. If the service is stopped at the scheduled time, the next scheduled run performs cleanup.
- Existing bookings created before this update have no ID document. The dashboard labels these as `not submitted`; no historical booking is altered.
- The upload is stored encrypted in MongoDB. Ensure Atlas backups and database access controls are appropriately restricted because the application can decrypt the document for authorised host retrieval.

## Validation performed

- Backend JavaScript syntax checks passed (`node --check`).
- TypeScript/JSX transpilation syntax checks passed for the updated booking page and host dashboard.
- Live MongoDB, Render deployment, browser upload, and end-to-end host retrieval have not been tested in this environment. Test in staging before production rollout.

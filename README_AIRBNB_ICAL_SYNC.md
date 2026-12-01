# StayGuwahati – Airbnb room-category iCal sync

This patch adds two-way Airbnb iCalendar sync per room category. It does not replace the booking/payment/authentication flow.

## Included

- `models/CalendarConnection.js`: one Airbnb import/export connection per property + room category.
- `models/ExternalCalendarEvent.js`: imported external blocks, kept separate from StayGuwahati bookings.
- `routes/calendarSync.js`: owner-only connect/list/sync/disconnect endpoints and tokenized export feed handler.
- `server.js`: mounts the routes, runs scheduled imports every 30 minutes, includes imported blocks in availability and booking validation, and validates room-category inventory.
- `models/Booking.js`: persists room category, quantity, guest count and special request fields that the current booking endpoint already sends/uses.
- `frontend-patches/dashboard/page.tsx`: host dashboard calendar controls. Each room category has its own Airbnb import URL and StayGuwahati export feed.
- The supplied booking and booking-confirmation pages are included unchanged for reference.

## Deploy

1. Back up the current backend and database before deploying.
2. Merge the updated backend files into the existing backend repository. Do not replace your deployment secrets or `.env` file.
3. Deploy the backend to Render. No new npm package is required; the code uses Node's built-in `fetch`.
4. Replace the existing host dashboard page with `frontend-patches/dashboard/page.tsx` at the matching route in your Next.js project. The supplied booking and booking-confirmation pages are included unchanged and do not need replacement for this feature.
5. Ensure `API_BASE_URL` is set on Render to `https://stayguwahati-backend.onrender.com` (or your actual public backend base URL). If omitted, the export link uses the current StayGuwahati Render backend URL as its fallback.
6. After deployment, open each approved host listing in the dashboard. Select a room category, paste that category's Airbnb iCal export URL, and connect it. Copy the StayGuwahati feed URL and paste it into the corresponding Airbnb listing's calendar import field.

## Airbnb setup per room category

For each room category/listing:

1. In Airbnb, open the listing's calendar availability/settings and use its export calendar option to copy the iCal URL.
2. In StayGuwahati host dashboard, choose the matching room category and connect that URL.
3. Copy the StayGuwahati feed URL shown for that connection.
4. In the same Airbnb listing, import the StayGuwahati calendar feed.
5. Repeat for each room category using its own Airbnb export URL and its own StayGuwahati feed URL.

## Sync behaviour and limitations

- Imported Airbnb events block one unit in the mapped room category. They do not block other room categories.
- StayGuwahati exports only its own `Requested` and `Confirmed` bookings. Imported Airbnb events are not re-exported, avoiding a calendar loop.
- Imports run every 30 minutes, and hosts can also press **Sync now**. Airbnb controls how often it refreshes imported calendars; changes are not real-time.
- iCal is not an atomic inventory lock. There can still be a short double-booking window if a reservation is made on one platform before the other platform refreshes its feed. Keep Airbnb and StayGuwahati availability checks active and review overlapping requests promptly.
- The import endpoint accepts HTTPS URLs on `airbnb.com` only and rejects redirects. If Airbnb changes its export hostname or redirect behaviour, the URL validator will need updating.
- This patch supports one Airbnb calendar connection per room category per property. It assumes each imported Airbnb event consumes one unit of that category.

## Validation performed

- Node syntax checks passed for `server.js`, `routes/calendarSync.js`, `models/CalendarConnection.js`, `models/ExternalCalendarEvent.js`, and `models/Booking.js`.
- TypeScript/JSX transpile syntax checks passed for all three supplied TSX pages.
- No live MongoDB, Render, or Airbnb credentials were used; a live end-to-end booking/sync test remains necessary after deployment.

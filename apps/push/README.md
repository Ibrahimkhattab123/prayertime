# Prayer reminders

The Pages frontend uses Web Push for all five prayers and opens the Sunni Adhan player when a notification is tapped. The audio streams from PrayTimes on demand. The service uses the same WASM engine, prayer adjustments, timezone and explicit Ramadan setting as the timetable. Each enabled device has its own Durable Object with one recurring alarm.

## Deployment

1. Install dependencies with `npm ci` in this directory. The Worker bundles the existing WASM from `apps/web/public/wasm`.
2. Configure `APP_ORIGIN` in `wrangler.jsonc` with the exact Pages origin. Provision `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` as Worker secrets or bindings. Use a persistent P-256 VAPID key pair and a contact URI, such as a `mailto:` address. Changing the key pair requires browsers to resubscribe.
3. Deploy the Worker with `npx wrangler deploy`. Set `NEXT_PUBLIC_PRAYER_PUSH_URL` to the Worker origin when building the Pages frontend. Deploy the generated root `dist/`.
4. Open the installed site, enable reminders and use **Send test notification** to check the device without waiting for a prayer time. An accepted test means the push provider accepted it. Check the phone to confirm delivery. iPhone requires an installed Home Screen web app. A tap opens the Adhan panel for manual playback.

The reminder service retains a browser subscription and calculation settings while enabled. Disabling removes them and cancels its alarm. Push delivery requires connectivity and permission and follows the phone's system sound settings. The offline prayer timetable is still available. Audio streaming needs connectivity.

Run `npm test` for the scheduling tests and `npm run build` for the Worker dry run. The root `scripts/test-offline.mjs` tests the built service worker, including handling and opening a prayer notification.

## Friday review

On **Missed prayers**, enter an email and confirm the six-digit code on the same device within 15 minutes. A separate Durable Object sends one review per verified address each Friday at 09:00 in the last synced device time zone. The email includes the last sync time, all five remaining counts, their total and an unsubscribe link. The Worker sends it even when the app is closed. Offline changes sync when the tracker is online again. The email is a snapshot, not a backup or cross-device restore.

Use a verified Resend sender. In `apps/push`, set `npx wrangler secret put RESEND_API_KEY` and `npx wrangler secret put REVIEW_FROM` (the sender address). Deploy the Worker with the v2 migration before deploying Pages. Keep secrets out of the web build. The review endpoint returns 503 without these bindings. Test verification and unsubscribe with a mailbox you control.

Only verified enrollments store the email, latest counts, language, zone and subscription credentials for recurring delivery. The mail provider processes verification and review messages. Unsubscribe in the tracker or use the email link and confirm removal. If local data is cleared, use the email link to stop the existing enrollment before registering again.

## Updates

Keep the same Pages origin, manifest ID, service-worker scope, Worker URL, VAPID keys and Durable Object bindings. Build every release with NEXT_PUBLIC_PRAYER_PUSH_URL. Existing local storage keys (including iqdi-fardak-v1 and prayertime-settings-v1) are independent of the offline asset cache. Updates reuse notification permission and attempt to renew a missing subscription. Browsers can require a tap for renewal. Clearing site data, reinstalling or changing browser profiles can remove local settings and counts.

## Friday backup reminders

The tracker offers a separate opt-in push every Friday at 09:00 in the time zone selected when enabling it. Disabling prayer-time notifications leaves Friday reminders active if enabled. The reminder opens the tracker backup panel. It stores a push subscription, time zone and language on the Worker. Reports are generated in the browser and can be shared manually or downloaded as a readable text file for later restore. The backup reminder uses the existing Web Push configuration and needs no mail service.

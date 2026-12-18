# Free Tier Handoff (Phase 2 / pre-Phase 3)

## Current state
- Branch: `free-tier` (no commit, no deploy).
- Work is local/uncommitted. Do not run `git restore`, `git checkout`, or `git reset` without explicit approval.

## What is implemented (local)
- Stricter Firestore access for paid coaching content (`nutritionPlans`, `proposedPlans`, `clientFiles`) with matching client query gating to avoid permission-denied listeners/queries for free/expired users.
- `dailyLogs` writes blocked only for expired free users (`isExpiredFreeUser()`); active free/paid/legacy/paid-expired/paused behavior preserved per tests.
- `videos` reads allow admin/active-paid, or authenticated non-expired users only when `freePreview == true`; UI also gates video loading by feature access.
- `askAiCoach` checked against `aa6edf8`: original had no admin/role refusal and treated admins as normal authenticated users (subject to same limit logic). No old admin-refusal behavior to restore.
- `MOCK_GEMINI` guard hardened: mock path runs only when `FUNCTIONS_EMULATOR === 'true'` AND `MOCK_GEMINI === '1'`.
- Frontend emulator connection guard: connects only when `VITE_USE_FIREBASE_EMULATORS === 'true'` and hostname is `localhost`/`127.0.0.1`.
- Added `scripts/seed-emulator.js` for local emulator seeding (idempotent). It now refuses to run unless emulator host env vars are explicitly set to local hosts and requires explicit `SEED_PROJECT`.

## Emulator seed (local only)
Required env vars:
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` (or localhost)
- `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` (or localhost)
- `SEED_PROJECT=<emulator project id>` (explicit; script does not default)

Example:
```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
$env:SEED_PROJECT='coaching-c1e3e'
node scripts/seed-emulator.js
```

## Checks run (passing)
- `node scripts/test-free-tier.js`
- `node scripts/test-nutrition-engine.js`
- `npm test`
- `npm run lint`
- `npm run build`
- `npm run test:rules` (Firestore emulator / JDK 17)

## Still open before release
- Read/review the full `firestore.rules` diff against `aa6edf8` and confirm every rule change is intended (no accidental loss beyond the documented free-tier/access changes).
- Decide/confirm who may read `freePreview` videos. Current rules allow any signed-in, non-expired-free user to read a video doc when `resource.data.freePreview == true` (including active-free users; admins/active-paid can read videos generally). Confirm this is the intended product boundary.
- Complete manual UI test for manual payment confirmation in emulator:
  - `free-active`: create checkout reservation -> admin confirms in Admin panel -> verify `plan:'paid'`, `subscriptionStatus:'active'`, locked sections open, AI cap lifted.
  - `free-expired`: repeat same flow and verify same paid activation result.
- Delete temporary local files after review (do not delete without approval): `firebase.tmp.json`, `tmp-check-c1.cjs`, `tmp-check-users.cjs`, `tmp-seed-accounts.cjs`, `tmp-home-ar.txt`, `tmp-home-snap.txt`, `tmp-snap.txt`, and local `functions/.env.local` if no longer needed.

## Notes
- Manual payment is the active path (Paymob not used for this test).
- Do not test/deploy against production Firebase. No deploys. No commits.

# PROJECT_ARCHITECTURE.md — Elevate with Malek (Coaching-main)

> Single source of truth. Verified against current codebase on 2026-09-08.
> Update 2026-09-09 — Nutrition & Meal Management phase implemented (foods library + structured client plans).
> Update 2026-09-09 — Daily Loops correction: fixed Target/Consumed/Remaining, coach-assigned checkmarks, per-day persistence, Plan/Target/Logs consolidation (no redesign).
> Update 2026-09-09 — Admin responsive fit (CSS-only, `src/styles.css` tail block + `chart-point-row multi` class in `PlanMealBuilder`): client rows stack <600px, plan item rows auto-fit, photo editor 1fr <1020px, video rows reflow <760px, actions/water/wizard clusters wrap, long names/plan text wrap, media capped at container. No business logic, rules, or visual-style changes.
> Rule: do not modify application code when updating this doc — verify from code first.
> Root: `D:\Coaching-main` (no git repo). Main app file `src/App.jsx` ~6560 lines. `src/styles.css` = 5495 lines (admin layout system + responsive-fit work are layout-only).

## 1. Project overview

**What it is:** Bilingual (Arabic default, English) online coaching SPA for "Elevate with Malek" — training + nutrition + weekly check-ins. Public marketing site + authenticated client dashboard + admin backoffice in one React bundle.

**Three experiences in one `view` state (no router):**
- `home` (public): `Hero`, `About`, `Packages`, `Gallery` (transformations), `HowItWorks`, `Footer`, `WhatsAppButton` — `src/App.jsx:1029-1358,5741-5805,931-945`.
- `dashboard` (client): 8 tabs — `overview, tracking, nutrition, progress, training, ai, transformations, profile` — `src/App.jsx:1677-2445,1899-1908`.
- `admin` (role==admin): 10 tabs — `overview, website, clients, subscriptions, nutrition, progress, videos, requests, notifications, settings` — `src/App.jsx:3163-5740,3985-3996`.

**Backend:** Firebase Auth + Firestore + Functions (Node 20) + Firebase Storage rules (effectively unused) + Cloudinary (actual media store) + Gemini `gemini-2.0-flash` via callable + Paymob Accept API (backend ready, frontend not wired) + manual InstaPay/Vodafone receipt flow (active).

**Deploy duality (important):** `firebase.json` (Functions + Hosting `dist` SPA rewrite) exists, but active deploy is Cloudflare Workers/Pages via `wrangler.jsonc` (`name: coachmalek`) + `@cloudflare/vite-plugin` in `vite.config.js`. `package.json` scripts: `dev: vite --host 127.0.0.1`, `build: vite build`, `preview: build && wrangler dev`, `deploy: build && wrangler deploy`, `firebase:deploy: firebase deploy` (stale).

## 2. Tech stack

| Layer | Choice | Evidence |
|---|---|---|
| Frontend | React 19, Vite 6, JSX, no router | `package.json:18-19,23`, `src/main.jsx:1-16`, `src/App.jsx:742-882` view machine |
| Icons | `lucide-react@0.468` | `src/App.jsx:2-41`, `DailyTrackerComponent.jsx:2-13`, `NotificationBell.jsx:2-15` |
| Phone input | `react-international-phone` (active in Checkout) + `react-phone-input-2` + `react-phone-number-input` (installed, unused) | `src/App.jsx:71-72,1494-1504`, `package.json:20-22` |
| Auth/DB/Functions client | `firebase@11.1` modular SDK | `src/firebase.js:1-40` |
| Backend | `firebase-functions@5` v2 `onCall/onRequest`, `firebase-admin@12`, `node-fetch@2` | `functions/package.json:8-12`, `functions/index.js:5-14` |
| Media | Cloudinary unsigned upload (`dok1rwvjy/coaching-uploads`) | `src/cloudinary.js:6-7,16-36` |
| AI | Gemini REST `v1beta/models/gemini-2.0-flash:generateContent` | `functions/index.js:199,321` |
| Payments | Paymob Accept (`INTEGRATION_ID 5774756`, `IFRAME_ID 1059813`) + manual InstaPay/Vodafone | `functions/index.js:20-21`, `src/data/content.js:88-96` |
| i18n | Hand-rolled `LanguageProvider` + `en.json` (~39KB) + `ar.json` (~52KB) | `src/providers/LanguageProvider.jsx`, `src/i18n/` |
| Styling | Single `src/styles.css` (5495 lines), `data-theme` light/dark, logical props for RTL; admin has its own layout system (`.admin-page > .admin-layout` 1400px container `> .admin-header/.admin-nav(scroll strip)/.admin-section > .admin-section-head + .admin-grid` auto-fit `minmax(min(100%,340px),1fr)`); root fixes (minmax(0,..) tracks, min-width:0 children, flex-wrap rows, plan-row flex). Zero color/font/branding changes | `src/App.jsx:785-788`, `src/main.jsx:6` |
| Lint | ESLint 9 + react + react-hooks, ignores `dist,functions,node_modules` | `eslint.config.js` |
| Test | One Node assert script, not wired to npm | `scripts/test-nutrition-engine.js:1-60` |

## 3. Complete folder/file structure

```
D:\Coaching-main\
  index.html              # lang=ar dir=rtl, #root, /src/main.jsx, OG tags
  vite.config.js          # react() + cloudflare() (8 lines)
  wrangler.jsonc          # name coachmalek, SPA fallback, nodejs_compat
  firebase.json           # functions.source=functions runtime nodejs20, hosting.public=dist SPA rewrite
  firestore.rules         # 108 lines, see §7
  storage.rules           # 38 lines, effectively dead (Cloudinary used)
  .env.example            # VITE_FIREBASE_* + VITE_ADMIN_EMAIL only
  .env.local              # real Firebase web keys + VITE_ADMIN_EMAIL=mohamedredaa1999@gmail.com (COMMITTED — rotate if public)
  package.json            # elevate-with-malek 1.0.0
  eslint.config.js
  public/ cover-og.png, fav.png, favicon.ico, instapay-qr.jpg, vodafone-qr.jpg
  dist/                   # build output (also wrangler artifact dist/wrangler.json)
  .wrangler/
  scripts/test-nutrition-engine.js  # node asserts for nutritionEngine
  functions/ index.js (353 lines: 3 exports), package.json
  src/
    main.jsx              # ErrorBoundary > LanguageProvider > AuthProvider > App + styles.css
    App.jsx (6065)        # ~95% of app: helpers + all views + admin + dashboard
    firebase.js (118)     # SDK facade + createPaymobPayment + askAiCoach wrappers
    cloudinary.js (37)    # uploadToCloudinary()
    styles.css (5194)
    providers/AuthProvider.jsx (170)
    providers/LanguageProvider.jsx (39)
    hooks/useFirestoreCollection.js (140) # useCMSContent, usePackageOverrides, usePublicResults, useFirestoreCollection, useStorageUrl
    hooks/useNotifications.js (281)       # createNotification + useNotifications
    hooks/useReveal.js        # scroll-reveal helper for `.reveal` / `.is-visible`
    components/ErrorBoundary.jsx # bilingual crash fallback + retry (no white screen)
    components/DailyTrackerComponent.jsx (~470, Daily Loops: fixed targets + consumed/remaining + coach-assigned checkmarks + per-day persistence)
    components/NotificationBell.jsx (255)
    data/content.js (105)       # packages[3], stats, fallbackTransformations[3], fallbackVideos[3], paymentMethods/Details, contactInfo
    data/referenceFoods.js (174) # MEALS{b,bc,s,l,cf,pw,nt,d}, EXTRAS[9], CALREF[5], PLAN_TEMPLATES[3] — LEGACY history support only (no UI renders hardcoded choices; Daily Loops uses nutritionPlans.meals assigned by admin; foodStore.js remains as legacy log reader)
    utils/nutritionEngine.js (166) # calcTargets, rateBand, basisWeight, targetsMoved, validProfile/Targets, macroHints, macroMismatch, project
    utils/foodStore.js (107)    # getMealOption/ExtraOption, calculateDailyTotals, getAllFoodItems
    utils/dateUtils.js (19)     # formatLocalDate, addLocalDays, recentLocalDateRange
    i18n/en.json, ar.json
    assets/ coachPhoto.jpg, coach.jpg, before1.png/before2.jpg/before3.png, after1.jpg/after2.jpg/after3.png
```

## 4. Architecture overview

```
Browser (React SPA, view=home|dashboard|admin)
  ├─ Firebase Auth (email/pass + Google, email verification for password accounts)
  ├─ Firestore (12 collections, see §8) — onSnapshot live + getDocs one-shot + setDoc/updateDoc/addDoc/deleteDoc
  ├─ Cloud Functions callables: askAiCoach (ACTIVE), createPaymobPayment (ORPHANED), webhook paymobWebhook (READY, needs Paymob dashboard URL)
  ├─ Cloudinary unsigned (ACTIVE media store) — Firebase Storage rules exist but no uploadBytes call site
  ├─ Gemini REST (via askAiCoach only)
  └─ Paymob Accept REST (via createPaymobPayment only)
Hosting: Cloudflare Workers serves dist/ (active). Firebase Hosting config stale. Functions CORS ALLOWED_ORIGINS includes https://coachmalek.mohamedredaa1999.workers.dev + localhost:5173/3000.
```

**State management:** No Redux/router. `LanguageProvider` (outer: `language,dir,t,setLanguage`) > `AuthProvider` (inner: `user,profile,isAdmin,hasActiveSubscription`) > `App` local `useState` machines (`view,dashboardTab,adminTab,theme,selectedPackage,authOpen,checkoutOpen,pendingCheckout,showIntro,activeSection`). Firestore is source of truth. `localStorage: elevate-language, elevate-theme, elevate-admin-read-notifs`.

## 5. Frontend architecture

### 5.1 Entry + shell — `src/main.jsx`, `src/App.jsx:742-882`
- `createRoot(#root).render(<StrictMode><LanguageProvider><AuthProvider><App/></LanguageProvider></AuthProvider>)`.
- `App()` holds all top state. `packageOverrides=usePackageOverrides()`, `cmsImages=useCMSContent()`.
- `goTo(target)` (`790-797`): if `dashboard && !user` → open auth modal, else `setView`. `startCheckout(packageId)` (`801-809`): stash `pendingCheckout` if guest, else open checkout.
- `onNavigate(view,tab)` (`822-826`) — used by `NotificationBell` `actionType:nav_tab`.
- Render switch `834-846`: dashboard vs admin vs `<main><Hero/><About/><Packages/><Gallery/><HowItWorks/></main>` + `<Modal><Checkout/></Modal>` + `<Modal><AuthSection onDashboard/></Modal>` + `<Footer/><WhatsAppButton/><Nav/>` + 2s `<BrandIntro/>` (skipped if `prefers-reduced-motion`).
- Scroll-spy `764-783`: `IntersectionObserver` on `#home,#about,#packages,#gallery` → `activeSection` → `Nav` highlight.
- Theme `785-788`: `documentElement.dataset.theme + localStorage`.

### 5.2 Reusable shell — `src/App.jsx:884-1027`
- `Modal({children,labelledBy,onClose})` (`884-913`): Escape + backdrop click, `body.overflow=hidden`.
- `BrandIntro` (`915-929`), `WhatsAppButton` (`931-945` → `contactInfo.whatsappLink`), `Nav` (`946-1027`): anchor buttons, `NotificationBell` (if user), theme/language toggles, dashboard (if user), admin shield (if isAdmin), signin/signout.

### 5.3 Pricing/promo helpers — `src/App.jsx:77-333`
- `formatEgp(value,language)` (`77-82`): `Intl(ar-EG/en-EG, EGP, 0 decimals)`.
- `getPackageText/Price/DurationMonths/DurationText/isPackageActive/OriginalPrice/calcPackageDiscount/getPackageDiscount` (`91-143`).
- `getActivePackagePromotion` (`145-168`): checks `active,startDate/endDate,subscriberCount/maxSubscribers`, returns null if `discount<=0 && !endDate && !max`.
- `getPackageFriendsOffer` (`170-189`), `formatOfferDate` (`191-196`), `getPromotionCopy/getFriendsOfferCopy` (`198-225`), `getOfferCountdownParts` (`227-244`), `OfferCountdown` (`246-273`), `OfferSubscriberProgress` (`275-292`).
- `createPackageSnapshot(pkg,overrides,t,language)` (`294-321`): immutable `{packageId,packageName,durationMonths,originalPrice,paidPrice,discountPercentage,appliedOffer{type:promotion,...}}` — stored in `checkoutReservations.pricingSnapshot` + `users.purchaseSnapshot` on first confirm.
- `uploadPackageOfferImage(file,packageId)` (`323-333`): image-only check + 60s timeout race → `package-offers/{packageId}`.

### 5.4 Chart/progress helpers — `src/App.jsx:335-711`
- `metricPresets[13]` (`335-349`), `DAILY_ANALYTICS_WINDOW_DAYS=90`, `DAILY_DERIVED_METRIC_TYPES={weight,calories,protein,fat,carbs,water,steps,sleep,cardio,workout}` (`352-363`), `coachMetricPresets` = presets minus derived.
- `normalizeChartPoints/Metric/ProgressChart` (`383-430`) handles legacy `{points,label}` → `{metrics[]}`.
- `getMetricProjection` (`460-512`): linear extrapolation, states `no-goal|insufficient|reached|moving-away|inconsistent|estimate` (needs ≥2 dated points, elapsed ≥7d, sign match, consistency ≥0.55 if ≥3 segs, months ≤60). `getProjectionCopy` (`514-527`) bilingual.
- Daily aggregation: `chunkArray` (`529-535`), `buildDailyLogIds(uid,start,end)` (`537-546` → `${uid}_YYYY-MM-DD`), `toFiniteNumber`, `getDailyLogMetricValue(log,type)` (`554-571`: `morningWeight→weight`, `totals.actual*→cal/prot/fat/carbs`, `waterIntakeLiters,steps,sleepHours,cardioMins,workoutDone→100/0`), `getMetricGoal` (`573-578`), `createMetricFromDailyLogs` (`580-609`), `createDailyAnalyticsChart` (`611-620`), `getCoachAuthoredChart` (`622-629` dedupes daily types), `averageMetric/completionRate/formatPercent/getWeightProgressPercent/createProgressSummary/getMetricTrend` (`631-710`).
- `postureOptions[12]` (`715-728`), `calculateBmrTdee` (`730-738` simplified duplicate of `calcTargets`).

### 5.5 Public sections
- `Hero({cmsImages,onCheckout,t})` (`1029-1118`): `useStorageUrl(cmsImages?.heroImage)` fallback `coachPhoto.jpg`, CTA `startCheckout('momentum')`.
- `About` (`1120-1168`): `useStorageUrl(cmsImages?.aboutImage)`, `stats` from `content.js`.
- `Packages({t,language,onCheckout,overrides})` (`1169-1281`): filters `isPackageActive`, per-second `OfferCountdown` ticker, price/discount/promo/friends UI.
- `Gallery` (`1283-1305`): `usePublicResults(fallbackTransformations)` → `TransformationCard` (`1307-1323`) → `ImagePanel` (`1325-1335`). `HowItWorks` (`1337-1359`).

### 5.6 Checkout — `src/App.jsx:1360-1560`
Props `{language,onClose,overrides,selectedPackage,setSelectedPackage,t}`. State `method='instapay',notes,name,phone,receipt,status,submitted,submitting,submitError,now(1s)`.
- `availablePackages` filter active, fallback all. `pricingSnapshot=createPackageSnapshot(...)`.
- `submitReservation` (`1388-1445`): validate phone digits ≥11 → `checkout.phoneInvalid`; require receipt → `checkout.receiptRequired`; `uploadToCloudinary(receipt,'image','receipts')`; `fullContact='+'+phone`; `addDoc(checkoutReservations,{name,contact,userId:uid|null,packageId,pricingSnapshot:{...snapshot,subscriptionDate:serverTimestamp()},paymentMethod,notes,receiptPath,status:'pending',createdAt})`; `createNotification({id:'payment_'+resId,type:receipt?'receipt':'payment',recipientType:'admin',actionTarget:'subscriptions',createdBy:uid||'guest'})`.
- UI: package `<select>`, `PhoneInput(defaultCountry=eg)`, `paymentMethods.map` radio + `paymentDetails[method].value/qr`, `accept=image/*`, notes.

### 5.7 Auth — `src/App.jsx:1563-1675`, `src/providers/AuthProvider.jsx`
- `AuthSection({onDashboard,setOpen,t})`: `mode login|signup`, `form{name,email,password}`, `friendlyAuthError` maps `invalidCredential/invalidEmail/emailInUse/weakPassword/tooManyRequests/unauthorizedDomain/popupClosed/network` → `t('auth.errors.*')`. `handleSubmit/handleForgotPassword/handleGoogle`. Auto-close on `auth.user`.
- `AuthProvider`: `VITE_ADMIN_EMAIL` (single or comma-separated list) → `isAdminEmail` set lookup. `ensureUserProfile(firebaseUser,displayName)` (`29-72`) creates/merges `users/{uid} {email,displayName,photoURL,role:admin|client,subscriptionStatus:active|pending,packageId:'momentum',updatedAt,createdAt?}` + `createNotification(new_client_uid→admin/clients)` for new non-admin. Context exposes `user,profile,loading,authError,configured,isAdmin(role==admin),hasActiveSubscription(status==active),refreshProfile,login,signup(+updateProfile+sendEmailVerification),resendVerification,resetPassword,loginWithGoogle,logout`.

## 6. Backend architecture — `functions/index.js` (353 lines, Node 20)

Globals: `INTEGRATION_ID=5774756, IFRAME_ID=1059813, PAYMOB_BASE=https://accept.paymob.com/api`, `ALLOWED_ORIGINS=[workers.dev, localhost:5173, 127.0.0.1:5173, localhost:3000]`, secrets `PAYMOB_API_KEY, PAYMOB_HMAC_SECRET, GEMINI_API_KEY`, `db=admin.firestore()`.

### 6.1 `createPaymobPayment` onCall (`93-112`, helper `33-91`)
Input `{amountEgp>0,packageId,name,email,phone,reservationId}`. Flow: validate amount → `merchantOrderId=${reservationId||Date.now()}-${packageId||package}` → `POST /auth/tokens` → `POST /ecommerce/orders {amount_cents=round(amountEgp*100), EGP, merchant_order_id}` → split name → `POST /acceptance/payment_keys {expiration 3600, billing_data (mostly NA, city Cairo country EG), integration_id}` → return `{iframeUrl: .../iframes/1059813?payment_token=..., merchantOrderId}`. No `request.auth` check. Errors: `invalid-argument` + `internal` ×3. **Zero frontend call sites** (`src/firebase.js:60-65` exports it, never called).

### 6.2 `paymobWebhook` onRequest (`150-193`, HMAC `114-148`)
Input `?hmac + body.obj||body`. Verifies 24-field `HMAC_FIELDS` SHA512 concat (strict `===`). On fail `401`. On pass: `success`, `merchantOrderId=order.merchant_order_id`, `reservationId=split('-')[0]` → `checkoutReservations/{id}.update({status:confirmed|payment_failed,paymobTransactionId,updatedAt})` → if success + `userId`: `users/{userId}.update({subscriptionStatus:active,updatedAt})` → `200 OK`. Does NOT replicate manual-confirm enrichment (`packageId,purchaseSnapshot,promotion increment`).

### 6.3 `askAiCoach` onCall (`209-353`)
Constants `DEFAULT_DAILY_LIMIT=10, GEMINI_MODEL=gemini-2.0-flash`. Input: authed `uid` + `prompt 1..500 chars`. Guards: `unauthenticated`, `invalid-argument` ×2, `failed-precondition` if no key (reads `GEMINI_API_KEY.value()||process.env.GEMINI_API_KEY`).
- Atomic `runTransaction(aiUsage/{uid})`: read `{dailyLimit??10,questionsUsed??0,date,lastRequestTime??0}`; throttle `<3000ms → resource-exhausted`; rollover if `date!=today`; if `used>=limit` return `{allowed:false}` (no write); else `used+1 + set({userId,date,questionsUsed,dailyLimit,lastRequestTime,updatedAt},merge)` → `{allowed:true,remaining,dailyLimit}`.
- If denied → `{allowed:false,reply:limit message,remaining:0}`.
- Context (best-effort): `dailyLogs/{uid}_{today} + nutritionPlans/{uid}` → `contextInfo` (targets body, water, totals, meals[] — note writer now uses `mealPicks/extras`, so `meals` usually empty).
- Gemini: `POST .../gemini-2.0-flash:generateContent?key=... {contents:[{role:user,parts:[{text:systemContext+\n\nClient Question}]}]}` where system = "Coach Malek's AI ... under 150 words ... + [Client Current Context]". Returns `{allowed:true,reply:trimmed,remaining,dailyLimit}`. Quota consumed before Gemini call (failed calls still count).

## 7. Firebase/Firestore architecture

### 7.1 Client facade — `src/firebase.js`
Config from `VITE_FIREBASE_*`. `hasFirebaseConfig=every(Boolean)`; if false all `app/auth/db/storage/functions=null` (degraded mode). Re-exports auth/firestore/storage/functions helpers + `googleProvider` + `createPaymobPayment(payload)→callable` + `askAiCoach(payload)→callable` + `ensureFirebase()`.

### 7.2 Firestore rules — `firestore.rules` (108 lines)
Helpers `signedIn(), isAdmin()=exists+get(users/uid).role==admin` (2 reads per check).
- `users/{uid}`: read self|admin, create self, delete admin; update admin-unrestricted, self-only when role/subscriptionStatus/packageId are unchanged (pass 6: clients cannot self-approve or self-assign packages; onboarding/profile/ensureUserProfile merges never touch those fields, verified by audit).
- `aiUsage/{uid}`: read self|admin, write admin-only — OK because function uses Admin SDK; admin UI `setDoc(aiUsage,{dailyLimit})` works, user cannot self-write.
- `packages/{id}`: read all, write admin — matches `usePackageOverrides` + `savePackage/increment`.
- `transformations/{id}`: read all, write admin — matches public gallery.
- `clientTransformations/{uid}`: read owner|admin, CUD admin — matches.
- `videos/{id}`: read signedIn, write admin — matches package-gated training.
- `nutritionPlans/{planId}`: read owner|admin, CUD admin — matches admin-only authoring. Schema (phase 2026-09-09): `{body (legacy preserved), meals:[{id,title,type:meal|drink,notes,items:[{id,foodId,name,quantity,unit,calories,protein,carbs,fats}]}], updatedAt}`. Dashboard live `onSnapshot` so prepared plans appear immediately after approval.
- `progressCharts/{chartId}`: read owner|admin, CUD admin — coach metrics.
- `foods/{foodId}` (NEW 2026-09-09): read signedIn, write admin — global food/meal library `{name,category:meal|drink|snack|ingredient,quantity,unit,ingredients,calories,protein,carbs,fats,createdAt,updatedAt}` managed in Admin nutrition tab only.
- `progress/{entryId}`: read admin|owner(`resource.data.userId`), create/update if `request.resource.userId==uid`, delete admin — no active writer UI (admin reads only).
- `checkoutReservations/{id}`: create if `auth!=null && userId==uid`, RUD admin — **guest create rejected** (code sends `userId:null` for guests), client cannot read own status.
- `dailyLogs/{id}`: read admin|owner, create/update owner (`userId==uid`), delete admin — matches `${uid}_${date}` + `where(documentId in ids)` chunks.
- `proposedPlans/{id}`: read admin|owner, create owner, UD admin — matches propose→approve flow.
- `notifications/{id}`: read admin|(all|client+recipientId==uid) plus `resource == null` guard (required — idempotent creators pre-read the doc; without it reads of missing docs errored and every auto notification silently failed, leaving the collection empty in production), create admin|(signedIn+to admin+createdBy==uid)|(to admin+createdBy==guest), update admin|owner-limited, delete admin.
- `clientFiles/{fileId}` (pass 8): read admin|owner(`clientId==uid`), CUD admin-only — admin uploads/manages via client SDK, client subscribes `where clientId==uid` (per-doc enforcement, no cross-client reads).
- **MISSING: `websiteCMS/*`, `systemSettings/*` → default DENY.** `useCMSContent` read + `setDoc(websiteCMS/images)` + `setDoc(systemSettings/aiConfig)` will `permission-denied`. Needs `match /websiteCMS/{d}{read:true,write:isAdmin}` + `match /systemSettings/{d}{read:signedIn,write:isAdmin}` (or similar).

### 7.3 Storage rules — `storage.rules` (38 lines)
- `public/**`: read all, write admin (unused — no code path).
- `videos/**`: read signedIn, write admin (writes go to Cloudinary `videos/`, reads short-circuit https URLs — rule dead).
- `clients/{uid}/**`: read/write owner|admin (writes go to Cloudinary `clients/{id}/` — rule dead).
- `receipts/**`: `write: size<5MB && image/*` **without `signedIn()`**, `read:isAdmin` — public can spam if Storage were used; currently bypassed via Cloudinary `receipts/`.
- Conclusion: Storage is vestigial. Either delete or fix `receipts` auth if re-enabling. `useStorageUrl` (`useFirestoreCollection.js:111-140`) passthroughs `https?://|/|data:|blob:` and only does `getDownloadURL(ref(storage,path))` for bare paths.

## 8. Database/collection map

| Collection | Doc ID | Writer | Reader | Key fields |
|---|---|---|---|---|
| `users` | `uid` | `ensureUserProfile` (self), admin `setDoc/updateDoc/deleteDoc`, webhook `update active` | self\|admin | `email,displayName,photoURL,role,subscriptionStatus(pending|active|paused),accountApproved,packageId,onboardingCompleted,gender,age,height,weight,targetWeight,activityLevel,mainGoal,calculatedTdee,targetCaloriesMin/Max,targetProteinMin/Max,postureConditions,assessmentFrontPhoto,assessmentSidePhoto,boostTrialAssessment,purchaseSnapshot...` |
| `aiUsage` | `uid` | function txn + admin `setDoc{dailyLimit}` (`App.jsx:4442`) | self\|admin | `userId,date,questionsUsed,dailyLimit,lastRequestTime,updatedAt` |
| `packages` | `foundation|momentum|ascension` (+ overrides) | admin `setDoc` full object + `update increment promotion.subscriberCount` | public | `price,originalPrice,durationMonths,isActive,isManualDiscount,manualDiscount,promotion{active,discountPercentage,startDate,endDate,maxSubscribers,subscriberCount},friendsOffer{active,friendsCount,discountPercentage,startDate,endDate,giftText,tshirtImageUrl},translations{en,ar},updatedAt` |
| `transformations` | `result1|2|3` | admin `setDoc/deleteDoc` | public | `caption,beforePath,afterPath(Cloudinary https or bundled import),updatedAt` |
| `clientTransformations` | `uid` | admin only | owner\|admin | `userId,clientName,caption,beforePath,afterPath,updatedAt` |
| `videos` | auto-ID | admin `addDoc/deleteDoc` | signedIn (filtered by `packageId`) | `title,category,duration,packageId,storagePath(Cloudinary https),createdAt` |
| `nutritionPlans` | `uid` | admin `setDoc/deleteDoc` (+ approve copies `proposedBody`, preserves `meals`) | owner\|admin (live `onSnapshot` in Dashboard) | `body (legacy preserved), meals:[{id,title,type,notes,items:[{foodId,name,quantity,unit,calories,protein,carbs,fats}]}],updatedAt` |
| `foods` | auto-ID | admin `addDoc/updateDoc/deleteDoc` via `FoodLibraryManager` | signedIn | `name,category,quantity,unit,ingredients,calories,protein,carbs,fats,createdAt,updatedAt` |
| `progressCharts` | `uid` | admin `setDoc({clientId,clientName,title,metrics:[{id,type,label,unit,color,direction,goal,points:[{date,value,note}]}]},merge)` | owner\|admin | see left |
| `progress` | auto-ID | none (legacy) | admin query `where userId==id`, owner per rules | `userId,...` |
| `checkoutReservations` | auto-ID | client `addDoc{pending}` + admin `update confirmed|rejected|delete` + webhook `update confirmed|payment_failed` | admin only | `name,contact,userId,packageId,pricingSnapshot{+subscriptionDate},paymentMethod,notes,receiptPath(https),status,createdAt,confirmedAt,paymobTransactionId?` |
| `dailyLogs` | `${uid}_YYYY-MM-DD` | owner `setDoc merge`, admin read | owner\|admin | `userId,date,waterCups,waterIntakeLiters,waterGoalLiters=3,completedItems{mealId__itemId:true},consumed{calories,protein,carbs,fats,waterCups},targetsSnapshot{calories,protein,waterCups},morningWeight,sleepHours,cardioMins,workoutDone,workoutNotes,notes,totals{plannedCalories,actualCalories,plannedProtein,actualProtein,actualFat,actualCarbs,adherencePercentage},updatedAt` + LEGACY preserved `mealPicks,extras,steps,survey` (merge-preserved history, no longer written by UI) |
| `proposedPlans` | auto-ID | client `addDoc{pending}` + admin `update approved|rejected` (+ on approve `setDoc nutritionPlans`) | owner\|admin | `userId,userName,body|proposedBody,status,createdAt` |
| `clientFiles` | auto-ID | admin `addDoc/deleteDoc` only (client has no write UI) | admin all; client `where clientId==uid` (per-doc rule) | `clientId,title,description,kind:image\|video\|pdf,fileName,mimeType,sizeBytes,url,resourceType,createdBy,createdAt,updatedAt` |
| `aiChatMessages` | auto-ID | backend `askAiCoach` via Admin SDK only (user msg pre-call, assistant post-reply) | admin all; client `where userId==uid` (per-doc rule) | `userId,chatId,date:YYYY-MM-DD,role:user\|assistant,text,createdAt` |
| `aiChats` | auto-ID | backend via Admin SDK only (create on first message, bump per turn, one-time legacy migration) | admin all; client `where userId==uid` (per-doc rule) | `userId,title,messageCount,createdAt,updatedAt` |
| `notifications` | auto-ID or `payment_*|proposed_plan_*|new_client_*` | `createNotification` (idempotent if `id`) | admin all; client `where all` + `where client+uid` | `type,title,body,recipientType(all|client|admin),recipientId,priority,actionType(none|nav_tab|url),actionTarget,expiresAt,createdBy,read,readBy[],createdAt,updatedAt` |
| `websiteCMS` | `images` | admin `setDoc{heroImage,aboutImage}` | `onSnapshot` (NO RULE → denied) | `heroImage,aboutImage(https),updatedAt` |
| `systemSettings` | `aiConfig` | admin `setDoc{globalDailyLimit}` | none (NO RULE + backend ignores) | `globalDailyLimit` (dead) |

## 9. Major feature map

| Feature | Entry | Firestore | Functions/Media | Status |
|---|---|---|---|---|
| Marketing + packages/offers | `Packages` + helpers `77-333` | `packages` overrides live | — | Active |
| Manual checkout (InstaPay/Vodafone) | `Checkout 1360-1560` | `checkoutReservations add pending` + `notifications payment_*→admin` | Cloudinary `receipts/` | Active |
| Paymob card checkout | none (CSS `.paymob-iframe` orphan) | webhook updates reservation+user | `createPaymobPayment`+`paymobWebhook` | Backend ready, frontend disconnected |
| Auth + onboarding | `AuthSection 1581-1675` + `OnboardingWizard 5808-6065` | `users` ensure/merge + `setDoc onboarding` | `sendEmailVerification`, Google popup | Active |
| Client overview | `Dashboard overview 1987-2066` | derived targets + dailyLogs | `calcTargets/basisWeight` | Active |
| Daily tracking (Daily Loops — single daily experience) | `DailyTrackerComponent` + `tracking tab` (receives `assignedMeals` live; self-subscribes for admin read-only) | `dailyLogs/{uid}_{date} get/set merge` + `nutritionPlans/{uid} onSnapshot` (choices) | Fixed targets (profile `targetCaloriesMin/ProteinMin`, water 12 cups) → consumed (checked items + water) → remaining; per-day zero start, refresh-safe | Active (corrected 2026-09-09; no hardcoded MEALS/EXTRAS; empty state when unassigned) |
| Nutrition plan reference + proposals | `nutrition tab` (plan reference + `Log Today` link to Daily Loops; duplicate target cards removed 2026-09-09 — targets live only in Daily Loops + overview ranges) + `AssignedPlanMeals` | `nutritionPlans onSnapshot` + `proposedPlans add` + notif `proposed_plan_*` | structured `meals[]` by meal/drink + legacy `body` preserved | Active |
| Food library (admin, PRIMARY) | `FoodLibraryManager` in Plans tab only | `foods` CRUD (admin-only write) | — | Active (2026-09-09) |
| Client plan assignment (admin, PRIMARY) | `PlanMealBuilder` in Plans tab (full creation) + same component reused in client file (client-specific changes, same `saveNutritionPlan` flow) + client viewer (`AssignedPlanMeals` reader + targets) | `nutritionPlans/{uid} {body,meals}` — works for pending clients before approval | Dashboard `onSnapshot` shows immediately after `active` | Active (2026-09-09, consolidated pass 5: one flow, viewer + editor, no second system) |
| Packages (admin, PRIMARY: Packages and Subscriptions) | single `PackageEditor` (basics, pricing/discount, disclosed promotion + friends offer, translations, save) + reservations list | `packages/*` via `savePackage/selectPackage`; history via `checkoutReservations` + `purchaseSnapshot` (untouched) | Cloudinary `package-offers/` | Active (consolidated pass 5: Website CMS Packages sub-tab is summary + jump only, no duplicate form) |
| Progress + projections | `progress tab 2228-2308` + `ProgressChart 2555-2598/ProgressSummaryCards 2599-2692/ProgressMetricCard 2693-2818` | `dailyLogs 90d IN query` + `progressCharts onSnapshot` | `createDailyAnalyticsChart/getCoachAuthoredChart/createProgressSummary/getMetricProjection` | Active |
| Training videos | `training tab 2352-2391` + `VideoRow 2446-2490` | `videos` (fallbackVideos if empty) | Cloudinary `videos/` (video resource), `useStorageUrl` | Active |
| AI coach chat | `ai tab 2163-2222`, `handleSendAiPrompt 1856-1887` | `aiUsage` (local only, admin writes limit) | `askAiCoach` callable + Gemini | Active |
| Transformations (client) | `transformations tab 2309-2351` | `clientTransformations onSnapshot` | Cloudinary `clients/{id}/` | Active |
| Client files & media (pass 8) | one shared `ClientFilesSection`: admin client-file `files` detail tab (upload + delete) + client dashboard `files` tab (view only) | `clientFiles` (admin CUD; client `where clientId==uid` live) | existing unsigned Cloudinary (`clients/{uid}/files`, image/video/auto) | Active |
| Profile edit | `profile tab 2392-2445` | `setDoc users merge` | — | Active |
| Admin CMS/website | `website tab` (home/about/media/transformations + package SUMMARY with jump to Subscriptions) + `ResultSlotEditor 2819-2864` | `websiteCMS/images`, `transformations/result*` (package docs only edited in Subscriptions) | Cloudinary `cms/,transformations/,package-offers/` | Partial (text forms fake-save, see §17) |
| Admin clients/subscriptions | `clients tab 4124+`, `ClientSubscriptionDetailSection 2865-3096`, `ReservationRow 2491-2554` | `users get/update/delete`, `checkoutReservations`, `progressCharts`, `nutritionPlans`, `dailyLogs` read | `increment promotion.subscriberCount` | Active |
| Admin nutrition/progress/videos | `nutrition/progress/videos tabs` | `nutritionPlans/progressCharts/videos/proposedPlans` | Cloudinary video/image | Active |
| Admin requests inbox | `requests tab` (derived `res-*|plan-*|client-*` + localStorage read flags) | `checkoutReservations + proposedPlans` | — | Active but dual-system (see §17) |
| Admin notifications | `notifications tab 3313-3355` + `NotificationBell 76-255` | `notifications add/query` | — | Active (broadcast `all` or direct `client`) |
| Admin AI limits | `aiCoach form 4442` + `settings 5378` | `aiUsage/{uid}.dailyLimit` + `systemSettings/aiConfig` | function ignores global | Half-dead |

## 10. Admin system — `src/App.jsx:3163-5740`

Guard `if(!isAdmin) guard-panel 3998-4008` (UI only; real enforcement is `firestore.rules:isAdmin()`).
State `3168-3311`: `websiteTab,heroFile/aboutFile,selectedClientId,clientDetailTab,clients[],reservations[],expandedClient,clientProgress{},liveResults,videoForm,packageForm,nutritionForm,chartForm,adminVideos,adminProposedPlans,newNotif{...}`.
Load `3373-3396`: `getDocs(users,checkoutReservations,videos,proposedPlans)` (clients sorted by `createdAt.seconds desc`).
Writes: `websiteCMS/images` (`3190,3216`), `packages/{id}` full promo/friends/translations (`3676`) + `increment subscriberCount` on confirm (`3504`), `transformations/result*` (`3555/3567`), `clientTransformations/{uid}` (`3599/3616`), `videos add/delete` (`3629/3651`), `nutritionPlans/{id}` (`3764/3775` + approve `3417`), `progressCharts/{id}` (`3870`), `users/{id} {active|paused,packageId,...}` (`3891/3897/4231/2909`), `checkoutReservations/{id} {confirmed+pricingSnapshot+confirmedAt|rejected|delete}` (`3462/3513/3520`), `proposedPlans/{id} {approved|rejected}` (`3417/3439`), `aiUsage/{id} {dailyLimit}` (`4442`), `systemSettings/aiConfig` (`5378`), `notifications` broadcast/direct (`3313-3355`).
`confirmReservation 3454-3509`: rebuild `purchaseSnapshot` if missing, first-purchase-only `purchasedPackage*` enrichment, promo increment if `maxSubscribers`. Client detail `detailTabs[11]` (`4148-4159`): `overview,subscription,profile,nutrition,dailyTracking(readOnly DailyTracker),progress,beforeAfter,workout(DEAD — no render),aiCoach,subscription,requests,activity`.
Derived inbox `3947-3981` + `localStorage elevate-admin-read-notifs 3929` is SEPARATE from Firestore `notifications`.

## 11. Client system — `src/App.jsx:1677-2445`

Gating: (1) `needsVerification` → verify panel + resend, (2) `!accountApproved && !isAdmin` → account-pending panel, (3) `!hasActiveSubscription && !isAdmin` → payment panel (own latest reservation: pending → under-review note, else package CTA to home#packages), (4) `!onboardingCompleted` → OnboardingWizard (Landing/Onboarding, only after subscription approval), (5) tabs = Assessment. Legacy docs without `accountApproved` count as approved only if already `active`. Assessment collections (`nutritionPlans`, `videos`, `progressCharts`, `clientTransformations`) additionally require `subscriptionStatus == 'active'` in rules.
Subscriptions: `useFirestoreCollection(videos,fallbackVideos,24)` filtered `!packageId||==profile.packageId`; `getDoc(nutritionPlans/uid)`; `onSnapshot(progressCharts/uid,clientTransformations/uid)`; `buildDailyLogIds+chunkArray(30)+query(dailyLogs,where(documentId in ids))` multi-`onSnapshot` merged sorted (`1768-1790`).
Derived: `weightLogs→basisWeight→calcTargets({sex,age,ht,w:basis||weight,act,gw})`, `targetsMoved` staleness, `dailyAnalyticsChart/coachAuthoredChart/progressSummary`.
Actions: `handleSubmitProposedPlan 1820-1853` (`proposedPlans pending` + admin notif), `handleSendAiPrompt 1856-1887` (`askAiCoach({prompt})` → `aiMessages[{user|assistant}]` + `aiUsage{remaining}`), `handleResend 1889-1897`.
`OnboardingWizard` (4 steps: profile→posture→boost→summary+assessment-photos): own `calculateBmrTdee` + `delta -500|+300|0`, `mid round((tdee+delta)/50)*50 floor1200`, `protein 1.8/2.2*targetWeight` — DIVERGES from `calcTargets` (`8.25*w`, BMR floor 1250, protein 2.0/2.2). Step 4 requires front + side photos (image type, ≤5MB, blob preview, replace support); finish uploads new files to Cloudinary `clients/{uid}/assessment` then saves. Saves `onboardingCompleted,gender,age,height,weight,targetWeight,activityLevel,mainGoal,calculatedTdee,targetCaloriesMin/Max,targetProteinMin/Max,postureConditions,assessmentFrontPhoto,assessmentSidePhoto,boostTrialAssessment`.

## 12. Important data flows

**Signup → Assessment:** register → `users{pending, accountApproved:false}` + `new_client` admin notif → account panel → admin `approveAccount` (+ client notif to choose package) → payment panel (package CTA or under-review note from own latest reservation) → pay → admin `confirmReservation`/`activateClient` (cascade `accountApproved:true`, no re-entry) → `OnboardingWizard` (photos → `assessmentFrontPhoto/SidePhoto`) → tabs = Assessment. Admin can open/prepare the file at any stage; prepared data appears immediately on activation.

**Daily log (Daily Loops, corrected 2026-09-09):** `DailyTrackerComponent` loads `nutritionPlans/{uid}.meals` (coach-assigned choices; empty state if none — never hardcoded) + `getDoc(dailyLogs uid_date)` → hydrate `completedItems{},waterCups(0 for new day),metrics,notes` → targets fixed from `profile.targetCaloriesMin/ProteinMin` + water 12 cups → consumed = checked items + water → remaining = max(0,target-consumed), UI updates on check → `setDoc merge {completedItems,consumed,targetsSnapshot,totals{planned=targets,actual=consumed,adherence%},waterGoal 3.0,metrics,notes,updatedAt}` (legacy `mealPicks/extras` merge-preserved, not written) → `onLogSaved(date)` → dashboard `dailyLogs onSnapshot` → `dailyAnalyticsChart+progressSummary+basisWeight→calcTargets`. Refresh restores same-day doc; new dates start at zero; history preserved per date.

**Proposal:** `Dashboard nutrition form → addDoc proposedPlans pending + notif proposed_plan_id→admin(requests)` → admin `requests tab → approve(setDoc nutritionPlans{body}+update proposed approved) | reject`.

**Video:** `Admin saveVideo(uploadToCloudinary video/videos→addDoc videos{title,category,duration,packageId,storagePath:URL})` → client `training tab filter packageId → VideoRow(useStorageUrl passthrough URL, nodownload+watermark)`.

**Photos:** `Admin ResultSlotEditor(upload before/after→transformations/)→setDoc transformations/result*` → `Gallery usePublicResults 3×onSnapshot` (never touches private). `ClientPhotoEditor(upload→clients/{id}/)→setDoc clientTransformations/{uid}` → `transformations tab onSnapshot`.

**Notifications:** `createNotification({id?→getDoc idempotency→setDoc:addDoc}, payload{read:false,readBy:[]})` → admin `onSnapshot(all)`; client `onSnapshot(where all)+onSnapshot(where client+uid)` merged → `NotificationBell` badge/dropdown → `markAsRead(all:arrayUnion readBy|client:read:true)` + `onNavigate(view,tab)|window.open(url)`; admin `deleteNotification`. Admin inbox derived list + localStorage is parallel universe (mark-read there does not touch Firestore).

**AI:** `Dashboard ai input→askAiCoach({prompt})→function txn aiUsage(+1, 3s throttle, 10/d)→fetch dailyLogs+nutritionPlans context→Gemini→{reply,remaining}` → chat append + quota label.

**Paymob (designed, not wired):** `Checkout would addDoc→createPaymobPayment({amountEgp=paidPrice,reservationId,...})→iframeUrl embed→user pays→paymobWebhook(HMAC→reservation confirmed + user active)`. Currently only manual receipt path runs.

## 13. AI system

- Frontend `App.jsx:1856-1887,2163-2222`: optimistic user msg, `askAiCoach` callable (`src/firebase.js:67-72`), quota `{remaining:10,dailyLimit:10}` local, disable if `remaining<=0`, catch → `dashboard.ai.errorReply`.
- Backend `functions/index.js:198-353`: auth+length validation, atomic `aiUsage` txn (3s + 10/d + rollover), context fetch (plan body + water/totals/meals — schema drift: writer uses `mealPicks/extras`), Gemini `gemini-2.0-flash` ≤150 words personalized, quota consumed pre-call.
- Admin: per-client `aiUsage/{uid}.dailyLimit` (`4442`) effective; global `systemSettings/aiConfig.globalDailyLimit` (`5378`) dead (no rule, backend hardcodes 10).
- Rules: `aiUsage` read self|admin, write admin-only (function bypasses via Admin SDK).

## 14. Media/file system

- **Cloudinary is truth.** `src/cloudinary.js:uploadToCloudinary(file,resourceType,folder)` unsigned `dok1rwvjy/coaching-uploads` → `secure_url`. Folders: `receipts/` (checkout), `cms/` (hero/about), `transformations/` (public slots), `clients/{id}/` (private), `videos/` (`video` resourceType), `package-offers/{id}/` (gift, 60s race).
- **Firebase Storage unused.** No `uploadBytes` call site; only `getDownloadURL(ref(storage,path))` fallback in `useStorageUrl` for bare paths. `fallbackVideos storagePath videos/*.mp4` would resolve via Storage if files existed, but admin saves Cloudinary https URLs (passthrough). `receiptPath/heroImage/beforePath/storagePath/tshirtImageUrl` all store https URLs (misnamed `*Path`).
- `useStorageUrl(path)` (`111-140`): `https?://|/|data:|blob:` → as-is; else lazy `getDownloadURL`. Handles bundled imports (root-relative), `/public/*.jpg` QRs, Cloudinary URLs.

## 15. Localization

- `src/providers/LanguageProvider.jsx:12-34`: `localStorage elevate-language||en`, `dictionaries{ar,en}`, `dir=meta.dir`, sets `documentElement.lang/dir`, `t(path,fallback=path)` via `getNested` (returns arrays/objects raw for `hero.markers,how.items`).
- `src/i18n/en.json` (~39KB) / `ar.json` (~52KB): mirrored `meta{language,dir:ltr|rtl},nav,hero,about{stats},packages{items{foundation,momentum,ascension}},gallery,how,checkout,auth{errors},onboarding{postures[12],activityLevels[4],goals,obstacles},aiCoach,notifications,dashboard{tabs,verify,pending,overview,ai,tracking,progress,transformations,training},admin{nav[10],overview,websiteMgmt,clientMgmt{detailTabs[11]},requestsInbox,notificationsCenter,aiAdmin,packages,chart,videos,gallery},footer`.
- RTL: `index.html lang=ar dir=rtl` default, `App shell data-dir={dir}`, CSS logical props + `.logical-arrow/.logical-chevron` flip, `formatEgp/formatChartValue` switch `ar-EG/en-EG`, `NotificationBell` dates `ar-EG/en-US`.

## 16. Responsive/UI architecture

- Single `src/styles.css` (5194 lines): `data-theme=light|dark` (`App 785-788` + `localStorage elevate-theme`), `data-dir` RTL, header/nav/cards/modals/dropdowns, package accents `sage|brass|plum`, `popular-badge/discount-badge/offer-countdown/meter`, SVG `ProgressChart`, `whatsapp-fab`, `brand-intro` splash, `.paymob-iframe` (dead).
- No CSS framework, no router transitions. `Modal` locks scroll. `IntersectionObserver` reveals + scroll-spy. Per-second `now` tickers for countdowns. `NotificationBell` outside-click/Escape close, `99+` badge.

## 17. Security model

- Auth: Firebase email/pass (verification enforced for password accounts in Dashboard gate; Google bypasses) + Google popup. `VITE_ADMIN_EMAIL` forces `role:admin` on every login (`AuthProvider 62`).
- Authorization: UI gates (`isAdmin`, `hasActiveSubscription`, verification, onboarding) + `firestore.rules` owner|admin checks + `isAdmin()` double-read helper. Storage rules owner|admin (dead paths) + open `receipts` write (latent).
- Functions: `askAiCoach` authed + validated + transactional; `createPaymobPayment` **no auth** (CORS only); `paymobWebhook` HMAC (strict `===`, not timing-safe) + Admin SDK bypass.
- Media: unsigned Cloudinary preset — anyone with `dok1rwvjy/coaching-uploads` can upload; no server validation of receipts/photos/videos. Video `nodownload/watermark` trivially bypassed (direct URL).
- PII: admin loads entire `users` collection client-side (`getDocs 3373`); relies on rules. `.env.local` with real web keys is committed — web keys are public by design, but rotate if repo becomes public + move to `.env` gitignore.
- Notifications: guest can only create `to admin+createdBy==guest`; client read limited to `all|own`; update limited to `read/readBy` diff; delete admin-only.

## 18. Known issues / technical debt (do not fix per task — for future work)

1. **Critical rules gaps:** `websiteCMS`, `systemSettings` have no `match` → CMS hero/about + global AI limit writes/reads fail `permission-denied`. Add matches.
2. **Guest checkout broken:** `checkoutReservations.create` requires `userId==uid`, but code sends `null` for guests → rejected. Either force auth before checkout or add guest rule + `createdBy==guest` + rate limit.
3. **Client cannot read own reservation:** `read:isAdmin` only — user gets no live `pending→confirmed` status. Add owner-read.
4. **Receipts storage rule open:** `write` lacks `signedIn()` + owner check (currently unused, but fix if re-enabling).
5. **Paymob half-wired:** callable + webhook ready, zero UI. Webhook lacks `packageId/purchaseSnapshot/promotion increment` enrichment (manual confirm does). `increment` + double-click confirm races (no txn, stale `status` check, no decrement on reject/delete).
6. **Dual notification systems:** Firestore `notifications` (Bell) vs derived inbox + `localStorage elevate-admin-read-notifs` (Admin requests). Mark-read in one does not affect other. Client `markAsRead` sets global `read:true` for direct `client` notifs (one client's read clears for shared? — should use `readBy` like `all`). Admin `query(notifications)` unbounded.
7. **Contact `++20...`:** `Checkout 1407 '+'+phone` where `PhoneInput` already returns `+20...`; validation `digits<11` counts country code (fragile non-EG). `receipt?'receipt':'payment'` dead ternary (receipt required). No size/type check beyond `accept`.
8. **Onboarding divergence:** `OnboardingWizard delta -500|+300` vs `calcTargets 8.25*w`, floor 1200 vs 1250, protein 1.8 vs 2.0, inputs allow age 15 vs `validProfile>=18`. `validProfile/validTargets/rateBand/macroHints/project` unused in UI (only script test).
9. **AI context drift (narrowed 2026-09-09):** function expects `dailyLogs.meals[]/waterGoalLiters/totals` but writer stores `completedItems/consumed/targetsSnapshot/totals` (legacy `mealPicks/extras` merge-preserved for history); `meals[]` still absent so that context branch stays empty. `totals` + `nutritionPlans.body` context still flows. Quota consumed pre-Gemini (failed calls count). Frontend quota hardcoded 10, never reads `aiUsage/systemSettings`, no reset timer.
10. **Video gating flat:** exact `packageId` match — higher tiers cannot see lower-tier videos. `fallbackVideos` kept when collection empty (cannot intentionally empty gallery/videos — `useFirestoreCollection 93`). `saveVideo/saveResultSlot` missing `catch` (silent fail/empty docs). Transformation captions hardcoded English in `content.js`.
11. **Admin form duplication/drift:** package editor duplicated `website.packages 4695-4936` vs `subscriptions 4967-5155`; `nutritionForm/chartForm` shared list+detail (stale status); `aiCoach/settings` forms never load existing values; hero/about text forms fake-save (`setStatus saved`, no write); `workout` detail tab has no render; `handleFinish` no `finally` (stuck `saving` on fail); `normalizeChartMetric` silently drops zero-point metrics; offer dates use local `T00:00/23:59:59` (TZ-sensitive). (Resolved: directory chart button replaced by WhatsApp contact link via latest reservation contact; dead `toggleClientProgress`/`expandedClient`/`clientProgress` removed. Package editor consolidated to one `PackageEditor` in Subscriptions; website sub-tab is summary + jump.)
12. **Auth clobber:** `ensureUserProfile 63-70` overwrites `displayName/photoURL` from Firebase on every login (clobbers admin edits); `packageId:'momentum'` default merge edge. `signup` swallows verification-mail failure. No resend rate-limit.
13. **Deploy confusion:** Cloudflare active vs Firebase Hosting stale — pick canonical host. `ALLOWED_ORIGINS` must include prod domain if Firebase Hosting used. `createPaymobPayment` CORS list lacks prod Firebase Hosting URL.
14. **Deps bloat:** 3 phone libs (1 used), `react-phone-input-2`+`react-phone-number-input` unused; `listAll/uploadBytesResumable/orderBy/limit` re-exported but unused; Cloudinary creds hardcoded (should be `VITE_CLOUDINARY_*`); `.env.example` missing Paymob/Gemini/Cloudinary docs.
15. **A11y/perf:** `App.jsx` monolith (6065 lines) — split `Checkout/Auth/Dashboard/Admin` before scaling. Admin `getDocs(users)` loads all PII; `dailyLogs IN` spawns 3 listeners/90d; per-second countdown tickers; `getMetricProjection` O(n log n) per render.

## 19. Important dependencies (how used)

- `firebase@11`: `firebase.js` facade; `AuthProvider` (auth), `App/DailyTracker/useNotifications/useFirestoreCollection` (firestore), `useStorageUrl` (storage `getDownloadURL` only), `createPaymobPayment/askAiCoach` (functions `httpsCallable`).
- `lucide-react`: all icons (`Activity,Apple,ArrowLeft/Right,BarChart3,Bot,Calendar,Check,ChevronRight,CircleDollarSign,Droplets,Dumbbell,Flame,Globe2,Image,ImageUp,Info,LayoutDashboard,Lock,LogIn/Out,MessageCircle,Moon,Play,Plus,RotateCcw,Save,Send,Shield,Sparkles,Sun,Target,Trash2,Upload,UserRound,Utensils,Video,X` in App; subset in Tracker/Bell).
- `react-international-phone`: `Checkout PhoneInput defaultCountry=eg` + CSS. Other two phone libs unused — safe to remove.
- `@cloudflare/vite-plugin + wrangler`: active deploy. `firebase.json` hosting ignored while on Workers.
- `firebase-admin + firebase-functions + node-fetch` (functions/): Admin SDK bypasses rules for webhook/AI/Paymob; `node-fetch@2` for Paymob + Gemini REST.

## 20. How major systems are connected

```
packages (content.js defaults + packages overrides live) → Packages UI (price/discount/promo/countdown) → Checkout (select + PhoneInput + InstaPay/Vodafone + receipt → Cloudinary receipts/ → checkoutReservations pending + notif admin) → Admin subscriptions (confirm → users active+packageId+purchaseSnapshot + promo increment) → Dashboard gates (verify→subscription→onboarding→tabs) → Daily Loops tracking (nutritionPlans.meals assigned choices + dailyLogs per-day completed/consumed/remaining; static MEALS/EXTRAS retired from UI, preserved in DB/history) → Progress (dailyLogs 90d totals → dailyAnalytics + coachChart + projections) + Nutrition tab (plan reference + proposals; targets consolidated into Daily Loops) + Training (videos filtered) + AI (askAiCoach + dailyLogs/nutritionPlans context + Gemini) + Transformations (clientTransformations) → Admin clients/nutrition/food-library/progress/videos/requests/notifications round-trip.
CMS images (websiteCMS/images → Cloudinary cms/) feed Hero/About. Public results (transformations/result*) feed Gallery (isolated from private). Notifications (notifications) glue all async events to Bell + admin. Daily progress/remaining-target system: implemented as Target→Consumed→Remaining inside Daily Loops only (this phase); no separate progress-target module.
```

## 21. Safe vs risky areas for future changes

**Safe (isolated, well-tested):**
- `src/utils/nutritionEngine.js + foodStore.js + dateUtils.js` + `scripts/test-nutrition-engine.js` — pure, add `npm test` script and extend.
- `src/data/content.js` defaults, `referenceFoods.js` (append-only; old logs store snapshots/indices — do not renumber `MEALS/EXTRAS` opts).
- `src/i18n/*.json` (add keys + fallback; keep `meta.dir`).
- `src/cloudinary.js` folders (new folder = new feature; keep unsigned preset constraints in dashboard).
- `OfferCountdown/SubscriberProgress`, `ProgressChart/MetricCard` presentational.

**Risky (touch carefully, add rules/tests first):**
- `src/App.jsx` monolith — any edit risks cross-tab state; split files before major work.
- `firestore.rules` — missing `websiteCMS/systemSettings`, guest checkout, owner-read reservations; test with emulator.
- `functions/index.js` Paymob HMAC/merchantOrderId split + webhook enrichment gap; `askAiCoach` txn + quota-pre-charge.
- `AuthProvider.ensureUserProfile` merge (clobber risk) + `VITE_ADMIN_EMAIL` role forcing.
- `DailyTrackerComponent` doc ID `${uid}_${date}` + `mealPicks/extras/totals` schema (AI context depends on it).
- `useNotifications` dual systems + `read vs readBy` semantics.
- Deploy: `wrangler.jsonc` vs `firebase.json` — do not `firebase deploy` hosting to prod without CORS/domain decision.
- `.env.local` committed — rotate keys if repo public, gitignore real env.

## 22. Verification

- Read: `package.json, .env.example, .env.local, vite.config.js, firebase.json, firestore.rules, storage.rules, wrangler.jsonc, index.html, src/main.jsx, firebase.js, cloudinary.js, providers/*, hooks/*, components/* (head), data/*, utils/*, i18n (names+sizes), functions/index.js+package.json, scripts/test-nutrition-engine.js`, `src/App.jsx` full + `bash wc` (6065 App→~6550 after nutrition phase, 5194 CSS).
- Nutrition phase 2026-09-09: `node scripts/test-nutrition-engine.js` PASS, `npx eslint src/App.jsx` PASS (repo-wide `npm run lint` has pre-existing `.agents/**` no-undef errors, untouched), `npm run build` PASS (1624 modules, 1.07MB JS chunk warning pre-existing). `DailyTrackerComponent.jsx` untouched (meal checkmark/workout flow preserved). No TODO/FIXME added (matches are input `placeholder` attributes + pre-existing). New i18n strings use `t(key, English fallback)` so AR/EN + RTL/LTR + light/dark + responsive preserved via existing `tool-panel/admin-form/metric-editor/summary-card` classes; no new CSS.
- Daily Loops correction 2026-09-09: `node scripts/test-nutrition-engine.js` PASS, `npx eslint src/App.jsx src/components/DailyTrackerComponent.jsx src/hooks/useNotifications.js src/utils/*` PASS, `npm run build` PASS (1622 modules). No firestore.rules change (dailyLogs + nutritionPlans rules already cover `completedItems/consumed/targetsSnapshot`). No TODO/FIXME added. New strings via `t(key, English fallback)`; existing classes only (`dashboard-grid/tool-panel/summary-card/meal-log-card/checkbox-field-label/tracker-subcard/empty-state-box`); RTL/LTR + light/dark + responsive preserved. `referenceFoods.js`/`foodStore.js` retained untouched as legacy history support (no UI imports). Manual macro-override dead state removed with hardcoded selectors (had no UI inputs); body/recovery/workout/notes + Save + progress/AI totals shape preserved.
- Admin responsive fit 2026-09-09 (pass 1): `node scripts/test-nutrition-engine.js` PASS, `npx eslint src/App.jsx src/components/DailyTrackerComponent.jsx` PASS, `npm run build` PASS (1622 modules, CSS 92.5KB). Static checks: added CSS block contains zero `color/font/background/border-color/shadow/display:none` declarations (verified by grep); all rules scoped under `.admin-view`; RTL-safe (no physical left/right); no content hidden. Per-tab coverage: overview (auto-fit grids + wrapping inbox), website (1fr previews <600px), clients (stacking rows, wrapping actions, 1fr photo editor <1020px), subscriptions/packages (auto-fit form grid), nutrition (food library list + auto-fit `chart-point-row.multi` plan rows), progress (existing 760px chart rules kept), videos (1fr list + reflowed rows <760px), requests/notifications/settings (wrapping cards/forms). No browser available in this environment; viewport behavior derived from CSS grid/flex rules + breakpoints 1020/760/600/480.
- Admin layout reorganization 2026-09-09 (pass 3, structural not patches): AdminPanel skeleton rebuilt as main.admin-page.admin-view > div.admin-layout (1400px container) > header.admin-header + nav.admin-nav (same 10 buttons) + section.admin-section > div.admin-section-head (label auto-derived from navTabs) + per-tab div.admin-grid; all 14 admin grid roots converted dashboard-grid to admin-grid (client 7 roots verified untouched); .admin-grid = repeat(auto-fit, minmax(min(100%,340px),1fr)) so columns derive from available width (desktop 3-4, laptop 2-3, tablet 1-2, mobile 1 + existing 760px 1fr fallback); nested grids + client file container span full row; detail email/name + alert text wrap; page padding decoupled from marketing .section. No logic/Firebase/feature/visual changes. Verified: tests PASS, eslint PASS, build PASS (1622 modules, CSS 94KB). No browser here, static hierarchy audit + build, not visual.
- Screenshot-driven fixes 2026-09-09 (pass 4): client detail H1/email blowout fixed at root (.dashboard-heading inner div min-width:0 + h1/eyebrow anywhere-wrap; the wrap rule alone could not work while the parent flex item refused to shrink); summary-card email clip fixed (.summary-card-content min-width:0 + span/strong wrap); CMS photo editor grids changed to minmax(0,..) tracks + children min-width:0 (fixed 260/320px minimums forced overflow in narrower panels). Verified: tests PASS, eslint PASS, build PASS.
- Admin consolidation 2026-09-09 (pass 5): one PackageEditor component (basics, pricing/discount, details-disclosed promotion + friends offer, translations, save) used ONLY in Packages and Subscriptions (primary: packages, pricing, duration, discounts, promotions, offers, subscription config + reservations list untouched); Website CMS Packages and Pricing sub-tab no longer edits packages (was a 235-line duplicate form) and now shows a package summary (name, duration, price, active state) with a jump button that pre-loads the package and navigates to Subscriptions, so every capability remains one click away and no package/subscription-history data flow changed (savePackage, selectPackage, confirmReservation untouched, no collections touched). Nutrition ownership clarified: Plans tab is primary (global food library + client assignment, same saveNutritionPlan flow); client file nutrition tab now shows targets + current-plan viewer (same AssignedPlanMeals reader) with client-specific editing through the SAME PlanMealBuilder component/data flow plus a library jump link, never a second system. Progressive disclosure via details.admin-disclosure for promotion/friends sections. Verified: tests PASS, eslint PASS, build PASS (1622 modules).
- Pending pre-approval workflow 2026-09-09 (pass 6): new signups already get subscriptionStatus pending via AuthProvider ensureUserProfile (unchanged); pending users see the pending gate panel only (no dashboard tabs, no admin data); admin directory sorts pending-first with a pending-review count hint (existing status filter kept); client file shows a Pending approval banner with one-click Approve (existing activateClient, banner clears on activation) above all detail tabs, so prep (profile, targets, nutrition plan, photos, progress, AI limits, package via subscription tab — all loaders already id-based and status-independent) happens before approval with zero re-entry; approval surfaces immediately (nutritionPlans/daily data already onSnapshot; pending panel gained a Check approval status button wired to existing refreshProfile so the client picks up activation without a reload). Hardened firestore.rules users update: self-updates allowed only when role/subscriptionStatus/packageId are unchanged, so only admins can approve/assign (all audited client writes — onboarding, profile reset, ensureUserProfile merge — never touch those fields; Admin SDK webhook bypasses rules as before). Verified: tests PASS, eslint PASS, build PASS (1622 modules).
- Client onboarding photos 2026-09-09 (pass 7): OnboardingWizard step 4 requires front + side assessment photos (type image/*, ≤5MB each, blob previews, replace buttons, error line; existing URLs prefilled on re-onboarding); finish uploads changed files via existing unsigned Cloudinary preset to `clients/{uid}/assessment` and stores `assessmentFrontPhoto/assessmentSidePhoto` URL strings on the existing users doc (no new collection, no duplicated data; survives refresh/logout/login via profile re-read); onboarding gate moved ahead of the subscription gate so pending clients attach photos pre-approval while still blocked from dashboard tabs. Admin client overview tab gained a Physical Assessment Photos section (front/side, empty state, click-to-enlarge via existing Modal + new preview-thumb-button/assessment-preview styles reusing result-slot-preview). No firestore.rules change: self-update of photo fields passes the pass-6 guard (role/status/package untouched); users read stays self|admin so no cross-client access. Verified: nutrition-engine tests PASS, eslint clean, build PASS (1622 modules).
- Client files & media 2026-09-09 (pass 8): new `clientFiles` collection + rules (read admin|owner-by-clientId, CUD admin-only; no client write path exists); admin client-file `files` detail tab (upload: type detect image/video/pdf, limits 5/50/15 MB, title/description, loading + error + cancel-before-upload; list with image preview, open/download, confirm-delete) and client dashboard `files` tab share one `ClientFilesSection` component and the same `clientFiles` flow (single source of truth; existing progress-photo beforeAfter tab untouched). Media reuses the existing unsigned Cloudinary helper (`clients/{uid}/files`; pdf via `auto` resource type). Verified: nutrition-engine tests PASS, eslint clean, build PASS (1622 modules).
- AI Coach final behavior 2026-09-09 (pass 10): new `aiChatMessages` collection + rules (read admin|owner-by-userId, write admin-only; sole writer is `askAiCoach` via Admin SDK). Backend now persists each user message pre-call and each successful reply post-call, loads the latest 2 days (cap 20 msgs) into multi-turn Gemini `contents` (user/model roles) with behavior moved to `systemInstruction`: answer the actual message (no auto daily summary), use Daily Loops/nutrition/progress data only when relevant, strict topic scope (nutrition, meals, calories/protein/water, training, Daily Loops, progress, assessment, website help; polite decline otherwise), reply in the client's language. Untouched: validation (1–500 chars), atomic quota txn + 3s throttle, `gemini-2.0-flash`, dailyLogs/nutritionPlans context fetch, error shapes, frontend quota UI/chat UI/design. Frontend loads its own last-2-days history on mount (welcome message only when empty); send path unchanged. Verified: functions syntax OK, nutrition-engine tests PASS, eslint clean, build PASS (1622 modules).
- AI real chat history 2026-09-09 (pass 11): conversations reuse `aiChatMessages` plus new `aiChats` docs (`{userId,title,messageCount,createdAt,updatedAt}`; rules read owner|admin, write admin-only, sole writer backend). Backend resolves `chatId` per request (verifies ownership, falls back to fresh chat), migrates pre-conversation messages once into a "Previous chats" conversation (bounded 50, flagged on users doc), scopes Gemini context to last 2 days of the CURRENT chat only (cap 20; older stored messages never sent or deleted), persists both turns with `chatId`, bumps the chat, and returns `chatId`. Frontend: live conversation list (scoped `where userId` + `orderBy updatedAt`, limit 25), per-chat 2-day history load, selector + New Chat (existing classes only), active chat in per-user localStorage, `chatId` sent with each prompt and adopted from the response. Quota/validation/Gemini model/system prompt/context fetch untouched. Verified: functions syntax OK, nutrition-engine tests PASS, eslint clean, build PASS (1622 modules).
- Admin notifications cross-role fix 2026-09-09 (pass 14): inspection showed persistence, real-time badge, no auto-mark, per-item read + navigation, role scoping, idempotent creators, and client auto-events all working — only real bug was admin reads flipping the shared `read` flag on client-bound notifications (and `markAllAsRead` doing it in bulk), hiding them from clients. `useNotifications` now uses per-viewer state for non-owned items (`readBy` arrayUnion; owners keep the shared `read` flag; broadcasts unchanged), so clicking marks only the viewer's copy and both badges stay accurate. Same function signatures — `NotificationBell` untouched. No rules/UI/schema changes. Verified: tests PASS, eslint clean, build PASS.
- Notifications resurrection 2026-09-10 (pass 15): production `notifications` collection was completely empty despite signups/reservations/proposals — all auto notifications were silently failing. Root cause: idempotent creators pre-read the doc with `getDoc`, and the read rule evaluated `resource.data` on the non-existent doc, which errors and denies; the catch swallowed it. Added the `resource == null` guard (same pattern `dailyLogs`/`proposedPlans` already use) and deployed rules. No code changes needed. Note: guest-created notifications still can't pre-read (guests aren't signed in) — same pre-existing guest-checkout limitation, unchanged.
- Notifications + mobile navbar 2026-09-09 (pass 13): notifications verified already persistent (Firestore listeners, persisted read state, no auto-mark on open, per-item + explicit mark-all, role-scoped queries/rules, navigation on click) — only gap closed: automatic client notifications via guarded `notifyClientSafely` on subscription activated (`sub_active_*`), subscription rejected, plan approved (`plan_approved_*`), plan rejected, and nutrition plan saved (nav_tab targets overview/nutrition; failures never break admin actions). Mobile navbar: hamburger `nav-menu-btn` + `mobile-nav-panel` sheet reusing existing button tokens; bell stays in bar; guests keep Sign In in-bar (never in drawer); authenticated drawer holds section links + dashboard/admin by role + theme + language + Sign Out; closes on navigate/Escape/outside with body scroll-lock; inline nav links and action buttons live in the drawer on all viewports (bar keeps logo, bell, hamburger, and guest Sign In). Verified: tests PASS, eslint clean, build PASS, wrangler deploy success. Live check: production HTML serves the new asset hashes (`index-B1Btt4uh.js` / `index-CfLUKgAM.css`), confirming the drawer + auto-notifications are live.
- Admin organization 2026-09-10 (pass 18): no rebuild — same 10 tabs, same components. Overview gained pending-accounts + unread-notifications cards, account registrations inside attention alerts, and a recent-activity section (top 5 derived from in-memory reservations/proposals/clients with jump buttons). Settings gained Language + Theme controls (props wired from App, guarded). Labels clarified (`Nutrition & Plans`, `Progress & Analytics`, en+ar). Videos/Media, Progress charts, Requests inbox, and client files all left where they are (moving transformations or files would duplicate systems). Verified: JSON parses, tests PASS, eslint clean, build PASS, wrangler deploy success..
- CRITICAL runtime fix 2026-09-09 (pass 12): production served STALE `askAiCoach` — proven by live Firestore reads (`aiUsage` showed real questions used on 2026-09-09 while `aiChats`/`aiChatMessages` were completely empty, yet repo code writes chat docs on every exchange). Root cause: no backend deploy path (`deploy` = Cloudflare frontend only; no `.firebaserc`; `functions/node_modules` never installed), so passes 10-11 never reached production, nor did their rules. Fixed: `npm install --prefix functions`, `firebase deploy --only functions` (askAiCoach/createPaymobPayment/paymobWebhook updated, us-central1), `firebase deploy --only firestore:rules` (added missing `firestore` section to `firebase.json` first), frontend rebuilt + `wrangler deploy` (was already in sync). Added `.firebaserc` (default coaching-c1e3e). WARNING: Node.js 20 deprecated, decommission 2026-10-30 — runtime must move to 22. Prompt tests A–F need an authenticated browser session.
- Daily Loops consolidation 2026-09-09 (pass 9, verification-first): audit showed tracker/targets/checkboxes/water/activity/per-date merge-save/progress-totals/rules/consolidated pages already working — left untouched. Gaps closed: (a) foods enable/disable (`foods.isActive`, manager checkbox + row Enable/Disable via direct updateDoc, picker lists only active; assigned plans unaffected); (b) admin two-day activity (`TwoDayActivityView`/`DayActivityCard`: direct Today/Yesterday `dailyLogs` reads, consumed vs targetsSnapshot-then-profile targets, meals/drinks completed via plan types + completedItems keys, workout/sleep/cardio; old records never deleted); (c) naming: tracking tab + page header to Daily Loops / حلقات اليوم, save button to Save Day / حفظ اليوم, files tab Files / الملفات (en+ar JSON; remaining new strings via established t() fallbacks).
- Daily Loops verification-only pass 2026-09-10 (pass 17): full re-audit found every requirement already satisfied, so zero code changed — fixed targets, zero-start days, idempotent keyed checkbox toggles (no double-count path; totals recomputed deterministically from completed keys), refresh-safe hydration, per-date merge records, admin-managed choices with empty state, Today/Yesterday plus any-date history via the read-only tracker date picker, untouched progress pipeline and rules, single nutrition reference tab. Survey deliberately not re-added (owner removed it; historical answers still render in admin day cards). Verified: tests PASS, eslint clean, build PASS. A daily survey section and the steps input added during this pass were removed again per owner request — `survey`/`steps` remain merge-preserved history only. Verified: JSON parses, nutrition-engine tests PASS, eslint clean, build PASS (1622 modules).
- Admin responsive root-cause pass 2026-09-09 (pass 2): replaced the pass-1 `chart-point-row.multi` auto-fit grid (which forced a ~1142px minimum and overflowed laptops — caught by re-audit) with flex-wrap (`flex:1 1 110px`, shrinks to any width). Root fixes edited into base rules: `minmax(0,..)` tracks on `.client-row/.video-row/.metric-editor-fields/.checkin-metric-row/.chart-point-row`; `min-width:0` on all form/grid/flex children (file/text inputs with `width:100%` were blowing out via `min-width:auto` on their label wrappers); `flex-wrap` on `.panel-title/.flex-between/.metric-editor-head/.wizard-actions/.water-control-row/.dashboard-heading/.progress-suite-head`; `.reservation-actions` wraps + pill `min-width:0`; `.dashboard-tabs-bar` explicit `max-width:100%`; `overflow-wrap:anywhere` on names/emails/plan text; `meals-log-grid` 200px min <600px. Verified: tests PASS, `npx eslint` PASS, `npm run build` PASS (1622 modules, CSS 92.6KB); grep audit shows no remaining fixed-px grid minimums in admin components (only self-collapsing auto-fit tracks, all covered ≤760/600px) and the multi-row variant is flex. No browser in this environment — verification is static width-chain analysis (traces below) + build, NOT visual. Width chains: viewport → `.section` (fluid clamp padding) → `.admin-view main` (block, auto width) → `.dashboard-grid` (`minmax(0,1fr)`, 1fr ≤760px) → `.tool-panel` (padding 22/16px) → rows/cards (all minmax(0,..)/wrap/flex) → inputs (`width:100%` + `min-width:0` ancestors) → long text (`overflow-wrap:anywhere`). Nav tabs are `overflow-x:auto` scroll containers with `max-width:100%` and cannot propagate page overflow; page-level `overflow-x:hidden` on `.app-shell` only masks, inner blowouts above are the fixed causes.
- Success check: admin prepares `foods` → builds `nutritionPlans/{uid}.meals` for pending client → confirms/activates → client dashboard nutrition tab live `onSnapshot` shows structured meals+drinks by meal with totals + legacy body; proposals still work.
- To re-verify: `node scripts/test-nutrition-engine.js`, `npx eslint src/App.jsx`, `npm run build`, check Firestore `foods` + `nutritionPlans/{uid}.meals` in console, grep `createPaymobPayment` (1 def, 0 calls), grep `uploadBytes` (0 calls).
- To re-verify: `node scripts/test-nutrition-engine.js`, `npm run lint`, `npm run build`, check Firestore `websiteCMS/images` + `systemSettings/aiConfig` reads in console (expect `permission-denied` until rules fixed), grep `createPaymobPayment` (1 def, 0 calls), grep `uploadBytes` (0 calls).
- Assessment Access Flow 2026-09-10 (pass 16): two-stage model on `users.accountApproved` (false at signup, preserved on login merge with legacy-active fallback; admin-only writes enforced in rules). Dashboard order: verify, account panel, payment panel (own latest reservation state via new owner-read rule), onboarding, tabs. Admin: `approveAccount` + notify distinct from subscription activation; directory sorted account-pending first with combined pending count; two-stage file banner; `confirmReservation`/`activateClient`/Paymob webhook cascade `accountApproved:true`. Rules also require active subscription for client reads on nutritionPlans/videos/progressCharts/clientTransformations. Deployed: firestore:rules + functions + frontend. Verified: tests PASS, eslint clean, build PASS.

# PROJECT_ARCHITECTURE.md — Elevate with Malek (Coaching-main)

> Single source of truth. Rewritten against current codebase on 2026-10-22.
> The App.jsx monolith was split into modules: `App.jsx` is now 1227 lines
> (was ~6500), with pages in `src/pages/`, shared UI in `src/components/`,
> domain helpers in `src/lib/appHelpers.jsx`. A dependency-free history router
> was added (URL ↔ state). New backend functions and an App Check hook exist.
> Rule: verify from code before editing this doc; never modify app code to
> update the doc.

---

## 0. Standing rules

- **Video / motion / filmcraft outputs** — ALL video, motion-graphics,
  filmcraft, reels, brag, poster and related media outputs go to `D:\EM videos`,
  never inside this repo. See `AGENTS.md`.
- Only website/app source, config, and content belong in this repo.

---

## 1. Project overview

**What it is:** Bilingual (Arabic default, English) online coaching SPA for
"Elevate with Malek" — training + nutrition + weekly check-ins. Public
marketing site + authenticated client dashboard + admin backoffice in one React
bundle, now code-split (lazy `Dashboard`/`AdminPanel`).

**Three experiences, routed by URL (real router, no react-router):**
- `home` (public): `Hero`, `About`, `Packages`, `Gallery`, `HowItWorks`,
  `Footer`, `WhatsAppButton` — `src/components/shared.jsx`.
- `dashboard` (client): 9 tabs — `overview, tracking, nutrition, progress,
  training, ai, transformations, files, profile` — `src/pages/Dashboard.jsx`.
- `admin` (role==admin): 10 tabs — `overview, website, clients, subscriptions,
  nutrition, progress, videos, requests, notifications, settings` —
  `src/pages/AdminPanel.jsx`.

**Router:** `src/lib/appHelpers.jsx` — `parseRoute/buildRoutePath`,
`DASHBOARD_TAB_SLUGS` (e.g. `tracking → /dashboard/daily-loops`,
`ai → /dashboard/ai-coach`), `ADMIN_TABS`. React state is the source of truth;
a sync effect mirrors state → `history.pushState`, and `popstate` feeds the URL
back into state. Unknown paths set `routeNotFound`.

**Backend:** Firebase Auth + Firestore + Functions (Node 20, us-central1) +
App Check (reCAPTCHA v3, optional) + Cloudinary (actual media store) + Gemini
(`gemini-3.6-flash` with fallbacks) via callables + Paymob Accept API (backend
ready, frontend not wired) + manual InstaPay/Vodafone receipt flow (active).

**Deploy:** Cloudflare Workers via `wrangler.jsonc` (`name: coachmalek`) +
`@cloudflare/vite-plugin`. `firebase.json` also configures Hosting (`dist` SPA
rewrite) + Functions + Firestore rules, but active frontend host is Cloudflare.
Project id `coaching-c1e3e` (`.firebaserc`).

---

## 2. Tech stack

| Layer | Choice | Evidence |
|---|---|---|
| Frontend | React 19, Vite 6/7, JSX, lazy pages | `package.json`, `vite.config.js` (`manualChunks` vendor-react/firebase/phone) |
| Router | Hand-rolled history router | `src/lib/appHelpers.jsx:28-72` |
| Icons | `lucide-react` | throughout App/pages/components |
| Illustrations | `@lucasmarkes/hairline` — isometric line figures that answer the pointer (`Relay`, `Query`, `Plot`, `Settle`) | `src/components/shared.jsx`, dashboard/admin pages, `src/styles.css` |
| Phone input | `react-international-phone` | `App.jsx` Checkout |
| Auth/DB/Functions client | `firebase@11` modular SDK | `src/firebase.js` |
| App Check | reCAPTCHA v3 (optional, `VITE_RECAPTCHA_SITE_KEY`) | `src/firebase.js:63,107` |
| Backend | `firebase-functions@5` v2, `firebase-admin`, `node-fetch@2` | `functions/index.js` |
| Media | Cloudinary unsigned upload (`dok1rwvjy/coaching-uploads`) | `src/cloudinary.js` |
| AI | Gemini REST via callables, model `gemini-3.6-flash` (+fallbacks) | `functions/index.js:212,227-259` |
| Payments | Paymob Accept (`INTEGRATION_ID 5774756`, `IFRAME_ID 1059813`) + manual InstaPay/Vodafone | `functions/index.js:22-25`, `src/data/content.js` |
| i18n | `LanguageProvider` + `en.json` (61 KB) + `ar.json` (79 KB) | `src/providers/LanguageProvider.jsx`, `src/i18n/` |
| Styling | Single `src/styles.css` (6386 lines) + `src/fonts.css`; `data-theme` light/dark, logical props for RTL | `src/main.jsx`, `src/styles.css` |
| Lint | ESLint 9 + react + react-hooks | `eslint.config.js` |
| Tests | One Node assert script, not wired to npm | `scripts/test-nutrition-engine.js` |

---

## 3. Complete folder/file structure

```
D:\Coaching-main\
  index.html              # lang=en dir=ltr (JS sets ar/rtl), #root, OG tags, strix-verification meta
  vite.config.js          # react() + cloudflare() + manualChunks
  wrangler.jsonc          # name coachmalek, SPA fallback, nodejs_compat, observability
  firebase.json           # functions.source, firestore.rules, hosting.public=dist SPA rewrite
  .firebaserc             # default coaching-c1e3e
  firestore.rules         # 245 lines, see §7
  storage.rules           # 33 lines, effectively dead (Cloudinary used)
  .env.example            # VITE_FIREBASE_*, VITE_ADMIN_EMAIL, VITE_RECAPTCHA_SITE_KEY
  .env.local              # real Firebase web keys (web keys are public by design)
  package.json            # scripts: dev, build, preview, lint, deploy, firebase:deploy
  eslint.config.js
  AGENTS.md               # standing rules (video outputs → D:\EM videos)
  public/                 # cover-og, favicon, instapay-qr, vodafone-qr, _headers, .well-known
  dist/                   # build output
  scripts/test-nutrition-engine.js
  functions/ index.js (818 lines, 6 exports) + package.json
  src/
    main.jsx              # ErrorBoundary > LanguageProvider > AuthProvider > App + fonts.css + styles.css
    App.jsx (1227)        # shell: router state, Nav, Checkout, AuthSection, theme, lazy pages
    firebase.js           # SDK facade + App Check + callable wrappers (paymob/ai/parseMealPlan)
    cloudinary.js         # uploadToCloudinary()
    fonts.css, styles.css (6386)
    providers/ AuthProvider.jsx, LanguageProvider.jsx
    lib/ appHelpers.jsx (920)  # router, package pricing, plan normalization, chart/progress math, 2 tiny components
    hooks/ useFirestoreCollection.js (useCMSContent, usePackageOverrides, usePublicResults, useFirestoreCollection, useStorageUrl), useNotifications.js, useReveal.js
    components/ ErrorBoundary.jsx, AnimatedBackground.jsx, DailyTrackerComponent.jsx, NotificationBell.jsx, SaveButton.jsx, shared.jsx (public sections), sharedClient.jsx (client widgets + OnboardingWizard)
    pages/ Dashboard.jsx (994), AdminPanel.jsx (5343)
    data/ content.js (packages/stats/fallbackVideos/paymentMethods/Details/contactInfo), referenceFoods.js (LEGACY history only)
    utils/ nutritionEngine.js, foodStore.js, dateUtils.js
    i18n/ en.json, ar.json
    assets/ thrive.jpg (+ more)
```

---

## 4. Architecture overview

```
Browser (React SPA, router URL=/ | /dashboard/:tab | /admin/:tab)
  ├─ Firebase Auth (email/pass + Google; email verification for password accounts)
  ├─ Firebase App Check (reCAPTCHA v3, optional)
  ├─ Firestore (19 collections, see §8) — onSnapshot live + getDocs one-shot + setDoc/updateDoc/addDoc/deleteDoc
  ├─ Cloud Functions callables: askAiCoach (ACTIVE), parseMealPlan (ACTIVE, admin),
  │    createPaymobPayment (READY, no UI), paymobWebhook (READY, needs dashboard URL)
  ├─ Cloud Functions triggers: policeReservations (onCreate, dedupes), expireSubscriptions (daily cron)
  ├─ Cloudinary unsigned (ACTIVE media store) — Firebase Storage rules exist but no uploadBytes call site
  ├─ Gemini REST (via askAiCoach + parseMealPlan)
  └─ Paymob Accept REST (via createPaymobPayment only)
Hosting: Cloudflare Workers serves dist/ (active). Firebase Hosting config present but not canonical.
Functions CORS ALLOWED_ORIGINS includes *.workers.dev + localhost:5173/3000.
```

**State management:** No Redux. `ErrorBoundary` > `LanguageProvider`
(`language,dir,t,setLanguage`) > `AuthProvider` (`user,profile,loading,isAdmin,
hasActiveSubscription,refreshProfile,login,...`) > `App` local `useState`
(`view,dashboardTab,adminTab,theme,selectedPackage,authOpen,checkoutOpen,
pendingCheckout,showIntro,activeSection`). Firestore is source of truth.
`localStorage`: `elevate-language`, `elevate-theme`, `elevate-admin-read-notifs`.

---

## 5. Frontend architecture

### 5.1 Entry + shell — `src/main.jsx`, `src/App.jsx`
- `main.jsx`: `createRoot(#root).render(<StrictMode><ErrorBoundary>
  <LanguageProvider><AuthProvider><App/>…`.
- `App()`: route state seeded from `parseRoute(window.location.pathname)`; sync
  effect mirrors state → URL; `popstate` listener. `overrides=usePackageOverrides()`,
  `cmsImages=useCMSContent()`. `goTo(target)` opens auth modal for guarded views
  when logged out. Render switch: `dashboard` → lazy `<Dashboard>`; `admin` →
  lazy `<AdminPanel>`; else public sections + Checkout modal + AuthSection modal
  + Footer + WhatsAppButton + Nav. Scroll-spy `IntersectionObserver` on
  `#home,#about,#packages,#gallery`. Theme effect sets `data-theme` + localStorage.
- `Suspense` fallback while lazy pages load; `routeNotFound` shows a not-found view.

### 5.2 Public sections — `src/components/shared.jsx`
- `Modal({children,labelledBy,onClose})` (Escape + backdrop click, body scroll-lock).
- `EmMark`, `Hero`, `About`, `Packages` (filters active, per-second
  `OfferCountdown`, price/discount/promo/friends UI), `Gallery` →
  `TransformationCard` → `TransformationSlider` → `ImagePanel`, `Reveal`
  (scroll-reveal), `HowItWorks`, `Faq`. `coachPhoto` const.
- Interactive figures come from `@lucasmarkes/hairline` and are themed with
  its six `--hairline-*` custom properties: `Relay` in `HowItWorks`, `Query`
  in a sticky `Faq` panel (both on a `--hero-stage-bg`/`--paper` stage),
  `Plot` in empty states, `Settle` in the dashboard's waiting/guard panels.
  Two-column layouts stack under 1020px; inline figures use `.figure-stage`,
  whose plate matches its own surface so no seam shows.

### 5.3 Domain helpers — `src/lib/appHelpers.jsx` (920 lines)
- **Router:** `ADMIN_TABS`, `DASHBOARD_TAB_SLUGS`, `DASHBOARD_SLUG_TO_TAB`,
  `normalizeRoutePath`, `parseRoute`, `buildRoutePath`.
- **Subscriptions:** `timestampToMillis`, `getSubscriptionEndMs`,
  `isSubscriptionExpired`, `formatEgp`, `clampPercentage`.
- **Packages:** `getPackageText/Price/DurationMonths/DurationText/OriginalPrice/
  isPackageActive/calcPackageDiscount/getPackageDiscount`, promotion/friends
  helpers, `getOfferCountdownParts`, `OfferCountdown`, `OfferSubscriberProgress`,
  `createPackageSnapshot`, `uploadPackageOfferImage`.
- **Plans/foods:** `FOOD_CATEGORIES`, `normalizeFoodDoc`, `createEmptyPlanMeal/
  Item`, `normalizePlanItem/Meal/Meals`, `parseLooseNumber`, `findLibraryMatch`,
  `parseMealLines`, `calcPlanItemTotals/MealTotals/DayTotals`.
- **Charts/progress:** `metricPresets`, `DAILY_ANALYTICS_WINDOW_DAYS=90`,
  `DAILY_DERIVED_METRIC_TYPES`, `coachMetricPresets`, `normalizeChartPoints/
  Metric/ProgressChart`, `getMetricProjection`, `getProjectionCopy`,
  `chunkArray`, `buildDailyLogIds`, `getDailyLogMetricValue`, `getMetricGoal`,
  `createMetricFromDailyLogs`, `createDailyAnalyticsChart`, `getCoachAuthoredChart`,
  `averageMetric`, `completionRate`, `createProgressSummary`, `getMetricTrend`,
  `postureOptions`, `calculateBmrTdee`.

### 5.4 Client widgets — `src/components/sharedClient.jsx`
`buildAiWelcomeMessage`, `AssignedPlanMeals`, `CLIENT_FILE_MAX_MB` (image 5 /
video 50 / pdf 15), `detectClientFileKind`, `formatClientFileSize/Date`,
`ClientFileIcon`, `ClientFilesSection` (shared admin+client), `VideoRow`,
`ProgressChart`, `ProgressSummaryCards`, `ProgressMetricCard`, `OnboardingWizard`.

### 5.5 Checkout + Auth — `src/App.jsx`
- `Checkout` modal: method `instapay|vodafone`, notes, name, phone
  (`PhoneInput defaultCountry=eg`), receipt upload, submit. `submitReservation`:
  validate phone digits, require receipt, upload receipt to Cloudinary, `addDoc
  checkoutReservations {status:'pending'}` + admin notification.
- **Plan guard (NEW):** a `blockState` effect derives `'active'|'pending'|'none'`
  from the profile; when active/pending the checkout shows a `.plan-guard`
  panel ("already on a plan") with current plan details and a **Request plan
  change** button → `requestPlanChange()` calls `createNotification` with
  `type:'plan_change', recipientType:'admin', priority:'high',
  actionType:'nav_tab', actionTarget:'clients'`. An inline guard at the top of
  `submitReservation` blocks re-subscription before receipt upload. Renewal is
  allowed once the subscription has expired (`isSubscriptionExpired`).
- `AuthSection`: login|signup, `friendlyAuthError` mapping, forgot-password,
  Google popup; auto-closes on `auth.user`.

### 5.6 Dashboard — `src/pages/Dashboard.jsx` (994 lines)
- Props `{activeTab, setActiveTab, language, onGo, onRenew, t}` (controlled or
  internal tab state). `tabsConfig` (9 tabs) with Lucide icons + accent colors.
- **Videos filter (line 21-32):** `useFirestoreCollection('videos', ...)`;
  admins see all; clients see a video if `assignToAll`, else if
  `assignedClientIds` includes `user.uid`, else legacy fallback
  `!video.packageId || video.packageId === profile.packageId`.
- Reads: `nutritionPlans/{uid}` onSnapshot; `clientFiles where clientId==uid`;
  `checkoutReservations where userId==uid`; `progressCharts/{uid}`,
  `clientTransformations/{uid}`; `dailyLogs` chunked `documentId in` (90d window);
  `aiChats where userId==uid` + `aiChatMessages where chatId==…`.
- Writes: `proposedPlans addDoc {status:'pending'}` + admin notification;
  `users/{uid} setDoc merge` (onboarding/profile).
- Gates: verify → account-pending → payment (own latest reservation read) →
  onboarding → tabs. `OnboardingWizard` (4 steps) requires front+side
  assessment photos (≤5 MB each) uploaded to Cloudinary `clients/{uid}/assessment`.

### 5.7 Admin — `src/pages/AdminPanel.jsx` (5343 lines)
Props `{activeTab, setActiveTab, cmsImages, overrides, language, onGo,
onLanguage, onTheme, t, theme}`; auth via `useAuth()`, `db` from `../firebase`.
Tabs (nav order): `overview, website, clients, subscriptions, nutrition,
progress, videos, requests, notifications, settings`. Website sub-tabs:
`home, about, packages, transformations`. Client-detail sub-tabs: `overview,
subscription, profile, nutrition, dailyTracking, files, progress, beforeAfter,
aiCoach`.

**File-level components (declared above `AdminPanel`):** `DayActivityCard`,
`TwoDayActivityView`, `FoodLibraryManager`, `MealLinesBox`, `PlanMealBuilder`,
`PackageEditor`, `ReservationRow`, `FaceCoverRing`, `FaceCoverTool`,
`TrendBadge`, `ResultSlotEditor`, `ClientSubscriptionDetailSection`,
`ClientPhotoEditor`. Helpers `loadSvgImage`, `toDateInputValue`.

**Loads:** `users` (limit 500), `checkoutReservations` (200),
`revenueManual` (200), `revenueOverrides` (unbounded), `proposedPlans` (100),
`videos` (100), `foods` (500); per-client `dailyLogs` (today+yesterday),
`nutritionPlans`, `progressCharts`, `clientTransformations`, `clientFiles`
(onSnapshot where clientId); `systemSettings/aiConfig`. Initial loads run via
`requestIdleCallback`/`setTimeout`. See §8 for full write map.

**Financial ledger (NEW, `revenueManual` + `revenueOverrides`):** auto-derives
rows from clients, confirmed reservations, and manual entries
(`ledgerVisibleRows` IIFE); dedupes a confirmed reservation against a matching
client purchase; client-source rows dedupe by client+package (newest);
`isPaidRow` excludes trial + `pending`/`rejected`; summary tiles (Total
Records / Paid Clients / Total Amount / Trial Accounts); every row supports
Edit, Mark Trial/Paid, Delete (non-manual = soft-hide via
`revenueOverrides {hidden:true}`, restorable), manual rows also real-delete +
remove-user. Handlers: `addManualRevenue`, `removeManualRevenue`,
`toggleRemoveUser`, `saveRowOverride`, `startRowEdit`, `clearRowOverride`,
`removeLedgerRow`, `restoreLedgerRow`.

**Video upload (assignment):** `videoForm {title,category,duration,file,
assignToAll,assignedClientIds}` + `videoClientSearch`; `saveVideo` writes
`assignToAll`/`assignedClientIds`; UI has an All clients / Specific clients
segmented toggle with a searchable checkbox client picker; list shows an
assignment badge + assigned client names.

---

## 6. Backend architecture — `functions/index.js` (818 lines, Node 20)

Globals: `INTEGRATION_ID=5774756`, `IFRAME_ID=1059813`,
`PAYMOB_BASE=https://accept.paymob.com/api`, `ALLOWED_ORIGINS` (workers.dev +
localhost), secrets `PAYMOB_API_KEY`, `PAYMOB_HMAC_SECRET`, `GEMINI_API_KEY`,
`GEMINI_MODEL='gemini-3.6-flash'` with `generateWithFallback`
(`['gemini-3.6-flash','gemini-3.5-flash','gemini-3.5-flash-lite']`),
`db=admin.firestore()`.

1. **`createPaymobPayment` onCall** (98-122) — authed; validates
   `amountEgp>0`; builds `merchantOrderId`; calls Paymob auth/orders/payment_keys
   → returns `{iframeUrl, merchantOrderId}`. **No frontend call site.**
2. **`paymobWebhook` onRequest** (161-206) — HMAC verify over `HMAC_FIELDS`; on
   success updates `checkoutReservations/{id}` → `confirmed` + transaction id,
   and `users/{uid}` → `subscriptionStatus:'active'`, `accountApproved:true`.
   Does not replicate manual-confirm purchase-snapshot enrichment.
3. **`askAiCoach` onCall** (311-544) — authed, prompt 1-500 chars. Atomic
   `aiUsage/{uid}` txn (per-user override or `systemSettings/aiConfig
   .globalDailyLimit`, default 10, clamp 1-100; 3 s gap; daily rollover).
   Resolves/creates the conversation (one-time legacy migration), loads today's
   `dailyLogs`/`nutritionPlans` context + last-2-days chat history (≤20 msgs),
   persists user msg and assistant reply, bumps `aiChats.messageCount`. Returns
   `{allowed, reply, remaining, dailyLimit, chatId}`.
4. **`policeReservations` onDocumentCreated** (559-584) — on new pending
   `checkoutReservations`, deletes excess pendings beyond
   `MAX_PENDING_RESERVATIONS=1` (keeps oldest) and their `payment_*` notification.
5. **`expireSubscriptions` onSchedule** (607-664, `0 3 * * * Africa/Cairo`) —
   finds active non-admin users whose `purchasedAt + purchasedPackageDurationMonths`
   has passed → `subscriptionStatus:'expired'` + `subscriptionEndedAt` + client
   notification.
6. **`parseMealPlan` onCall** (795-893) — **admin only**; parses meal-plan text
   (≤6000 chars) via Gemini JSON schema (`meals`/`items`); enforces
   `aiParseUsage/{uid}` daily limit 50 + 10 s gap; ≤8 meals / ≤14 items per meal.

---

## 7. Firebase / Firestore

### 7.1 Client facade — `src/firebase.js`
Config from `VITE_FIREBASE_*`; `hasFirebaseConfig` gate (degraded mode when
absent). Re-exports Auth/Firestore/Storage/App-Check SDK functions + `googleProvider`,
`RecaptchaVerifier`, `ensureFirebase`. Callable wrappers: `createPaymobPayment`,
`askAiCoach`, `parseMealPlan`. App Check via `VITE_RECAPTCHA_SITE_KEY` (dormant
if empty).

### 7.2 Firestore rules — `firestore.rules` (245 lines)
Helpers: `signedIn()`, `isAdmin()` (exists + `users/{uid}.role=='admin'`),
`isAdminEmail()` (verified allowlisted email), `canSelfBootstrapAdmin(userId)`,
`hasApprovedSubscription()` (`subscriptionStatus=='active'`).

- `users/{uid}` (46-87): read self|admin; update admin | self-bootstrap |
  self-only with role/subscriptionStatus/packageId/accountApproved/purchase*
  fields unchanged; create self (strict: admin email → admin/active/approved,
  else client/pending/unapproved); delete admin.
- `aiUsage/{uid}` (89): read self|admin, write admin.
- `aiChatMessages/{id}` (94), `aiChats/{id}` (99): read admin|owner, write admin.
- `packages/{id}` (104): read all, write admin.
- `websiteCMS/{doc}` (109): read all, write admin.
- `systemSettings/{doc}` (116): read+write admin.
- `transformations/{id}` (120): read all, write admin.
- `clientTransformations/{uid}` (125): read admin|(self + active), write admin.
- `videos/{id}` (130): read admin|(signedIn + active), write admin.
- `revenueManual/{id}` (135): admin-only CRUD.
- `revenueOverrides/{id}` (140): admin-only CRUD.
- `nutritionPlans/{uid}` (145): read admin|(self + active), write admin.
- `foods/{id}` (151): read signedIn, write admin.
- `progressCharts/{uid}` (156): read admin|(self + active), write admin.
- `progress/{id}` (161): read admin|owner, CUD owner-guarded/admin.
- `checkoutReservations/{id}` (167): create if `userId==uid && status=='pending'`;
  read admin|owner; update/delete admin.
- `dailyLogs/{id}` (179): read admin|(owner or `resource==null`), CUD
  owner-guarded/admin.
- `proposedPlans/{id}` (186): read admin|(owner or `resource==null`), create
  owner, UD admin.
- `clientFiles/{id}` (192): read admin|(clientId==uid), CUD admin.
- `notifications/{id}` (197): read admin|(`resource==null`|`all`|`client+rid==uid`);
  create allowlisted keys + `recipientType in [admin,client,all]` + length limits
  + (admin | signedIn to admin with `createdBy==uid`); update admin | owner
  limited (`read`/`updatedAt` for client, `readBy`/`updatedAt` for all);
  delete admin.

### 7.3 Storage rules — `storage.rules` (33 lines)
`public/**` read all/write admin; `videos/**` read signedIn/write admin;
`clients/{userId}/**` owner|admin; `receipts/**` write size<5MB image/*, read
admin. **Vestigial** — no `uploadBytes` call site; all media goes to Cloudinary.
`useStorageUrl` passthroughs `https?://|/|data:|blob:` and only does
`getDownloadURL` for bare paths.

---

## 8. Database / collection map

| Collection | Doc ID | Writer | Reader | Key fields |
|---|---|---|---|---|
| `users` | `uid` | `ensureUserProfile` (self), admin, webhook | self\|admin | `email,displayName,photoURL,role,subscriptionStatus(pending|active|paused|expired),accountApproved,packageId,onboardingCompleted,gender,age,height,weight,targetWeight,activityLevel,mainGoal,calculatedTdee,targetCaloriesMin/Max,targetProteinMin/Max,postureConditions,assessmentFrontPhoto,assessmentSidePhoto,boostTrialAssessment,purchasedPackageId/Name/DurationMonths,purchasedOriginalPrice,paidAmount,purchaseDiscount,appliedOffer,purchasedAt,purchaseSnapshot,purchaseHistory[],packageChangedAt,packageChangedBy,subscriptionEndedAt` |
| `aiUsage` | `uid` | function txn + admin `setDoc{dailyLimit}` | self\|admin | `userId,date,questionsUsed,dailyLimit,lastRequestTime,updatedAt` |
| `aiChats` | auto-ID | backend (Admin SDK) | admin\|owner | `userId,title,messageCount,createdAt,updatedAt` |
| `aiChatMessages` | auto-ID | backend only | admin\|owner | `userId,chatId,date,role(user\|assistant),text,createdAt` |
| `aiParseUsage` | `uid` | function (parseMealPlan) | admin | `date,count,lastRequestTime` |
| `packages` | `foundation|momentum|ascension` | admin `setDoc` + `increment promotion.subscriberCount` | public | `price,originalPrice,durationMonths,isActive,isManualDiscount,manualDiscount,promotion{…},friendsOffer{…},translations{en,ar},updatedAt` |
| `websiteCMS` | `images` | admin `setDoc{heroImage,aboutImage}` | read all | `heroImage,aboutImage(https),updatedAt` |
| `systemSettings` | `aiConfig` | admin `setDoc{globalDailyLimit}` | read admin | `globalDailyLimit` |
| `transformations` | `result1|2|3` | admin setDoc/deleteDoc | public | `caption,beforePath,afterPath,updatedAt` |
| `clientTransformations` | `uid` | admin only | owner\|admin | `userId,clientName,caption,beforePath,afterPath,updatedAt` |
| `videos` | auto-ID | admin `addDoc/deleteDoc` | signedIn+active (filtered) | `title,category,duration,assignToAll,assignedClientIds[],packageId(legacy),storagePath(Cloudinary https),createdAt` |
| `nutritionPlans` | `uid` | admin `setDoc/deleteDoc` | owner\|admin (live) | `body(legacy),meals:[{id,title,type,notes,items:[{foodId,name,quantity,unit,calories,protein,carbs,fats}]}],updatedAt` |
| `foods` | auto-ID | admin only | signedIn | `name,category,quantity,unit,ingredients,calories,protein,carbs,fats,isActive,createdAt,updatedAt` |
| `progressCharts` | `uid` | admin `setDoc merge` | owner\|admin | `clientId,clientName,title,metrics:[{id,type,label,unit,color,direction,goal,points:[{date,value,note}]}]` |
| `progress` | auto-ID | none (legacy) | admin\|owner | `userId,…` |
| `checkoutReservations` | auto-ID | client `addDoc{pending}` + admin update/delete + webhook + trigger delete | admin (owner read) | `name,contact,userId,packageId,pricingSnapshot{+subscriptionDate},paymentMethod,notes,receiptPath(https),status(pending|confirmed|rejected|payment_failed),createdAt,confirmedAt,paymobTransactionId?` |
| `revenueManual` | auto-ID | admin only | admin only | `clientName,amount(EGP),packageId,date,note,createdAt,updatedBy` |
| `revenueOverrides` | row-key | admin only | admin only | `clientName,amount,packageId,dateValue,isTrial,note,hidden,updatedAt,updatedBy` (keyed by stable ledger row key) |
| `dailyLogs` | `${uid}_YYYY-MM-DD` | owner merge, admin read | owner\|admin | `userId,date,waterCups,waterIntakeLiters,waterGoalLiters,completedItems{id:true},consumed{…},targetsSnapshot{…},morningWeight,sleepHours,cardioMins,workoutDone,workoutNotes,notes,totals{…},updatedAt` + legacy `mealPicks/extras/steps/survey` |
| `proposedPlans` | auto-ID | client addDoc + admin update | owner\|admin | `userId,userName,body|proposedBody,status,createdAt` |
| `clientFiles` | auto-ID | admin only | admin\|owner-by-clientId | `clientId,title,description,kind,fileName,mimeType,sizeBytes,url,resourceType,createdBy,createdAt,updatedAt` |
| `notifications` | auto-ID or `payment_*` etc. | `createNotification` (idempotent) | admin\|client | `type,title,body,recipientType(all|client|admin),recipientId,priority,actionType,actionTarget,createdBy,read,readBy[],createdAt,updatedAt` |

**Ledger row keys (stable):** `client-<uid>-<index>`, `res-<reservationId>`,
`manual-<entryId>`.

---

## 9. Major feature map

| Feature | Entry | Firestore | Functions/Media | Status |
|---|---|---|---|---|
| Marketing + packages/offers | `Packages` (shared.jsx) + helpers | `packages` live overrides | — | Active |
| Manual checkout (InstaPay/Vodafone) | `Checkout` (App.jsx) | `checkoutReservations pending` + `notifications` | Cloudinary `receipts/` | Active |
| Plan guard / request plan change | `Checkout` + `requestPlanChange` | `notifications type=plan_change` | — | Active |
| Paymob card checkout | none | webhook updates reservation+user | `createPaymobPayment` + `paymobWebhook` | Backend ready, UI disconnected |
| Auth + onboarding | `AuthSection` + `OnboardingWizard` | `users` ensure/merge + onboarding | `sendEmailVerification`, Google | Active |
| Client dashboard (9 tabs) | `Dashboard.jsx` | live `nutritionPlans/progressCharts/clientTransformations/clientFiles/checkoutReservations` + chunked `dailyLogs` | `calcTargets` etc. | Active |
| Daily tracking (Daily Loops) | `DailyTrackerComponent` (tracking tab) | `dailyLogs/{uid}_{date}` + `nutritionPlans/{uid}` live | fixed targets → consumed → remaining | Active |
| Food library (admin) | `FoodLibraryManager` (Plans tab) | `foods` CRUD | — | Active |
| Plan assignment (admin) | `PlanMealBuilder` (Plans + client file) | `nutritionPlans/{uid}` | `parseMealPlan` callable | Active |
| Progress + projections | progress tab + `ProgressChart` etc. | `dailyLogs` 90d + `progressCharts` live | `createDailyAnalyticsChart/getMetricProjection` | Active |
| Training videos (+ assignment) | training tab + `VideoRow`; admin videos tab | `videos` (`assignToAll`/`assignedClientIds`) | Cloudinary `videos/` | Active |
| AI coach chat | ai tab | `aiUsage`,`aiChats`,`aiChatMessages` | `askAiCoach` + Gemini `gemini-3.6-flash` | Active |
| Transformations (client) | transformations tab | `clientTransformations` live | Cloudinary `clients/{id}/` | Active |
| Client files & media | shared `ClientFilesSection` (admin + client) | `clientFiles` | Cloudinary `clients/{uid}/files` | Active |
| Financial transactions ledger | admin overview | `revenueManual` + `revenueOverrides` | — | Active |
| Subscription expiry | cron | `users expired` + notification | `expireSubscriptions` | Active |
| Reservation policing | trigger | deletes excess pending + notif | `policeReservations` | Active |
| Admin CMS/website | website tab | `websiteCMS/images`, `transformations/result*` | Cloudinary `cms/,transformations/,package-offers/` | Active |
| Admin clients/subscriptions | clients/subscriptions tabs | `users`, `checkoutReservations`, reads | — | Active |
| Admin requests inbox | requests tab | `checkoutReservations` + `proposedPlans` | — | Active |
| Admin notifications | notifications tab + `NotificationBell` | `notifications` | — | Active |

---

## 10. Important data flows

**Signup → Assessment:** register → `users{pending, accountApproved:false}` +
admin notif → account panel → admin `approveAccount` → payment panel → pay →
admin `confirmReservation` / webhook (cascade `accountApproved:true`) →
`OnboardingWizard` (front+side photos → Cloudinary) → tabs.

**Checkout (with plan guard):** `Packages` → `Checkout` selects package →
`createPackageSnapshot` → upload receipt to Cloudinary → `addDoc
checkoutReservations pending` + admin notif. If the client already has an
active/pending plan, the `.plan-guard` blocks instead and offers **Request plan
change** (admin notification). After expiry, renewal is allowed.

**Daily log (Daily Loops):** load assigned `nutritionPlans.meals` + `getDoc
dailyLogs/{uid}_{date}` → hydrate completed/water/metrics → consumed = checked
items + water → `setDoc merge {completedItems,consumed,targetsSnapshot,totals,
waterGoal,metrics,notes,updatedAt}` → dashboard `onSnapshot` → analytics +
summary + basisWeight → `calcTargets`.

**Video:** admin `saveVideo` (Cloudinary upload → `addDoc videos
{…,assignToAll,assignedClientIds}`) → client training tab filter
(`assignToAll` | `assignedClientIds includes uid` | legacy `packageId`) →
`VideoRow`.

**Financial ledger:** derives rows from `users` + `checkoutReservations` +
`revenueManual`, layers `revenueOverrides` (edit/trial/hide), excludes
trial/pending/rejected from totals.

**Notifications:** `createNotification` (idempotent by `id`) → admin bell
`onSnapshot(all)`; client `onSnapshot(all)` + `onSnapshot(client+uid)` →
`NotificationBell` → `markAsRead` (per-viewer `readBy` for non-owned) →
`nav_tab`/`url` navigation.

**AI:** ai input → `askAiCoach({prompt})` → txn `aiUsage` (+1, 3 s, limit) →
resolve chat → context (`dailyLogs`+`nutritionPlans`) + last-2-days history →
Gemini → persist both turns + bump chat → `{reply,remaining,chatId}`.

---

## 11. Localization / responsive / security

- **i18n:** `LanguageProvider` — `localStorage elevate-language||en`,
  `documentElement.lang/dir`, `t(path,fallback)` via nested lookup (returns
  arrays/objects raw). `en.json` (61 KB) / `ar.json` (79 KB) mirrored. RTL via
  `data-dir` + CSS logical props; `formatEgp`/dates switch locale.
- **Responsive:** single `styles.css` (6386 lines) + `fonts.css`; admin layout
  `.admin-page > .admin-layout (1400px) > .admin-header + .admin-nav + .admin-section >
  .admin-grid (auto-fit minmax(min(100%,340px),1fr))`; `minmax(0,..)` tracks +
  `min-width:0` children + `flex-wrap` + `overflow-wrap:anywhere`; breakpoints
  ~1020/760/600/480. Overlay summary grid `minmax(180px,1fr)` + `grid-column:
  1/-1`. `data-theme` light/dark.
- **Security:** Firebase Auth (verification for password accounts) + Google;
  `VITE_ADMIN_EMAIL` forces admin role; `firestore.rules` owner|admin +
  `isAdmin()` + privileged-field guards; Functions: `askAiCoach`/`parseMealPlan`
  authed+validated+transactional, `createPaymobPayment` authed, `paymobWebhook`
  HMAC; unsigned Cloudinary preset (open upload) — no server validation of
  receipts/photos/videos. `.env.local` web keys are public by design.

---

## 12. Known issues / technical debt

1. **Paymob half-wired:** callable + webhook ready, zero UI; webhook lacks
   `packageId`/`purchaseSnapshot`/promotion enrichment; `increment` + double-click
   confirm races (no txn, no decrement on reject/delete).
2. **Storage vestigial:** `storage.rules` exist but no upload path; `receipts`
   write lacks `signedIn()`. Either delete rules or fix if re-enabling.
3. **Dual notification systems:** Firestore `notifications` (Bell) vs derived
   admin inbox + `localStorage elevate-admin-read-notifs`; mark-read does not
   cross over.
4. **Onboarding divergence:** `OnboardingWizard` BMR/TDEE math differs from
   `lib`/`nutritionEngine` `calcTargets`.
5. **AI context drift:** `askAiCoach` context branches partly stale vs the
   `completedItems/consumed/targetsSnapshot` dailyLogs schema.
6. **`ALLOWED_ORIGINS`** must include the prod domain for Functions CORS.
7. **Video gating:** legacy `packageId` exact-match fallback; `fallbackVideos`
   kept when collection empty.
8. **Admin `getDocs(users)`** loads all PII client-side (relies on rules);
   `revenueOverrides` read is unbounded.
9. **Cloudflare vs Netlify vs Firebase Hosting:** three hosts configured —
   pick one canonical (Cloudflare active).
10. **Node 20 decommission 2026-10-30:** migrate Functions runtime to Node 22.
11. **App Check** dormant until `VITE_RECAPTCHA_SITE_KEY` is set + enforced.

---

## 13. Verification (this rewrite, 2026-10-22)

- Read: `package.json`, `vite.config.js`, `wrangler.jsonc`, `firebase.json`,
  `.firebaserc`, `firestore.rules` (245), `storage.rules` (33), `.env.example`,
  `index.html`, `src/main.jsx`, `src/App.jsx` (1227), `src/firebase.js`,
  `src/lib/appHelpers.jsx` (exports), `src/components/shared.jsx` /
  `sharedClient.jsx` / `SaveButton.jsx` / `AnimatedBackground.jsx` (exports),
  `src/hooks/*` (exports), `src/pages/AdminPanel.jsx` (5343, agent-mapped),
  `src/pages/Dashboard.jsx` (994, agent-mapped), `functions/index.js` (818,
  agent-mapped), `src/data/content.js` (exports), i18n sizes.
- Line counts: `App.jsx` 1227, `styles.css` 6386, `AdminPanel.jsx` 5343 (5122
  non-blank), `Dashboard.jsx` 994, `functions/index.js` 818, `firestore.rules`
  245, `storage.rules` 33.
- Re-verify: `npm run build`, `npx eslint src/App.jsx src/pages/*.jsx`,
  `node scripts/test-nutrition-engine.js`; grep `createPaymobPayment` (defs vs
  call sites in frontend), `uploadBytes` (expect 0).

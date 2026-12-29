# Mindora — Firebase Cloud Functions → MongoDB Atlas + Vercel Serverless Migration

- **Status:** Code complete — pending credentials (`MONGODB_URI`) & runtime verification
- **Date:** 2026-12-30
- **Goal:** Remove the dependency on Firebase Cloud Functions (which require the paid Blaze plan) and move the backend to MongoDB Atlas + Next.js API routes on Vercel, while keeping Firebase Authentication and preserving all existing functionality.

---

## 1. Current architecture (audited)

| Layer | Today |
|---|---|
| Frontend | Next.js 14 App Router, TypeScript (strict), Tailwind CSS, Lucide icons |
| Auth | Firebase Authentication (login, signup, password reset, sessions) |
| Database | Cloud Firestore (18 collections) + `firestore.rules` |
| Backend | 39 Firebase Cloud Functions — all v2 `onCall`, **never deployed** (project is on the Spark plan) |
| Payments | Stripe (`app/api/stripe/checkout|portal|webhook`) |
| Uploads | Cloudinary (`app/api/cloudinary/upload`) |
| Email | Resend (appointment notifications) |
| Config | `firebase.json`, `.firebaserc` (`mindora-71622`); no `vercel.json` yet |

Existing Next.js API routes: `app/api/appointments` (+`[id]`), `app/api/admin/appointments` (+`[id]`), `app/api/stripe/*`, `app/api/cloudinary/upload`.

---

## 2. Scope correction — no wallet / crypto functionality

A repository-wide search for `wallet|crypto|deposit|withdrawal|blockchain|metamask|web3|portfolio` returned **zero matches**.

The wallet, crypto, deposit and withdrawal requirements in the source brief do **not** correspond to any existing code. Mindora is a mental-wellness platform. No wallet collections, financial endpoints, or crypto integrations will be invented. These items are **out of scope** unless the user points to code elsewhere.

---

## 3. Cloud Functions inventory (all 39)

All are v2 `onCall`. There are **no** `onSchedule` functions and **no** Firestore triggers.

**Admin (5):** adminGetStats, adminListUsers, adminDeleteUser, adminUpdateUserRole, adminReviewReport
**Content (8):** contentAddAffirmation, contentDeleteAffirmation, contentListAffirmations, contentUploadAudio, contentDeleteAudio, contentListAudios, contentCreateChallenge, contentListChallenges
**Community (8):** communityCreatePost, communityListPosts, communityGetPost, communityToggleLike, communityAddComment, communityListComments, communityCreateReport
**User data (5):** userSaveMood, userGetMoodHistory, userToggleSavedItem, userGetSavedItems, userGetDailyAffirmation
**Marketing / content (6):** newsletterSubscribe, contactSubmit, blogListPosts, blogGetPost, careersListOpenings
**Settings / account (3):** userGetSettings, userUpdateSettings, userDeleteAccount
**Appointments (6):** userCreateAppointment, userListAppointments, userCancelAppointment, adminListAppointments, adminReviewAppointment, adminPostponeAppointment — *already re-implemented as Next.js API routes*

---

## 4. Firestore collections

`users`, `userSettings`, `moods`, `savedItems`, `posts`, `comments`, `likes`, `reports`, `notifications`, `affirmations`, `audios`, `challenges`, `subscriptions`, `newsletterSubscribers`, `contactMessages`, `blogPosts`, `jobOpenings`, `appointments`.

---

## 5. Direct browser → Firestore call sites (must become API routes)

Firestore supports direct browser access secured by `firestore.rules`; **MongoDB Atlas has no equivalent browser SDK or security-rules model**. Therefore every direct call site must move behind an authenticated API route.

- `lib/firebase/userData.ts` — settings, moods, saved items, user profile, account deletion
- `lib/firebase/content.ts` — blog CRUD
- `components/dashboard/AdminClient.tsx` — comments list read
- `lib/stripe/subscription.ts` — server-side user/subscription lookups
- `lib/firebase/functions.ts` — `callables.*` wrapper over the 39 Cloud Functions

Reusable patterns already in place: `lib/firebase/admin.ts` (`requireUserId`, `requireAdmin` — server-side Firebase ID-token verification) and `lib/firebase/functions.ts` `apiRequest()` (used by appointments).

---

## 6. Target architecture

- **Frontend:** unchanged (Next.js App Router).
- **Auth:** unchanged (Firebase Authentication). Server verifies ID tokens via the Firebase Admin SDK.
- **Database:** MongoDB Atlas via a cached serverless connection (`lib/mongodb.ts`) + models with indexes, validation and timestamps.
- **Backend:** Next.js route handlers under `app/api/*` (Vercel serverless functions).
- **Hosting:** Vercel, with environment variables and security headers.

---

## 7. Migration stages

- **Stage 0 — Decisions & baseline.** Confirm open decisions (§9); add `vercel.json`; baseline build.
- **Stage 1 — Mongo layer.** `lib/mongodb.ts` (global cached connection), models for the 18 collections, indexes, validation, timestamps.
- **Stage 2 — Auth bridge.** Reuse `requireUserId` / `requireAdmin`. No auth changes.
- **Stage 3 — Replace functions → API routes.** Group by group; rewire `callables.*` in `lib/firebase/functions.ts` to `apiRequest()`.
- **Stage 4 — Remove direct Firestore client access.** Convert `userData.ts`, `content.ts`, AdminClient comments to API routes, keeping identical function signatures so components are untouched.
- **Stage 5 — Data migration.** Firestore → Mongo script with dry-run + validation; idempotent; no deletes; no production overwrite; Firestore left intact.
- **Stage 6 — Remove functions dependency (after verification).** Update `firebase.json`; stop deploying `functions/`; prune deps. Keep Firebase Auth + Firestore.
- **Stage 7 — Vercel prep.** Env vars, Atlas network access, rate limiting, error hygiene, security headers.
- **Stage 8 — Testing.** Verify auth flows, dashboard data, community, appointments, content, settings, DB error handling, API access restrictions.

---

## 8. Environment variables

- `MONGODB_URI`, `MONGODB_DB_NAME` (server-only, never `NEXT_PUBLIC_`)
- Firebase Admin credentials — brief uses `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`; app currently uses `FIREBASE_ADMIN_PROJECT_ID` / `FIREBASE_ADMIN_CLIENT_EMAIL` / `FIREBASE_ADMIN_PRIVATE_KEY`
- Existing: Stripe, Cloudinary, Resend keys

Update `.env.example`, `.gitignore`, and add environment documentation.

---

## 9. Open decisions (blocking)

1. **Wallet/crypto** — confirm out of scope (audit found none) or provide the code location.
2. **MongoDB driver** — Mongoose (suggested by brief) or native driver.
3. **Cutover style** — incremental per-feature (app stays live) or big-bang switch.
4. **Env var naming** — standardize on `FIREBASE_*` (brief) or keep `FIREBASE_ADMIN_*` (existing).
5. **Firestore retirement** — keep running in parallel until Mongo is verified, and remove only with explicit approval?

---

## 10. Safety rules (from the brief)

- Do not rebuild the app or redesign the UI.
- Do not remove working features.
- Do not delete Firestore data or run destructive migrations automatically.
- Do not modify production data or deploy without explicit approval.
- Do not expose credentials to the client.
- Do not claim a feature works unless tested.

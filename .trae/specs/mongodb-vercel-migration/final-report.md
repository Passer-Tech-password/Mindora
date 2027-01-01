# Mindora — Migration Final Report

**Firebase Cloud Functions → MongoDB Atlas + Vercel Serverless**
- Date: 2027-01-01
- Spec: [plan.md](./plan.md)
- Production: https://www.mindora-i.com
- Latest commit: `b62cfea`

---

## 1. Outcome summary

The backend no longer depends on Firebase Cloud Functions. All server logic runs
as Next.js route handlers on Vercel, reading/writing MongoDB Atlas. Firebase
**Authentication is unchanged** (clients keep their existing sessions; the server
verifies ID tokens with the Firebase Admin SDK). Mobile/web UI, routes and
feature set are unchanged. No data was deleted; Firestore was left intact.

Production now behaves identically to local development for every endpoint that
was tested (see §4).

---

## 2. Architecture: before → after

| Layer | Before | After |
|---|---|---|
| Database | Cloud Firestore (18 collections) | MongoDB Atlas (Mongoose, same 18 collections) |
| Backend | 39 Cloud Functions (v2 `onCall`, never deployed — Spark plan) | 37 Next.js route handlers under `app/api/*` |
| Auth | Firebase Authentication | Firebase Authentication (**unchanged**) |
| Hosting | Vercel + Firebase | Vercel (serverless) |
| Uploads | Cloudinary (unchanged) | Cloudinary (unchanged, lazily loaded) |
| Payments | Stripe | Stripe (code ready; keys pending — see §7) |

Client call sites (`lib/firebase/functions.ts` `callables.*`) were rewired to
`apiRequest()` so component code was not touched.

**API routes (37):** `admin/appointments(+/[id])`, `admin/blog(+/[id])`,
`admin/comments`, `admin/profiles`, `admin/reports/[id]`, `admin/stats`,
`admin/users(+/[id])`, `appointments(+/[id])`, `blog(+/[id])`,
`careers/openings`, `cloudinary/upload`, `community/posts(+/[id])(+/comments)(+/like)`,
`community/reports`, `contact`, `content/affirmations(+/[id])`,
`content/audios(+/[id])`, `content/challenges`, `newsletter`,
`stripe/checkout`, `stripe/portal`, `stripe/webhook`, `user/account`,
`user/daily-affirmation`, `user/moods`, `user/profile`, `user/saved-items`,
`user/settings`.

---

## 3. What changed (code, config, infrastructure)

**Code / config (committed to `main`):**
- `fcf57c4` migrate data layer to MongoDB + Mongoose models.
- `57c4264` add `export const dynamic = "force-dynamic"` to API routes (fixes
  `DYNAMIC_SERVER_USAGE` at build).
- `d6af09c` correct Mongoose `_id` as a String path (Firestore string ids);
  set `engines.node = 22.x` (required by `firebase-admin@14`).
- `db21ed9` `parseLimit` pagination utility.
- `7580737` Cloudinary route: lazy-load SDK + pre-validate `CLOUDINARY_URL`
  (prevents module-load crash → returns 503 JSON instead).
- `22aef3f` **pin `jose` to `4.15.9`** (`overrides`) — the Vercel parity fix (see
  §4.1).
- `4c2c756` pin `lru-cache` to `10.4.3` (retained as belt-and-suspenders).
- `b62cfea` map rejected Firebase tokens to `401` instead of `500`.
- `110d3b1` migration script updated to the `firebase-admin@14` modular API.

**Infrastructure:**
- MongoDB Atlas **Network Access**: `0.0.0.0/0` allowlisted so Vercel's dynamic
  serverless egress can connect (DB auth still required on top).
- Vercel env vars confirmed present: `MONGODB_URI`, `MONGODB_DB_NAME`,
  `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`,
  `FIREBASE_ADMIN_PRIVATE_KEY`.
- `vercel.json` (framework `nextjs`, security headers) and `next.config.mjs`
  (`Cache-Control: no-store` on `/api/*`) retained.

---

## 4. Verification evidence

### 4.1 Root cause and fix of the production-only failure

**Symptom:** API routes returned an opaque HTML `500` on Vercel while working on
localhost; the client surfaced `Request failed (500).`

**Root cause (proven via a temporary in-app diagnostic on production):**
Vercel's Node runtime (`22.24.0`) runs with `require(esm)` **disabled**.
`firebase-admin` is a Next.js server-external package (Next's built-in
`server-external-packages.json`), so it is loaded with a native `require()`.
`firebase-admin/auth → jwks-rsa → require('jose')`, and `jose@6` ships ESM-only —
so the `require()` threw `ERR_REQUIRE_ESM` *while the route module loaded*, before
any handler ran. Local Node had `require(esm)` enabled, hiding the fault.

Production reported the error verbatim:
```
"firebase-admin/auth": { "ok": false,
  "detail": "ERR_REQUIRE_ESM require() of ES Module
   /var/task/node_modules/jose/dist/webapi/index.js from
   /var/task/node_modules/jwks-rsa/src/utils.js not supported." }
```

**Fix:** `"jose": "4.15.9"` in `package.json` `overrides` (v4 is dual CJS/ESM).
Verified with the Vercel-equivalent runtime (`--no-experimental-require-module`):
`firebase-admin/auth (require-esm OFF): OK`.

### 4.2 Production endpoint checks (post-deploy)

| Endpoint | Result |
|---|---|
| `GET /api/blog` | `200` `application/json` (`[]`) |
| `GET /api/careers/openings` | `200` (`[]`) |
| `GET /api/content/audios`, `/api/content/challenges` | `200` (`[]`) |
| `GET /api/user/profile` (no/invalid token) | `401 {"error":"unauthenticated"}` |
| `GET /api/community/posts`, `/api/user/moods`, `/api/admin/stats` | `401` |
| `GET /` , `/login`, `/blog`, `/dashboard` | `200 text/html` |
| `GET /api/newsletter`, `/api/stripe/webhook` | `405` (correct: POST-only) |

No HTML `500`s remain. Local (`next start`, `require(esm)` disabled) produced the
same results.

### 4.3 Build

`npm run build` succeeds (35 pages, 37 dynamic API routes, 0 type/lint errors).

---

## 5. Data migration result

Script: `scripts/migrate-firestore-to-mongo.mjs` — non-destructive, idempotent
(`$setOnInsert`), **dry-run by default**, Firestore untouched.

- Dry-run then `--apply` executed (`110d3b1`).
- **Result: `read from Firestore: 14` → `inserted: 14` (all in `moods`).**
  Every other Firestore collection was empty, so MongoDB already held the only
  other documents present. Firestore was **not modified**.

Practical note: Firestore holds almost no data, so most `[]` API responses reflect
genuinely empty collections rather than a fault.

---

## 6. Security review

- **Secrets**: MongoDB/Firebase/Stripe/Cloudinary values are server-only and never
  sent to the client; no `NEXT_PUBLIC_` DB credentials.
- **Auth**: every non-public route verifies a Firebase ID token; `requireAdmin`
  enforces the admin whitelist/claim. Rejected tokens now return `401` (§3).
- **API caching**: `/api/*` forced `no-store` so per-user responses are never
  cached publicly.
- **Error hygiene**: `apiErrorResponse` maps DB-down → `503`, invalid input →
  `400`, unknown → generic `500` (details logged server-side only).
- **Atlas**: `0.0.0.0/0` opens the network; the cluster still requires
  authentication (least-privilege DB user). Tighten later with Vercel static IPs
  if desired.
- **Scope correction (confirmed)**: a repository-wide search for
  `wallet|crypto|deposit|withdrawal|blockchain|web3|portfolio` found **no matches**;
  those brief items do not exist in this codebase and were not invented.

---

## 7. Remaining items, risks, rollback

**Remaining / not done:**
- **Stripe is unconfigured** on both localhost and Vercel. Add
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`,
  `STRIPE_PRICE_YEARLY` (Vercel: all environments; local: `.env.local`) and point
  a Stripe webhook at `https://www.mindora-i.com/api/stripe/webhook`
  (`checkout.session.completed`, `customer.subscription.*`, `invoice.payment_failed`).
- **Rate limiting** on API routes — not implemented.
- **Firestore retained** as-is (read-only source); it is no longer read by the app
  except by the migration script.
- Firestore currently holds almost no data, so authenticated dashboards will look
  empty until users (re)create content.

**Risks:**
- Vercel serverless uses dynamic egress IPs → Atlas must keep `0.0.0.0/0` (or use
  Vercel static IPs). Otherwise DB routes return `503` JSON.
- Keeping `firebase-admin`/`mongodb`/`mongoose` external relies on Node ≥ 22 with
  a dual CJS/ESM `jose`; upgrading `jose` back to v6 would reintroduce
  `ERR_REQUIRE_ESM` on Vercel.

**Rollback:** revert the `jose`/`lru-cache` overrides and redeploy the last good
Vercel build. Data lives in Atlas; no destructive migration was run, and Firestore
is intact, so both stores remain available.

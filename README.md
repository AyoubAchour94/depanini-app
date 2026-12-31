# Depanini

On-demand towing marketplace for Tunisia (Uber/Bolt-style). A TypeScript
monorepo: one React Native (Expo) codebase that ships as **two apps**, plus a
Node.js API.

| Variant  | App name        | Bundle ID             | Audience          | Brand |
| -------- | --------------- | --------------------- | ----------------- | ----- |
| `user`   | Depanini        | `com.depanini.app`    | Customers         | blue  |
| `driver` | Depanini Driver | `com.depanini.driver` | Tow-truck drivers | amber |

> **Phase 1 = scaffolding only.** No feature logic yet. Both variants open a
> placeholder map of Tunis with an API health indicator, to prove the
> toolchain is wired up end to end.
>
> The previous Flutter implementation of Phase 1 is tagged `flutter-phase1`.

**Stack:** Expo (React Native, Expo Router, TanStack Query) · NestJS on Fastify ·
PostgreSQL + PostGIS (Drizzle ORM) · Firebase (Auth, Cloud Messaging) · Mapbox
(`@rnmapbox/maps`) · EAS Build/Submit · GitHub Actions · pnpm + Turborepo.

---

## 1. Project structure

```
apps/
├── mobile/                     # Expo app, both variants
│   ├── app.config.ts             # variant → name, bundle id, Firebase files, plugins
│   ├── eas.json                  # EAS build profiles (dev clients + 4 CI builds)
│   ├── .env.example              # EXPO_PUBLIC_* template
│   ├── firebase/<variant>/       # Firebase native config (git-ignored, see §3)
│   └── src/
│       ├── app/                  # Expo Router routes; _layout.tsx guards signed-in/out screens
│       ├── variant/              # variants.json + typed accessors (replaces flavors)
│       ├── config/env.ts         # validated EXPO_PUBLIC_* values
│       ├── theme/                # light/dark palette tinted per variant
│       ├── firebase/             # init status + current ID token
│       ├── auth/                 # session (AuthProvider), Firebase Auth calls, error messages
│       ├── api/                  # API client (attaches ID token) + queries (health, me)
│       ├── ui/                   # shared form components (TextField, ChoiceField, Button)
│       └── features/             # one folder per feature (auth/, account/, profile/, map/, status/)
├── admin/                      # Vite + React admin web app (driver review; more screens follow)
│   ├── .env.example              # VITE_* template (API URL, Firebase web config, Auth emulator)
│   └── src/                      # auth/ (sign-in, admin claim gate), api/ (client + queries), ui/, layout/, features/
├── api/                        # NestJS (Fastify adapter), ESM
│   ├── src/
│   │   ├── config/               # zod-validated env, fails fast at boot
│   │   ├── db/                   # Drizzle + pg pool, schema.ts
│   │   ├── auth/                 # FirebaseAuthGuard (verifies ID tokens)
│   │   ├── accounts/             # GET /me (creates the account on first sign-in), DELETE /me, PUT /me/{customer,driver}-profile
│   │   ├── common/               # ZodValidationPipe (request bodies via shared schemas)
│   │   ├── realtime/             # WebSocket /ws: auth, fan-out of trip events (docs/realtime.md)
│   │   ├── push/                 # device tokens, push notifications (docs/push.md)
│   │   ├── admin/                # /admin/*: driver review, lookups, queues, audit log (AdminGuard)
│   │   └── health/               # GET /health
│   ├── drizzle/                  # SQL migrations (0000 enables PostGIS)
│   ├── test/                     # e2e tests (supertest over Fastify)
│   └── Dockerfile                # Cloud Run image (build from repo root)
packages/
└── shared/                     # zod schemas + types used by app AND API
docker-compose.yml              # local Postgres + PostGIS
.github/workflows/              # CI, EAS builds, API deploy (see CI.md)
```

The shared package is the point of having TypeScript on both ends: the API
returns a `HealthResponse` and the app validates the response with the very
same `healthResponseSchema`.

---

## 2. First-time local setup

### Prerequisites

- **Node.js 24** (`.nvmrc`) and **pnpm** (`npm i -g pnpm`; the exact version is pinned in `package.json`)
- **Docker** (for the local database)
- For running the app on a device/emulator: **Android Studio** (SDK + emulator)
  and/or, on a Mac, **Xcode**. Not needed to build in the cloud with EAS.
- For EAS: an Expo account, then `npx eas-cli@latest login`

### Steps

```bash
# 1. Install everything (all workspaces)
pnpm install

# 2. Local env files (NOT committed) from the templates
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
#    → edit apps/mobile/.env and paste your Mapbox PUBLIC token (pk....)

# 3. Database: start Postgres+PostGIS and run migrations
pnpm db:up
pnpm --filter @depanini/api db:migrate

# 4. Firebase config files: see §3
```

The EAS project (`@ayoub1994/depanini`) is already linked via `EAS_PROJECT_ID`
in `app.config.ts`; ask the owner to add you to it on expo.dev.

---

## 3. Firebase config (per variant)

Each variant is a separate Firebase app (different bundle IDs), registered in
the `depanini-dev` project. Their native config files are **git-ignored**.
Download them with the Firebase CLI (`npm i -g firebase-tools`, `firebase login`):

```bash
cd apps/mobile

# USER app (com.depanini.app)
firebase apps:sdkconfig ANDROID 1:849858510710:android:4fe528092e458b30568457 -o firebase/user/google-services.json
firebase apps:sdkconfig IOS     1:849858510710:ios:6b8982e71464ddbf568457     -o firebase/user/GoogleService-Info.plist

# DRIVER app (com.depanini.driver)
firebase apps:sdkconfig ANDROID 1:849858510710:android:7adb45b0fedd299f568457 -o firebase/driver/google-services.json
firebase apps:sdkconfig IOS     1:849858510710:ios:0524d3b9372f46fa568457     -o firebase/driver/GoogleService-Info.plist
```

`app.config.ts` picks the files for the active variant. **When they are
missing, the app still builds and runs:** the React Native Firebase config
plugins are skipped, and in debug builds a small "Firebase not configured"
banner is shown. Same behavior as the Flutter version.

In EAS builds the files come from EAS **file** environment variables instead
(see CI.md).

### Google sign-in

"Continue with Google" shows on the sign-in and sign-up screens when
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set, or when the Auth emulator is in use (which needs no
Google setup). On iOS it also needs Sign in with Apple to be on (below): App Store guideline 4.8
wants both or neither.
To turn it on for a real Firebase project:

1. Firebase console, Authentication, Sign-in method: enable **Google**. This creates the OAuth
   clients.
2. Project settings, each **Android** app: add the SHA-1 and SHA-256 fingerprints of every key
   that signs it (`eas credentials`, the Play app signing key, and your debug keystore).
   Without them Google fails with `DEVELOPER_ERROR` (code 10).
3. Download the four native config files again (above) and update the EAS file variables. The iOS
   files now contain `REVERSED_CLIENT_ID`, which `app.config.ts` registers as a URL scheme.
4. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` to the **Web client ID** shown in the Google provider's
   settings (not the Android or iOS one), in `apps/mobile/.env` and in the EAS environments.
5. Web only: add the site's domain under Authentication, Settings, Authorized domains.
6. Make a new native build: the library has native code.

Keep the default "Link accounts that use the same email". When someone with a password account
continues with Google on the same address, they get **the same account**. If that email was never
verified (the app doesn't ask for it), Firebase removes the password and ends the other sessions,
because only Google proved who owns the address; "Forgot password?" is the way to set a new one.

### Sign in with Apple

"Continue with Apple" shows on iOS when `EXPO_PUBLIC_APPLE_SIGN_IN=1`, or when the Auth emulator is
in use (which needs no Apple setup). On web it shows only with the emulator, for testing, and never
on Android. Do these steps **before** setting the variable:

1. Apple Developer, Identifiers: enable **Sign in with Apple** on both App IDs (`com.depanini.app`
   and `com.depanini.driver`), one as the primary and the other grouped with it. `app.config.ts`
   always asks for this capability, so an iOS build with an older provisioning profile fails to
   sign: let `eas credentials` make new profiles.
2. Identifiers: create a **Services ID**, enable Sign in with Apple on it with the primary App ID,
   and add the return URL `https://<firebase project>.firebaseapp.com/__/auth/handler`.
3. Keys: create a key with **Sign in with Apple** and download it (only possible once). Keep it out
   of git.
4. Firebase console, Authentication, Sign-in method: enable **Apple** with the Services ID, the
   Team ID, the key ID and the key. Without the key sign-in still works on iOS, but the app can't
   revoke its access when an account is deleted (below).
5. Apple Developer, Services, Sign in with Apple for Email Communication: register
   `noreply@<firebase project>.firebaseapp.com`, or Apple drops the emails that Firebase sends to
   "Hide My Email" addresses.
6. Set `EXPO_PUBLIC_APPLE_SIGN_IN=1` in the EAS environments and make a new native build: the
   library has native code.

- **Button**: Apple's own on iOS, which follows the phone's language, not the one chosen in the app.
- **Name**: Apple gives it only at the first sign-in, and only if the person agrees. Firebase keeps
  it as the display name and onboarding starts with it; without one, the person types it. To get it
  again in a test, remove the app under Settings, your name, Sign in with Apple.
- **Deleting an account** linked to Apple asks for Apple again, after the password when there is one,
  then revokes the app's access at Apple (guideline 5.1.1(v)). If Apple gives no code or revoking
  fails, the account is still deleted, because the person asked for that and can't fix the cause;
  the failure goes to Sentry, when it is on. Where Apple isn't available (Android, or the switch is
  off), the password or Google confirms, and the screen tells how to remove the app in the person's
  Apple settings.

---

## 4. Running

### API

```bash
pnpm db:up                                  # if not running
pnpm --filter @depanini/api start:dev       # http://localhost:3000/health
```

`GET /health` returns `{ status, timestamp, db }`: 200 when the database is
reachable, 503 (`status: "degraded"`) when it is not.

### Firebase Auth emulator (local sign-in)

Sign-in can run against a local Firebase Auth emulator instead of the real
project: no console setup, throwaway accounts, and reset emails are printed
instead of sent.

```bash
pnpm emulators                              # Auth on :9099, UI on http://127.0.0.1:4000
```

Then point both sides at it (both lines are in the `.env.example` files):

- API: `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` in `apps/api/.env`. The API
  refuses to start with it when `NODE_ENV=production`.
- Mobile: `EXPO_PUBLIC_AUTH_EMULATOR_URL` (Android emulator: `http://10.0.2.2:9099`)
  and `EXPO_PUBLIC_WEB_AUTH_EMULATOR_URL` (`http://localhost:9099`) in `apps/mobile/.env`.

Remove those lines to use the real `depanini-dev` project.

Only development bundles (`expo start`, `pnpm share`, development builds) use the emulator. A
release build ignores the mobile variables, so setting one by mistake in EAS does nothing. The same
goes for the admin app: only its dev server uses `VITE_AUTH_EMULATOR_URL`, a build leaves it out.

### End-to-end flow check

`pnpm e2e:flow` walks the whole customer + driver flow (profiles, documents, admin
review, estimate, request, presence, nearby, offer, accept, job, trip stages, completion,
cancel) over HTTP against a running stack, checks each response against the
`@depanini/shared` schemas and deletes its throwaway accounts at the end. It grants
the admin claim to its own admin account through the emulator (see below). It needs the built shared
package, Postgres, the Auth emulator and the API started with the emulator:

```bash
pnpm --filter @depanini/shared build
pnpm db:up
pnpm emulators                              # own terminal
pnpm --filter @depanini/api start:dev       # own terminal
pnpm e2e:flow                               # E2E_API_URL, E2E_AUTH_EMULATOR override the defaults; E2E_WS=off skips /ws; start the API with PUSH_INBOX=1 to check pushes too
```

It prints one line per step and exits non-zero on the first failure. Add steps
to the `STEPS` list in `scripts/e2e/flow.mjs`.

### Admin accounts

Every `/admin/*` route needs a Firebase ID token with the custom claim `admin: true`
(`AdminGuard`: `401` without a valid token, `403` without the claim). The claim is set
by a script, never by the API:

```bash
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 pnpm admin:grant someone@example.com            # grant (emulator)
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 pnpm admin:grant someone@example.com --revoke   # remove it
```

- The account must already exist (sign up first), and must **sign in again** (or
  refresh its ID token) before the claim reaches the API. A revoked claim stays in
  tokens already issued until they expire, an hour at most.
- The project is `FIREBASE_PROJECT_ID` (or `--project <id>`), `depanini-dev` by default.
- Without `FIREBASE_AUTH_EMULATOR_HOST` the script **refuses to run**, because it would
  change a real Firebase project. Granting admin on a real account is the owner's call:
  pass `--yes-real-project` with credentials (`GOOGLE_APPLICATION_CREDENTIALS`, or
  `gcloud auth application-default login`).
- Every admin action (approve, reject, resolve) is written to the audit log
  (`GET /admin/audit`), which outlives the admin's account.

The script's safety check has unit tests: `pnpm test:scripts`.

### Admin web app

A separate Vite + React app for the team (`apps/admin`): it signs in with Firebase Auth
(email/password) and only lets in accounts with the `admin` claim (see **Admin accounts**);
anyone else sees "Not an admin" and is signed out. Screens so far: the driver review queue,
the drivers list (status filter) and a driver page with the documents inline and
Approve / Reject (reason required, confirm dialog).

```bash
cp apps/admin/.env.example apps/admin/.env   # defaults target the local API and the Auth emulator
pnpm --filter @depanini/shared build
pnpm db:up
pnpm emulators                              # own terminal
pnpm --filter @depanini/api start:dev       # own terminal; CORS_ORIGINS must list http://localhost:5173
pnpm --filter @depanini/admin dev           # http://localhost:5173
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 pnpm admin:grant someone@example.com   # after they sign up
```

The admin has no sign-up screen: create the account in the Auth emulator UI
(http://127.0.0.1:4000) or with a mobile/e2e sign-up, then grant it. `pnpm share admin` shares
the app (with the API and emulator) through Cloudflare tunnels, like the mobile web apps; it is
not part of `pnpm share both`.

`pnpm e2e:admin` drives it with Playwright against a running stack (`E2E_ADMIN_URL`,
`E2E_API_URL`, `E2E_AUTH_EMULATOR`; defaults 5173, 3000, 9099): it creates a driver with documents
through the API, checks a non-admin is turned away, grants an admin, approves the driver in the
browser and checks the driver can then go online. A second test seeds a completed trip with a
customer report and a payment dispute, resolves both in the browser and checks the customer sees
the report resolved and the audit log lists both actions.

Screens: review queue and drivers, users (search by email or phone), trips (search by id, receipt,
customer or driver; status and date filters), reports and payment disputes (open first, resolve
with a note), and the audit log. A 401/403 from the API mid-session signs the admin out ("Not an
admin").

The admin app is in French by default, with English one click away: the language switch in the sidebar (and on
the sign-in page) is remembered in the browser, `<html lang>` follows it, and dates and numbers go through
`Intl`. Texts live in `src/i18n/locales/{fr,en}/*.json` (a test checks every `en` key exists in `fr`); a lint rule
refuses hard-coded text in JSX. There is no Arabic: it is a desktop tool for the team. The Playwright
specs pin English except the one that checks the French default.

To add a screen: a `<Route>` in `src/App.tsx`, an entry in `src/layout/nav.ts`, queries next to
`src/api/drivers.ts`, and the `@depanini/shared` schema for the response.

### Browser end-to-end test

`pnpm e2e:web` drives the real screens of both web apps with Playwright
(Chromium): a customer and a driver each get a browser context, sign up, set
up their profiles, upload the driver's documents (fixtures in `e2e/web/fixtures/`) and get them rejected once, then approved by a throwaway admin through the admin API (`E2E_API_URL`, `E2E_AUTH_EMULATOR`; the admin claim is granted with `scripts/admin-grant.mjs`), and walk a tow from request to completion (offer, accept,
trip steps, cash drop-off, payment confirmation, receipts, earnings, history),
then delete their accounts through the UI. It records a trace on failure, and
screenshots of both receipts in `test-results/`.

It also checks, in both apps, that the delete-account link on the Account
screen is on screen and tappable in every language and theme, on a small
phone and with larger text, and that on the small phone no Account control
overlaps, clips or breaks a word (`e2e/web/account-delete-link.spec.ts`; it
deletes its own throwaway users through the API).

The same measurements run on the driver profile form, verification, home, offer,
job, job summary and lists, on the Account screen, and on the customer's offers,
active trip, trip complete, history, trip detail and "report a problem", in
every language, on the small phone at normal and larger text
(`e2e/web/large-text-screens.spec.ts`). They also catch a word broken in two,
a line cut short, text outside its box or under the bottom sheet, a label
against the sides of its button, a price or plate split over two lines, and a
stepper button against its fare. On the offer screen it also checks what shows
before anything is dragged or scrolled (the fare, both addresses, the
counter-offer amounts, their button and Accept, which stays put), with long
addresses too, and it repeats the screens that name
someone with a 45-letter name that has no space. It answers the API in the browser, so it needs
only the two web apps and the Auth emulator, and `E2E_SHOTS_DIR` makes it write
a screenshot of each screen.

`e2e/web/google-sign-in.spec.ts` signs in through the emulator's own Google
window: a new and a returning user, a password account with the same email (up to resetting the password Google removed), a
closed, blocked or offline window, and the button in every language and theme.
`e2e/web/apple-sign-in.spec.ts` does the same for Apple, with a "Hide My Email" address, and
checks that closing the window or using another Apple Account deletes nothing, also for an account
that has a password too, and deletes one where Apple isn't available (an account with only Apple
is asked to confirm a second time there). Both specs check that a
refused account leaves no Firebase user behind.

`e2e/web/sign-in-errors.spec.ts` presses "Sign in" twice with a wrong password on a small phone
with large text, in every language, and checks that the error is brought into view both times. It
needs only the customer web app and the Auth emulator.

`e2e/web/map-recenter.spec.ts` drags the map of the customer's live trip on a small phone, moves
the truck away and taps the re-center button, in French and Arabic. It also double-clicks the button
and zooms with the mouse wheel. It answers the API and its
socket in the browser, so it needs only the customer web app and the Auth emulator.

`e2e/web/forgot-password.spec.ts` leaves a field empty and loses the connection on the sign-in
forms, on a small phone at normal and large text in every language: each is said at once, and a
reset link asked for offline is not sent later. It needs the customer web app and the Auth emulator.

`e2e/web/double-tap.spec.ts` taps a button and then the same point again once the server has
answered and another button is there, for each place where that second tap would cost something
(the offer screen, the job's steps, the customer's offers, sending a request, paying). The second
tap does nothing; a later one works. It answers the API in the browser, so it needs only the two
web apps and the Auth emulator.

It assumes a running stack: Postgres, the Auth emulator, the API, and Expo web
for each variant. `pnpm share both` provides that on the default ports
(customer 8081, driver 8082); or start your own, with the web apps pointed at
your API (`EXPO_PUBLIC_WEB_API_URL`, `EXPO_PUBLIC_WEB_AUTH_EMULATOR_URL`) and
the API's `CORS_ORIGINS` listing both web origins. Maps need
`EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` in `apps/mobile/.env` and network access.

```bash
pnpm --filter @depanini/shared build
npx playwright install chromium             # once
E2E_CUSTOMER_URL=http://localhost:8081 E2E_DRIVER_URL=http://localhost:8082 pnpm e2e:web
```

Both URLs default to the values above. The apps need a **real** Mapbox public
token: with a fake one the map's 403 error toast covers buttons and the clicks
time out (the screenshot specs avoid this with `E2E_SHOTS_MAP_STUB=1`). The browsers report a position in
Tunis, the driver uses the **Test location** row (dev builds), and the
drop-off search is answered with a fixed La Marsa, Tunis (Mapbox can rank a
namesake 400 km away first). A leftover request from an earlier run does not
disturb it. A new request reaches a driver as a `nearby.changed` push (see
`docs/realtime.md`), not by polling, so a run takes about a minute.

### Mobile

The app uses native modules (Mapbox, Firebase), so it runs in a **development
build**, not Expo Go. Build and install one per variant once, then iterate
with the dev server:

```bash
cd apps/mobile

# Local native build (needs Android Studio / Xcode):
pnpm android:user        # or android:driver, ios:user, ios:driver

# ...or build the dev client in the cloud and install it from the link:
npx eas-cli@latest build --profile development-user --platform android

# Then, for day-to-day work, start Metro for the variant you are running:
pnpm start:user          # or start:driver
```

The variant must match on both sides: a driver dev build needs `start:driver`.
The dev server serves the app config (name, `extra.appVariant`).

### Testing push on a device

Push needs a development build on a **physical phone** (simulators and the web build
do nothing), a Firebase project with the variant's config files (§3), an APNs key
for iOS (#100), and the native build itself (#2). The API sends with
`PUSH_PROVIDER=fcm` (see `docs/push.md`).

The token is an **FCM registration token on both platforms** (the API sends through
FCM, which maps it to APNs on iOS): `@react-native-firebase/messaging` provides it,
`expo-notifications` does the permission prompt (one prompt), the Android channel, the
foreground behaviour and tap handling.

1. Install the dev build of the variant and sign in. If notifications were already
   allowed on this phone, the token is registered right after sign-in.
2. Otherwise the permission prompt comes at the first useful moment, never at app
   start: the customer app after the first successful request submit, the driver
   app the first time the driver goes online.
3. Put the app in the background and cause an event (a driver offers, the customer
   accepts, the trip moves on, ...). Tapping the notification opens the screen for
   it, also when the app was closed. While the app is open the push only joins
   the notification list; the screens update over `/ws`.
4. Signing out removes the token from the account. A token refreshed by the OS is
   registered again on its own.

Code: `apps/mobile/src/push/` (`index.ts` talks to `expo-notifications`,
`routing.ts` maps a push to a screen, `PushProvider.tsx` ties it to sign-in and
navigation). `index.web.ts` is the web stand-in, which does nothing.

### Web (quick UI checks, no emulator)

```bash
cd apps/mobile
pnpm web:user            # or web:driver → http://localhost:8081
```

When switching between `web:user` and `web:driver`, add `--clear`
(`pnpm web:driver --clear`): Metro caches the bundle with the previous variant
baked in, so you would otherwise see the wrong app.

The web build is a development convenience, not a shipped target. Native-only
pieces have web stand-ins: `TunisMap.web.tsx` (Mapbox GL JS instead of the
native SDK) and `firebase.web.ts` (Firebase JS SDK with the project's web app,
configured by `EXPO_PUBLIC_FIREBASE_WEB_CONFIG`). It calls the API at
`EXPO_PUBLIC_WEB_API_URL`; the API must allow the origin via `CORS_ORIGINS`
(already in `apps/api/.env.example`).

### Share (try the web app from a phone, anywhere)

```bash
pnpm db:up
pnpm share               # or: pnpm share driver | pnpm share both | pnpm share admin
```

Opens Cloudflare quick tunnels (needs `cloudflared`:
`winget install Cloudflare.cloudflared`, no account) to the web app, the API
and the Auth emulator, starts the API and Expo web with those public URLs, and
prints the app link. `both` shares the customer app (8081) and the driver app
(8082) at once, with a tunnel each, and prints a `Customer` and a `Driver`
link. Stop any API or Expo already running on 3000/8081 (and 8082 for `both`) first;
a running Auth emulator is reused. The URLs are random and change on every
run, and anyone with them can use the app until you press Ctrl+C. Only
emulator accounts exist there.

### Testing from outside Tunisia

Every location must be inside Tunisia, so the real GPS of a tester abroad never
works. In the driver app, development builds (and any build made with
`EXPO_PUBLIC_ENABLE_TEST_LOCATION=1`) show a **Test location** row on the home
screen: **Set on map** picks a place in Tunisia, which is then sent as the
driver's location (no location permission needed), and **Use device GPS**
switches back. On web the choice survives a reload (localStorage); on native it
lasts until the app is closed. Customers can move the pickup pin anywhere in
Tunisia; it starts in Tunis when the GPS is outside the country.

**Reaching the API from a device:** `localhost` is the device itself. Use
`http://10.0.2.2:3000` from the Android emulator, or your computer's LAN IP
from a physical device, in `EXPO_PUBLIC_API_URL`.

---

## 5. Secrets & environment variables

| Where          | Mobile                                                         | API                          |
| -------------- | -------------------------------------------------------------- | ---------------------------- |
| **Local**      | `apps/mobile/.env` + `apps/mobile/firebase/<variant>/`          | `apps/api/.env`              |
| **CI / cloud** | EAS environment variables (plain, secret and file; see CI.md)  | Cloud Run service variables  |

- Mobile values are read in `src/config/env.ts`. `EXPO_PUBLIC_*` values are
  **inlined into the app bundle**, so only public values go there (the Mapbox
  `pk.` token is public by design).
- The API validates its environment with zod at boot (`src/config/env.ts`) and
  refuses to start with a readable error if something is missing.
- API hardening variables (all optional; the defaults suit Cloud Run):

  | Variable                | Default | What it does                                                                                                   |
  | ----------------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
  | `TRUST_PROXY_HOPS`      | `1`     | Proxies in front of the API; the client IP is read that many hops from the end of `X-Forwarded-For`. `0` when clients connect directly. |
  | `THROTTLE_TTL_MS`       | `60000` | Window of the rate limits.                                                                                     |
  | `THROTTLE_LIMIT`        | `300`   | Requests per window per signed-in user (Firebase uid), or per IP signed out. `429 rate_limited` + `Retry-After` past it. `/health` is exempt. |
  | `THROTTLE_WRITE_LIMIT`  | `60`    | Of those, writes (anything but `GET`, `HEAD`, `OPTIONS`).                                                      |
  | `UPLOAD_LIMIT_PER_HOUR` | `20`    | Document uploads per driver per rolling hour, counted in Postgres. `429 upload_limit_reached` past it.         |
  | `UPLOAD_LIMIT_PER_DAY`  | `60`    | The same per rolling day.                                                                                      |
  | `REQUEST_TIMEOUT_MS`    | `30000` | A handler still running after this answers `503`. Uploads and WebSockets are exempt.                           |
  | `LOG_LEVEL`             | `info`  | JSON logs (`nestjs-pino`) with a request id (`x-request-id`, else Cloud Run's trace id, else a new one) on every line; tokens and cookies are redacted. Pretty-printed when `NODE_ENV=development`. |
- Error reporting (Sentry) is **off unless a DSN is set**; with none, the SDK is not
  initialised and nothing leaves the app. It reports errors only (no tracing, no
  replay), tagged with the app version (`release`) and the environment. Events are
  scrubbed before sending (`packages/shared/src/sentry-scrub.ts`): no authorization
  headers or cookies, emails, phone numbers (`+216...`), request bodies (so no document
  uploads) or IPs; only the user id stays. The API reports unexpected errors and 5xx
  responses, never 4xx.

  | Variable                 | Where  | What it does                                                                 |
  | ------------------------ | ------ | ---------------------------------------------------------------------------- |
  | `SENTRY_DSN`             | API    | Sentry project DSN (`apps/api/.env`, Cloud Run). `SENTRY_ENVIRONMENT` tags the environment (default `NODE_ENV`). |
  | `EXPO_PUBLIC_SENTRY_DSN` | Mobile | DSN baked into the app (EAS environment variable; public by design). `EXPO_PUBLIC_ENVIRONMENT` is the environment tag. |
  | `VITE_SENTRY_DSN`        | Admin  | DSN baked into the admin build. `VITE_SENTRY_ENVIRONMENT` overrides the environment tag (default: the Vite mode). |

  Source maps are not uploaded yet; CI.md ("Error reporting: source maps") says how to add it.
- `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` (Mapbox **secret** `sk.` token with
  `DOWNLOADS:READ`) is only needed when building native code: export it in your
  shell for local native builds; it is an EAS secret for cloud builds.

**Never committed** (see `.gitignore`): `.env` files, `google-services.json`,
`GoogleService-Info.plist`, service-account keys, keystores and signing files.
Committed templates end in `.example`.

---

## 6. Native configuration

There are no `android/` or `ios/` folders in git. Expo generates them
(Continuous Native Generation) from `app.config.ts` and config plugins at build
time (`npx expo prebuild` locally, automatically on EAS). Do not edit generated
native code by hand; change the config instead. This replaces the manual Xcode
scheme setup the Flutter flavors needed.

Already configured in `app.config.ts`:

- **Variant identity**: name, bundle ID / application ID, URL scheme, splash color.
- **Location permissions**: Android `ACCESS_FINE_LOCATION` +
  `ACCESS_COARSE_LOCATION`; iOS `NSLocationWhenInUseUsageDescription` +
  `NSLocationAlwaysAndWhenInUseUsageDescription` (iOS crashes without these
  the moment location is requested).
- **Mapbox**: `@rnmapbox/maps` plugin (native vector SDK). The public token is
  set at runtime from `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`.
- **Firebase**: `@react-native-firebase/{app,auth,messaging}` plugins, and
  `expo-build-properties` with `useFrameworks: "dynamic"` on iOS (required by
  React Native Firebase's Swift Package Manager setup) and `kotlinVersion` 2.4 on Android,
  which its Firebase SDK needs and Expo SDK 58 doesn't have by default. `firebase` is pinned to
  the exact version `@react-native-firebase/app` depends on: move them together, or web gets two
  copies of `@firebase/app` and sign-in breaks. `pnpm test:scripts` checks the lockfile for that.
- **Google sign-in**: the `@react-native-google-signin/google-signin` plugin, with the
  variant's iOS URL scheme when its `GoogleService-Info.plist` has one (§3), and its iOS SDK
  from Swift Package Manager like Firebase's.
- **Sign in with Apple**: `ios.usesAppleSignIn` and the `expo-apple-authentication` plugin, which add
  the capability to both variants (§3).
- **Push**: the `expo-notifications` plugin (Android icon, tint = the variant's brand
  colour, default channel `default`). `apps/mobile/firebase.json` gives React Native Firebase the
  same channel: both libraries write it into the Android manifest, and the merge fails if they differ.

---

## 7. Database & migrations

Drizzle ORM over `pg`, Postgres 17 + PostGIS 3.5 locally (`docker-compose.yml`).

```bash
pnpm --filter @depanini/api db:generate   # create a migration from src/db/schema.ts changes
pnpm --filter @depanini/api db:migrate    # apply pending migrations
```

The first migration enables the `postgis` extension. Tables arrive with their
features: `users` holds accounts, and `customer_profiles` and `driver_profiles`
their profiles (see `GLOSSARY.md`).

---

## 8. CI/CD

GitHub Actions + EAS. Every PR runs the quality gates. EAS builds are started by
hand at milestones (`gh workflow run eas-build.yml --ref develop`), which runs the
gates again and queues four builds (user/driver × Android/iOS). Android goes to EAS internal
distribution and iOS to TestFlight. Details, the secrets checklist, and the
API deploy are in **[CI.md](./CI.md)**.

---

## 9. Quality gates

```bash
pnpm lint          # ESLint (one flat config at the root)
pnpm typecheck     # tsc in every package
pnpm test          # Jest (mobile), Vitest (API unit + e2e, shared)
pnpm format:check  # Prettier
```

All of these run in CI. The API e2e tests need Postgres: run `pnpm db:up`
first. They use a separate `depanini_test` database (override with
`TEST_DATABASE_URL`), which they create and migrate themselves, so dev data is
never touched. CI runs the same PostGIS image as a service container.
Turborepo caches results, so unchanged packages are skipped.

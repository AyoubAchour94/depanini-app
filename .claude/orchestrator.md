# Orchestrator profile: Depanini

## Product

On-demand towing marketplace for Tunisia (Uber-style): a user app to request a tow and a driver app to accept and run it (see `README.md`). Launchable v1 covers tow requests, matching/dispatch, live tracking, pricing and payment, ratings, push notifications, admin/support tooling, hardening and a store release. Phase 1 (scaffolding) is done; Phase 2 (auth + profiles) is tracked in #11.

## Repo

- **Integration branch:** `develop`
- **Protected branches:** `main` and release branches
- **Layout:** `apps/mobile` (Expo app), `apps/api` (NestJS API), `apps/admin`, `packages/shared` (shared zod schemas)
- **Run serially (alone, first):** anything changing `packages/shared` or a DB migration
- **Read before coding:** `AGENTS.md`, `README.md`, `GLOSSARY.md`, `apps/mobile/AGENTS.md` (when touching the app). Issue commands: `docs/agents/issue-tracker.md`.

## Checks

- **Setup:** `pnpm install --frozen-lockfile`, `pnpm db:up` (API tests need Postgres)
- **Full check (what CI runs):** `pnpm format:check` and `pnpm turbo run lint typecheck test`
- **Parallel-safety:** one shared Postgres container for all worktrees (`pnpm db:up` is a no-op when it already runs); never start another one. Each worker uses its own test database: `export TEST_DATABASE_URL=postgres://depanini:depanini@localhost:5432/depanini_test_<short-name>` (verifiers: `depanini_test_pr<n>`), created on first run; drop it when done.

## End-to-end

`pnpm db:up`, `pnpm emulators` (Firebase Auth emulator), `pnpm --filter @depanini/api start:dev` against your test database, Expo web for the mobile app. API e2e tests: supertest against Postgres and the Auth emulator, as in `apps/api/test/`; mobile tests drive the screens against the API client. Walk HTTP flows with an emulator ID token.

- **Browser checks:** Expo web `http://localhost:8081` (user and driver flows), admin `http://localhost:5173` (`vite`), API `http://localhost:3000`, Auth emulator UI `http://localhost:9099`. Sign in only with emulator test users (create them in the emulator), never real phone numbers. Walk: sign-up/sign-in, profile, then each phase's flows (request a tow, driver accepts, tracking, rating) as they land; admin pages for the same data.
- **Project accounts in Chrome:** Firebase / Google Cloud (Depanini project), Expo / EAS, Apple Developer and Google Play Console (read only: store submissions need the user), the API host used by `api-deploy.yml`.

## Sharing and builds

- **Share a testable build:** `pnpm share` (see `README.md`), include the app link in reports
- **Milestone builds:** EAS builds cost quota and don't run on merge; offer `gh workflow run eas-build.yml --ref develop` and start it only after a yes

## Never auto-decided (project extras)

- Store submissions (Apple/Google), EAS builds beyond the agreed milestones, paid Firebase/Google Cloud plans (Blaze) or paid Expo plans
- Deploying the API (`api-deploy.yml`)
- Expo SDK, NestJS major, React Native upgrades

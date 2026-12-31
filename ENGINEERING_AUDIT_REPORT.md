# TransitOps — Engineering Integrity, Security & Portfolio-Readiness Audit Report

**Audit Date:** 2026-12-31  
**Scope:** Full-stack React 19 / TanStack Start / Firebase Realtime Database / Vercel application (`TransitOps`)  
**Constraint:** Preserve existing design identity, architecture, logistics workflows, Vercel free tier, and Firebase Spark compatibility. Do **not** deploy production security rules or rewrite git history.

---

## 1. Executive Summary

TransitOps was audited across security/authorization, data privacy, domain/mathematical integrity, audit logging, CSV handling, recruiter accessibility, automated testing, and UI responsiveness. Multiple **critical security vulnerabilities** and **operational/financial integrity defects** were confirmed and remediated in code and configuration without introducing paid services.

All **non-production automated checks passed**:
- `npm run typecheck`: **0 errors**
- `npx eslint src tests --quiet`: **0 errors**
- `npm run test`: **22 / 22 passed**
- `npm run test:rules` (Firebase RTDB Emulator `v4.11.2`): **8 / 8 passed**
- `npm run build`: **Succeeded** (Nitro `vercel` preset → `.vercel/output`)
- Playwright desktop (`1440×900`) & mobile (`390×844`): **32 / 32 passed** (0 console errors, 0 page errors, 0 horizontal overflows)

> **Action Required (Production):** Because this audit deliberately did **not** touch production Firebase rules, Auth users, or git history, the repository owner must complete the manual credential-rotation, custom-claim assignment, and production rules deployment steps in **Section 7**.

---

## 2. Original Findings & Remediation Matrix

### 2.1 Critical Security

| ID | Severity | Original Finding | Remediation Implemented |
|---|---|---|---|
| SEC-01 | Critical | Hardcoded admin credentials in `setup-admin.mjs`, `seed-data.mjs`, and displayed publicly in `src/routes/auth.tsx`. | Removed all hardcoded credentials and public demo autofill. Scripts now read `TRANSITOPS_ADMIN_EMAIL` / `TRANSITOPS_ADMIN_PASSWORD` strictly from environment variables (min 12-char check in `setup-admin.mjs`, emulator-default safeguard in `seed-data.mjs`). |
| SEC-02 | Critical | Hardcoded privileged email bypass (`ADMIN_EMAIL`) in `src/lib/auth-context.tsx` granted `admin` + `approved` client-side and tried to self-write RTDB admin profile. | Removed `ADMIN_EMAIL` completely. Trusted admin identity now derives exclusively from Firebase Auth custom claim `auth.token.admin === true` verified via `getIdTokenResult()`. |
| SEC-03 | Critical | `database.rules.json` granted root-level `.read: "auth != null"` and `.write: "auth != null"`. | Replaced with strict default-deny root (`.read: false`, `.write: false`) and granular per-collection/record rules with role checks, schema `.validate` rules, and query scoping. |
| SEC-04 | Critical | `firestore.rules` allowed any authenticated user to read all user docs and create docs with arbitrary `roles`/`status`. | Locked `firestore.rules` to complete default-deny (`allow read, write: if false;`) and removed unused `getFirestore` initialization from `src/integrations/firebase/client.ts`. |
| SEC-05 | High | Self-approval and role escalation possible on signup and profile update. | Signup now creates `roles: ["viewer"]`, `status: "pending"`, and optional `requested_role` (non-admin). Rules reject any non-admin write to `roles`, `status`, or `driver_id`; non-admins may update only `display_name` and `updated_at` on their own existing profile. |
| SEC-06 | High | `src/routes/pending.tsx` treated `status === null` as authorized (`status === "approved" \|\| status === null`); `_authenticated/route.tsx` allowed missing/unknown statuses through. | Implemented fail-closed gating in `auth-context.tsx`, `pending.tsx`, and `_authenticated/route.tsx`. Missing, unknown, `pending`, `rejected`, or role-less accounts cannot access operational routes. |
| SEC-07 | High | React Query cache was not cleared on sign-out or account switch (`__root.tsx` only invalidated when `nextUid` was truthy). | Unconditionally calls `queryClient.cancelQueries()` and `queryClient.clear()` on every auth UID transition, and prefixes query keys with `user.uid`. |
| SEC-08 | Medium | No reproducible `firebase.json` or local emulator config; `.gitignore` missed `.vercel/` and service account key patterns. | Added `firebase.json` (Auth 9099, RTDB 9000, UI 4000), `scripts/set-admin-claim.mjs`, and hardened `.gitignore`. |

### 2.2 Data Privacy & Authorization

| ID | Original Finding | Remediation Implemented |
|---|---|---|
| PRV-01 | `useVehicles`, `useDrivers`, `useTrips`, `useFuelLogs`, `useMaintenance` read entire collections regardless of role. | Added role-aware `enabled` guards and server-side RTDB query scoping: drivers query ONLY `trips` and `fuel_logs` with `orderByChild("driver_id").equalTo(driverId)` and read only `drivers/{driverId}`. |
| PRV-02 | No trusted link between Auth UID and driver record. | Admins can now link/unlink `user_profiles/{uid}/driver_id` ↔ `drivers/{driverId}/user_id` atomically in `/users`. Non-admins cannot alter `driver_id`. |
| PRV-03 | Driver PII (`contact_number`, `license_number`) exposed to non-managers; Analytics exposed driver safety leaderboard to non-managers. | Restricted `drivers` collection reads in RTDB rules to `admin` and `fleet_manager`. Gated leaderboard UI behind `isManager` with explicit privacy notice. |
| PRV-04 | React hooks called after conditional early returns in `fleet.tsx`, `drivers.tsx`, `analytics.tsx`, `audit.tsx`, and `users.tsx`. | Split route guards from content components so hooks execute unconditionally and unauthorized Firebase queries never fire. |
| PRV-05 | `users.tsx` protected admin rows using hardcoded email comparison and lacked driver linking. | Replaced with claim/role check + self-protection + driver-linking selector. |

### 2.3 Logistics & Mathematical Integrity

| ID | Original Finding | Remediation Implemented |
|---|---|---|
| LOG-01 | Forms and mutations accepted negative distances, cargo, revenue, fuel, cost, maintenance values, and out-of-range safety scores. | Created shared Zod schemas in `src/lib/schemas.ts` enforced on forms, mutations, CSV imports, and RTDB `.validate` rules. |
| LOG-02 | Trips could be dispatched with unavailable/in-shop/retired vehicles, busy/suspended/off-duty drivers, expired licenses, incompatible license classes, or overloaded cargo. | Added deterministic `validateTripDispatch()` in `src/lib/logistics.ts` enforcing all constraints plus duplicate active-assignment detection. |
| LOG-03 | Arbitrary trip status jumps (e.g., `COMPLETED → DRAFT`). | Enforced strict lifecycle state machine (`DRAFT → DISPATCHED/CANCELLED`, `DISPATCHED → COMPLETED/CANCELLED`, terminal states immutable). |
| LOG-04 | Vehicle/driver statuses stayed out of sync with trips and maintenance orders. | Added atomic multi-path side-effect updates (`computeTripSideEffects`, `computeMaintenanceVehicleStatus`): dispatching sets `ON_TRIP`, completing/cancelling restores `AVAILABLE` (and adds `actual_distance` to odometer), opening/closing active maintenance syncs `IN_SHOP`/`AVAILABLE`. |
| LOG-05 | Maintenance allowed `end_date < start_date` and closing without `end_date`. | Enforced via `maintenanceLogSchema` and `validateMaintenanceOrder()`. |
| LOG-06 | No real fuel efficiency calculation or anomaly detection engine. | Added `computeFuelEfficiencyKmPerL`, `computeCostPerLiter`, and deterministic rule-based `assessFuelLogAnomaly` (tank ceiling, `>1.5×` median volume, `>±25%` unit price deviation, `<70%` median km/L when `≥3` samples exist). |
| LOG-07 | Revenue summed across ALL trips including `DRAFT`/`CANCELLED`. | `computeFinancialSummary()` strictly filters `COMPLETED` trips for `realizedRevenue` and reports `DRAFT`/`DISPATCHED` separately as `pipelineRevenue`. |
| LOG-08 | `revenue - fuelCost - maintCost` was labeled "Net profit" / "Margin". | Renamed accurately to **Gross Operating Contribution (Fuel & Maint. only)** across UI and analytics, with explicit lists of included and excluded expenses. |
| LOG-09 | Overview chart said "Revenue vs operating cost" while plotting only fuel cost; UTC/local date mismatch. | Built UTC-safe `buildDailySeries()` combining `fuelCost + maintenanceCost` as `operatingCost` with accurate tooltips and labels. |

### 2.4 Audit Logging & CSV Integrity

| ID | Original Finding | Remediation Implemented |
|---|---|---|
| AUD-01 | Separate non-atomic audit write that swallowed errors silently. | Every mutation (`useUpsert`, `useTripMutation`, `useFuelLogMutation`, `useMaintenanceMutation`, `useDelete`, `adminUpdateUserProfile`, `bulkInsert`) now commits record changes + `audit_logs/{key}` atomically via multi-path `update(ref(rtdb), updates)`. |
| AUD-02 | Audit records could be read, modified, or deleted by any authenticated user. | RTDB rules restrict reads to `auth.token.admin == true`, bind `actor_id == auth.uid` and `created_ts == now`, and enforce strict append-only immutability (no updates or deletes by any client, including admins). |
| CSV-01 | `importCsv` accepted files when only 1 of N required columns existed. | `validateCsvImport()` in `src/lib/csv-tools.ts` requires **all** required columns. |
| CSV-02 | No shared schema validation, duplicate check, date check, or FK check on import; poor error reporting. | Integrated Zod validation, calendar-date verification, intra-file and existing-record uniqueness checks, and foreign-key lookup checks with a row-level **CSV Import Validation Report** dialog (1-based row numbers). |
| CSV-03 | No CSV spreadsheet formula injection protection on export. | Added `sanitizeCsvCell()` neutralizing `=`, `+`, `-`, `@`, `\t`, `\r` (including leading whitespace) on both headers and cell values. |

### 2.5 Recruiter-Friendly Public Demo

- Replaced the exposed admin demo box on `/auth` with **Explore Public Demo** linking to `/demo`.
- Built `src/lib/demo-data.ts` and `src/routes/demo.tsx` with **zero Firebase imports** (enforced by automated test `tests/demo-isolation.test.ts`).
- Features persistent synthetic-data disclosure banner, role switcher (`Admin`, `Fleet Manager`, `Financial Analyst`, `Driver`, `Viewer`), visitor-isolated `sessionStorage` CRUD using shared validators, reset button, CSV/PDF export (labeled `"Synthetic Demonstration Data"`), and validated CSV import.

### 2.6 UI & Responsive Polish

- Added mobile drawer navigation (`Sheet`) to both `AppShell` and `/demo`.
- Fixed non-functional decorative header search/bell elements (removed misleading `⌘K` badge and bell dot).
- Standardized version label (`v3.0`).
- Disabled Recharts pie entrance animation (`isAnimationActive={false}`) so the lifecycle donut chart renders instantaneously.
- Tightened the `/demo` disclosure banner to stay single-line on 390px mobile viewports.

---

## 3. Production Project Migration (`transitops-9d250`)

- **Active Spark-plan Firebase project:** `transitops-9d250` (`https://transitops-9d250-default-rtdb.asia-southeast1.firebasedatabase.app`).
- **Status reported by owner:** Hardened RTDB security rules deployed, trusted `admin: true` custom claim verified, local `.env` configured, and administrator login working.
- **Follow-up hardening completed:**
  - Updated [`.env.example`](.env.example) to reference `transitops-9d250` with placeholder values for private/app-specific fields (zero real keys printed or committed).
  - Updated [`scripts/set-admin-claim.mjs`](scripts/set-admin-claim.mjs) to use modern modular Firebase Admin SDK imports (`firebase-admin/app`, `firebase-admin/auth`), explicit `project_id` verification (`--project`), and `--dry-run` support.
  - Upgraded [`seed-data.mjs`](seed-data.mjs) to be strictly **non-destructive**: validates all 28 linked synthetic records and foreign-key/capacity/license/conflict relationships with Zod, verifies explicit target project `transitops-9d250`, requires `--confirm-production` for non-emulator writes, requires the verified `admin: true` custom claim, refuses to overwrite any non-empty operational collection, and writes records + actor-bound `audit_logs` atomically via multi-path `update()`. Supports local operator-only `--admin-uid <uid>` authentication using modular Firebase Admin SDK `createCustomToken()` + client `signInWithCustomToken()` for Google Sign-In-only admin accounts (verifies service account `project_id === "transitops-9d250"` and never prints or persists tokens).
  - Fixed the **pending approval = 1** admin dashboard root cause: if an admin signed up before receiving the `{ admin: true }` custom claim, their own `user_profiles/{uid}` record retained `status: "pending"` / `roles: ["viewer"]`. `AdminOverview` now counts only *other* pending non-admin accounts and displays an actionable notice if the admin's own profile record needs syncing, and `Users` provides a **Mark my profile approved** action strictly scoped to `currentUser.uid` (never touching unrelated accounts).

### Legacy Compatibility Notes (If Migrating Existing Data)

1. **Legacy `roles` value `"manager"`:** Old `auth-context.tsx` mapped `"manager"` alongside `"fleet_manager"`. The hardened rules accept only `admin`, `fleet_manager`, `financial_analyst`, `driver`, and `viewer`. Migrate any existing `user_profiles/*/roles/0 == "manager"` records to `"fleet_manager"`.
2. **Existing admin account:** The hardcoded email bypass is gone. Before deploying rules on any environment, the admin UID must hold `{ admin: true }` via `scripts/set-admin-claim.mjs` and re-authenticate.
3. **Existing `driver` accounts:** Approved users with `roles/0 == "driver"` see an empty state until an admin links `user_profiles/{uid}/driver_id` to their corresponding `drivers/{driverId}` record in `/users`.
4. **Existing `fuel_logs` / `trips` records:** Records missing `driver_id` remain visible to Admin/Fleet Manager/Financial Analyst/Viewer, but are intentionally hidden from driver-scoped queries until assigned.
5. **Existing operational records:** Any legacy rows with negative numbers, non-ISO dates (not `YYYY-MM-DD`), or unrecognized status strings fail future writes under `.validate` rules until corrected.

---

## 4. Automated Verification Results

| Test Suite / Check | Command | Executed Result |
|---|---|---|
| TypeScript | `npm run typecheck` | Pass — 0 errors |
| ESLint (code & hooks rules; prettier formatting deferred) | `npx eslint src tests --quiet` | Pass — 0 errors |
| Unit: Logistics & math | `npm run test` (`tests/logistics.test.ts`) | Pass — 14 / 14 tests |
| Unit: CSV validation & formula injection | `npm run test` (`tests/csv.test.ts`) | Pass — 5 / 5 tests |
| Unit: Demo isolation & credential hygiene | `npm run test` (`tests/demo-isolation.test.ts`) | Pass — 3 / 3 tests |
| Firebase RTDB Emulator security rules | `npm run test:rules` (`tests/security.rules.test.ts`) | Pass — 8 / 8 tests |
| Non-destructive seeder on Auth + RTDB Emulators | `firebase emulators:exec --only auth,database` | Pass — 8 / 8 checks (email/password) + 12 / 12 checks (`--admin-uid` custom token, 0 token leaks, 28 linked records + 28 `audit_logs`, second run refused to overwrite, service-account project mismatch refused) |
| Production build (Nitro Vercel preset) | `npm run build` | Pass — `.vercel/output` generated |
| `npm ci` lockfile reproducibility | `npm ci --dry-run` (repo root) & clean `npm ci` (isolated dir) | Pass (updated after CVE-2026-102989 remediation) |
| `npm audit --omit=dev --package-lock-only` | Dependency advisory scan | 0 critical, 0 moderate, 5 high (breaking majors only: `firebase@13` / `@grpc/grpc-js` and `zod@4`) |
| `npm audit --package-lock-only` | Full dependency advisory scan | 0 critical, 0 moderate, 6 high (adds `@firebase/rules-unit-testing` devDep via `firebase@12`) |
| Playwright UI (Chrome, 1440×900 & 390×844) | `verify-ui.mjs` | Pass — 32 / 32 checks, 0 console errors, 0 page errors, 0 horizontal overflow |

### Security Rule Test Coverage Verified in Emulator
1. Unauthenticated read/write denied on root and all collections.
2. Pending, rejected, and missing-profile users denied all operational collections, audit logs, and user directory.
3. Self-approval, admin/manager role escalation, and `driver_id` spoofing denied on create and update; own `display_name` update allowed.
4. Cross-driver isolation enforced: full-collection reads denied, peer driver records denied, own `driver_id` query and own `drivers/{id}` record allowed, driver writes denied.
5. Financial analyst and viewer roles granted read access to non-PII operational data; denied `drivers`, `audit_logs`, `user_profiles`, and all writes.
6. Fleet manager granted operational CRUD; denied `audit_logs`, `user_profiles`, and approvals.
7. Schema validation rejects negative capacity, safety score > 100, non-ISO dates, and zero liters.
8. Profile `roles: ["admin"]` **without** `auth.token.admin === true` claim is denied admin access; verified claim succeeds; `audit_logs` rejects updates/deletes (even by admin) and spoofed `actor_id`.

---

## 5. Remaining Limitations & Honest Disclosures

1. **Firebase Spark Audit Logging Tradeoff:** Without Cloud Functions triggers (Blaze plan), audit entries cannot be made strictly server-authoritative. RTDB rules guarantee append-only immutability, actor UID binding, and server timestamp matching for any written audit entry, and the UI writes mutations + audit entries atomically via multi-path updates. However, a malicious client holding write permission could send a direct REST write to an operational node without writing an audit entry.
2. **Pre-existing Git History:** Previously exposed admin credentials were removed from `HEAD`, but still exist in earlier commit history (introduced in `adf3d23afa76e33854215866643a10afc5dd7f23`). Per instructions, git history was **not** rewritten. Rotate those credentials immediately.
3. **NPM Audit Advisories (CVE-2026-102989 / GHSA-qx66-fv34-fjm8 Remediated):**
   - **Root cause of Vercel failure:** `package-lock.json` previously pinned `@tanstack/react-start@1.168.32` and `@tanstack/start-server-core@1.169.17`.
   - **Fix applied (no `--force`, no `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS`):** Upgraded `@tanstack/react-start` to `^1.170.3` (resolved `1.170.3`), `@tanstack/start-server-core` to `1.170.1`, `@tanstack/react-router` to `^1.172.1` (`1.172.1`), `@tanstack/router-plugin` to `^1.170.3` (`1.170.3`), and `@tanstack/react-query` to `^5.109.0` (`5.109.0`). Also resolved non-breaking transitive advisories (`seroval@1.9.12`, `vite@8.4.6`, `dompurify@3.5.2`, `papaparse@5.7.2`, `websocket-driver`, `js-yaml`, `nanoid`, `browserslist`, `source-map-js`, `postcss`, `protobufjs`, `semver`, `baseline-browser-mapping`) and added missing optional `@emnapi/wasi-threads@1.2.3` lockfile entry required for `npm ci`.
   - **Reduced from 33 vulnerabilities (9 critical, 13 high, 11 moderate) to 5 high production advisories (0 critical, 0 moderate) / 6 high total:**
     - `firebase@12.19.0` → `@firebase/firestore` / `@firebase/firestore-compat` → `@grpc/grpc-js <=1.13.6` (unused in RTDB-only runtime code; fix requires breaking `firebase@13.5.1`).
     - `zod@^3.24.2` (`3.25.76`) → `GHSA-mrhx-c7xc-m3w5` (fix requires breaking `zod@4.6.7`; nested `@tanstack/router-plugin/node_modules/zod` is already `4.6.7`).
   - Note: `@firebase/rules-unit-testing` (dev-only) accounts for the 6th high advisory in full `npm audit` via its `firebase@12` peer dependency.
4. **No Live Telematics / GPS / AI:** TransitOps performs manual/CSV record tracking and deterministic statistical threshold checks. It does **not** implement live GPS tracking, IoT telematics, predictive maintenance, or AI/ML.
5. **Prettier CRLF Formatting:** Existing files use Windows CRLF endings; `eslint.config.js` disables `prettier/prettier` inside ESLint so lint checks focus on correctness and React Hooks rules rather than line-ending noise.
6. **Production Authenticated E2E:** Playwright verified `/auth`, all 10 unauthenticated redirects, and every `/demo` workflow/role/viewport. Live authenticated tests against production Firebase were intentionally skipped to avoid using real admin credentials in test scripts.

---

## 6. Deployment & Free-Tier Compatibility

- **Vercel Free Tier:** Preserved (`nitro({ preset: "vercel" })`, `.vercel/output` builds cleanly). `/demo` runs completely client-side/SSR without requiring Firebase env vars.
- **Firebase Spark Tier:** Preserved. Zero Cloud Functions, Blaze services, or paid APIs introduced. Admin custom claims are managed via the local one-time script `scripts/set-admin-claim.mjs`.

---

## 7. Manual Steps Requiring Owner Authorization (No Credential Values Included)

1. **Rotate Compromised Credentials Immediately:**
   - Open Firebase Console → Authentication → locate the previously exposed administrator account and **change its password** to a strong unique password (or delete and recreate it under a private email).
   - Enable Multi-Factor Authentication (MFA) if supported on your auth setup, and review the Firebase Authentication user list for any unauthorized accounts created while rules were permissive.
   - Review Firebase Realtime Database data for unexpected nodes or unauthorized modifications.
2. **Assign Trusted Admin Custom Claim:**
   - Download a temporary Firebase Admin SDK service account JSON from Firebase Console → Project Settings → Service Accounts. Store it **outside** this repository.
   - Run:
     ```powershell
     $env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\path\service-account.json"
     npm install --no-save firebase-admin
     node scripts/set-admin-claim.mjs --uid <your-admin-uid>
     ```
   - Delete or securely vault the service account JSON when finished.
3. **Verify Production Compatibility & Legacy Data:**
   - Check `user_profiles` for legacy `"manager"` roles → rename to `"fleet_manager"`.
   - Ensure approved driver profiles have valid `driver_id` mappings.
   - Ensure existing operational rows conform to the ISO date (`YYYY-MM-DD`) and non-negative numeric rules.
4. **Deploy Hardened Firebase Security Rules:**
   - Once steps 1–3 are complete:
     ```bash
     firebase deploy --only database,firestore:rules
     ```
5. **Confirm Vercel Environment Variables & Live URL:**
   - Ensure `VITE_FIREBASE_*` environment variables match the target Firebase project (note `VITE_FIREBASE_API_KEY` is a public web client identifier, not a secret, while rules provide the real security boundary).
   - Verify the deployed `/demo` and `/auth` routes after Vercel redeploys from GitHub.

<div align="center">

# TransitOps

**Logistics & Fleet Operations Command Surface**

[![Explore Public Demo](https://img.shields.io/badge/Explore_Public_Demo-/demo-c2571a?style=for-the-badge)](https://transit-ops-mu-liard.vercel.app/demo)
[![Live App](https://img.shields.io/badge/Live_App-transit--ops--mu--liard.vercel.app-171717?style=for-the-badge)](https://transit-ops-mu-liard.vercel.app)
[![React 19](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)](LICENSE)

*A security-hardened fleet register, driver compliance, dispatch validation, fuel anomaly, and cost-contribution platform built on React, TanStack Start, Firebase Spark-tier RTDB, and Vercel.*

</div>

---

## Live Public Demo (No Account Required)

Recruiters and reviewers can explore every workflow immediately at **[`https://transit-ops-mu-liard.vercel.app/demo`](https://transit-ops-mu-liard.vercel.app/demo)** (or click **Explore Public Demo** on the sign-in screen).

- Uses **clearly labelled synthetic data** completely isolated from Firebase.
- Persists simulated CRUD changes inside the visitor's browser `sessionStorage` with a one-click **Reset Demo Data** action.
- Includes a **Role Switcher** (`Admin`, `Fleet Manager`, `Financial Analyst`, `Driver`, `Viewer`) demonstrating scoped navigation, driver-only trip/fuel isolation, and restricted PII views.
- Enforces the exact same Zod schemas, trip lifecycle state machine, dispatch conflict/capacity/license-expiry checks, and rule-based fuel anomaly detection as the authenticated application.

---

## Screenshots

| Sign-in & Public Demo Entry | Demo Overview (Admin View) |
|---|---|
| ![Sign-in screen with Explore Public Demo CTA](docs/screenshots/auth-desktop.png) | ![Demo Overview dashboard](docs/screenshots/demo-overview-desktop.png) |

| Dispatch Lifecycle Board | Analytics & Cost-Basis Disclosure |
|---|---|
| ![Dispatch Kanban board](docs/screenshots/demo-dispatch-desktop.png) | ![Analytics charts](docs/screenshots/demo-analytics-desktop.png) |

| Scoped Driver Portal | Mobile Responsive Overview |
|---|---|
| ![Scoped Driver portal view](docs/screenshots/demo-driver-desktop.png) | ![Mobile demo overview](docs/screenshots/demo-overview-mobile.png) |

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["React 19 + TanStack Start (Vercel Free Tier)"]
    AuthUI["/auth & /pending (Fail-Closed Gate)"]
    DemoUI["/demo (Isolated Synthetic Sandbox)"]
    AppUI["/_authenticated/* (Role-Scoped Views)"]
    Domain["src/lib/schemas.ts · logistics.ts · csv-tools.ts"]
  end

  subgraph Browser["Visitor Browser"]
    Session["sessionStorage (demo state only)"]
    RQ["TanStack Query (UID-keyed, cleared on auth change)"]
  end

  subgraph Firebase["Firebase Spark (Free Tier)"]
    FBAuth["Firebase Auth (Admin SDK Custom Claim: admin=true)"]
    RTDB["Realtime Database (Default-Deny database.rules.json)"]
    FS["Cloud Firestore (Locked: allow false)"]
  end

  DemoUI <--> Session
  DemoUI --> Domain
  AuthUI --> FBAuth
  AppUI --> Domain
  AppUI <--> RQ
  RQ <--> RTDB
  FBAuth -.->|"Signed ID Token Claims"| RTDB
```

---

## Role–Permission Matrix

Enforced at the **database layer** in [`database.rules.json`](database.rules.json) (not only hidden in UI components). All accounts must have `status == "approved"`, except verified administrators carrying the Firebase Admin SDK custom claim `auth.token.admin == true`.

| Resource / Action | Unauthenticated / Pending / Rejected / Missing | Viewer | Driver (mapped `driver_id`) | Financial Analyst | Fleet Manager | Admin (`custom claim`) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `vehicles` read | Deny | Read | Deny | Read | Read | Read |
| `vehicles` write | Deny | Deny | Deny | Deny | Write | Write |
| `drivers` collection read (PII) | Deny | Deny | Deny | Deny | Read | Read |
| `drivers/{ownId}` read | Deny | Deny | Own only | Deny | Read | Read |
| `drivers` write | Deny | Deny | Deny | Deny | Write | Write |
| `trips` collection read | Deny | Read | Query `driver_id == ownId` only | Read | Read | Read |
| `trips` write | Deny | Deny | Deny | Deny | Write | Write |
| `fuel_logs` collection read | Deny | Read | Query `driver_id == ownId` only | Read | Read | Read |
| `fuel_logs` write | Deny | Deny | Deny | Deny | Write | Write |
| `maintenance_logs` read | Deny | Read | Deny | Read | Read | Read |
| `maintenance_logs` write | Deny | Deny | Deny | Deny | Write | Write |
| `user_profiles` list / approve / role assign | Deny | Deny | Deny | Deny | Deny | Full |
| `user_profiles/{ownUid}` display name update | Own only | Own only | Own only | Own only | Own only | Full |
| `audit_logs` read | Deny | Deny | Deny | Deny | Deny | Read |
| `audit_logs` append (actor-bound, server ts) | Deny | Deny | Deny | Deny | Append-only | Append-only |
| `audit_logs` update / delete | Deny | Deny | Deny | Deny | Deny | Deny |

---

## Verified Features

- **Zero hardcoded credentials or email bypasses** — Admin access uses Firebase Admin SDK custom claims (`admin: true`). No credentials exist in client code or scripts.
- **Fail-closed authorization & cache isolation** — Pending, rejected, missing, or unknown account statuses are denied access in both RTDB rules and UI routes. TanStack Query caches are UID-scoped and unconditionally cleared on sign-out or account switch.
- **Strict driver scoping & PII protection** — Drivers query only `trips` and `fuel_logs` matching their admin-assigned `driver_id`, plus their own `drivers/{driverId}` record. Financial analysts and viewers cannot read driver contact or license numbers.
- **Deterministic logistics validation** (`src/lib/logistics.ts`, `src/lib/schemas.ts`) — Enforces trip lifecycle transitions (`DRAFT → DISPATCHED → COMPLETED/CANCELLED`, terminal states locked), cargo capacity checks, duplicate vehicle/driver assignment prevention, license expiry and license-class eligibility (`HGV`/`MGV`/`LGV`), and automatic vehicle/driver status synchronization.
- **Statistical rule-based fuel anomaly checks** — Computes `km/L` and `₹/L` safely and flags tank-ceiling violations, `>1.5×` median volume spikes, `>±25%` median unit-price deviations, and `<70%` median efficiency drops (when `≥3` baseline samples exist). No AI/ML claims.
- **Honest financial accounting** — Counts only `COMPLETED` trips as realized revenue (pipeline revenue reported separately). Labels revenue minus recorded fuel and maintenance costs accurately as **Gross Operating Contribution (Fuel & Maint. only)** — **not** true net profit — and explicitly lists excluded expenses (wages, insurance, tolls, permits, depreciation, overhead).
- **CSV & PDF integrity** — Formula-injection protection on CSV export (`=`, `+`, `-`, `@`, `\t`, `\r` neutralized). CSV import requires **all** required columns, validates every row with shared Zod schemas, rejects duplicates and broken foreign-key references, and reports 1-based row-level errors in a validation dialog.
- **Append-only atomic audit entries** — Record mutations and audit entries commit via multi-path RTDB updates with `actor_id == auth.uid` and `created_ts == now`.

---

## Verification Results

All checks below were executed locally against the current working tree (no fabricated results):

| Check | Command | Result |
|---|---|---|
| TypeScript typecheck | `npm run typecheck` | Passed (0 errors) |
| ESLint (non-formatting rules) | `npx eslint src tests --quiet` | Passed (0 errors) |
| Unit, CSV & isolation tests | `npm run test` | **22 / 22 passed** (`logistics`, `csv`, `demo-isolation`) |
| Firebase RTDB Emulator security rules | `npm run test:rules` | **8 / 8 passed** (`firebase-database-emulator-v4.11.2`) |
| Production build (Nitro Vercel preset) | `npm run build` | Passed (`.vercel/output` generated) |
| Playwright desktop (`1440×900`) & mobile (`390×844`) | Chrome verification script | **32 / 32 passed** (0 console errors, 0 page errors, 0 horizontal overflow) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| UI / Framework | React 19, TypeScript 5.8, Tailwind CSS v4, shadcn/ui, Radix UI |
| Routing & Data | TanStack Start, TanStack Router, TanStack Query v5 |
| Validation | Zod v3 |
| Charts & Export | Recharts, PapaParse, jsPDF + jspdf-autotable |
| Auth & Database | Firebase Auth (custom claims), Firebase Realtime Database (Spark free tier) |
| Testing | Vitest 5, `@firebase/rules-unit-testing` v5, Firebase Local Emulator Suite, Playwright |
| Hosting | Vercel (Nitro `vercel` preset, free tier compatible) |

---

## Setup & Local Development

### Prerequisites
- Node.js 20+ (tested on Node v24.15.0)
- Java JDK 17+ (required for Firebase RTDB Emulator tests)
- Firebase CLI (`npm install -g firebase-tools`)

### 1. Install & Configure

```bash
git clone https://github.com/KrishMistry18/TransitOps.git
cd TransitOps
npm install
cp .env.example .env
```

Fill `VITE_FIREBASE_*` in `.env` with your Firebase web app config (never commit `.env` or service account keys).

> **Note:** You can run and explore **`/demo`** without configuring Firebase at all.

### 2. Run Dev Server & Checks

```bash
npm run dev           # Local app (http://localhost:5173)
npm run typecheck     # TypeScript strict check
npm run test          # Logistics, CSV & demo-isolation unit tests
npm run test:rules    # Firebase RTDB Emulator security-rules suite
npm run build         # Production build (.vercel/output)
```

### 3. Provisioning an Admin (Firebase Spark Tier — `transitops-9d250`)

1. Create a user via Firebase Console or with environment variables using `setup-admin.mjs`:
   ```powershell
   $env:TRANSITOPS_ADMIN_EMAIL="you@company.com"
   $env:TRANSITOPS_ADMIN_PASSWORD="<strong-unique-12+-char-password>"
   node setup-admin.mjs
   ```
2. Grant the trusted custom claim using a local service account JSON stored **outside** the repository (`scripts/set-admin-claim.mjs` uses modern modular `firebase-admin/app` and `firebase-admin/auth` imports):
   ```powershell
   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\path\service-account.json"
   node scripts/set-admin-claim.mjs --uid <firebase-uid> --project transitops-9d250
   ```
3. Sign out and back in (or refresh the ID token), then re-run `node setup-admin.mjs` (or click **Mark my profile approved** in **Users**) so your own `user_profiles/{uid}` record reflects `status: "approved"` and `roles: ["admin"]`.

### 4. Non-Destructive Validated Initialization (Emulator First, Then `transitops-9d250`)

`seed-data.mjs` validates all synthetic records and relationships with Zod, verifies the explicit target project (`transitops-9d250` for production), refuses to overwrite any non-empty operational collection, and writes records + actor-bound `audit_logs` atomically:

```powershell
# 1) Validate dataset without writing anything
node seed-data.mjs --dry-run

# 2) Test against local Firebase Auth + RTDB Emulators
$env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
$env:FIREBASE_DATABASE_EMULATOR_HOST="127.0.0.1:9000"
$env:TRANSITOPS_ADMIN_EMAIL="admin@local.test"
$env:TRANSITOPS_ADMIN_PASSWORD="<temp-emulator-password>"
node seed-data.mjs

# 3) Initialize EMPTY production project transitops-9d250 (refuses if non-empty!)
#    Option A — Google Sign-In-only admin (recommended; mints short-lived custom token in memory):
Remove-Item Env:FIREBASE_AUTH_EMULATOR_HOST, Env:FIREBASE_DATABASE_EMULATOR_HOST -ErrorAction SilentlyContinue
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\path\service-account.json"
node seed-data.mjs --admin-uid <your-admin-uid> --dry-run --confirm-production
node seed-data.mjs --admin-uid <your-admin-uid> --confirm-production

#    Option B — Password-based admin account:
$env:TRANSITOPS_ADMIN_EMAIL="<your-admin-email>"
$env:TRANSITOPS_ADMIN_PASSWORD="<your-admin-password>"
node seed-data.mjs --dry-run --confirm-production
node seed-data.mjs --confirm-production
```

### 5. Deployment (Vercel Free Tier)

1. Import the GitHub repository in Vercel (Nitro auto-detects `.vercel/output`).
2. Configure `VITE_FIREBASE_*` environment variables in Vercel Project Settings.
3. Deploy the hardened Firebase rules **only after reviewing production compatibility**:
   ```bash
   firebase deploy --only database,firestore:rules
   ```

---

## Data Provenance & Honest Limitations

- **Synthetic data provenance:** All CSV files in `/data/*.csv` and the built-in `/demo` dataset contain synthetic Indian regional logistics fixtures (no real customers, vehicles, driver licenses, or phone numbers).
- **No live GPS, telematics, predictive maintenance, or AI/ML:** Records are entered manually or via validated CSV import. Fuel anomaly flags are deterministic statistical threshold rules, not machine-learning models.
- **Audit logging limitation (Firebase Spark tier):** Because the free Spark plan excludes Cloud Functions triggers, audit entries are client-authored alongside operational mutations in atomic multi-path updates. RTDB rules enforce `actor_id == auth.uid`, `created_ts == now`, and strict append-only immutability (no updates/deletes), but a malicious client holding write permissions could send a direct REST mutation to an operational path without appending an audit record.
- **Financial scope:** Contribution metrics cover only recorded fuel and maintenance logs against completed trip revenue and are explicitly not full GAAP/net profit.
- **Pre-existing git history & credential rotation:** Previously exposed admin credentials were removed from the current codebase (`HEAD`), but remain in earlier git history. Rotate credentials and review Firebase Auth/RTDB users immediately (see [`ENGINEERING_AUDIT_REPORT.md`](ENGINEERING_AUDIT_REPORT.md)).
- **Transitive npm audit findings:** `npm install` reported existing upstream advisories (details in `ENGINEERING_AUDIT_REPORT.md`); no forced major upgrades were applied to avoid breaking Vite/TanStack Start.

---

## Documentation

- [`ENGINEERING_AUDIT_REPORT.md`](ENGINEERING_AUDIT_REPORT.md) — Full audit findings, remediation summary, read-only production compatibility notes, manual credential rotation checklist, and verification results.

---

## License

MIT © [Krish Mistry](https://github.com/KrishMistry18)

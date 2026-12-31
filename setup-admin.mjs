/**
 * setup-admin.mjs
 * ─────────────────────────────────────────────────────────────────
 * Secure bootstrap utility for provisioning a TransitOps admin profile
 * using environment variables (NEVER hardcoded credentials).
 *
 * Prerequisites:
 *   1. Provide Firebase config via .env (VITE_FIREBASE_*).
 *   2. Provide admin credentials via environment variables for this run only:
 *        TRANSITOPS_ADMIN_EMAIL
 *        TRANSITOPS_ADMIN_PASSWORD
 *        TRANSITOPS_ADMIN_NAME (optional)
 *   3. Grant the trusted custom claim (`admin: true`) using the Firebase
 *      Admin SDK script `scripts/set-admin-claim.mjs` BEFORE writing
 *      the RTDB profile under strict security rules.
 *
 * Usage (PowerShell):
 *   $env:TRANSITOPS_ADMIN_EMAIL="you@company.com"
 *   $env:TRANSITOPS_ADMIN_PASSWORD="<strong-unique-password>"
 *   node setup-admin.mjs
 *
 * NEVER commit passwords or service account keys to git.
 * ─────────────────────────────────────────────────────────────────
 */

import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { getDatabase, ref, set } from "firebase/database";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, ".env");
let envContent = "";
try {
  envContent = readFileSync(envPath, "utf8");
} catch {
  // .env is optional if variables are already exported in the environment
}
for (const line of envContent.split("\n")) {
  const [key, ...rest] = line.split("=");
  const k = key?.trim();
  const v = rest.join("=").trim().replace(/^["']|["']$/g, "");
  if (k && !k.startsWith("#") && v && !process.env[k]) process.env[k] = v;
}

const adminEmail = process.env.TRANSITOPS_ADMIN_EMAIL?.trim();
const adminPassword = process.env.TRANSITOPS_ADMIN_PASSWORD;
const adminName = process.env.TRANSITOPS_ADMIN_NAME?.trim() || "TransitOps Admin";

if (!adminEmail || !adminPassword) {
  console.error(
    "Missing required environment variables: TRANSITOPS_ADMIN_EMAIL and TRANSITOPS_ADMIN_PASSWORD.",
  );
  console.error("Never hardcode credentials in source files. Export them for this run only.");
  process.exit(1);
}

if (adminPassword.length < 12) {
  console.error("Refusing to proceed: TRANSITOPS_ADMIN_PASSWORD must be at least 12 characters.");
  process.exit(1);
}

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.VITE_FIREBASE_DATABASE_URL,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.databaseURL || !firebaseConfig.projectId) {
  console.error("Missing required VITE_FIREBASE_* environment variables.");
  process.exit(1);
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const rtdb = getDatabase(app);

async function main() {
  console.log("TransitOps — Admin Bootstrap");
  console.log("────────────────────────────");

  let uid;
  try {
    const cred = await createUserWithEmailAndPassword(auth, adminEmail, adminPassword);
    uid = cred.user.uid;
    await updateProfile(cred.user, { displayName: adminName });
    console.log(`Auth user created (uid: ${uid})`);
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      console.log("Auth user already exists — signing in to verify UID…");
      const cred = await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
      uid = cred.user.uid;
      console.log(`Signed in (uid: ${uid})`);
    } else {
      console.error("Auth failed:", err.message);
      process.exit(1);
    }
  }

  const tokenResult = await auth.currentUser.getIdTokenResult(true);
  if (tokenResult.claims.admin !== true) {
    console.log("");
    console.log("Next step required: grant the trusted admin custom claim before writing RTDB.");
    console.log("Run with a local Firebase Admin SDK service account JSON (never commit it):");
    console.log(`  node scripts/set-admin-claim.mjs --uid ${uid}`);
    console.log("Then re-run this script to write user_profiles/" + uid);
    process.exit(0);
  }

  const now = new Date().toISOString();
  await set(ref(rtdb, `user_profiles/${uid}`), {
    uid,
    email: adminEmail,
    display_name: adminName,
    roles: ["admin"],
    status: "approved",
    created_at: now,
    updated_at: now,
  });

  console.log(`RTDB admin profile written to user_profiles/${uid}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Bootstrap failed:", err.message);
  process.exit(1);
});

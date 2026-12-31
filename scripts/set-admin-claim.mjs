/**
 * scripts/set-admin-claim.mjs
 * ─────────────────────────────────────────────────────────────────
 * Assigns or revokes the trusted `admin: true` Firebase Auth custom claim
 * using modern modular Firebase Admin SDK imports (`firebase-admin/app`,
 * `firebase-admin/auth`).
 *
 * Works on Firebase Spark (free) tier as a local operator action — no
 * Cloud Functions or Blaze plan required.
 *
 * Prerequisites:
 *   1. Download a service account key from Firebase Console ->
 *      Project Settings -> Service Accounts (store OUTSIDE this repo).
 *   2. Set GOOGLE_APPLICATION_CREDENTIALS to the JSON file path.
 *   3. Ensure firebase-admin is installed:
 *        npm install --no-save firebase-admin
 *
 * Usage:
 *   node scripts/set-admin-claim.mjs --uid <firebase-uid> [--project transitops-9d250]
 *   node scripts/set-admin-claim.mjs --uid <firebase-uid> --revoke
 * ─────────────────────────────────────────────────────────────────
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import { initializeApp, getApps, getApp, cert, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx < 0) return null;
  const val = process.argv[idx + 1];
  return val && !val.startsWith("--") ? val : null;
}

const uid = getArgValue("--uid");
const expectedProject = getArgValue("--project") || process.env.EXPECTED_FIREBASE_PROJECT_ID || null;
const revoke = process.argv.includes("--revoke");
const dryRun = process.argv.includes("--dry-run");

if (!uid) {
  console.error(
    "Usage: node scripts/set-admin-claim.mjs --uid <firebase-uid> [--project <project-id>] [--revoke] [--dry-run]",
  );
  process.exit(1);
}

const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
if (!credPath) {
  console.error(
    "Missing GOOGLE_APPLICATION_CREDENTIALS pointing to a local Firebase service account JSON file.",
  );
  console.error("Never commit service account keys to git.");
  process.exit(1);
}

function loadCredential(filePath) {
  const resolvedPath = resolve(filePath);
  const raw = readFileSync(resolvedPath, "utf8");
  const parsed = JSON.parse(raw);

  const projectId = typeof parsed.project_id === "string" ? parsed.project_id : null;
  if (expectedProject && projectId !== expectedProject) {
    throw new Error(
      `Service account project_id "${projectId ?? "unknown"}" does not match expected project "${expectedProject}".`,
    );
  }
  return {
    projectId,
    credential: parsed.private_key && parsed.client_email ? cert(parsed) : applicationDefault(),
  };
}

async function main() {
  const { projectId, credential } = loadCredential(credPath);
  const app = getApps().length ? getApp() : initializeApp({ credential, projectId: projectId ?? undefined });
  const auth = getAuth(app);

  const user = await auth.getUser(uid);
  const existingClaims = user.customClaims ?? {};
  const nextClaims = revoke
    ? { ...existingClaims, admin: false }
    : { ...existingClaims, admin: true };

  if (dryRun) {
    console.log(
      `[dry-run] Verified user uid=${uid} in project=${projectId ?? "unknown"}. Current admin claim=${existingClaims.admin === true}. Would set admin=${nextClaims.admin}.`,
    );
    process.exit(0);
  }

  await auth.setCustomUserClaims(uid, nextClaims);
  if (revoke) {
    await auth.revokeRefreshTokens(uid);
  }

  const verified = await auth.getUser(uid);
  console.log(
    `${revoke ? "Revoked" : "Granted"} admin custom claim for uid=${uid} (project=${projectId ?? "unknown"}, verified admin=${verified.customClaims?.admin === true}).`,
  );
  console.log("The user must sign out and back in (or refresh their ID token) to receive the updated claim.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to update custom claims:", err.message);
  process.exit(1);
});

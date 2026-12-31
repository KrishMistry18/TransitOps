/**
 * scripts/set-admin-claim.mjs
 * ─────────────────────────────────────────────────────────────────
 * Assigns or revokes the trusted `admin: true` Firebase Auth custom claim
 * using the Firebase Admin SDK and a local service account JSON file.
 *
 * This works on Firebase Spark (free) tier because it runs locally as an
 * operator action — no Cloud Functions or Blaze plan required.
 *
 * Prerequisites:
 *   1. Download a service account key from Firebase Console ->
 *      Project Settings -> Service Accounts (store OUTSIDE this repo).
 *   2. Set GOOGLE_APPLICATION_CREDENTIALS to the JSON file path.
 *   3. Install firebase-admin if running outside a pre-configured shell:
 *        npm install --no-save firebase-admin
 *
 * Usage:
 *   node scripts/set-admin-claim.mjs --uid <firebase-uid>
 *   node scripts/set-admin-claim.mjs --uid <firebase-uid> --revoke
 * ─────────────────────────────────────────────────────────────────
 */

const args = process.argv.slice(2);
const uidIdx = args.indexOf("--uid");
const uid = uidIdx >= 0 ? args[uidIdx + 1] : null;
const revoke = args.includes("--revoke");

if (!uid || uid.startsWith("--")) {
  console.error("Usage: node scripts/set-admin-claim.mjs --uid <firebase-uid> [--revoke]");
  process.exit(1);
}

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    "Missing GOOGLE_APPLICATION_CREDENTIALS pointing to a local Firebase service account JSON file.",
  );
  console.error("Never commit service account keys to git.");
  process.exit(1);
}

async function main() {
  let admin;
  try {
    admin = await import("firebase-admin");
  } catch {
    console.error("firebase-admin is not installed. Run: npm install --no-save firebase-admin");
    process.exit(1);
  }

  const app = admin.default.apps.length
    ? admin.default.app()
    : admin.default.initializeApp({
        credential: admin.default.credential.applicationDefault(),
      });

  const auth = app.auth();
  const user = await auth.getUser(uid);
  const existingClaims = user.customClaims ?? {};
  const nextClaims = revoke
    ? { ...existingClaims, admin: false }
    : { ...existingClaims, admin: true };

  await auth.setCustomUserClaims(uid, nextClaims);
  if (revoke) {
    await auth.revokeRefreshTokens(uid);
  }

  console.log(
    `${revoke ? "Revoked" : "Granted"} admin custom claim for uid=${uid}. The user must refresh their ID token / sign in again.`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to update custom claims:", err.message);
  process.exit(1);
});

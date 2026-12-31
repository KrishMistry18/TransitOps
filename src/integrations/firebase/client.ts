import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from "firebase/auth";
import { getDatabase, connectDatabaseEmulator } from "firebase/database";

const firebaseConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string) || "",
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string) || "",
  databaseURL: (import.meta.env.VITE_FIREBASE_DATABASE_URL as string) || "",
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string) || "",
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string) || "",
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string) || "",
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string) || "",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.databaseURL && firebaseConfig.projectId,
);

// Fall back to non-routable demo config when running without env vars (e.g., SSR build or public demo)
const effectiveConfig = isFirebaseConfigured
  ? firebaseConfig
  : {
      apiKey: "unconfigured",
      authDomain: "localhost",
      databaseURL: "https://unconfigured.invalid",
      projectId: "unconfigured",
      storageBucket: "",
      messagingSenderId: "",
      appId: "",
    };

export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(effectiveConfig);
export const auth = getAuth(firebaseApp);
export const rtdb = getDatabase(firebaseApp);
export const googleProvider = new GoogleAuthProvider();

// Optional local emulator wiring for dev/testing (never affects production builds)
if (
  typeof window !== "undefined" &&
  import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true" &&
  !(window as unknown as { __TO_EMULATORS_CONNECTED?: boolean }).__TO_EMULATORS_CONNECTED
) {
  (window as unknown as { __TO_EMULATORS_CONNECTED?: boolean }).__TO_EMULATORS_CONNECTED = true;
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectDatabaseEmulator(rtdb, "127.0.0.1", 9000);
}

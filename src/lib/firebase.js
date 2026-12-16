import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// Required for Firebase Auth + the Firestore/Storage-backed app flows to work.
// measurementId is optional and intentionally not required here.
const REQUIRED_FIREBASE_ENV_VARS = {
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  authDomain: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  storageBucket: "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID",
};

const missingFirebaseEnvVars = Object.entries(REQUIRED_FIREBASE_ENV_VARS)
  .filter(([configKey]) => {
    const value = firebaseConfig[configKey];
    return typeof value !== "string" || value.trim() === "";
  })
  .map(([, envName]) => envName);

export const firebaseConfigError =
  missingFirebaseEnvVars.length > 0
    ? `Firebase configuration is missing required environment variable(s): ${missingFirebaseEnvVars.join(", ")}. ` +
      "Set them in .env.local for local development and in Vercel Project Settings > Environment Variables for deployed builds."
    : null;

export const isFirebaseConfigured = firebaseConfigError === null;

let app = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
} else {
  // Do not initialize Firebase with an invalid config. Initializing at module
  // load (e.g. with an invalid/missing API key) throws during Next.js static
  // prerendering and breaks unrelated pages like /_not-found. The actual
  // configuration problem is surfaced clearly here and when Firebase services
  // are accessed.
  const message = `[firebase] ${firebaseConfigError}`;
  if (typeof window !== "undefined") {
    // Client runtime: make the misconfiguration obvious in the browser console.
    console.error(message);
  } else {
    // Build/SSR: warn without throwing so unrelated static pages can prerender.
    console.warn(message);
  }
}

function createUnavailableService(name) {
  // A Proxy defers the configuration error until a service is actually used.
  // This keeps module imports safe during prerender while still failing loudly
  // for real Firebase usage when configuration is missing.
  return new Proxy(
    {},
    {
      get() {
        throw new Error(
          firebaseConfigError ||
            `Firebase ${name} is unavailable because Firebase was not initialized.`
        );
      },
      apply() {
        throw new Error(
          firebaseConfigError ||
            `Firebase ${name} is unavailable because Firebase was not initialized.`
        );
      },
    }
  );
}

export const auth = app ? getAuth(app) : createUnavailableService("Auth");
export const db = app ? getFirestore(app) : createUnavailableService("Firestore");
export const storage = app ? getStorage(app) : createUnavailableService("Storage");

export default app;

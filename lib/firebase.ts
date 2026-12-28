import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile,
  type Auth,
  type User,
  type UserCredential,
} from "firebase/auth";

type FirebaseClientConfig = FirebaseOptions & {
  measurementId?: string;
  databaseURL?: string;
};

const CLIENT_ENV_KEYS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
  "NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID",
  "NEXT_PUBLIC_FIREBASE_DATABASE_URL",
] as const;

function readConfigEnv(): { config: FirebaseClientConfig; configured: boolean } {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? undefined;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? undefined;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? undefined;
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? undefined;
  const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? undefined;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? undefined;
  const measurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? undefined;
  const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? undefined;

  void CLIENT_ENV_KEYS;

  const configured =
    !!apiKey &&
    typeof apiKey === "string" &&
    apiKey.length > 0 &&
    !!authDomain &&
    !!projectId &&
    !!appId;

  return {
    config: {
      apiKey: apiKey ?? "placeholder-api-key",
      authDomain,
      projectId: projectId ?? "mindora-local",
      storageBucket,
      messagingSenderId,
      appId: appId ?? "1:0:web:0",
      measurementId,
      databaseURL,
    },
    configured,
  };
}

export interface FirebaseClientConnection {
  app: FirebaseApp | null;
  auth: Auth | null;
  configured: boolean;
  config: FirebaseClientConfig;
}

let cached: FirebaseClientConnection | null = null;

function createFirebase(): FirebaseClientConnection {
  const { config, configured } = readConfigEnv();

  if (typeof window === "undefined" || !configured) {
    return { app: null, auth: null, configured, config };
  }

  const installed = getApps().length > 0;
  const app: FirebaseApp = installed ? getApp() : initializeApp(config as FirebaseOptions);

  let auth: Auth;
  try {
    auth = getAuth(app);
  } catch {
    auth = initializeAuth(app, {
      persistence: browserLocalPersistence,
      popupRedirectResolver: undefined,
    });
  }

  const emulatorHost =
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ||
    (globalThis as unknown as { __FIREBASE_AUTH_EMULATOR_HOST__?: string }).__FIREBASE_AUTH_EMULATOR_HOST__;

  if (emulatorHost) {
    try {
      connectAuthEmulator(auth, emulatorHost, { disableWarnings: true });
    } catch {
      /* emulator already connected on HMR */
    }
  }

  return { app, auth, configured, config };
}

export function getFirebase(): FirebaseClientConnection {
  if (!cached) cached = createFirebase();
  return cached;
}

export function resetFirebaseConnectionForTest() {
  cached = null;
}

export async function firebaseSignIn(email: string, password: string): Promise<User | null> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth) return null;
  if (typeof window === "undefined") return null;
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, inMemoryPersistence);
    } catch {
      /* ignore */
    }
  }
  const credential: UserCredential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

export async function firebaseSignUp(email: string, password: string): Promise<User | null> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") return null;
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  return credential.user;
}

export async function firebaseSignInWithGoogle(): Promise<User | null> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") {
    throw new Error("Google sign-in is not available right now.");
  }
  const provider = new GoogleAuthProvider();
  const credential: UserCredential = await signInWithPopup(auth, provider);
  return credential.user;
}

export async function firebaseSignOut(): Promise<void> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") return;
  try {
    await fbSignOut(auth);
  } catch {
    /* ignore */
  }
}

export async function firebaseUpdateDisplayName(name: string): Promise<void> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") return;
  const current = auth.currentUser;
  if (!current) return;
  await updateProfile(current, { displayName: name });
}

export async function firebaseUpdatePhotoURL(photoURL: string): Promise<void> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") return;
  const current = auth.currentUser;
  if (!current) return;
  await updateProfile(current, { photoURL });
}

export async function firebaseDeleteUser(): Promise<void> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") {
    throw new Error("Account deletion isn't available right now.");
  }
  const current = auth.currentUser;
  if (!current) {
    throw new Error("Please sign in again before deleting your account.");
  }
  try {
    await deleteUser(current);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";
    if (code === "auth/requires-recent-login") {
      throw new Error(
        "For security, please sign out and sign back in, then try deleting your account again."
      );
    }
    throw err;
  }
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") {
    throw new Error("Password reset is not available right now.");
  }
  await sendPasswordResetEmail(auth, email);
}

/** Returns the signed-in user's Firebase ID token, or null if signed out. */
export async function firebaseGetIdToken(): Promise<string | null> {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") return null;
  const current = auth.currentUser;
  if (!current) return null;
  try {
    return await current.getIdToken();
  } catch {
    return null;
  }
}

export function isEmailPasswordSignInAvailable(): boolean {
  const { auth, configured } = getFirebase();
  return configured && !!auth && typeof window !== "undefined";
}

/**
 * Subscribe to Firebase Auth state changes. Returns an unsubscribe function.
 * When Firebase is not configured the listener is never invoked and the
 * returned function is a no-op, so callers must handle the unconfigured case.
 */
export function subscribeToAuthState(
  onChange: (user: User | null) => void
): () => void {
  const { auth, configured } = getFirebase();
  if (!configured || !auth || typeof window === "undefined") {
    return () => {};
  }
  try {
    return onAuthStateChanged(auth, onChange);
  } catch {
    return () => {};
  }
}

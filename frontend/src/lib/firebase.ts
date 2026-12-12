"use client";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
}

async function loadFirebaseAuth() {
  const [{ getApp, getApps, initializeApp }, authMod] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return { auth: authMod.getAuth(app), ...authMod };
}

export async function signInWithFirebaseEmail(email: string, password: string): Promise<string> {
  const { auth, signInWithEmailAndPassword } = await loadFirebaseAuth();
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user.getIdToken();
}

export async function registerWithFirebaseEmail(
  email: string,
  password: string,
  displayName: string
): Promise<string> {
  const { auth, createUserWithEmailAndPassword, updateProfile } = await loadFirebaseAuth();
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  return cred.user.getIdToken(true);
}

export async function signInWithFirebaseGoogle(): Promise<{ idToken: string; displayName: string | null }> {
  const { auth, GoogleAuthProvider, signInWithPopup } = await loadFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  const idToken = await cred.user.getIdToken();
  return { idToken, displayName: cred.user.displayName };
}

export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  try {
    const { auth, signOut } = await loadFirebaseAuth();
    await signOut(auth);
  } catch {
    // ignore sign-out errors if Firebase session wasn't active
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = String((err as { code: string }).code);
    switch (code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid Firebase email or password.";
      case "auth/email-already-in-use":
        return "An account with this email already exists in Firebase.";
      case "auth/weak-password":
        return "Password must be at least 6 characters.";
      case "auth/popup-closed-by-user":
        return "Google sign-in popup was closed before completing.";
      case "auth/too-many-requests":
        return "Too many failed attempts. Please try again later.";
      default:
        return `Firebase authentication error (${code}).`;
    }
  }
  return err instanceof Error ? err.message : "Firebase authentication failed.";
}

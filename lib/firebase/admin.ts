/**
 * Firebase Admin SDK bootstrap for server-only code (API routes).
 *
 * Never import this from client components — it uses the privileged service
 * account credentials from FIREBASE_ADMIN_* environment variables.
 */

import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

function getAdminApp(): App {
  const existing = getApps();
  if (existing.length) return existing[0];

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin credentials are not configured. Set FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY."
    );
  }

  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

export function adminAuth(): Auth {
  return getAuth(getAdminApp());
}

/** Verify the caller's Firebase ID token from the Authorization header. */
export async function requireUserId(req: Request): Promise<{ uid: string; email: string }> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new Error("unauthenticated");
  const auth = adminAuth();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(token);
  } catch (err) {
    // A rejected token (malformed, expired, revoked, disabled user, …) is an
    // authentication failure, not a server fault — map it to 401 so clients
    // re-authenticate instead of surfacing a 500. Genuine server errors (e.g.
    // auth/internal-error, missing credentials) still propagate as 500.
    const code = (err as { code?: string }).code ?? "";
    if (code.startsWith("auth/") && code !== "auth/internal-error") {
      throw new Error("unauthenticated");
    }
    throw err;
  }
  return { uid: decoded.uid, email: decoded.email ?? "" };
}

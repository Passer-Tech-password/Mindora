/**
 * Server-only request guards.
 *
 * Verifies the caller's Firebase ID token (via the Admin SDK) and enforces the
 * admin whitelist / custom `admin` claim. Used by the Next.js API routes that
 * replaced the Firebase Cloud Functions.
 *
 * Never import this module from a client component.
 */

import { adminAuth, requireUserId } from "@/lib/firebase/admin";

const DEFAULT_ADMIN_EMAILS = [
  "admin@mindora.app",
  "super@mindora.app",
  "mindoraapp698@gmail.com",
];

/** True when the email is on the admin whitelist (env override included). */
export function isAdminEmail(email: string | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.toLowerCase());
}

function adminEmails(): string[] {
  const set = new Set(DEFAULT_ADMIN_EMAILS.map((e) => e.toLowerCase()));
  const env = (process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (env) set.add(env);
  return [...set];
}

/** Require any signed-in user; returns their uid + email. */
export async function requireUser(req: Request): Promise<{ uid: string; email: string }> {
  return requireUserId(req);
}

/**
 * Resolve the caller when a valid token is present, or `null` otherwise.
 * Used by endpoints that are public but unlock extra data for signed-in (or
 * premium) callers, mirroring the old `onCall` behaviour.
 */
export async function optionalUser(
  req: Request
): Promise<{ uid: string; email: string } | null> {
  try {
    return await requireUserId(req);
  } catch {
    return null;
  }
}

/**
 * Require an admin. Throws an Error whose message is used as the HTTP status by
 * `authErrorResponse` (`permission-denied` → 403, `unauthenticated` → 401).
 */
export async function requireAdmin(req: Request): Promise<{ uid: string; email: string }> {
  const { uid, email } = await requireUserId(req);
  if (adminEmails().includes(email.toLowerCase())) return { uid, email };
  try {
    const user = await adminAuth().getUser(uid);
    if (user.customClaims?.admin === true) return { uid, email };
  } catch {
    /* treated as non-admin below */
  }
  throw new Error("permission-denied");
}

const STATUS_BY_ERROR: Record<string, number> = {
  unauthenticated: 401,
  "permission-denied": 403,
  "not-found": 404,
  "mongodb-unconfigured": 503,
};

/** Convert a thrown guard/database error into a JSON Response. */
export function apiErrorResponse(err: unknown): Response {
  const message = err instanceof Error ? err.message : "";
  const status = STATUS_BY_ERROR[message] ?? 500;
  if (status === 500) {
    console.error("[api] unhandled error", err);
    return Response.json({ error: "Unexpected server error." }, { status });
  }
  return Response.json({ error: message }, { status });
}

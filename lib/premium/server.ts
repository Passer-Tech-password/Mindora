/**
 * Server-only premium entitlement checks.
 *
 * Mirrors the logic that used to live in the Firebase Cloud Functions: admins
 * always qualify; everyone else is checked against the `subscriptionStatus`
 * mirrored onto their user document by the Stripe webhook.
 */

import { adminAuth } from "@/lib/firebase/admin";
import { isAdminEmail } from "@/lib/auth/guard";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";

function envInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/** Free members can stream only the first N tracks; the rest stay locked. */
export const FREE_TRACK_LIMIT = envInt(process.env.FREE_TRACK_LIMIT, 2);

/** Free members can save up to this many items; Premium is unlimited. */
export const FREE_SAVE_LIMIT = envInt(process.env.FREE_SAVE_LIMIT, 10);

export interface Entitlement {
  admin: boolean;
  premium: boolean;
}

export async function getEntitlement(uid: string, email: string): Promise<Entitlement> {
  let admin = isAdminEmail(email);
  if (!admin) {
    try {
      const record = await adminAuth().getUser(uid);
      admin = record.customClaims?.admin === true;
    } catch {
      /* fall through to the profile check below */
    }
  }
  if (admin) return { admin: true, premium: true };

  try {
    await connectToDatabase();
    const profile = (await User.findOne({ uid }).lean()) as
      | { subscriptionStatus?: string }
      | null;
    return { admin: false, premium: profile?.subscriptionStatus === "premium" };
  } catch {
    return { admin: false, premium: false };
  }
}

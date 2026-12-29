import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import {
  Like,
  Mood,
  Notification,
  SavedItem,
  User,
  UserSettings,
} from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/**
 * Permanently delete the signed-in user's application data. The Firebase Auth
 * account itself is removed client-side (see `firebaseDeleteUser`) so the
 * sign-in flow and its "recent login" handling stay unchanged.
 */
export async function DELETE(req: Request) {
  try {
    const { uid } = await requireUser(req);
    await connectToDatabase();

    await Promise.all([
      Mood.deleteMany({ uid }),
      SavedItem.deleteMany({ uid }),
      Like.deleteMany({ userId: uid }),
      Notification.deleteMany({ userId: uid }),
      UserSettings.deleteOne({ uid }),
      User.deleteOne({ uid }),
    ]);

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

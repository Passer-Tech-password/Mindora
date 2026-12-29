import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { adminAuth } from "@/lib/firebase/admin";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/** Delete a user account (Auth user + profile document). Admin-only. */
export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const uid = params.id;
    if (!uid) {
      return NextResponse.json({ error: "userId is required." }, { status: 400 });
    }
    await adminAuth().deleteUser(uid).catch(() => undefined);
    await connectToDatabase();
    await User.deleteOne({ uid });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Promote/demote a user (custom claim + mirrored role). Admin-only. */
export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const uid = params.id;
    const body = (await req.json().catch(() => null)) as
      | { role?: "user" | "admin" }
      | null;
    const role = body?.role;
    if (!uid || (role !== "user" && role !== "admin")) {
      return NextResponse.json(
        { error: "userId and role are required." },
        { status: 400 }
      );
    }

    await adminAuth().setCustomUserClaims(uid, { admin: role === "admin" });
    await connectToDatabase();
    await User.updateOne({ uid }, { $set: { role } });
    return NextResponse.json({ updated: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

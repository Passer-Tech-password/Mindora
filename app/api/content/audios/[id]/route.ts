import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Audio } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/** Delete an audio track. Admin-only. */
export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const id = params.id;
    await connectToDatabase();
    await Audio.deleteOne({ _id: id });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Report } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/** Submit a content report (post, comment or user). */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | {
          targetType?: "post" | "comment" | "user";
          targetId?: string;
          reason?: string;
          details?: string;
        }
      | null;
    const targetType = body?.targetType;
    const targetId = String(body?.targetId ?? "").trim();
    const reason = String(body?.reason ?? "").trim();
    if (!targetType || !targetId || !reason) {
      return NextResponse.json(
        { error: "targetType, targetId, and reason are required." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    await Report.create({
      targetType,
      targetId,
      reporterId: uid,
      reason,
      details: String(body?.details ?? ""),
      status: "pending",
    });
    return NextResponse.json({ received: true }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

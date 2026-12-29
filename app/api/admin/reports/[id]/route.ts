import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Report } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

const STATUS_MAP: Record<string, string> = {
  Pending: "pending",
  Reviewed: "reviewed",
  Resolved: "resolved",
};

/** Update the moderation status of a report. Admin-only. */
export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const reportId = params.id;
    const body = (await req.json().catch(() => null)) as
      | { status?: "Pending" | "Reviewed" | "Resolved" }
      | null;
    const status = body?.status;
    if (!reportId || !status || !(status in STATUS_MAP)) {
      return NextResponse.json(
        { error: "reportId and status are required." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    await Report.updateOne({ _id: reportId }, { $set: { status: STATUS_MAP[status] } });
    return NextResponse.json({ updated: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

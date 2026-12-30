import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Challenge } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function row(raw: Record<string, unknown>) {
  const status = raw.status;
  return {
    id: String(raw.id ?? ""),
    title: String(raw.title ?? "Challenge"),
    days: Number(raw.days ?? 7),
    participants: Number(raw.participants ?? 0),
    status: status === "Archived" ? "Archived" : status === "Draft" ? "Draft" : "Active",
  };
}

/** List community challenges (newest first). Public. */
export async function GET() {
  try {
    await connectToDatabase();
    const docs = await Challenge.find().sort({ createdAt: -1 }).limit(100);
    return NextResponse.json(
      docs.map((d) => row(d.toJSON() as unknown as Record<string, unknown>))
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Create a challenge. Admin-only. */
export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as
      | { title?: string; days?: number }
      | null;
    const title = String(body?.title ?? "").trim();
    if (title.length < 2) {
      return NextResponse.json({ error: "Challenge title is required." }, { status: 400 });
    }
    const days = Math.max(1, Math.min(365, Number(body?.days ?? 7)));

    await connectToDatabase();
    const created = await Challenge.create({
      title,
      days,
      participants: 0,
      status: "Active",
    });
    return NextResponse.json(
      row(created.toJSON() as unknown as Record<string, unknown>),
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Mood, User } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the signed-in user's mood history (newest first). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUser(req);
    await connectToDatabase();
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 60, 1), 365);
    const docs = await Mood.find({ uid }).sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(docs.map((d) => d.toJSON()));
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Save a mood check-in. */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | { label?: string; emoji?: string; note?: string }
      | null;
    const label = String(body?.label ?? "").trim();
    const emoji = String(body?.emoji ?? "").trim();
    if (!label || !emoji) {
      return NextResponse.json({ error: "label and emoji required." }, { status: 400 });
    }
    const note = String(body?.note ?? "").trim();

    await connectToDatabase();
    const created = await Mood.create({ uid, label, emoji, note });
    await User.updateOne({ uid }, { $set: { lastMood: label } }).catch(() => undefined);
    return NextResponse.json(created.toJSON(), { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

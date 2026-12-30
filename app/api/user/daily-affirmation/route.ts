import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Affirmation } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A deterministic "affirmation of the day" for the signed-in user. */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    await connectToDatabase();
    const today = new Date().toISOString().slice(0, 10);
    const pool = await Affirmation.find().sort({ createdAt: -1 }).limit(100);

    if (!pool.length) {
      return NextResponse.json({
        id: "aff_fallback",
        text: "You are doing better than you think.",
        category: "Self Love",
        author: "Mindora",
        date: today,
      });
    }

    const idx =
      Math.abs(Array.from(today).reduce((acc, c) => acc + c.charCodeAt(0), 0)) %
      pool.length;
    const pick = pool[idx];
    return NextResponse.json({
      id: String(pick._id),
      text: String(pick.get("text") ?? ""),
      category: String(pick.get("category") ?? "General"),
      author: String(pick.get("author") ?? "Mindora"),
      date: today,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

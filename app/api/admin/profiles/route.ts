import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List user profiles (most recently updated first). Admin-only. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    await connectToDatabase();
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Math.min(
      Math.max(Number.isFinite(requested) ? requested : 500, 1),
      1000
    );
    const docs = await User.find().sort({ updatedAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        return { ...raw, id: String(raw.uid ?? raw.id ?? "") };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

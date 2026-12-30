import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Comment } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the most recent comments for moderation. Admin-only. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    await connectToDatabase();
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 300);
    const docs = await Comment.find().sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        return {
          id: String(raw.id ?? ""),
          postId: String(raw.postId ?? ""),
          authorId: String(raw.authorId ?? ""),
          isAnonymous: raw.isAnonymous === true,
          content: String(raw.content ?? ""),
          createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
          likesCount: Number(raw.likesCount ?? 0),
        };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

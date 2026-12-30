import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Post } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fetch a single community post. */
export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireUser(req);
    const id = params.id;
    await connectToDatabase();
    const doc = await Post.findById(id);
    if (!doc) throw new Error("not-found");
    const raw = doc.toJSON() as unknown as Record<string, unknown>;
    return NextResponse.json({
      id: String(raw.id ?? ""),
      authorId: String(raw.authorId ?? ""),
      authorName: String(raw.authorName ?? "Community Member"),
      isAnonymous: Boolean(raw.isAnonymous ?? false),
      category: String(raw.category ?? "General"),
      content: String(raw.content ?? ""),
      createdAt: String(raw.createdAt ?? new Date().toISOString()),
      likesCount: Number(raw.likesCount ?? 0),
      commentsCount: Number(raw.commentsCount ?? 0),
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

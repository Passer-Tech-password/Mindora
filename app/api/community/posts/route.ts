import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Post, User } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function row(raw: Record<string, unknown>) {
  return {
    id: String(raw.id ?? ""),
    authorId: String(raw.authorId ?? ""),
    authorName: String(raw.authorName ?? "Community Member"),
    isAnonymous: Boolean(raw.isAnonymous ?? false),
    category: String(raw.category ?? "General"),
    content: String(raw.content ?? ""),
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    likesCount: Number(raw.likesCount ?? 0),
    commentsCount: Number(raw.commentsCount ?? 0),
  };
}

/** List community posts (newest first), optionally filtered by category. */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    await connectToDatabase();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 20, 1), 100);

    const filter: Record<string, unknown> = {};
    if (category) filter.category = category;
    const docs = await Post.find(filter).sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => row(d.toJSON() as unknown as Record<string, unknown>))
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Create a community post. */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | { content?: string; category?: string; isAnonymous?: boolean }
      | null;
    const content = String(body?.content ?? "").trim();
    const category = String(body?.category ?? "").trim();
    if (content.length < 3) {
      return NextResponse.json({ error: "Post content is too short." }, { status: 400 });
    }
    if (!category) {
      return NextResponse.json({ error: "Post category is required." }, { status: 400 });
    }

    await connectToDatabase();
    const profile = (await User.findOne({ uid }).lean()) as
      | { fullName?: string; displayName?: string }
      | null;
    const isAnonymous = Boolean(body?.isAnonymous ?? false);
    const authorName = isAnonymous
      ? "Anonymous"
      : String(profile?.fullName || profile?.displayName || "User");

    const created = await Post.create({
      authorId: uid,
      authorName,
      isAnonymous,
      category,
      content,
      likesCount: 0,
      commentsCount: 0,
    });
    return NextResponse.json(
      row(created.toJSON() as unknown as Record<string, unknown>),
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

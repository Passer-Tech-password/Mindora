import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Comment, Post, User } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function row(raw: Record<string, unknown>) {
  const isAnonymous = Boolean(raw.isAnonymous ?? false);
  return {
    id: String(raw.id ?? ""),
    authorId: String(raw.authorId ?? ""),
    authorName: isAnonymous ? "Anonymous" : String(raw.authorName ?? "Community Member"),
    isAnonymous,
    content: String(raw.content ?? ""),
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    likesCount: Number(raw.likesCount ?? 0),
  };
}

/** List a post's comments (oldest first). */
export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireUser(req);
    const postId = params.id;
    await connectToDatabase();
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 300);
    const docs = await Comment.find({ postId }).sort({ createdAt: 1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => row(d.toJSON() as unknown as Record<string, unknown>))
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Add a comment to a post. */
export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { uid } = await requireUser(req);
    const postId = params.id;
    const body = (await req.json().catch(() => null)) as
      | { content?: string; isAnonymous?: boolean }
      | null;
    const content = String(body?.content ?? "").trim();
    if (content.length < 2) {
      return NextResponse.json({ error: "postId and content are required." }, { status: 400 });
    }

    await connectToDatabase();
    const post = await Post.findById(postId);
    if (!post) throw new Error("not-found");

    const isAnonymous = Boolean(body?.isAnonymous ?? false);
    let authorName = "Anonymous";
    if (!isAnonymous) {
      const profile = (await User.findOne({ uid }).lean()) as
        | { fullName?: string; displayName?: string }
        | null;
      authorName = String(profile?.fullName || profile?.displayName || "Community Member");
    }

    const created = await Comment.create({
      postId,
      authorId: uid,
      authorName,
      isAnonymous,
      content,
      likesCount: 0,
    });

    const current = (post.toJSON() as unknown as { commentsCount?: number }).commentsCount ?? 0;
    await Post.updateOne({ _id: postId }, { $set: { commentsCount: Number(current) + 1 } });

    return NextResponse.json(
      row(created.toJSON() as unknown as Record<string, unknown>),
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Like, Post } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/** Toggle the caller's like on a post (creates when absent, removes when present). */
export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { uid } = await requireUser(req);
    const postId = params.id;

    await connectToDatabase();
    const post = (await Post.findById(postId).lean()) as
      | { likesCount?: number }
      | null;
    if (!post) throw new Error("not-found");
    const currentLikes = Number(post.likesCount ?? 0);

    const existing = await Like.findOne({ postId, userId: uid });
    if (existing) {
      await existing.deleteOne();
      const next = Math.max(0, currentLikes - 1);
      await Post.updateOne({ _id: postId }, { $set: { likesCount: next } });
      return NextResponse.json({ liked: false, likesCount: next });
    }

    await Like.create({ postId, userId: uid });
    const next = currentLikes + 1;
    await Post.updateOne({ _id: postId }, { $set: { likesCount: next } });
    return NextResponse.json({ liked: true, likesCount: next });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

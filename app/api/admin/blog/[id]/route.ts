import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { BlogPost } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

/** Update a blog post. Admin-only. */
export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const id = params.id;
    const patch = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!patch || typeof patch !== "object") {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const update: Record<string, unknown> = {};
    for (const key of [
      "title",
      "excerpt",
      "content",
      "category",
      "author",
      "readMinutes",
      "published",
    ]) {
      if (patch[key] !== undefined) update[key] = patch[key];
    }

    await connectToDatabase();
    await BlogPost.updateOne({ _id: id }, { $set: update });
    return NextResponse.json({ updated: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Delete a blog post. Admin-only. */
export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    await requireAdmin(req);
    const id = params.id;
    await connectToDatabase();
    await BlogPost.deleteOne({ _id: id });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

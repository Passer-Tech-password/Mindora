import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { BlogPost } from "@/lib/models";
import { apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fetch a published blog post. Drafts and missing documents are
 * indistinguishable to the public so a guessed id can't reveal unpublished
 * content.
 */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = params.id;
    // An id that can't be a document id is simply "not found" — never a 500.
    if (!isValidObjectId(id)) throw new Error("not-found");
    await connectToDatabase();
    const doc = await BlogPost.findById(id);
    if (!doc) throw new Error("not-found");
    const raw = doc.toJSON() as unknown as Record<string, unknown>;
    if (raw.published !== true) throw new Error("not-found");
    return NextResponse.json({
      id: String(raw.id ?? ""),
      title: String(raw.title ?? ""),
      excerpt: String(raw.excerpt ?? ""),
      category: String(raw.category ?? "Wellness"),
      author: String(raw.author ?? "Mindora Team"),
      readMinutes: Number(raw.readMinutes ?? 4),
      content: String(raw.content ?? ""),
      createdAt: String(raw.createdAt ?? new Date().toISOString()),
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

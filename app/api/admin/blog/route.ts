import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { BlogPost } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function row(raw: Record<string, unknown>) {
  return {
    id: String(raw.id ?? ""),
    title: String(raw.title ?? ""),
    excerpt: String(raw.excerpt ?? ""),
    content: String(raw.content ?? ""),
    category: String(raw.category ?? "Wellness"),
    author: String(raw.author ?? "Mindora Team"),
    readMinutes: Number(raw.readMinutes ?? 4),
    published: raw.published === true,
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

/** List ALL blog posts (drafts included). Admin-only. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    await connectToDatabase();
    const docs = await BlogPost.find().sort({ createdAt: -1 });
    return NextResponse.json(
      docs.map((d) => row(d.toJSON() as unknown as Record<string, unknown>))
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Create a blog post. Admin-only. */
export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as
      | {
          title?: string;
          excerpt?: string;
          content?: string;
          category?: string;
          author?: string;
          readMinutes?: number;
          published?: boolean;
        }
      | null;
    const title = String(body?.title ?? "").trim();
    if (title.length < 2) {
      return NextResponse.json({ error: "A title is required." }, { status: 400 });
    }

    await connectToDatabase();
    const created = await BlogPost.create({
      title,
      excerpt: String(body?.excerpt ?? "").trim(),
      content: String(body?.content ?? "").trim(),
      category: String(body?.category ?? "").trim() || "Wellness",
      author: String(body?.author ?? "").trim() || "Mindora Team",
      readMinutes: Number(body?.readMinutes ?? 4),
      published: Boolean(body?.published),
    });
    return NextResponse.json(
      row(created.toJSON() as unknown as Record<string, unknown>),
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

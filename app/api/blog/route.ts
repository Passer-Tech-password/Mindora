import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { BlogPost } from "@/lib/models";
import { apiErrorResponse } from "@/lib/auth/guard";
import { parseLimit } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List published blog posts (newest first). Public. */
export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const limit = parseLimit(new URL(req.url).searchParams.get("limit"), 20, 50);
    const docs = await BlogPost.find({ published: true })
      .sort({ createdAt: -1 })
      .limit(limit);
    return NextResponse.json(
      docs.map((d) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        return {
          id: String(raw.id ?? ""),
          title: String(raw.title ?? ""),
          excerpt: String(raw.excerpt ?? ""),
          category: String(raw.category ?? "Wellness"),
          author: String(raw.author ?? "Mindora Team"),
          readMinutes: Number(raw.readMinutes ?? 4),
          createdAt: String(raw.createdAt ?? new Date().toISOString()),
        };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

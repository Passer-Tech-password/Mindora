import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Affirmation } from "@/lib/models";
import { requireAdmin, requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function row(raw: Record<string, unknown>) {
  return {
    id: String(raw.id ?? ""),
    text: String(raw.text ?? ""),
    category: String(raw.category ?? "General"),
    author: String(raw.author ?? "Admin"),
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  };
}

/** List affirmations (newest first), optionally filtered by category. */
export async function GET(req: Request) {
  try {
    await requireUser(req);
    await connectToDatabase();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 500);

    const filter: Record<string, unknown> = {};
    if (category) filter.category = category;
    const docs = await Affirmation.find(filter).sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => row(d.toJSON() as unknown as Record<string, unknown>))
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Create an affirmation. Admin-only. */
export async function POST(req: Request) {
  try {
    const { uid, email } = await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as
      | { text?: string; category?: string }
      | null;
    const text = String(body?.text ?? "").trim();
    const category = String(body?.category ?? "General");
    if (text.length < 3) {
      return NextResponse.json({ error: "Affirmation text is too short." }, { status: 400 });
    }

    await connectToDatabase();
    const created = await Affirmation.create({ text, category, author: email, authorUid: uid });
    return NextResponse.json(
      row(created.toJSON() as unknown as Record<string, unknown>),
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

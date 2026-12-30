import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { SavedItem } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";
import { getEntitlement, FREE_SAVE_LIMIT } from "@/lib/premium/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the signed-in user's saved items (newest first, optionally by kind). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUser(req);
    await connectToDatabase();
    const url = new URL(req.url);
    const kind = url.searchParams.get("kind");
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 500);

    const filter: Record<string, unknown> = { uid };
    if (kind) filter.kind = kind;
    const docs = await SavedItem.find(filter).sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(docs.map((d) => d.toJSON()));
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Toggle a saved item on/off (creates when absent, deletes when present). */
export async function POST(req: Request) {
  try {
    const { uid, email } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | { kind?: string; refId?: string; title?: string; category?: string; gradient?: string }
      | null;
    const kind = String(body?.kind ?? "").trim();
    const refId = String(body?.refId ?? "").trim();
    const title = String(body?.title ?? "").trim();
    if (!kind || !refId || !title) {
      return NextResponse.json({ error: "kind, refId, and title required." }, { status: 400 });
    }

    await connectToDatabase();
    const existing = await SavedItem.findOne({ uid, kind, refId });
    if (existing) {
      await existing.deleteOne();
      return NextResponse.json({ saved: false, itemId: String(existing._id) });
    }

    const { premium } = await getEntitlement(uid, email);
    if (!premium) {
      const count = await SavedItem.countDocuments({ uid });
      if (count >= FREE_SAVE_LIMIT) {
        return NextResponse.json(
          {
            error:
              `Free plan includes up to ${FREE_SAVE_LIMIT} saved items. ` +
              "Upgrade to Premium for unlimited saves.",
          },
          { status: 403 }
        );
      }
    }

    const created = await SavedItem.create({
      uid,
      kind,
      refId,
      title,
      category: String(body?.category ?? ""),
      gradient: String(body?.gradient ?? ""),
    });
    return NextResponse.json({ saved: true, itemId: String(created._id) }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

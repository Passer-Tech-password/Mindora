import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Audio } from "@/lib/models";
import { requireAdmin, optionalUser, apiErrorResponse } from "@/lib/auth/guard";
import { getEntitlement, FREE_TRACK_LIMIT } from "@/lib/premium/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * List audio tracks (newest first). Public, but free callers only receive a
 * playable URL for the first FREE_TRACK_LIMIT tracks; the rest stay locked.
 * Unpublished tracks are only ever visible to admins.
 */
export async function GET(req: Request) {
  try {
    const user = await optionalUser(req);
    const entitlement = user
      ? await getEntitlement(user.uid, user.email)
      : { admin: false, premium: false };

    await connectToDatabase();
    const url = new URL(req.url);
    const category = url.searchParams.get("category");
    const publishedOnly = url.searchParams.get("publishedOnly") === "true";
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 500);

    const filter: Record<string, unknown> = {};
    if (publishedOnly || !entitlement.admin) filter.published = true;
    if (category) filter.category = category;

    const docs = await Audio.find(filter).sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d, index) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        const entitled = entitlement.premium || index < FREE_TRACK_LIMIT;
        return {
          id: String(raw.id ?? ""),
          title: String(raw.title ?? "Untitled"),
          category: String(raw.category ?? "Ambient"),
          durationSec: Number(raw.durationSec ?? 240),
          sizeKb: Number(raw.sizeKb ?? 4200),
          audioUrl: entitled ? (raw.audioUrl ?? null) : null,
          published: Boolean(raw.published ?? true),
          createdAt: String(raw.createdAt ?? new Date().toISOString()),
        };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Register an uploaded audio track. Admin-only. */
export async function POST(req: Request) {
  try {
    await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as
      | {
          title?: string;
          category?: string;
          durationSec?: number;
          sizeKb?: number;
          audioUrl?: string;
          storagePath?: string;
        }
      | null;

    const title = String(body?.title ?? "").trim();
    if (title.length < 2) {
      return NextResponse.json({ error: "Audio title is required." }, { status: 400 });
    }
    const audioUrl = body?.audioUrl ? String(body.audioUrl) : "";
    if (!audioUrl) {
      return NextResponse.json(
        { error: "An uploaded audio file URL is required." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const created = await Audio.create({
      title,
      category: String(body?.category ?? "Ambient"),
      durationSec: Number(body?.durationSec ?? 240),
      sizeKb: Number(body?.sizeKb ?? 4200),
      audioUrl,
      storagePath: body?.storagePath ? String(body.storagePath) : null,
      published: true,
    });
    return NextResponse.json(
      {
        id: String((created.toJSON() as unknown as { id?: string }).id ?? ""),
        title,
        category: String(body?.category ?? "Ambient"),
        durationSec: Number(body?.durationSec ?? 240),
        sizeKb: Number(body?.sizeKb ?? 4200),
        audioUrl,
        published: true,
        createdAt: new Date().toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

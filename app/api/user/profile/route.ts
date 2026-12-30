import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Return the signed-in user's profile document (null when none exists yet). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUser(req);
    await connectToDatabase();
    const doc = await User.findOne({ uid });
    if (!doc) return NextResponse.json(null);
    const raw = doc.toJSON() as unknown as Record<string, unknown>;
    return NextResponse.json({ ...raw, id: uid });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Create/merge the signed-in user's profile (photo, country, state, name). */
export async function PUT(req: Request) {
  try {
    const { uid, email } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | {
          displayName?: string;
          email?: string;
          photoURL?: string | null;
          country?: string | null;
          state?: string | null;
        }
      | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid profile payload." }, { status: 400 });
    }

    await connectToDatabase();
    const existing = (await User.findOne({ uid })) as
      | {
          photoURL?: string | null;
          country?: string | null;
          state?: string | null;
          displayName?: string | null;
          email?: string | null;
        }
      | null;

    const resolve = (next: string | null | undefined, current?: string | null) =>
      next === null ? null : next ?? current ?? null;

    const photoURL = resolve(body.photoURL, existing?.photoURL);
    const country = resolve(body.country, existing?.country);
    const state = resolve(body.state, existing?.state);
    const displayName = body.displayName ?? existing?.displayName ?? "";
    const profileEmail = body.email ?? existing?.email ?? email;

    const update = {
      uid,
      displayName,
      email: profileEmail,
      photoURL,
      country,
      state,
      profileCompleted: Boolean(photoURL && country && state),
    };

    const doc = await User.findOneAndUpdate(
      { uid },
      { $set: update, $setOnInsert: { role: "user", subscriptionStatus: "free" } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    const raw = doc.toJSON() as unknown as Record<string, unknown>;
    return NextResponse.json({ ...raw, id: uid });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

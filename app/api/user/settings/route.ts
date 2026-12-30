import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { UserSettings } from "@/lib/models";
import { requireUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Return the signed-in user's settings document (raw; the client normalizes). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUser(req);
    await connectToDatabase();
    const doc = await UserSettings.findOne({ uid });
    return NextResponse.json(doc ? doc.toJSON() : {});
  } catch (err) {
    return apiErrorResponse(err);
  }
}

/** Upsert the signed-in user's settings. */
export async function PUT(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
    }
    const { timezone, notifications, privacy } = body;
    await connectToDatabase();
    const doc = await UserSettings.findOneAndUpdate(
      { uid },
      { $set: { uid, timezone, notifications, privacy } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return NextResponse.json(doc.toJSON());
  } catch (err) {
    return apiErrorResponse(err);
  }
}

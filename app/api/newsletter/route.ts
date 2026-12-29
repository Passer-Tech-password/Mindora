import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { NewsletterSubscriber } from "@/lib/models";
import { apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Subscribe an email to the newsletter (idempotent). Public. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { email?: string } | null;
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
    }

    await connectToDatabase();
    await NewsletterSubscriber.updateOne(
      { email },
      { $setOnInsert: { email } },
      { upsert: true }
    );
    return NextResponse.json({ subscribed: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

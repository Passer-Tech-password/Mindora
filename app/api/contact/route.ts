import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { ContactMessage } from "@/lib/models";
import { optionalUser, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Submit the public contact form. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as
      | { name?: string; email?: string; subject?: string; message?: string }
      | null;
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const subject = String(body?.subject ?? "").trim();
    const message = String(body?.message ?? "").trim();

    if (name.length < 2) {
      return NextResponse.json({ error: "Please provide your name." }, { status: 400 });
    }
    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
    }
    if (message.length < 10) {
      return NextResponse.json(
        { error: "Please include a longer message." },
        { status: 400 }
      );
    }

    const user = await optionalUser(req);
    await connectToDatabase();
    await ContactMessage.create({
      name,
      email,
      subject: subject || "General enquiry",
      message,
      uid: user?.uid ?? null,
    });
    return NextResponse.json({ received: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

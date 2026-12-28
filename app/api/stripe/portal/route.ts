import { NextResponse } from "next/server";
import { adminDb, requireUserId } from "@/lib/firebase/admin";
import { getStripe } from "@/lib/stripe/server";

export const runtime = "nodejs";

/**
 * Opens the Stripe Billing Portal for the signed-in user so they can update
 * payment details, switch plans, or cancel.
 */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUserId(req);
    const stripe = getStripe();

    const db = adminDb();
    const snap = await db.collection("users").doc(uid).get();
    const customerId = snap.exists
      ? (snap.data()?.stripeCustomerId as string | undefined)
      : undefined;

    if (!customerId) {
      return NextResponse.json(
        { error: "You don't have a billing account yet." },
        { status: 400 }
      );
    }

    const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/dashboard`,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to open billing portal.";
    const status = message === "unauthenticated" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

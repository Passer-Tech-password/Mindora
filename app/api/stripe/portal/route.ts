import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { requireUser } from "@/lib/auth/guard";
import { getStripe } from "@/lib/stripe/server";

export const runtime = "nodejs";

/**
 * Opens the Stripe Billing Portal for the signed-in user so they can update
 * payment details, switch plans, or cancel.
 */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const stripe = getStripe();

    await connectToDatabase();
    const user = (await User.findOne({ uid }).lean()) as
      | { stripeCustomerId?: string | null }
      | null;
    const customerId = user?.stripeCustomerId ?? undefined;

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

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { requireUser } from "@/lib/auth/guard";
import { getPriceId, getStripe } from "@/lib/stripe/server";

export const runtime = "nodejs";

/**
 * Creates a Stripe Checkout session for the signed-in user and returns the
 * hosted checkout URL. The client redirects the browser to it.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { plan?: string };
    const plan = body.plan === "yearly" ? "yearly" : "monthly";

    const { uid, email } = await requireUser(req);
    const stripe = getStripe();
    const priceId = getPriceId(plan);

    await connectToDatabase();
    const user = (await User.findOne({ uid }).lean()) as
      | { stripeCustomerId?: string | null }
      | null;
    let customerId = user?.stripeCustomerId ?? undefined;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: email || undefined,
        metadata: { uid },
      });
      customerId = customer.id;
      await User.updateOne({ uid }, { $set: { stripeCustomerId: customerId } });
    }

    const origin = req.headers.get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      client_reference_id: uid,
      subscription_data: {
        trial_period_days: 7,
        metadata: { uid, plan },
      },
      success_url: `${origin}/dashboard?checkout=success`,
      cancel_url: `${origin}/premium?checkout=cancelled`,
    });

    if (!session.url) {
      return NextResponse.json(
        { error: "Stripe did not return a checkout URL." },
        { status: 502 }
      );
    }
    return NextResponse.json({ url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to start checkout.";
    const status = message === "unauthenticated" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

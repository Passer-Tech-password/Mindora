/**
 * Stripe server-only helpers. Never import this from client components.
 *
 * Configure with:
 *   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
 *   STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY, NEXT_PUBLIC_APP_URL
 */

import Stripe from "stripe";

export const SUBSCRIPTIONS_COLLECTION = "subscriptions";

let client: Stripe | null = null;

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error(
      "Stripe is not configured. Add STRIPE_SECRET_KEY to your environment."
    );
  }
  if (!client) client = new Stripe(key);
  return client;
}

export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_PRICE_MONTHLY &&
      process.env.STRIPE_PRICE_YEARLY
  );
}

export function getPriceId(plan: "monthly" | "yearly"): string {
  const id =
    plan === "yearly"
      ? process.env.STRIPE_PRICE_YEARLY
      : process.env.STRIPE_PRICE_MONTHLY;
  if (!id) {
    throw new Error(`No Stripe price is configured for the ${plan} plan.`);
  }
  return id;
}

/** Map a Stripe subscription status onto Mindora's subscription status. */
export function mapStripeStatus(
  status: Stripe.Subscription.Status
): "premium" | "expired" | "free" {
  switch (status) {
    case "active":
    case "trialing":
      return "premium";
    case "past_due":
    case "unpaid":
    case "canceled":
    case "incomplete_expired":
      return "expired";
    default:
      return "free";
  }
}

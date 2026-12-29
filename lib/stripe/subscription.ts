/**
 * Applies Stripe subscription state to MongoDB Atlas. Server-only.
 *
 * Writes to the users collection (so the client can gate premium content) and
 * mirrors each subscription into the subscriptions collection (used by admin
 * metrics).
 */

import type Stripe from "stripe";
import { connectToDatabase } from "@/lib/mongodb";
import { Subscription, User } from "@/lib/models";
import { mapStripeStatus } from "@/lib/stripe/server";

function inferPlan(subscription: Stripe.Subscription): "monthly" | "yearly" {
  const interval = subscription.items.data[0]?.price?.recurring?.interval;
  return interval === "year" ? "yearly" : "monthly";
}

/** current_period_end moved between API versions — read whichever is present. */
function periodEndSeconds(subscription: Stripe.Subscription): number | null {
  const loose = subscription as unknown as {
    current_period_end?: number;
    items?: { data?: { current_period_end?: number }[] };
  };
  return loose.current_period_end ?? loose.items?.data?.[0]?.current_period_end ?? null;
}

function customerIdOf(subscription: Stripe.Subscription): string {
  return typeof subscription.customer === "string"
    ? subscription.customer
    : subscription.customer.id;
}

export async function syncSubscription(subscription: Stripe.Subscription): Promise<void> {
  await connectToDatabase();
  const customerId = customerIdOf(subscription);

  let uid = subscription.metadata?.uid;
  if (!uid) {
    const match = (await User.findOne({ stripeCustomerId: customerId }).lean()) as
      | { uid?: string }
      | null;
    if (!match?.uid) return;
    uid = match.uid;
  }

  const status = mapStripeStatus(subscription.status);
  const plan =
    (subscription.metadata?.plan as "monthly" | "yearly" | undefined) ??
    inferPlan(subscription);
  const periodEnd = periodEndSeconds(subscription);
  const periodEndDate = periodEnd ? new Date(periodEnd * 1000) : null;
  // Mindora's admin metrics expect the British spelling for cancellations.
  const rawStatus =
    subscription.status === "canceled" ? "cancelled" : subscription.status;
  const pricePaid = (subscription.items.data[0]?.price?.unit_amount ?? 0) / 100;

  await User.updateOne(
    { uid },
    {
      $set: {
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        subscriptionStatus: status,
        subscriptionPlan: plan,
        subscriptionCurrentPeriodEnd: periodEndDate,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
      },
    },
    { upsert: true }
  );

  await Subscription.updateOne(
    { stripeSubscriptionId: subscription.id },
    {
      $set: {
        userId: uid,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        plan,
        status: rawStatus,
        pricePaid,
        currentPeriodEnd: periodEndDate,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
      },
    },
    { upsert: true }
  );
}

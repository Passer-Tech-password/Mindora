/**
 * Applies Stripe subscription state to Firestore. Server-only.
 *
 * Writes to users/{uid} (so the client can gate premium content) and mirrors
 * each subscription into the subscriptions collection (used by admin metrics).
 */

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type Stripe from "stripe";
import { adminDb } from "@/lib/firebase/admin";
import { SUBSCRIPTIONS_COLLECTION, mapStripeStatus } from "@/lib/stripe/server";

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
  const db = adminDb();
  const customerId = customerIdOf(subscription);

  let uid = subscription.metadata?.uid;
  if (!uid) {
    const match = await db
      .collection("users")
      .where("stripeCustomerId", "==", customerId)
      .limit(1)
      .get();
    if (match.empty) return;
    uid = match.docs[0].id;
  }

  const status = mapStripeStatus(subscription.status);
  const plan = (subscription.metadata?.plan as "monthly" | "yearly" | undefined) ?? inferPlan(subscription);
  const periodEnd = periodEndSeconds(subscription);

  await db
    .collection("users")
    .doc(uid)
    .set(
      {
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscription.id,
        subscriptionStatus: status,
        subscriptionPlan: plan,
        subscriptionCurrentPeriodEnd: periodEnd
          ? Timestamp.fromMillis(periodEnd * 1000)
          : null,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
        subscriptionUpdatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  await db
    .collection(SUBSCRIPTIONS_COLLECTION)
    .doc(subscription.id)
    .set(
      {
        userId: uid,
        customerId,
        plan,
        status,
        stripeStatus: subscription.status,
        priceId: subscription.items.data[0]?.price?.id ?? null,
        startedAt: subscription.start_date
          ? Timestamp.fromMillis(subscription.start_date * 1000)
          : null,
        expiresAt: periodEnd ? Timestamp.fromMillis(periodEnd * 1000) : null,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
}

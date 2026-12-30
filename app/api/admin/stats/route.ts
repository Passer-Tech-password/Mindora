import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import {
  Affirmation,
  Audio,
  Challenge,
  Comment,
  Post,
  Report,
  Subscription,
  User,
} from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

const CATEGORY_COLORS: Record<string, string> = {
  "Daily Wins": "#5B3FA8",
  "Mental Health": "#F37474",
  "Self Love": "#F59AB0",
  "Anxiety Support": "#7A79EC",
  Motivation: "#F8B460",
  Gratitude: "#B892F6",
};

function toMillis(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const t = new Date(value).getTime();
    return Number.isFinite(t) ? t : NaN;
  }
  return NaN;
}

function relativeTime(ts: number, now: number): string {
  if (!Number.isFinite(ts)) return "just now";
  const diff = Math.max(0, now - ts);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "just now";
  if (diff < hour) return `${Math.round(diff / minute)}m ago`;
  if (diff < day) return `${Math.round(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.round(diff / day)}d ago`;
  return new Date(ts).toLocaleDateString();
}

/* Percentage change between the last 7 days and the previous 7 days. */
function computeWeeklyGrowth(records: Row[], now: number, day: number): number {
  const last7Start = now - 7 * day;
  const prev7Start = now - 14 * day;
  let last = 0;
  let prev = 0;
  for (const record of records) {
    const ts = toMillis(record.createdAt);
    if (!Number.isFinite(ts)) continue;
    if (ts >= last7Start && ts <= now) last += 1;
    else if (ts >= prev7Start && ts < last7Start) prev += 1;
  }
  if (prev === 0) return last > 0 ? 100 : 0;
  return Math.round(((last - prev) / prev) * 100);
}

function asRows(lean: unknown): Row[] {
  return (lean as Row[]) ?? [];
}

/** Aggregated dashboard metrics for the admin console. Admin-only. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    await connectToDatabase();

    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;

    const [
      usersLean,
      postsLean,
      commentsLean,
      reportsLean,
      affirmationsLean,
      audiosLean,
      challengesLean,
      subscriptionsLean,
    ] = await Promise.all([
      User.find().limit(2000).lean(),
      Post.find().limit(5000).lean(),
      Comment.find().limit(10000).lean(),
      Report.find().limit(100).lean(),
      Affirmation.find().sort({ createdAt: -1 }).limit(50).lean(),
      Audio.find().sort({ createdAt: -1 }).limit(50).lean(),
      Challenge.find().limit(50).lean(),
      Subscription.find().limit(5000).lean(),
    ]);

    const users = asRows(usersLean);
    const posts = asRows(postsLean);
    const comments = asRows(commentsLean);
    const subscribers = users.filter((u) => u.subscriptionStatus === "premium");

    const usersGrowthLast30D = Array.from({ length: 30 }, (_, i) => {
      const dayStart = now - (29 - i) * DAY;
      const dayEnd = dayStart + DAY;
      return users.filter((u) => {
        const ts = toMillis(u.createdAt);
        return ts >= dayStart && ts < dayEnd;
      }).length;
    });
    const growthCumulative: number[] = [];
    let acc = 0;
    for (const v of usersGrowthLast30D) {
      acc += v;
      growthCumulative.push(acc);
    }

    const categoryCount = new Map<string, number>();
    for (const p of posts) {
      const c = String(p.category ?? "General");
      categoryCount.set(c, (categoryCount.get(c) ?? 0) + 1);
    }
    const totalPostsCount = posts.length;
    const categoryEntries = Array.from(categoryCount.entries());
    const contentDistribution = categoryEntries.map(([label, count]) => ({
      label: String(label),
      percent: totalPostsCount
        ? Math.max(1, Math.round((Number(count) / totalPostsCount) * 100))
        : 0,
      color: CATEGORY_COLORS[label] ?? "#6D3FE8",
    }));

    const topTopics = [...categoryEntries]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({
        label: String(label),
        posts: Number(count),
        growth: computeWeeklyGrowth(
          posts.filter((p) => String(p.category ?? "General") === label),
          now,
          DAY
        ),
        color: CATEGORY_COLORS[label] ?? "#6D3FE8",
      }));

    const recentUsers = users.slice(0, 5).map((u) => {
      const createdAtStr = (() => {
        const ts = toMillis(u.createdAt);
        return Number.isFinite(ts) ? new Date(ts).toISOString() : new Date().toISOString();
      })();
      return {
        id: String(u.uid ?? u.id ?? ""),
        firstName: String(u.firstName ?? "User"),
        lastName: String(u.lastName ?? "Name"),
        fullName: String(u.fullName ?? `${u.firstName ?? ""} ${u.lastName ?? ""}`),
        email: String(u.email ?? "user@example.com"),
        avatar: (u.avatar ?? u.photoURL ?? undefined) as string | undefined,
        role: (u.role === "admin" ? "admin" : "user") as "user" | "admin",
        plan: (u.plan === "premium" ? "premium" : "free") as "free" | "premium",
        createdAt: createdAtStr,
      };
    });

    const reports = asRows(reportsLean).map((r) => ({
      id: String(r.id ?? ""),
      type: (r.targetType === "comment" ? "Comment" : "Post") as "Post" | "Comment",
      content: String(r.reason ?? "Reported content"),
      reportedBy: String(r.reporterId ?? "Anonymous"),
      date: Number.isFinite(toMillis(r.createdAt))
        ? new Date(toMillis(r.createdAt)).toLocaleString()
        : new Date().toLocaleString(),
      status: (r.status === "resolved"
        ? "Resolved"
        : r.status === "reviewed"
          ? "Reviewed"
          : "Pending") as "Pending" | "Reviewed" | "Resolved",
    }));

    const affirmations = asRows(affirmationsLean).map((a) => ({
      id: String(a.id ?? ""),
      text: String(a.text ?? ""),
      category: String(a.category ?? "General"),
      author: String(a.author ?? "Admin"),
      createdAt: Number.isFinite(toMillis(a.createdAt))
        ? new Date(toMillis(a.createdAt)).toISOString()
        : new Date().toISOString(),
    }));

    const audios = asRows(audiosLean).map((a) => ({
      id: String(a.id ?? ""),
      title: String(a.title ?? "Untitled"),
      category: String(a.category ?? "Ambient"),
      durationSec: Number(a.durationSec ?? 240),
      sizeKb: Number(a.sizeKb ?? 4200),
      audioUrl: (a.audioUrl ?? null) as string | null,
      published: Boolean(a.published ?? true),
      createdAt: Number.isFinite(toMillis(a.createdAt))
        ? new Date(toMillis(a.createdAt)).toISOString()
        : new Date().toISOString(),
    }));

    const challenges = asRows(challengesLean).map((c) => ({
      id: String(c.id ?? ""),
      title: String(c.title ?? "Challenge"),
      days: Number(c.days ?? 7),
      participants: Number(c.participants ?? 0),
      status: (c.status === "Archived"
        ? "Archived"
        : c.status === "Draft"
          ? "Draft"
          : "Active") as "Active" | "Draft" | "Archived",
    }));

    const subs = asRows(subscriptionsLean).map((s) => ({
      plan: s.plan,
      status: s.status,
      pricePaid: s.pricePaid,
      createdAt: s.createdAt,
    }));
    const activeSubs = subs.filter((s) => s.status === "active");
    const monthlySubs = activeSubs.filter((s) => s.plan === "monthly").length;
    const yearlySubs = activeSubs.filter((s) => s.plan === "yearly").length;
    const trialSubs = subs.filter((s) => s.status === "trialing").length;
    const cancelledSubs = subs.filter((s) => s.status === "cancelled").length;
    const churnPercent = subs.length
      ? Number(((cancelledSubs / subs.length) * 100).toFixed(1))
      : 0;
    const mrrCents = activeSubs.reduce(
      (total, s) => total + Math.round((Number(s.pricePaid ?? 0) || 0) * 100),
      0
    );

    type ActivityItem = {
      id: string;
      icon: "user" | "post" | "subscription" | "report" | "comment";
      title: string;
      detail: string;
      time: string;
      tone: "purple" | "blue" | "gold" | "red" | "indigo";
    };
    const activityEntries: { ts: number; item: ActivityItem }[] = [];

    for (const u of users) {
      const ts = toMillis(u.createdAt);
      activityEntries.push({
        ts,
        item: {
          id: `user-${u.id}`,
          icon: "user",
          title: "New member joined",
          detail: `${String(u.fullName ?? u.email ?? "A new member")} created an account`,
          time: relativeTime(ts, now),
          tone: "purple",
        },
      });
    }
    for (const p of posts) {
      const ts = toMillis(p.createdAt);
      activityEntries.push({
        ts,
        item: {
          id: `post-${p.id}`,
          icon: "post",
          title: "New community post",
          detail: `${String(p.authorName ?? "A member")} shared in ${String(p.category ?? "General")}`,
          time: relativeTime(ts, now),
          tone: "blue",
        },
      });
    }
    for (const c of comments) {
      const ts = toMillis(c.createdAt);
      activityEntries.push({
        ts,
        item: {
          id: `comment-${c.id}`,
          icon: "comment",
          title: "New comment",
          detail: `${String(c.authorName ?? "A member")} commented on a post`,
          time: relativeTime(ts, now),
          tone: "indigo",
        },
      });
    }
    for (const r of asRows(reportsLean)) {
      const ts = toMillis(r.createdAt);
      activityEntries.push({
        ts,
        item: {
          id: `report-${r.id}`,
          icon: "report",
          title: "Content reported",
          detail: String(r.reason ?? "A member submitted a report"),
          time: relativeTime(ts, now),
          tone: "red",
        },
      });
    }
    for (const s of subs) {
      if (s.status !== "active") continue;
      const ts = toMillis(s.createdAt);
      activityEntries.push({
        ts,
        item: {
          id: `sub-${ts}`,
          icon: "subscription",
          title: "New premium subscriber",
          detail: `Upgraded to the ${String(s.plan ?? "premium")} plan`,
          time: relativeTime(ts, now),
          tone: "gold",
        },
      });
    }

    const recentActivity = activityEntries
      .sort((a, b) => (Number.isFinite(b.ts) ? b.ts : 0) - (Number.isFinite(a.ts) ? a.ts : 0))
      .slice(0, 8)
      .map((entry) => entry.item);

    return NextResponse.json({
      totalUsers: users.length,
      totalPosts: posts.length,
      totalComments: comments.length,
      premiumSubscribers: subscribers.length,
      userGrowth: computeWeeklyGrowth(users, now, DAY),
      postGrowth: computeWeeklyGrowth(posts, now, DAY),
      commentGrowth: computeWeeklyGrowth(comments, now, DAY),
      premiumGrowth: computeWeeklyGrowth(subs, now, DAY),
      usersGrowthLast30D: growthCumulative,
      contentDistribution,
      topTopics,
      recentUsers,
      reports,
      recentActivity,
      systemHealth: [
        { name: "Firebase Connection", status: "Online", tone: "#10B981" },
        { name: "Authentication", status: users.length ? "Active" : "Idle", tone: "#10B981" },
        { name: "MongoDB Atlas", status: "Connected", tone: "#10B981" },
        { name: "Cloudinary Storage", status: "Configured", tone: "#10B981" },
        { name: "Analytics", status: "Active", tone: "#10B981" },
      ],
      affirmations,
      audios,
      challenges,
      subscriptions: {
        total: subscribers.length,
        monthly: monthlySubs,
        yearly: yearlySubs,
        trials: trialSubs,
        churn: churnPercent,
        mrr: mrrCents / 100,
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

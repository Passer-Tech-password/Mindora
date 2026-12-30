import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/lib/models";
import { requireAdmin, apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List user accounts (newest first). Admin-only. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    await connectToDatabase();
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100, 1), 500);

    const docs = await User.find().sort({ createdAt: -1 }).limit(limit);
    return NextResponse.json(
      docs.map((d) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        const createdTs = raw.createdAt ? new Date(String(raw.createdAt)).getTime() : NaN;
        return {
          id: String(raw.uid ?? raw.id ?? ""),
          firstName: String(raw.firstName ?? "User"),
          lastName: String(raw.lastName ?? "Name"),
          fullName: String(raw.fullName ?? `${raw.firstName ?? ""} ${raw.lastName ?? ""}`),
          email: String(raw.email ?? "user@example.com"),
          avatar: (raw.avatar ?? raw.photoURL ?? undefined) as string | undefined,
          role: (raw.role === "admin" ? "admin" : "user") as "user" | "admin",
          plan: (raw.subscriptionStatus === "premium" || raw.plan === "premium"
            ? "premium"
            : "free") as "free" | "premium",
          subscriptionStatus: raw.subscriptionStatus as string | undefined,
          subscriptionPlan: (raw.subscriptionPlan ?? null) as string | null,
          createdAt: Number.isFinite(createdTs)
            ? new Date(createdTs).toISOString()
            : new Date().toISOString(),
        };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { JobOpening } from "@/lib/models";
import { apiErrorResponse } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List open job openings. Public. */
export async function GET() {
  try {
    await connectToDatabase();
    const docs = await JobOpening.find({ status: "open" });
    return NextResponse.json(
      docs.map((d) => {
        const raw = d.toJSON() as unknown as Record<string, unknown>;
        return {
          id: String(raw.id ?? ""),
          title: String(raw.title ?? ""),
          team: String(raw.team ?? "Mindora"),
          location: String(raw.location ?? "Remote"),
          type: String(raw.type ?? "Full-time"),
          description: String(raw.description ?? ""),
        };
      })
    );
  } catch (err) {
    return apiErrorResponse(err);
  }
}

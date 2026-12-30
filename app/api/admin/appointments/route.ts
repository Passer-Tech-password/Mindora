import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Appointment } from "@/lib/models";
import {
  appointmentErrorResponse,
  appointmentFromDoc,
  requireAdmin,
} from "@/lib/appointments/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin: list every appointment (newest request first). */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const url = new URL(req.url);
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 200, 1), 500);

    await connectToDatabase();
    const docs = await Appointment.find().limit(limit);
    const list = docs.map((doc) => {
      const raw = doc.toJSON() as unknown as Record<string, unknown>;
      return appointmentFromDoc(String(raw.id ?? ""), raw);
    });
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json(list);
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

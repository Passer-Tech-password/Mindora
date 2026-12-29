import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import {
  APPOINTMENTS,
  appointmentErrorResponse,
  appointmentFromDoc,
  requireAdmin,
} from "@/lib/appointments/server";

export const runtime = "nodejs";

/** Admin: list every appointment (newest request first). */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const url = new URL(req.url);
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 200, 1), 500);

    const snap = await adminDb().collection(APPOINTMENTS).limit(limit).get();
    const list = snap.docs.map((doc) => appointmentFromDoc(doc.id, doc.data()));
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json(list);
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Appointment } from "@/lib/models";
import { requireUser } from "@/lib/auth/guard";
import {
  APPOINTMENT_TYPES,
  appointmentErrorResponse,
  appointmentFromDoc,
  resolveUserName,
  toMillis,
} from "@/lib/appointments/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the signed-in user's appointments (newest scheduled first). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUser(req);
    const url = new URL(req.url);
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 100);

    await connectToDatabase();
    const docs = await Appointment.find({ userId: uid }).limit(limit);
    const list = docs.map((doc) => {
      const raw = doc.toJSON() as unknown as Record<string, unknown>;
      return appointmentFromDoc(String(raw.id ?? ""), raw);
    });
    list.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
    return NextResponse.json(list);
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

/** Book a new physical or virtual appointment for the signed-in user. */
export async function POST(req: Request) {
  try {
    const { uid, email } = await requireUser(req);
    const body = (await req.json().catch(() => null)) as
      | { type?: string; scheduledAt?: string; location?: string; reason?: string }
      | null;

    const type = String(body?.type ?? "").trim();
    if (!APPOINTMENT_TYPES.has(type)) {
      return NextResponse.json(
        { error: "Appointment type must be physical or virtual." },
        { status: 400 }
      );
    }

    const scheduledAt = String(body?.scheduledAt ?? "").trim();
    const ms = toMillis(scheduledAt);
    if (!Number.isFinite(ms)) {
      return NextResponse.json(
        { error: "Please choose a valid date and time." },
        { status: 400 }
      );
    }
    if (ms < Date.now() - 60_000) {
      return NextResponse.json(
        { error: "Please choose a date and time in the future." },
        { status: 400 }
      );
    }

    const location = String(body?.location ?? "").trim();
    if (type === "physical" && !location) {
      return NextResponse.json(
        { error: "Please provide the location for a physical appointment." },
        { status: 400 }
      );
    }
    const reason = String(body?.reason ?? "").trim();
    if (location.length > 300 || reason.length > 1000) {
      return NextResponse.json(
        { error: "Some appointment details are too long." },
        { status: 400 }
      );
    }

    const userEmail = (email ?? "").toLowerCase();
    if (!userEmail) {
      return NextResponse.json(
        { error: "Your account has no email address on file." },
        { status: 400 }
      );
    }
    const userName = await resolveUserName(uid, userEmail);

    await connectToDatabase();
    const created = await Appointment.create({
      userId: uid,
      userEmail,
      userName,
      type,
      scheduledAt: new Date(ms),
      location: type === "physical" ? location : null,
      meetingLink: null,
      reason,
      status: "pending",
      adminNote: null,
      proposedAt: null,
    });

    const raw = created.toJSON() as unknown as Record<string, unknown>;
    return NextResponse.json(appointmentFromDoc(String(raw.id ?? ""), raw), {
      status: 201,
    });
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

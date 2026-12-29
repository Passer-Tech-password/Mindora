import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, requireUserId } from "@/lib/firebase/admin";
import {
  APPOINTMENTS,
  APPOINTMENT_TYPES,
  appointmentErrorResponse,
  appointmentFromDoc,
  resolveUserName,
  toMillis,
  type AppointmentRecord,
} from "@/lib/appointments/server";

export const runtime = "nodejs";

/** List the signed-in user's appointments (newest scheduled first). */
export async function GET(req: Request) {
  try {
    const { uid } = await requireUserId(req);
    const url = new URL(req.url);
    const requested = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 100);

    const snap = await adminDb()
      .collection(APPOINTMENTS)
      .where("userId", "==", uid)
      .limit(limit)
      .get();

    const list = snap.docs.map((doc) => appointmentFromDoc(doc.id, doc.data()));
    list.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
    return NextResponse.json(list);
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

/** Book a new physical or virtual appointment for the signed-in user. */
export async function POST(req: Request) {
  try {
    const { uid } = await requireUserId(req);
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

    const record = await adminAuth().getUser(uid);
    const email = (record.email ?? "").toLowerCase();
    if (!email) {
      return NextResponse.json(
        { error: "Your account has no email address on file." },
        { status: 400 }
      );
    }
    const userName = await resolveUserName(uid, email);

    const ref = adminDb().collection(APPOINTMENTS).doc();
    const scheduledIso = new Date(ms).toISOString();
    await ref.set({
      userId: uid,
      userEmail: email,
      userName,
      type,
      scheduledAt: scheduledIso,
      location: type === "physical" ? location : null,
      meetingLink: null,
      reason,
      status: "pending",
      adminNote: null,
      proposedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const now = new Date().toISOString();
    const out: AppointmentRecord = {
      id: ref.id,
      userId: uid,
      userEmail: email,
      userName,
      type: type as AppointmentRecord["type"],
      scheduledAt: scheduledIso,
      location: type === "physical" ? location : null,
      meetingLink: null,
      reason,
      status: "pending",
      adminNote: null,
      proposedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    return NextResponse.json(out, { status: 201 });
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

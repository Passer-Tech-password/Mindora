import { NextResponse } from "next/server";
import { adminDb, requireUserId } from "@/lib/firebase/admin";
import { APPOINTMENTS, appointmentErrorResponse } from "@/lib/appointments/server";

export const runtime = "nodejs";

/** Cancel one of the signed-in user's own (not-yet-approved) appointments. */
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const { uid } = await requireUserId(req);
    const ref = adminDb().collection(APPOINTMENTS).doc(params.id);
    const doc = await ref.get();
    if (!doc.exists) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }
    const data = doc.data() as Record<string, unknown>;
    if (data.userId !== uid) {
      return NextResponse.json(
        { error: "You can only cancel your own appointments." },
        { status: 403 }
      );
    }
    if (data.status === "approved") {
      return NextResponse.json(
        {
          error:
            "Approved appointments can't be cancelled online. Please contact support.",
        },
        { status: 400 }
      );
    }
    await ref.delete();
    return NextResponse.json({ cancelled: true });
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

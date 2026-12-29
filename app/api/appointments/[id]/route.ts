import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Appointment } from "@/lib/models";
import { requireUser } from "@/lib/auth/guard";
import { appointmentErrorResponse } from "@/lib/appointments/server";

export const runtime = "nodejs";

/** Cancel one of the signed-in user's own (not-yet-approved) appointments. */
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const { uid } = await requireUser(req);
    const id = params.id;
    await connectToDatabase();
    const doc = await Appointment.findById(id);
    if (!doc) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }
    const data = doc.toJSON() as unknown as Record<string, unknown>;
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
    await doc.deleteOne();
    return NextResponse.json({ cancelled: true });
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

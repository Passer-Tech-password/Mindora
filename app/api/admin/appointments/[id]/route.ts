import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Appointment } from "@/lib/models";
import {
  appointmentEmailHtml,
  appointmentErrorResponse,
  appointmentFromDoc,
  formatSlot,
  requireAdmin,
  sendAppointmentEmail,
  toMillis,
  touch,
  type AppointmentStatus,
  type AppointmentType,
} from "@/lib/appointments/server";

export const runtime = "nodejs";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });

/**
 * Admin: approve, reject or postpone an appointment. Every action emails the
 * user (via Resend) and records `notifiedAt` when the email is delivered.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    await requireAdmin(req);
    const id = params.id;
    const body = (await req.json().catch(() => null)) as
      | {
          action?: string;
          meetingLink?: string;
          note?: string;
          proposedAt?: string;
        }
      | null;
    const action = String(body?.action ?? "").trim();
    if (action !== "approve" && action !== "reject" && action !== "postpone") {
      return NextResponse.json(
        { error: "Action must be approve, reject or postpone." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const current = (await Appointment.findById(id).lean()) as
      | Record<string, unknown>
      | null;
    if (!current) {
      return NextResponse.json({ error: "Appointment not found." }, { status: 404 });
    }
    const type: AppointmentType = current.type === "virtual" ? "virtual" : "physical";
    const note = String(body?.note ?? "").trim();

    if (action === "postpone") {
      const ms = toMillis(String(body?.proposedAt ?? "").trim());
      if (!Number.isFinite(ms)) {
        return NextResponse.json(
          { error: "Please provide a valid new date and time." },
          { status: 400 }
        );
      }
      const update = touch({
        status: "postponed" as AppointmentStatus,
        proposedAt: new Date(ms),
        adminNote: note || null,
      });
      await Appointment.updateOne({ _id: id }, { $set: update });

      const record = appointmentFromDoc(id, {
        ...current,
        ...update,
        updatedAt: new Date(),
      });

      const rows = [
        { label: "Original time", value: formatSlot(current.scheduledAt) },
        { label: "New proposed time", value: formatSlot(ms) },
      ];
      if (note) rows.push({ label: "Note from our team", value: note });

      const emailed = await sendAppointmentEmail({
        to: String(current.userEmail ?? "").toLowerCase(),
        subject: "Your Mindora appointment has been moved",
        html: appointmentEmailHtml({
          heading: "We need to reschedule your appointment",
          intro:
            `Hi ${String(current.userName ?? "there")}, your appointment has been moved ` +
            "to a new time. Please review the details below.",
          rows,
          footnote:
            "If the new time doesn't work for you, just reply and we'll find another slot.",
        }),
      });
      if (emailed) {
        await Appointment.updateOne(
          { _id: id },
          { $set: { notifiedAt: new Date() } }
        ).catch(() => undefined);
      }
      return NextResponse.json(record);
    }

    // approve / reject
    const meetingLink = String(body?.meetingLink ?? "").trim();
    const existingLink =
      typeof current.meetingLink === "string" ? current.meetingLink : "";
    const finalLink = meetingLink || existingLink;
    if (action === "approve" && type === "virtual" && !finalLink) {
      return NextResponse.json(
        { error: "A meeting link is required to approve a virtual appointment." },
        { status: 400 }
      );
    }

    const status: AppointmentStatus = action === "approve" ? "approved" : "rejected";
    const update = touch({ status, adminNote: note || null });
    if (action === "approve" && finalLink) update.meetingLink = finalLink;
    await Appointment.updateOne({ _id: id }, { $set: update });

    const record = appointmentFromDoc(id, { ...current, ...update, updatedAt: new Date() });
    const userName = String(current.userName ?? "there");

    const rows = [
      { label: "Type", value: type === "virtual" ? "Virtual session" : "In-person session" },
      { label: "Appointment time", value: formatSlot(current.scheduledAt) },
    ];
    if (type === "physical" && typeof current.location === "string") {
      rows.push({ label: "Location", value: current.location });
    }
    if (note) rows.push({ label: "Note from our team", value: note });

    let subject: string;
    let html: string;
    if (action === "approve") {
      subject = "Your Mindora appointment is confirmed";
      html = appointmentEmailHtml({
        heading: "Your appointment is confirmed",
        intro: `Hi ${userName}, good news — your appointment has been approved.`,
        rows,
        footnote:
          type === "virtual" && finalLink
            ? `Join your session here: <a href="${escapeHtml(finalLink)}">${escapeHtml(finalLink)}</a>`
            : "We look forward to seeing you. Take care until then.",
      });
    } else {
      subject = "Update about your Mindora appointment";
      html = appointmentEmailHtml({
        heading: "Your appointment could not be confirmed",
        intro:
          `Hi ${userName}, unfortunately we're unable to confirm this appointment. ` +
          "You're welcome to book another time that works for you.",
        rows,
        footnote:
          "If you have questions, just reply to this email and our team will help.",
      });
    }

    const emailed = await sendAppointmentEmail({
      to: String(current.userEmail ?? "").toLowerCase(),
      subject,
      html,
    });
    if (emailed) {
      await Appointment.updateOne(
        { _id: id },
        { $set: { notifiedAt: new Date() } }
      ).catch(() => undefined);
    }
    return NextResponse.json(record);
  } catch (err) {
    return appointmentErrorResponse(err);
  }
}

/**
 * Server-only helpers for appointment booking.
 *
 * Appointments are stored in Firestore and every read/write goes through the
 * Admin SDK (see app/api/appointments/*), so no Cloud Functions are required.
 * Email delivery uses the Resend REST API and gracefully logs instead of
 * sending when RESEND_API_KEY is not configured.
 *
 * Never import this module from a client component.
 */

import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb, requireUserId } from "@/lib/firebase/admin";

export type AppointmentType = "physical" | "virtual";
export type AppointmentStatus = "pending" | "approved" | "rejected" | "postponed";

export interface AppointmentRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: AppointmentType;
  scheduledAt: string;
  location: string | null;
  meetingLink: string | null;
  reason: string;
  status: AppointmentStatus;
  adminNote: string | null;
  proposedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const APPOINTMENTS = "appointments";
export const APPOINTMENT_TYPES = new Set<string>(["physical", "virtual"]);
export const APPOINTMENT_STATUSES = new Set<string>([
  "pending",
  "approved",
  "rejected",
  "postponed",
]);

/* ------------------------------ Admin guard ------------------------------ */

const DEFAULT_ADMIN_EMAILS = [
  "admin@mindora.app",
  "super@mindora.app",
  "mindoraapp698@gmail.com",
];

function adminEmails(): string[] {
  const set = new Set(DEFAULT_ADMIN_EMAILS.map((e) => e.toLowerCase()));
  const env = (process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (env) set.add(env);
  return [...set];
}

/**
 * Resolve the caller and make sure they are an admin. Throws an Error whose
 * message is used as the HTTP response body by `appointmentErrorResponse`.
 */
export async function requireAdmin(req: Request): Promise<{ uid: string; email: string }> {
  const { uid, email } = await requireUserId(req);
  if (adminEmails().includes(email.toLowerCase())) return { uid, email };
  // Fall back to a custom `admin` claim for project-specific admins.
  try {
    const user = await adminAuth().getUser(uid);
    if (user.customClaims?.admin === true) return { uid, email };
  } catch {
    /* ignore — treated as non-admin below */
  }
  throw new Error("permission-denied");
}

/* ------------------------------ Read helpers ----------------------------- */

export function toMillis(value: unknown): number {
  if (value == null) return NaN;
  if (typeof value === "number") return value;
  if (typeof value === "string") return Date.parse(value);
  if (value instanceof Date) return value.getTime();
  const maybe = value as {
    toMillis?: () => number;
    toDate?: () => Date;
    seconds?: number;
  };
  if (typeof maybe.toMillis === "function") {
    try {
      return maybe.toMillis();
    } catch {
      return NaN;
    }
  }
  if (typeof maybe.toDate === "function") {
    try {
      return maybe.toDate().getTime();
    } catch {
      return NaN;
    }
  }
  if (typeof maybe.seconds === "number") return maybe.seconds * 1000;
  return NaN;
}

function isoOrNull(value: unknown): string | null {
  const ms = toMillis(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function appointmentFromDoc(
  id: string,
  data: Record<string, unknown>
): AppointmentRecord {
  const type: AppointmentType = data.type === "virtual" ? "virtual" : "physical";
  const rawStatus = String(data.status ?? "pending");
  const status = (
    APPOINTMENT_STATUSES.has(rawStatus) ? rawStatus : "pending"
  ) as AppointmentStatus;
  return {
    id,
    userId: String(data.userId ?? ""),
    userEmail: String(data.userEmail ?? ""),
    userName: String(data.userName ?? ""),
    type,
    scheduledAt: isoOrNull(data.scheduledAt) ?? "",
    location: typeof data.location === "string" ? data.location : null,
    meetingLink: typeof data.meetingLink === "string" ? data.meetingLink : null,
    reason: typeof data.reason === "string" ? data.reason : "",
    status,
    adminNote: typeof data.adminNote === "string" ? data.adminNote : null,
    proposedAt: isoOrNull(data.proposedAt),
    createdAt: isoOrNull(data.createdAt) ?? new Date().toISOString(),
    updatedAt: isoOrNull(data.updatedAt) ?? new Date().toISOString(),
  };
}

export async function resolveUserName(uid: string, email: string): Promise<string> {
  try {
    const snap = await adminDb().collection("users").doc(uid).get();
    const data = snap.data() as Record<string, unknown> | undefined;
    if (data) {
      const first = String(data.firstName ?? "").trim();
      const last = String(data.lastName ?? "").trim();
      const full = `${first} ${last}`.trim();
      if (full) return full;
      const display = String(data.displayName ?? "").trim();
      if (display) return display;
    }
  } catch {
    /* fall back to the email local-part below */
  }
  return email.split("@")[0] ?? "Mindora user";
}

/** Build a Firestore update that stamps `updatedAt` server-side. */
export function touch(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...extra, updatedAt: FieldValue.serverTimestamp() };
}

/* ------------------------------ Error helper ----------------------------- */

const STATUS_BY_ERROR: Record<string, number> = {
  unauthenticated: 401,
  "permission-denied": 403,
  "not-found": 404,
};

export function appointmentErrorResponse(err: unknown) {
  const message = err instanceof Error ? err.message : "Unexpected error.";
  const status = STATUS_BY_ERROR[message] ?? 500;
  return Response.json({ error: message }, { status });
}

/* --------------------------- Email (Resend API) -------------------------- */

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const APPOINTMENTS_FROM =
  process.env.APPOINTMENTS_FROM_EMAIL ?? "Mindora <onboarding@resend.dev>";
const APP_ORIGIN = (
  process.env.APP_URL ??
  process.env.NEXT_PUBLIC_APP_URL ??
  "https://mindora.app"
).replace(/\/$/, "");

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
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
}

export function formatSlot(value: unknown): string {
  const ms = toMillis(value);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function appointmentEmailHtml(opts: {
  heading: string;
  intro: string;
  rows: { label: string; value: string }[];
  footnote?: string;
}): string {
  const rows = opts.rows
    .map(
      (row) => `
        <tr>
          <td style="padding:8px 0;color:#766D80;font-size:14px;">${escapeHtml(row.label)}</td>
          <td style="padding:8px 0;color:#211A2B;font-size:14px;font-weight:600;text-align:right;">${escapeHtml(row.value)}</td>
        </tr>`
    )
    .join("");
  const footnote = opts.footnote
    ? `<p style="margin:18px 0 0;color:#766D80;font-size:13px;line-height:1.6;">${opts.footnote}</p>`
    : "";
  return `<!doctype html>
  <html><body style="margin:0;background:#F7F4FD;font-family:Poppins,Segoe UI,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
      <div style="text-align:center;margin-bottom:20px;">
        <div style="font-size:22px;font-weight:800;color:#24143D;">Mindora</div>
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#766D80;">Elevate Your Mind Daily</div>
      </div>
      <div style="background:#ffffff;border-radius:20px;padding:28px;box-shadow:0 10px 30px rgba(36,20,61,0.06);">
        <h1 style="margin:0 0 12px;font-size:20px;color:#24143D;">${escapeHtml(opts.heading)}</h1>
        <p style="margin:0 0 18px;color:#4a4355;font-size:14px;line-height:1.6;">${escapeHtml(opts.intro)}</p>
        <table style="width:100%;border-top:1px solid #EDE7FA;border-bottom:1px solid #EDE7FA;">${rows}</table>
        ${footnote}
        <div style="margin-top:24px;">
          <a href="${APP_ORIGIN}/appointments" style="display:inline-block;background:#5B3FA8;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:14px;">View my appointments</a>
        </div>
      </div>
      <p style="text-align:center;color:#9a92a6;font-size:12px;margin-top:18px;">
        You received this email because you booked an appointment with Mindora.
      </p>
    </div>
  </body></html>`;
}

export async function sendAppointmentEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const { to, subject, html } = params;
  if (!to) return false;
  if (!RESEND_API_KEY) {
    console.info("[appointments] email not sent (Resend not configured)", {
      to,
      subject,
    });
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: APPOINTMENTS_FROM, to, subject, html }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[appointments] Resend send failed", { status: res.status, detail });
      return false;
    }
    return true;
  } catch (err) {
    console.error("[appointments] Resend request errored", err);
    return false;
  }
}

export { appointmentEmailHtml };

"use client";

import * as React from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/auth/AuthContext";
import {
  callables,
  type AppointmentRecord,
  type AppointmentStatus,
  type AppointmentType,
} from "@/lib/firebase/functions";
import {
  CalendarPlus,
  MapPin,
  Video,
  Clock,
  CheckCircle2,
  XCircle,
  CalendarClock,
  AlertTriangle,
  Loader2,
  Link2,
} from "lucide-react";

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; className: string }
> = {
  pending: { label: "Pending review", className: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", className: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "Not confirmed", className: "bg-rose-50 text-rose-700" },
  postponed: { label: "Rescheduled", className: "bg-sky-50 text-sky-700" },
};

function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function todayInputValue(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function AppointmentsClient() {
  const { user } = useAuth();

  const [type, setType] = React.useState<AppointmentType>("physical");
  const [date, setDate] = React.useState("");
  const [time, setTime] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [reason, setReason] = React.useState("");

  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [appointments, setAppointments] = React.useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [cancellingId, setCancellingId] = React.useState<string | null>(null);

  const loadAppointments = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const result = await callables.userListAppointments({ limit: 100 });
    if (result.status === "ok") {
      setAppointments(result.data ?? []);
    } else if (result.status === "unconfigured" || result.status === "unavailable") {
      setLoadError(
        "We couldn't reach the appointments service right now. Please check your connection and try again."
      );
    } else {
      setLoadError(result.error ?? "We couldn't load your appointments.");
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const onBook = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);

    if (!date || !time) {
      setFormError("Please choose both a date and a time.");
      return;
    }
    if (type === "physical" && !location.trim()) {
      setFormError("Please enter the location for your in-person appointment.");
      return;
    }
    const scheduled = new Date(`${date}T${time}`);
    if (Number.isNaN(scheduled.getTime())) {
      setFormError("Please choose a valid date and time.");
      return;
    }
    if (scheduled.getTime() < Date.now() - 60_000) {
      setFormError("Please choose a date and time in the future.");
      return;
    }

    setSubmitting(true);
    const result = await callables.userCreateAppointment({
      type,
      scheduledAt: scheduled.toISOString(),
      location: type === "physical" ? location.trim() : undefined,
      reason: reason.trim() || undefined,
    });
    setSubmitting(false);

    if (result.status === "ok" && result.data) {
      setAppointments((prev) =>
        [result.data as AppointmentRecord, ...prev].sort((a, b) =>
          a.scheduledAt.localeCompare(b.scheduledAt) * -1
        )
      );
      setDate("");
      setTime("");
      setLocation("");
      setReason("");
      setNotice(
        "Your appointment request was submitted. We'll email you once it's reviewed."
      );
      return;
    }
    if (result.status === "unconfigured" || result.status === "unavailable") {
      setFormError(
        "Booking isn't available right now. Please check your connection and try again."
      );
      return;
    }
    setFormError(result.error ?? "We couldn't submit your appointment.");
  };

  const onCancel = async (id: string) => {
    setCancellingId(id);
    setFormError(null);
    const result = await callables.userCancelAppointment({ appointmentId: id });
    setCancellingId(null);
    if (result.status === "ok") {
      setAppointments((prev) => prev.filter((a) => a.id !== id));
    } else {
      setFormError(result.error ?? "We couldn't cancel that appointment.");
    }
  };

  const displayName =
    user && (user.firstName || user.lastName)
      ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim()
      : user?.email ?? "there";

  const upcoming = appointments.filter(
    (a) => a.status !== "rejected" && new Date(a.scheduledAt).getTime() >= Date.now()
  ).length;

  return (
    <DashboardShell
      title="Appointments"
      subtitle="Book an in-person or virtual session and track its status."
    >
      <div className="space-y-6">
        {/* Booking form */}
        <section className="rounded-3xl bg-offWhite border border-softLavender shadow-soft p-5 sm:p-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-brightPurple to-primaryPurple flex items-center justify-center">
              <CalendarPlus className="h-5 w-5 text-offWhite" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-brandText">Book an appointment</h2>
              <p className="text-sm text-brandText/60">
                Hi {displayName}, choose how you&apos;d like to meet.
              </p>
            </div>
          </div>

          <div
            className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-softLavender/60 p-1.5"
            role="tablist"
            aria-label="Appointment type"
          >
            {(
              [
                { value: "physical", label: "In-person", Icon: MapPin },
                { value: "virtual", label: "Virtual", Icon: Video },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={type === value}
                onClick={() => setType(value)}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                  type === value
                    ? "bg-offWhite text-primaryPurple shadow-sm"
                    : "text-brandText/60 hover:text-brandText"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={onBook} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-brandText">
                  Date
                </span>
                <input
                  type="date"
                  value={date}
                  min={todayInputValue()}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-2xl border border-softLavender bg-offWhite px-4 py-3 text-sm text-brandText outline-none focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-brandText">
                  Time
                </span>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full rounded-2xl border border-softLavender bg-offWhite px-4 py-3 text-sm text-brandText outline-none focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                />
              </label>
            </div>

            {type === "physical" && (
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-brandText">
                  Location
                </span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. 24 Wellness Ave, Suite 300, Lagos"
                  maxLength={300}
                  className="w-full rounded-2xl border border-softLavender bg-offWhite px-4 py-3 text-sm text-brandText outline-none placeholder:text-brandText/40 focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                />
              </label>
            )}

            {type === "virtual" && (
              <p className="flex items-start gap-2 rounded-2xl bg-softLavender/50 px-4 py-3 text-sm text-brandText/70">
                <Video className="mt-0.5 h-4 w-4 shrink-0 text-brightPurple" />
                We&apos;ll email you a secure meeting link once your session is approved.
              </p>
            )}

            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-brandText">
                Reason for visit <span className="text-brandText/40">(optional)</span>
              </span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Share anything you'd like your specialist to know."
                className="w-full resize-y rounded-2xl border border-softLavender bg-offWhite px-4 py-3 text-sm text-brandText outline-none placeholder:text-brandText/40 focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
              />
            </label>

            {formError && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            {notice && (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full sm:w-auto"
              loading={submitting}
              leftIcon={!submitting ? <CalendarPlus className="h-4 w-4" /> : undefined}
            >
              Request appointment
            </Button>
          </form>
        </section>

        {/* Appointments list */}
        <section className="rounded-3xl bg-offWhite border border-softLavender shadow-soft p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-bold text-brandText">Your appointments</h2>
              <p className="text-sm text-brandText/60">
                {loading
                  ? "Loading your appointments…"
                  : `${appointments.length} total · ${upcoming} upcoming`}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadAppointments()}
              disabled={loading}
              leftIcon={
                loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CalendarClock className="h-4 w-4" />
                )
              }
            >
              Refresh
            </Button>
          </div>

          {loadError && (
            <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 mb-4">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {!loading && appointments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-lavender/60 bg-softLavender/20 px-6 py-12 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-brightPurple/70" />
              <p className="mt-3 text-sm font-semibold text-brandText">
                No appointments yet
              </p>
              <p className="text-sm text-brandText/60">
                Book your first in-person or virtual session above.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {appointments.map((appt) => {
                const meta = STATUS_META[appt.status];
                return (
                  <li
                    key={appt.id}
                    className="rounded-2xl border border-softLavender bg-offWhite p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-softLavender/70 px-2.5 py-1 text-xs font-semibold text-primaryPurple">
                            {appt.type === "virtual" ? (
                              <Video className="h-3.5 w-3.5" />
                            ) : (
                              <MapPin className="h-3.5 w-3.5" />
                            )}
                            {appt.type === "virtual" ? "Virtual" : "In-person"}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-brandText">
                          <Clock className="h-4 w-4 text-brightPurple" />
                          {formatDateTime(appt.scheduledAt)}
                        </div>
                        {appt.type === "physical" && appt.location && (
                          <div className="mt-1 flex items-center gap-2 text-sm text-brandText/70">
                            <MapPin className="h-4 w-4 text-brandText/40" />
                            {appt.location}
                          </div>
                        )}
                        {appt.status === "postponed" && appt.proposedAt && (
                          <div className="mt-1 flex items-center gap-2 text-sm text-sky-700">
                            <CalendarClock className="h-4 w-4" />
                            New time proposed: {formatDateTime(appt.proposedAt)}
                          </div>
                        )}
                        {appt.status === "approved" &&
                          appt.type === "virtual" &&
                          appt.meetingLink && (
                            <a
                              href={appt.meetingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-brightPurple hover:underline"
                            >
                              <Link2 className="h-4 w-4" />
                              Join meeting
                            </a>
                          )}
                        {appt.reason && (
                          <p className="mt-2 text-sm text-brandText/60">{appt.reason}</p>
                        )}
                        {appt.adminNote && (
                          <p className="mt-2 rounded-xl bg-softLavender/50 px-3 py-2 text-sm text-brandText/70">
                            <span className="font-semibold">Note:</span> {appt.adminNote}
                          </p>
                        )}
                      </div>

                      {appt.status !== "approved" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50"
                          loading={cancellingId === appt.id}
                          leftIcon={
                            cancellingId === appt.id ? undefined : (
                              <XCircle className="h-4 w-4" />
                            )
                          }
                          onClick={() => void onCancel(appt.id)}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}

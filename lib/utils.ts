import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Parse a `limit` query parameter into a safe page size.
 *
 * An absent or blank value must fall back to `fallback` — note that
 * `Number(null)` and `Number("")` are both `0`, so a naive parse would silently
 * clamp the page size to 1 instead of using the intended default.
 */
export function parseLimit(
  raw: string | null | undefined,
  fallback: number,
  max: number
): number {
  const trimmed = raw == null ? "" : String(raw).trim();
  const parsed = trimmed === "" ? NaN : Number(trimmed);
  const value = Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
  return Math.min(Math.max(value, 1), max);
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `${diffD}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export interface MoodWeekDay {
  label: string;
  done: boolean;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function moodDayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Derive a member's check-in streak and their last 7 days (oldest → today)
 * from a list of mood records.
 */
export function computeMoodStreak(records: { createdAt: string }[]): {
  streak: number;
  week: MoodWeekDay[];
} {
  const keys = new Set(
    records
      .map((r) => new Date(r.createdAt))
      .filter((d) => !Number.isNaN(d.getTime()))
      .map(moodDayKey)
  );
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const week: MoodWeekDay[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() - i);
    week.push({ label: WEEKDAY_LABELS[d.getDay()], done: keys.has(moodDayKey(d)) });
  }
  const cursor = new Date(startOfToday);
  if (!keys.has(moodDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (keys.has(moodDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { streak, week };
}



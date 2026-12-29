"use client";

/**
 * Per-user data (settings, mood check-ins, saved items, profile) now served by
 * the Next.js API routes under /api/user/* backed by MongoDB Atlas.
 *
 * MongoDB has no browser SDK or security-rules equivalent, so every direct
 * browser→Firestore call was replaced by an authenticated API request; the
 * Firebase ID token identifies the owner server-side. Each function keeps its
 * original signature so callers (AuthContext, dashboard) are unchanged, and
 * still throws on failure just like the previous Firestore implementation.
 */

import { apiRequest, type CallableResult } from "./functions";
import type {
  MoodRecord,
  SavedItemRecord,
  UserProfileRecord,
  UserSettings,
} from "./functions";

const DEFAULT_USER_SETTINGS: UserSettings = {
  timezone: "America/Los_Angeles",
  notifications: {
    dailyCheckIn: true,
    eveningWindDown: true,
    communityReplies: false,
    productUpdates: true,
    reminderTime: "08:30",
  },
  privacy: {
    postsPrivate: true,
    showInDirectory: false,
    shareStreakBadge: true,
    defaultVisibility: "anonymous",
    allowFriendRequests: false,
  },
};

const UNREACHABLE =
  "Your account data can't be reached right now. Please refresh and try again.";

/** Unwrap a CallableResult, throwing the server error on failure. */
function unwrap<T>(result: CallableResult<T>): T {
  if (result.status === "ok") return result.data as T;
  throw new Error(result.error ?? UNREACHABLE);
}

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeSettings(raw: unknown): UserSettings {
  const input = (raw ?? {}) as Partial<UserSettings>;
  const notifications = (input.notifications ?? {}) as Partial<
    UserSettings["notifications"]
  >;
  const privacy = (input.privacy ?? {}) as Partial<UserSettings["privacy"]>;
  const visibility = privacy.defaultVisibility;
  const reminder =
    typeof notifications.reminderTime === "string" ? notifications.reminderTime : "";
  return {
    timezone:
      typeof input.timezone === "string" && input.timezone.trim()
        ? input.timezone.trim()
        : DEFAULT_USER_SETTINGS.timezone,
    notifications: {
      dailyCheckIn: coerceBoolean(
        notifications.dailyCheckIn,
        DEFAULT_USER_SETTINGS.notifications.dailyCheckIn
      ),
      eveningWindDown: coerceBoolean(
        notifications.eveningWindDown,
        DEFAULT_USER_SETTINGS.notifications.eveningWindDown
      ),
      communityReplies: coerceBoolean(
        notifications.communityReplies,
        DEFAULT_USER_SETTINGS.notifications.communityReplies
      ),
      productUpdates: coerceBoolean(
        notifications.productUpdates,
        DEFAULT_USER_SETTINGS.notifications.productUpdates
      ),
      reminderTime: /^\d{2}:\d{2}$/.test(reminder)
        ? reminder
        : DEFAULT_USER_SETTINGS.notifications.reminderTime,
    },
    privacy: {
      postsPrivate: coerceBoolean(
        privacy.postsPrivate,
        DEFAULT_USER_SETTINGS.privacy.postsPrivate
      ),
      showInDirectory: coerceBoolean(
        privacy.showInDirectory,
        DEFAULT_USER_SETTINGS.privacy.showInDirectory
      ),
      shareStreakBadge: coerceBoolean(
        privacy.shareStreakBadge,
        DEFAULT_USER_SETTINGS.privacy.shareStreakBadge
      ),
      defaultVisibility:
        visibility === "public" || visibility === "friends" || visibility === "anonymous"
          ? visibility
          : DEFAULT_USER_SETTINGS.privacy.defaultVisibility,
      allowFriendRequests: coerceBoolean(
        privacy.allowFriendRequests,
        DEFAULT_USER_SETTINGS.privacy.allowFriendRequests
      ),
    },
  };
}

/* ------------------------------- Settings ------------------------------- */

export async function fetchUserSettings(_uid: string): Promise<UserSettings> {
  const result = await apiRequest<UserSettings>("/api/user/settings");
  return normalizeSettings(unwrap(result));
}

export async function persistUserSettings(
  _uid: string,
  settings: UserSettings
): Promise<UserSettings> {
  const next = normalizeSettings(settings);
  const result = await apiRequest<UserSettings>("/api/user/settings", {
    method: "PUT",
    body: JSON.stringify(next),
  });
  return normalizeSettings(unwrap(result));
}

/* --------------------------------- Moods -------------------------------- */

export async function createMoodRecord(
  _uid: string,
  data: { label: string; emoji: string; note?: string }
): Promise<MoodRecord> {
  if (!data.label || !data.emoji) {
    throw new Error("A mood label and emoji are required.");
  }
  const result = await apiRequest<MoodRecord>("/api/user/moods", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return unwrap(result);
}

export async function fetchMoodHistory(
  _uid: string,
  maxRecords = 60
): Promise<MoodRecord[]> {
  const limit = Math.min(Math.max(maxRecords, 1), 365);
  const result = await apiRequest<MoodRecord[]>(`/api/user/moods?limit=${limit}`);
  const records = unwrap(result) ?? [];
  return records
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/* ------------------------------ Saved items ----------------------------- */

export async function toggleSavedItemRecord(
  _uid: string,
  data: {
    kind: "affirmation" | "audio" | "article";
    refId: string;
    title: string;
    category?: string;
    gradient?: string;
  }
): Promise<{ saved: boolean; itemId: string }> {
  if (!data.kind || !data.refId || !data.title) {
    throw new Error("A kind, reference and title are required.");
  }
  const result = await apiRequest<{ saved: boolean; itemId: string }>(
    "/api/user/saved-items",
    { method: "POST", body: JSON.stringify(data) }
  );
  return unwrap(result);
}

export async function fetchSavedItems(
  _uid: string,
  opts?: { kind?: "affirmation" | "audio" | "article"; maxRecords?: number }
): Promise<SavedItemRecord[]> {
  const limit = Math.min(Math.max(opts?.maxRecords ?? 100, 1), 500);
  const params = new URLSearchParams({ limit: String(limit) });
  if (opts?.kind) params.set("kind", opts.kind);
  const result = await apiRequest<SavedItemRecord[]>(
    `/api/user/saved-items?${params.toString()}`
  );
  const items = unwrap(result) ?? [];
  return items
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/* ---------------------------- User profile ------------------------------ */
/* One document per user in the `users` collection, keyed by the Auth uid.
 * Holds the profile photo (Cloudinary URL), country and state captured by the
 * first-login prompt and editable later from the Profile page. The API lets the
 * owner read/write their own doc and admins read every doc. */

function toIsoStringOrUndefined(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  return undefined;
}

function normalizeProfile(uid: string, raw: unknown): UserProfileRecord {
  const input = (raw ?? {}) as Partial<UserProfileRecord>;
  const status =
    input.subscriptionStatus === "premium" || input.subscriptionStatus === "expired"
      ? input.subscriptionStatus
      : "free";
  const plan =
    input.subscriptionPlan === "monthly" || input.subscriptionPlan === "yearly"
      ? input.subscriptionPlan
      : null;
  return {
    id: typeof input.id === "string" && input.id ? input.id : uid,
    displayName: typeof input.displayName === "string" ? input.displayName : "",
    email: typeof input.email === "string" ? input.email : "",
    photoURL: typeof input.photoURL === "string" && input.photoURL ? input.photoURL : undefined,
    country: typeof input.country === "string" && input.country ? input.country : undefined,
    state: typeof input.state === "string" && input.state ? input.state : undefined,
    profileCompleted: coerceBoolean(input.profileCompleted, false),
    createdAt: toIsoStringOrUndefined(input.createdAt),
    updatedAt: toIsoStringOrUndefined(input.updatedAt),
    subscriptionStatus: status,
    subscriptionPlan: plan,
    subscriptionCurrentPeriodEnd: toIsoStringOrUndefined(
      input.subscriptionCurrentPeriodEnd
    ),
    cancelAtPeriodEnd: coerceBoolean(input.cancelAtPeriodEnd, false),
  };
}

export async function fetchUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const result = await apiRequest<UserProfileRecord | null>("/api/user/profile");
  if (result.status !== "ok") throw new Error(result.error ?? UNREACHABLE);
  if (!result.data) return null;
  return normalizeProfile(uid, result.data);
}

export async function persistUserProfile(
  uid: string,
  patch: {
    displayName?: string;
    email?: string;
    photoURL?: string | null;
    country?: string | null;
    state?: string | null;
  }
): Promise<UserProfileRecord> {
  const result = await apiRequest<UserProfileRecord>("/api/user/profile", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
  return normalizeProfile(uid, unwrap(result));
}

export async function fetchAllUserProfiles(
  maxRecords = 500
): Promise<UserProfileRecord[]> {
  const limit = Math.min(Math.max(maxRecords, 1), 1000);
  const result = await apiRequest<UserProfileRecord[]>(
    `/api/admin/profiles?limit=${limit}`
  );
  const profiles = unwrap(result) ?? [];
  return profiles
    .map((entry) => normalizeProfile(entry.id, entry))
    .slice(0, limit);
}

/* ---------------------------- Account deletion --------------------------- */

export async function deleteUserData(_uid: string): Promise<void> {
  const result = await apiRequest<{ deleted: boolean }>("/api/user/account", {
    method: "DELETE",
  });
  if (result.status !== "ok") throw new Error(result.error ?? UNREACHABLE);
}

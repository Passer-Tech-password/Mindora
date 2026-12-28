"use client";

/**
 * Per-user data (settings, mood check-ins, saved items) backed directly by
 * Cloud Firestore so the dashboard keeps working on the free Spark plan,
 * where Cloud Functions cannot be deployed.
 *
 * Documents are keyed by the owning Firebase Auth uid so the Firestore
 * security rules in firestore.rules can restrict every read and write to
 * the signed-in owner.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type QueryConstraint,
} from "firebase/firestore";
import { getFirebaseFirestore } from "./config";
import type {
  MoodRecord,
  SavedItemRecord,
  UserProfileRecord,
  UserSettings,
} from "./functions";

const USER_SETTINGS = "userSettings";
const MOODS = "moods";
const SAVED_ITEMS = "savedItems";
const USERS = "users";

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

function requireDb() {
  const db = getFirebaseFirestore();
  if (!db) {
    throw new Error(
      "Your account data can't be reached right now. Please refresh and try again."
    );
  }
  return db;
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

function toIsoString(value: unknown): string {
  return value instanceof Timestamp
    ? value.toDate().toISOString()
    : new Date().toISOString();
}

function byNewestFirst(a: { createdAt: string }, b: { createdAt: string }) {
  return b.createdAt.localeCompare(a.createdAt);
}

/* ------------------------------- Settings ------------------------------- */

export async function fetchUserSettings(uid: string): Promise<UserSettings> {
  const db = requireDb();
  const snapshot = await getDoc(doc(db, USER_SETTINGS, uid));
  if (!snapshot.exists()) return normalizeSettings(DEFAULT_USER_SETTINGS);
  return normalizeSettings(snapshot.data());
}

export async function persistUserSettings(
  uid: string,
  settings: UserSettings
): Promise<UserSettings> {
  const db = requireDb();
  const next = normalizeSettings(settings);
  await setDoc(
    doc(db, USER_SETTINGS, uid),
    { ...next, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return next;
}

/* --------------------------------- Moods -------------------------------- */

export async function createMoodRecord(
  uid: string,
  data: { label: string; emoji: string; note?: string }
): Promise<MoodRecord> {
  const db = requireDb();
  if (!data.label || !data.emoji) {
    throw new Error("A mood label and emoji are required.");
  }
  const ref = await addDoc(collection(db, MOODS), {
    uid,
    label: data.label,
    emoji: data.emoji,
    note: data.note ?? "",
    createdAt: serverTimestamp(),
  });
  return {
    id: ref.id,
    label: data.label,
    emoji: data.emoji,
    note: data.note,
    createdAt: new Date().toISOString(),
  };
}

export async function fetchMoodHistory(
  uid: string,
  maxRecords = 60
): Promise<MoodRecord[]> {
  const db = requireDb();
  const snapshot = await getDocs(query(collection(db, MOODS), where("uid", "==", uid)));
  return snapshot.docs
    .map((entry) => {
      const data = entry.data();
      return {
        id: entry.id,
        label: String(data.label ?? ""),
        emoji: String(data.emoji ?? "😌"),
        note: data.note ? String(data.note) : undefined,
        createdAt: toIsoString(data.createdAt),
      };
    })
    .sort(byNewestFirst)
    .slice(0, Math.min(maxRecords, 365));
}

/* ------------------------------ Saved items ----------------------------- */

export async function toggleSavedItemRecord(
  uid: string,
  data: {
    kind: "affirmation" | "audio" | "article";
    refId: string;
    title: string;
    category?: string;
    gradient?: string;
  }
): Promise<{ saved: boolean; itemId: string }> {
  const db = requireDb();
  if (!data.kind || !data.refId || !data.title) {
    throw new Error("A kind, reference and title are required.");
  }
  const savedItems = collection(db, SAVED_ITEMS);
  const existing = await getDocs(
    query(
      savedItems,
      where("uid", "==", uid),
      where("kind", "==", data.kind),
      where("refId", "==", data.refId)
    )
  );
  if (!existing.empty) {
    const match = existing.docs[0];
    await deleteDoc(match.ref);
    return { saved: false, itemId: match.id };
  }
  const created = await addDoc(savedItems, {
    uid,
    kind: data.kind,
    refId: data.refId,
    title: data.title,
    category: data.category ?? "",
    gradient: data.gradient ?? "",
    createdAt: serverTimestamp(),
  });
  return { saved: true, itemId: created.id };
}

export async function fetchSavedItems(
  uid: string,
  opts?: { kind?: "affirmation" | "audio" | "article"; maxRecords?: number }
): Promise<SavedItemRecord[]> {
  const db = requireDb();
  const constraints: QueryConstraint[] = [where("uid", "==", uid)];
  if (opts?.kind) constraints.push(where("kind", "==", opts.kind));
  const snapshot = await getDocs(query(collection(db, SAVED_ITEMS), ...constraints));
  return snapshot.docs
    .map((entry) => {
      const data = entry.data();
      return {
        id: entry.id,
        kind: data.kind as SavedItemRecord["kind"],
        refId: String(data.refId ?? ""),
        title: String(data.title ?? ""),
        category: data.category ? String(data.category) : undefined,
        gradient: data.gradient ? String(data.gradient) : undefined,
        createdAt: toIsoString(data.createdAt),
      };
    })
    .sort(byNewestFirst)
    .slice(0, Math.min(opts?.maxRecords ?? 100, 500));
}

/* ---------------------------- User profile ------------------------------ */
/* One document per user in the `users` collection, keyed by the Auth uid.
 * Holds the profile photo (Cloudinary URL), country and state captured by the
 * first-login prompt and editable later from the Profile page. Firestore rules
 * let the owner read/write their own doc and admins read every doc. */

function toIsoStringOrUndefined(value: unknown): string | undefined {
  if (value instanceof Timestamp) return value.toDate().toISOString();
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
    id: uid,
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
  const db = requireDb();
  const snapshot = await getDoc(doc(db, USERS, uid));
  if (!snapshot.exists()) return null;
  return normalizeProfile(uid, snapshot.data());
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
  const db = requireDb();
  const ref = doc(db, USERS, uid);
  const existingSnap = await getDoc(ref);
  const existing = existingSnap.exists()
    ? normalizeProfile(uid, existingSnap.data())
    : null;

  const photoURL =
    patch.photoURL === null
      ? undefined
      : patch.photoURL ?? existing?.photoURL;
  const country =
    patch.country === null ? undefined : patch.country ?? existing?.country;
  const state = patch.state === null ? undefined : patch.state ?? existing?.state;
  const displayName = patch.displayName ?? existing?.displayName ?? "";
  const email = patch.email ?? existing?.email ?? "";

  const merged: UserProfileRecord = {
    id: uid,
    displayName,
    email,
    photoURL,
    country,
    state,
    profileCompleted: Boolean(photoURL && country && state),
  };

  const payload: Record<string, unknown> = {
    displayName,
    email,
    photoURL: photoURL ?? null,
    country: country ?? null,
    state: state ?? null,
    profileCompleted: merged.profileCompleted,
    updatedAt: serverTimestamp(),
  };
  if (!existing) payload.createdAt = serverTimestamp();

  await setDoc(ref, payload, { merge: true });
  return merged;
}

export async function fetchAllUserProfiles(
  maxRecords = 500
): Promise<UserProfileRecord[]> {
  const db = requireDb();
  const snapshot = await getDocs(query(collection(db, USERS)));
  return snapshot.docs
    .map((entry) => normalizeProfile(entry.id, entry.data()))
    .sort((a, b) =>
      (b.updatedAt ?? b.createdAt ?? "").localeCompare(
        a.updatedAt ?? a.createdAt ?? ""
      )
    )
    .slice(0, maxRecords);
}

/* ---------------------------- Account deletion --------------------------- */

export async function deleteUserData(uid: string): Promise<void> {
  const db = requireDb();
  for (const name of [MOODS, SAVED_ITEMS]) {
    const snapshot = await getDocs(query(collection(db, name), where("uid", "==", uid)));
    await Promise.all(snapshot.docs.map((entry) => deleteDoc(entry.ref)));
  }
  await deleteDoc(doc(db, USER_SETTINGS, uid)).catch(() => undefined);
  await deleteDoc(doc(db, USERS, uid)).catch(() => undefined);
}

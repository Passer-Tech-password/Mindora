"use client";

import {getFirebase} from "@/lib/firebase";
import {isFirebaseConfigured, getFirebaseAuth} from "./config";
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type Functions,
  type HttpsCallableResult,
} from "firebase/functions";

let functionsInstance: Functions | null = null;
let checkedEmulator = false;

export type CallableStatus = "ok" | "unconfigured" | "unavailable" | "error";

export interface CallableResult<T> {
  status: CallableStatus;
  data?: T;
  error?: string;
}

export function getFunctionsClient(): Functions | null {
  if (!isFirebaseConfigured()) return null;
  const {app} = getFirebase();
  if (!app) return null;
  if (!functionsInstance) {
    try {
      functionsInstance = getFunctions(app);
      if (!checkedEmulator) {
        checkedEmulator = true;
        const host =
          process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_EMULATOR_HOST ||
          (
            globalThis as unknown as {
              __FIREBASE_FUNCTIONS_EMULATOR_HOST__?: string;
            }
          ).__FIREBASE_FUNCTIONS_EMULATOR_HOST__;
        if (host) {
          const [h, portStr] = host.split(":");
          const port = Number(portStr) || 5001;
          try {
            connectFunctionsEmulator(functionsInstance, h ?? "localhost", port);
          } catch {
            /* emulator already connected on HMR */
          }
        }
      }
    } catch {
      functionsInstance = null;
    }
  }
  return functionsInstance;
}

function isFunctionsDeployedError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return (
    msg.includes("not-found") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("timeout") ||
    msg.includes("deadline-exceeded") ||
    msg.includes("unavailable") ||
    msg.includes("internal") ||
    msg.includes("Failed to fetch") ||
    msg.includes("network") ||
    msg.includes("CORS") ||
    msg.includes("No 'Access-Control-Allow-Origin'")
  );
}

export async function callFunction<I extends Record<string, unknown>, O>(
  name: string,
  input: I,
  opts?: {timeoutMs?: number}
): Promise<CallableResult<O>> {
  const fns = getFunctionsClient();
  if (!fns) {
    return {status: "unconfigured"};
  }
  const timeoutMs = opts?.timeoutMs ?? 6000;
  try {
    const callable = httpsCallable<I, O>(fns, name);
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    let result: HttpsCallableResult<O>;
    try {
      result = await callable(input);
    } finally {
      clearTimeout(t);
    }
    return {status: "ok", data: result.data};
  } catch (e) {
    if (isFunctionsDeployedError(e)) {
      return {
        status: "unavailable",
        error:
          e instanceof Error
            ? e.message
            : "Functions are not deployed or reachable right now.",
      };
    }
    return {
      status: "error",
      error: e instanceof Error ? e.message : "Unknown callable error.",
    };
  }
}

/* --------------------- REST helpers (Next.js API routes) --------------------- */

async function currentIdToken(): Promise<string | null> {
  try {
    const auth = getFirebaseAuth();
    return (await auth?.currentUser?.getIdToken()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Call a same-origin Next.js API route with the caller's Firebase ID token and
 * normalise the response into the same shape as `callFunction`, so consumers
 * can treat both uniformly. Used by features that no longer run on Cloud
 * Functions (e.g. appointments) so the app works on the free Spark plan.
 */
export async function apiRequest<T>(
  path: string,
  init?: RequestInit
): Promise<CallableResult<T>> {
  try {
    const token = await currentIdToken();
    const res = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? {Authorization: `Bearer ${token}`} : {}),
        ...(init?.headers ?? {}),
      },
    });
    const payload = await res.json().catch(() => null);
    if (res.ok) {
      return {status: "ok", data: payload as T};
    }
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as {error: unknown}).error)
        : `Request failed (${res.status}).`;
    return {status: "error", error: message};
  } catch (e) {
    return {
      status: "unavailable",
      error: e instanceof Error ? e.message : "Network error.",
    };
  }
}

/* --------------------- Typed wrappers for each function --------------------- */

import type {AdminStats, AffirmationItem, AudioItem, ChallengeItem, CommunityReport, MindoraUser} from "@/components/auth/AuthContext";

export interface MoodRecord {
  id: string;
  label: string;
  emoji: string;
  note?: string;
  createdAt: string;
}

export interface SavedItemRecord {
  id: string;
  kind: "affirmation" | "audio" | "article";
  refId: string;
  title: string;
  category?: string;
  gradient?: string;
  createdAt: string;
}

export interface CommunityComment {
  id: string;
  authorId: string;
  authorName: string;
  isAnonymous: boolean;
  content: string;
  createdAt: string;
  likesCount: number;
}

export type AdminUserList = Omit<MindoraUser, "stats">[];

export const callables = {
  /* Admin */
  adminGetStats: () =>
    callFunction<Record<string, unknown>, AdminStats>("adminGetStats", {}),
  adminListUsers: (input: {limit?: number}) =>
    callFunction<{limit?: number}, AdminUserList>("adminListUsers", input),
  adminDeleteUser: (input: {userId: string}) =>
    callFunction<{userId: string}, void>("adminDeleteUser", input),
  adminUpdateUserRole: (input: {userId: string; role: "user" | "admin"}) =>
    callFunction<{userId: string; role: "user" | "admin"}, void>(
      "adminUpdateUserRole",
      input
    ),
  adminReviewReport: (
    input: {reportId: string; status: CommunityReport["status"]}
  ) =>
    callFunction<
      {reportId: string; status: CommunityReport["status"]},
      void
    >("adminReviewReport", input),
  // Appointments are served by Next.js API routes (no Cloud Functions needed).
  adminListAppointments: () => apiRequest<AppointmentRecord[]>("/api/admin/appointments"),
  adminReviewAppointment: (input: {
    appointmentId: string;
    action: "approve" | "reject";
    meetingLink?: string;
    note?: string;
  }) =>
    apiRequest<AppointmentRecord>(
      `/api/admin/appointments/${encodeURIComponent(input.appointmentId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          action: input.action,
          meetingLink: input.meetingLink,
          note: input.note,
        }),
      }
    ),
  adminPostponeAppointment: (input: {
    appointmentId: string;
    proposedAt: string;
    note?: string;
  }) =>
    apiRequest<AppointmentRecord>(
      `/api/admin/appointments/${encodeURIComponent(input.appointmentId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          action: "postpone",
          proposedAt: input.proposedAt,
          note: input.note,
        }),
      }
    ),

  /* Content */
  contentAddAffirmation: (input: {text: string; category: string}) =>
    callFunction<{text: string; category: string}, AffirmationItem>(
      "contentAddAffirmation",
      input
    ),
  contentDeleteAffirmation: (input: {id: string}) =>
    callFunction<{id: string}, void>("contentDeleteAffirmation", input),
  contentListAffirmations: (input: {category?: string; limit?: number} = {}) =>
    callFunction<{category?: string; limit?: number}, AffirmationItem[]>(
      "contentListAffirmations",
      input
    ),
  contentUploadAudio: (
    input: {
      title: string;
      category: string;
      durationSec?: number;
      sizeKb?: number;
      audioUrl?: string;
      storagePath?: string;
    }
  ) =>
    callFunction<
      {
        title: string;
        category: string;
        durationSec?: number;
        sizeKb?: number;
        audioUrl?: string;
        storagePath?: string;
      },
      AudioItem
    >("contentUploadAudio", input),
  contentDeleteAudio: (input: {id: string}) =>
    callFunction<{id: string}, void>("contentDeleteAudio", input),
  contentListAudios: (
    input: {category?: string; limit?: number; publishedOnly?: boolean} = {}
  ) =>
    callFunction<
      {category?: string; limit?: number; publishedOnly?: boolean},
      AudioItem[]
    >("contentListAudios", input),
  contentCreateChallenge: (input: {title: string; days: number}) =>
    callFunction<{title: string; days: number}, ChallengeItem>(
      "contentCreateChallenge",
      input
    ),
  contentListChallenges: () =>
    callFunction<Record<string, unknown>, ChallengeItem[]>(
      "contentListChallenges",
      {}
    ),

  /* Community */
  communityCreatePost: (
    input: {content: string; category: string; isAnonymous?: boolean}
  ) =>
    callFunction<
      {content: string; category: string; isAnonymous?: boolean},
      {
        id: string;
        authorId: string;
        authorName: string;
        isAnonymous: boolean;
        content: string;
        category: string;
        createdAt: string;
        likesCount: number;
        commentsCount: number;
      }
    >("communityCreatePost", input),
  communityListPosts: (input: {category?: string; limit?: number} = {}) =>
    callFunction<
      {category?: string; limit?: number},
      {
        id: string;
        authorId: string;
        authorName: string;
        isAnonymous: boolean;
        category: string;
        content: string;
        createdAt: string;
        likesCount: number;
        commentsCount: number;
      }[]
    >("communityListPosts", input),
  communityGetPost: (input: {id: string}) =>
    callFunction<{id: string}, CommunityPostDetailRecord>(
      "communityGetPost",
      input
    ),
  communityToggleLike: (input: {postId: string}) =>
    callFunction<{postId: string}, {liked: boolean; likesCount: number}>(
      "communityToggleLike",
      input
    ),
  communityAddComment: (
    input: {postId: string; content: string; isAnonymous?: boolean}
  ) =>
    callFunction<
      {postId: string; content: string; isAnonymous?: boolean},
      CommunityComment
    >("communityAddComment", input),
  communityListComments: (input: {postId: string; limit?: number}) =>
    callFunction<{postId: string; limit?: number}, CommunityComment[]>(
      "communityListComments",
      input
    ),
  communityCreateReport: (
    input: {
      targetType: "post" | "comment" | "user";
      targetId: string;
      reason: string;
      details?: string;
    }
  ) =>
    callFunction<
      {
        targetType: "post" | "comment" | "user";
        targetId: string;
        reason: string;
        details?: string;
      },
      void
    >("communityCreateReport", input),

  /* User-facing */
  userSaveMood: (input: {label: string; emoji: string; note?: string}) =>
    callFunction<{label: string; emoji: string; note?: string}, MoodRecord>(
      "userSaveMood",
      input
    ),
  userGetMoodHistory: (input: {limit?: number} = {}) =>
    callFunction<{limit?: number}, MoodRecord[]>(
      "userGetMoodHistory",
      input
    ),
  userToggleSavedItem: (
    input: {
      kind: "affirmation" | "audio" | "article";
      refId: string;
      title: string;
      category?: string;
      gradient?: string;
    }
  ) =>
    callFunction<
      {
        kind: "affirmation" | "audio" | "article";
        refId: string;
        title: string;
        category?: string;
        gradient?: string;
      },
      {saved: boolean; itemId: string}
    >("userToggleSavedItem", input),
  userGetSavedItems: (
    input: {
      kind?: "affirmation" | "audio" | "article";
      limit?: number;
    } = {}
  ) =>
    callFunction<
      {kind?: "affirmation" | "audio" | "article"; limit?: number},
      SavedItemRecord[]
    >("userGetSavedItems", input),
  userGetDailyAffirmation: () =>
    callFunction<
      Record<string, unknown>,
      {id: string; text: string; category: string; author: string; date: string}
    >("userGetDailyAffirmation", {}),

  /* Appointments (Next.js API routes) */
  userCreateAppointment: (input: {
    type: AppointmentType;
    scheduledAt: string;
    location?: string;
    reason?: string;
  }) =>
    apiRequest<AppointmentRecord>("/api/appointments", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  userListAppointments: (input: {limit?: number} = {}) =>
    apiRequest<AppointmentRecord[]>(
      `/api/appointments?limit=${input.limit ?? 100}`
    ),
  userCancelAppointment: (input: {appointmentId: string}) =>
    apiRequest<{cancelled: boolean}>(
      `/api/appointments/${encodeURIComponent(input.appointmentId)}`,
      {method: "DELETE"}
    ),

  /* Marketing */
  newsletterSubscribe: (input: {email: string}) =>
    callFunction<{email: string}, {subscribed: boolean}>(
      "newsletterSubscribe",
      input
    ),
  contactSubmit: (input: {
    name: string;
    email: string;
    subject?: string;
    message: string;
  }) =>
    callFunction<
      {name: string; email: string; subject?: string; message: string},
      {received: boolean}
    >("contactSubmit", input),

  /* Public content */
  blogListPosts: (input: {limit?: number} = {}) =>
    callFunction<{limit?: number}, BlogPostRecord[]>("blogListPosts", input),
  blogGetPost: (input: {id: string}) =>
    callFunction<{id: string}, BlogPostDetailRecord>("blogGetPost", input),
  careersListOpenings: () =>
    callFunction<Record<string, unknown>, JobOpeningRecord[]>(
      "careersListOpenings",
      {}
    ),

  /* User settings & account */
  userGetSettings: () =>
    callFunction<Record<string, unknown>, UserSettings>("userGetSettings", {}),
  userUpdateSettings: (input: {settings: UserSettings}) =>
    callFunction<{settings: UserSettings}, UserSettings>(
      "userUpdateSettings",
      input
    ),
  userDeleteAccount: () =>
    callFunction<Record<string, unknown>, {deleted: boolean}>(
      "userDeleteAccount",
      {}
    ),
} as const;

export interface UserSettings {
  timezone: string;
  notifications: {
    dailyCheckIn: boolean;
    eveningWindDown: boolean;
    communityReplies: boolean;
    productUpdates: boolean;
    reminderTime: string;
  };
  privacy: {
    postsPrivate: boolean;
    showInDirectory: boolean;
    shareStreakBadge: boolean;
    defaultVisibility: "anonymous" | "friends" | "public";
    allowFriendRequests: boolean;
  };
}

export interface UserProfileRecord {
  id: string;
  displayName: string;
  email: string;
  photoURL?: string;
  country?: string;
  state?: string;
  profileCompleted: boolean;
  createdAt?: string;
  updatedAt?: string;
  subscriptionStatus?: "free" | "premium" | "expired";
  subscriptionPlan?: "monthly" | "yearly" | null;
  subscriptionCurrentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
}

export interface BlogPostRecord {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  author: string;
  readMinutes: number;
  createdAt: string;
}

export interface BlogPostDetailRecord extends BlogPostRecord {
  content: string;
}

export interface CommunityPostDetailRecord {
  id: string;
  authorId: string;
  authorName: string;
  isAnonymous: boolean;
  category: string;
  content: string;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
}

export interface JobOpeningRecord {
  id: string;
  title: string;
  team: string;
  location: string;
  type: string;
  description: string;
}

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

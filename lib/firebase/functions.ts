"use client";

import {getFirebaseAuth} from "./config";

export type CallableStatus = "ok" | "unconfigured" | "unavailable" | "error";

export interface CallableResult<T> {
  status: CallableStatus;
  data?: T;
  error?: string;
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
  /* Admin (Next.js API routes — MongoDB Atlas) */
  adminGetStats: () => apiRequest<AdminStats>("/api/admin/stats"),
  adminListUsers: (input: {limit?: number}) =>
    apiRequest<AdminUserList>(`/api/admin/users?limit=${input.limit ?? 100}`),
  adminDeleteUser: (input: {userId: string}) =>
    apiRequest<{deleted: boolean}>(
      `/api/admin/users/${encodeURIComponent(input.userId)}`,
      {method: "DELETE"}
    ),
  adminUpdateUserRole: (input: {userId: string; role: "user" | "admin"}) =>
    apiRequest<{updated: boolean}>(
      `/api/admin/users/${encodeURIComponent(input.userId)}`,
      {method: "PATCH", body: JSON.stringify({role: input.role})}
    ),
  adminReviewReport: (
    input: {reportId: string; status: CommunityReport["status"]}
  ) =>
    apiRequest<{updated: boolean}>(
      `/api/admin/reports/${encodeURIComponent(input.reportId)}`,
      {method: "PATCH", body: JSON.stringify({status: input.status})}
    ),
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

  /* Content (Next.js API routes — MongoDB Atlas) */
  contentAddAffirmation: (input: {text: string; category: string}) =>
    apiRequest<AffirmationItem>("/api/content/affirmations", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  contentDeleteAffirmation: (input: {id: string}) =>
    apiRequest<{deleted: boolean}>(
      `/api/content/affirmations/${encodeURIComponent(input.id)}`,
      {method: "DELETE"}
    ),
  contentListAffirmations: (input: {category?: string; limit?: number} = {}) =>
    apiRequest<AffirmationItem[]>(
      `/api/content/affirmations?limit=${input.limit ?? 100}` +
        (input.category ? `&category=${encodeURIComponent(input.category)}` : "")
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
    apiRequest<AudioItem>("/api/content/audios", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  contentDeleteAudio: (input: {id: string}) =>
    apiRequest<{deleted: boolean}>(
      `/api/content/audios/${encodeURIComponent(input.id)}`,
      {method: "DELETE"}
    ),
  contentListAudios: (
    input: {category?: string; limit?: number; publishedOnly?: boolean} = {}
  ) =>
    apiRequest<AudioItem[]>(
      `/api/content/audios?limit=${input.limit ?? 100}` +
        (input.category ? `&category=${encodeURIComponent(input.category)}` : "") +
        (input.publishedOnly ? `&publishedOnly=true` : "")
    ),
  contentCreateChallenge: (input: {title: string; days: number}) =>
    apiRequest<ChallengeItem>("/api/content/challenges", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  contentListChallenges: () =>
    apiRequest<ChallengeItem[]>("/api/content/challenges"),

  /* Community (Next.js API routes — MongoDB Atlas) */
  communityCreatePost: (
    input: {content: string; category: string; isAnonymous?: boolean}
  ) => apiRequest<CommunityPostDetailRecord>("/api/community/posts", {
    method: "POST",
    body: JSON.stringify(input),
  }),
  communityListPosts: (input: {category?: string; limit?: number} = {}) =>
    apiRequest<CommunityPostDetailRecord[]>(
      `/api/community/posts?limit=${input.limit ?? 20}` +
        (input.category ? `&category=${encodeURIComponent(input.category)}` : "")
    ),
  communityGetPost: (input: {id: string}) =>
    apiRequest<CommunityPostDetailRecord>(
      `/api/community/posts/${encodeURIComponent(input.id)}`
    ),
  communityToggleLike: (input: {postId: string}) =>
    apiRequest<{liked: boolean; likesCount: number}>(
      `/api/community/posts/${encodeURIComponent(input.postId)}/like`,
      {method: "POST"}
    ),
  communityAddComment: (
    input: {postId: string; content: string; isAnonymous?: boolean}
  ) =>
    apiRequest<CommunityComment>(
      `/api/community/posts/${encodeURIComponent(input.postId)}/comments`,
      {method: "POST", body: JSON.stringify({content: input.content, isAnonymous: input.isAnonymous})}
    ),
  communityListComments: (input: {postId: string; limit?: number}) =>
    apiRequest<CommunityComment[]>(
      `/api/community/posts/${encodeURIComponent(input.postId)}/comments?limit=${input.limit ?? 100}`
    ),
  communityCreateReport: (
    input: {
      targetType: "post" | "comment" | "user";
      targetId: string;
      reason: string;
      details?: string;
    }
  ) =>
    apiRequest<{received: boolean}>("/api/community/reports", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  /* User-facing (Next.js API routes — MongoDB Atlas) */
  userSaveMood: (input: {label: string; emoji: string; note?: string}) =>
    apiRequest<MoodRecord>("/api/user/moods", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  userGetMoodHistory: (input: {limit?: number} = {}) =>
    apiRequest<MoodRecord[]>(`/api/user/moods?limit=${input.limit ?? 60}`),
  userToggleSavedItem: (
    input: {
      kind: "affirmation" | "audio" | "article";
      refId: string;
      title: string;
      category?: string;
      gradient?: string;
    }
  ) =>
    apiRequest<{saved: boolean; itemId: string}>("/api/user/saved-items", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  userGetSavedItems: (
    input: {
      kind?: "affirmation" | "audio" | "article";
      limit?: number;
    } = {}
  ) =>
    apiRequest<SavedItemRecord[]>(
      `/api/user/saved-items?limit=${input.limit ?? 100}` +
        (input.kind ? `&kind=${encodeURIComponent(input.kind)}` : "")
    ),
  userGetDailyAffirmation: () =>
    apiRequest<{id: string; text: string; category: string; author: string; date: string}>(
      "/api/user/daily-affirmation"
    ),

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

  /* Marketing (Next.js API routes — MongoDB Atlas) */
  newsletterSubscribe: (input: {email: string}) =>
    apiRequest<{subscribed: boolean}>("/api/newsletter", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  contactSubmit: (input: {
    name: string;
    email: string;
    subject?: string;
    message: string;
  }) =>
    apiRequest<{received: boolean}>("/api/contact", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  /* Public content (Next.js API routes — MongoDB Atlas) */
  blogListPosts: (input: {limit?: number} = {}) =>
    apiRequest<BlogPostRecord[]>(`/api/blog?limit=${input.limit ?? 20}`),
  blogGetPost: (input: {id: string}) =>
    apiRequest<BlogPostDetailRecord>(`/api/blog/${encodeURIComponent(input.id)}`),
  careersListOpenings: () =>
    apiRequest<JobOpeningRecord[]>("/api/careers/openings"),

  /* User settings & account (Next.js API routes — MongoDB Atlas) */
  userGetSettings: () => apiRequest<UserSettings>("/api/user/settings"),
  userUpdateSettings: (input: {settings: UserSettings}) =>
    apiRequest<UserSettings>("/api/user/settings", {
      method: "PUT",
      body: JSON.stringify(input.settings),
    }),
  userDeleteAccount: () =>
    apiRequest<{deleted: boolean}>("/api/user/account", {method: "DELETE"}),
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

"use client";

import * as React from "react";
import {
  LayoutDashboard,
  Users,
  MessageSquareText,
  MessagesSquare,
  FileBarChart,
  Sparkles,
  Music,
  Trophy,
  CreditCard,
  Newspaper,
  Settings,
  LogOut,
  Flower2,
  Search,
  Bell,
  ChevronDown,
  Calendar,
  MapPin,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Minus,
  Plus,
  Heart,
  Upload,
  Filter,
  MoreHorizontal,
  UserPlus,
  MessageCircle,
  Crown,
  AlertTriangle,
  MessageSquare,
  CheckCircle2,
  User,
  Crown as CrownIcon,
  FileText,
  Pencil,
  Trash2,
  Eye,
  RefreshCw,
  Copy,
  CalendarClock,
  Video,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  useAuth,
  AdminStats,
  type UserProfileRecord,
  type CommunityReport,
  type CommunityPostRecord,
} from "@/components/auth/AuthContext";
import {
  createBlogPost,
  deleteBlogPost,
  fetchAllBlogPosts,
  updateBlogPost,
  type BlogPostAdminRecord,
} from "@/lib/firebase/content";
import { getFirebaseFirestore } from "@/lib/firebase/config";
import { callables, type AppointmentRecord, type CallableResult } from "@/lib/firebase/functions";
import { collection, getDocs, limit as fsLimit, query } from "firebase/firestore";
import { footerLinks } from "@/constants";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

type ActiveSection =
  | "Dashboard"
  | "Users"
  | "Appointments"
  | "Posts"
  | "Comments"
  | "Reports"
  | "Affirmations"
  | "Audio"
  | "Challenges"
  | "Subscriptions"
  | "Content"
  | "Settings";

const ADMIN_SIDEBAR: { section: ActiveSection; Icon: typeof Users; sectionLabel: string; group?: "ADMIN PANEL" | "SETTINGS" }[] = [
  { section: "Dashboard", Icon: LayoutDashboard, sectionLabel: "Dashboard", group: "ADMIN PANEL" },
  { section: "Users", Icon: Users, sectionLabel: "Users" },
  { section: "Appointments", Icon: CalendarClock, sectionLabel: "Appointments" },
  { section: "Posts", Icon: MessageSquareText, sectionLabel: "Community Posts" },
  { section: "Comments", Icon: MessagesSquare, sectionLabel: "Comments" },
  { section: "Reports", Icon: FileBarChart, sectionLabel: "Reports" },
  { section: "Affirmations", Icon: Sparkles, sectionLabel: "Affirmations" },
  { section: "Audio", Icon: Music, sectionLabel: "Audio Library" },
  { section: "Challenges", Icon: Trophy, sectionLabel: "Challenges" },
  { section: "Subscriptions", Icon: CreditCard, sectionLabel: "Subscriptions" },
  { section: "Content", Icon: Newspaper, sectionLabel: "Website Content" },
  { section: "Settings", Icon: Settings, sectionLabel: "Admin Settings", group: "SETTINGS" },
];

/** Every admin section, used to validate the `?section=` deep link. */
const ADMIN_SECTIONS = ADMIN_SIDEBAR.map((item) => item.section);

function sectionFromParam(value: string | null): ActiveSection {
  return value && (ADMIN_SECTIONS as string[]).includes(value)
    ? (value as ActiveSection)
    : "Dashboard";
}

const RANGE_TABS = ["7D", "30D", "90D", "1Y"] as const;
type RangeTab = (typeof RANGE_TABS)[number];

function fmtNum(n: number) {
  return n.toLocaleString();
}

/** Compact date + time used by the appointments table. */
function fmtDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const APPT_STATUS_STYLE: Record<AppointmentRecord["status"], string> = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-emerald-50 text-emerald-700",
  postponed: "bg-sky-50 text-sky-700",
  rejected: "bg-rose-50 text-rose-700",
};

const APPT_STATUS_LABEL: Record<AppointmentRecord["status"], string> = {
  pending: "Pending",
  approved: "Approved",
  postponed: "Postponed",
  rejected: "Rejected",
};

/** Percentage-change pill that reflects positive / negative / flat growth. */
function DeltaPill({ delta }: { delta: number }) {
  const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  const tone =
    delta > 0
      ? "text-emerald-600 bg-emerald-50"
      : delta < 0
        ? "text-rose-600 bg-rose-50"
        : "text-brandText/60 bg-softLavender/70";
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 ${tone}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {delta > 0 ? "+" : ""}
      {delta}%
    </span>
  );
}

/** Round a value up to a clean axis maximum (1, 2, 5 × a power of ten). */
function niceCeil(value: number): number {
  const v = Math.max(1, value);
  if (v <= 10) return Math.ceil(v);
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  const norm = v / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag;
}

/**
 * Resolve the real duration of an audio file in seconds by loading its
 * metadata locally. Used as a fallback when the upload host does not return a
 * duration (Cloudinary normally does for audio).
 */
function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("audio");
    el.preload = "metadata";
    const cleanup = () => URL.revokeObjectURL(url);
    el.onloadedmetadata = () => {
      const d = el.duration;
      cleanup();
      if (Number.isFinite(d) && d > 0) resolve(d);
      else reject(new Error("Unable to read audio length."));
    };
    el.onerror = () => {
      cleanup();
      reject(new Error("Unable to read audio length."));
    };
    el.src = url;
  });
}

/* ----------------- CHART: user growth line ----------------- */
function UserGrowthChart({ data }: { data: number[] }) {
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 12, t: 28, b: 28 };
  if (!data || data.length < 2) {
    return (
      <div className="flex h-[220px] w-full items-center justify-center rounded-2xl border border-dashed border-lavender/60 bg-softLavender/20">
        <p className="text-sm text-brandText/60">No growth data available yet.</p>
      </div>
    );
  }
  const max = niceCeil(Math.max(...data, 0));
  const min = 0;
  const xStep = (W - pad.l - pad.r) / (data.length - 1);
  const points = data.map((v, i) => {
    const x = pad.l + i * xStep;
    const y = pad.t + (H - pad.t - pad.b) * (1 - (v - min) / (max - min));
    return { x, y, v };
  });
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(" ");
  const area =
    path +
    ` L ${points[points.length - 1].x.toFixed(2)} ${H - pad.b} L ${points[0].x.toFixed(2)} ${H - pad.b} Z`;
  const last = points[points.length - 1];
  const yTicks = Array.from(
    new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * max)))
  );
  const monthDay = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
  const today = new Date();
  const labelCount = Math.min(7, data.length);
  const xLabels = Array.from({ length: labelCount }, (_, i) => {
    const idx =
      labelCount > 1 ? Math.round((i * (data.length - 1)) / (labelCount - 1)) : 0;
    const d = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (data.length - 1 - idx)
    );
    return { idx, text: monthDay.format(d) };
  });
  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[220px] min-w-[520px]">
        <defs>
          <linearGradient id="ug-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#6D3FE8" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#6D3FE8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ug-line" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#5B3FA8" />
            <stop offset="100%" stopColor="#6D3FE8" />
          </linearGradient>
        </defs>
        {yTicks.map((t) => {
          const y = pad.t + (H - pad.t - pad.b) * (1 - (t - min) / (max - min));
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#EFEBFF" strokeDasharray="4 4" />
              <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#8F84A8">
                {fmtNum(t)}
              </text>
            </g>
          );
        })}
        {xLabels.map((lab) => {
          const x = pad.l + lab.idx * xStep;
          const y = H - 10;
          return (
            <text key={lab.idx} x={x} y={y} fontSize="11" fill="#8F84A8" textAnchor="middle">
              {lab.text}
            </text>
          );
        })}
        <path d={area} fill="url(#ug-area)" />
        <path d={path} stroke="url(#ug-line)" strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <g>
          <rect
            x={last.x - 32}
            y={last.y - 46}
            width={64}
            height={32}
            rx={10}
            fill="#24143D"
          />
          <polygon points={`${last.x - 4},${last.y - 14} ${last.x + 4},${last.y - 14} ${last.x},${last.y - 8}`} fill="#24143D" />
          <text x={last.x} y={last.y - 28} textAnchor="middle" fontSize="11" fontWeight={700} fill="#fff">
            {fmtNum(last.v)} Users
          </text>
        </g>
        <circle cx={last.x} cy={last.y} r={5} fill="#fff" stroke="#6D3FE8" strokeWidth={2.5} />
      </svg>
    </div>
  );
}

/* ----------------- CHART: content distribution donut ----------------- */
function ContentDistribution({ data }: { data: AdminStats["contentDistribution"] }) {
  const total = data.reduce((s, d) => s + d.percent, 0);
  const R = 70;
  const R_INNER = 46;
  const CX = 90;
  const CY = 90;
  let acc = 0;
  const arcs = data.map((seg) => {
    const startAngle = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += seg.percent;
    const endAngle = (acc / total) * Math.PI * 2 - Math.PI / 2;
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const x1 = CX + R * Math.cos(startAngle);
    const y1 = CY + R * Math.sin(startAngle);
    const x2 = CX + R * Math.cos(endAngle);
    const y2 = CY + R * Math.sin(endAngle);
    const xi2 = CX + R_INNER * Math.cos(endAngle);
    const yi2 = CY + R_INNER * Math.sin(endAngle);
    const xi1 = CX + R_INNER * Math.cos(startAngle);
    const yi1 = CY + R_INNER * Math.sin(startAngle);
    const d = `M ${x1} ${y1} A ${R} ${R} 0 ${largeArc} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${R_INNER} ${R_INNER} 0 ${largeArc} 0 ${xi1} ${yi1} Z`;
    return { ...seg, d };
  });
  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0">
        <svg width="180" height="180" viewBox="0 0 180 180">
          {arcs.map((a) => (
            <path key={a.label} d={a.d} fill={a.color} />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <div className="text-2xl font-bold text-brandText">{fmtNum(3456)}</div>
          <div className="text-xs text-brandText/60">Total Posts</div>
        </div>
      </div>
      <ul className="flex-1 w-full space-y-2.5">
        {data.map((seg) => (
          <li key={seg.label} className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2.5">
              <span className="h-3.5 w-3.5 rounded-full shrink-0" style={{ background: seg.color }} />
              <span className="text-brandText/80">{seg.label}</span>
            </div>
            <span className="font-semibold text-brandText">{seg.percent}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ----------------- Stat Cards ----------------- */
function StatCard({
  Icon,
  tone,
  title,
  value,
  delta,
  vsLabel,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  tone: string;
  title: string;
  value: string;
  delta: number;
  vsLabel: string;
}) {
  return (
    <div className="rounded-2xl border border-softLavender bg-offWhite p-5 shadow-soft">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div
            className="h-11 w-11 rounded-2xl flex items-center justify-center"
            style={{ background: tone + "22", color: tone }}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-brandText">{title}</div>
          </div>
        </div>
      </div>
      <div className="mt-4 text-3xl font-bold text-brandText">{value}</div>
      <div className="mt-2 flex items-center gap-2 text-xs">
        <DeltaPill delta={delta} />
        <span className="text-brandText/60">{vsLabel}</span>
      </div>
    </div>
  );
}

/* ----------------- Activity icon ----------------- */
function ActivityIconTone({ icon, tone }: { icon: AdminStats["recentActivity"][number]["icon"]; tone: AdminStats["recentActivity"][number]["tone"] }) {
  const map = {
    purple: { bg: "#EDE9FE", c: "#6D3FE8", I: UserPlus },
    blue: { bg: "#DBEAFE", c: "#3B82F6", I: MessageSquare },
    gold: { bg: "#FFF6E0", c: "#D9B86C", I: CrownIcon },
    red: { bg: "#FEE2E2", c: "#EF4444", I: AlertTriangle },
    indigo: { bg: "#E0E7FF", c: "#4F46E5", I: MessageCircle },
  } as const;
  const cfg = map[tone];
  const I = cfg.I;
  return (
    <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: cfg.bg }}>
      <I className="h-4 w-4" style={{ color: cfg.c }} />
    </div>
  );
}

/* ----------------- Modal ----------------- */
function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brandText/40 backdrop-blur-sm">
      <div className="bg-offWhite rounded-3xl shadow-card w-full max-w-md border border-softLavender">
        <div className="flex items-center justify-between p-5 border-b border-softLavender">
          <h3 className="text-lg font-bold text-brandText">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close modal" className="h-9 w-9 rounded-xl hover:bg-softLavender flex items-center justify-center">
            <MoreHorizontal className="h-5 w-5 rotate-90 text-brandText/60" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/* ==============================================================
 *                        AdminClient
 * ============================================================== */

/** A user row merged from the admin Cloud Function and the Firestore profile doc. */
interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  avatar?: string;
  role: string;
  plan: "free" | "premium";
  createdAt: string;
  country?: string;
  state?: string;
  profileCompleted?: boolean;
}

/** A community comment read directly from Firestore for the Comments admin view. */
interface AdminCommentRow {
  id: string;
  postId: string;
  authorId: string;
  isAnonymous: boolean;
  content: string;
  createdAt?: string;
  likesCount: number;
}

export function AdminClient() {
  const {
    user,
    logout,
    getAdminStats,
    listUserProfiles,
    addAffirmation,
    uploadAudio,
    createChallenge,
    reviewReport,
    deleteAffirmation,
    deleteAudio,
    updateUserRole,
    deleteUser,
    listCommunityPosts,
  } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [active, setActive] = React.useState<ActiveSection>(() =>
    sectionFromParam(searchParams.get("section"))
  );
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [range, setRange] = React.useState<RangeTab>("30D");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Deep-link the active admin section so refresh/share keeps context.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (active === "Dashboard") {
      params.delete("section");
    } else {
      params.set("section", active);
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}`
    );
  }, [active]);

  const [stats, setStats] = React.useState<AdminStats | null>(null);
  const [profiles, setProfiles] = React.useState<UserProfileRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [affModal, setAffModal] = React.useState(false);
  const [audioModal, setAudioModal] = React.useState(false);
  const [challengeModal, setChallengeModal] = React.useState(false);
  const [confirmToast, setConfirmToast] = React.useState<string | null>(null);
  const [audioBusyId, setAudioBusyId] = React.useState<string | null>(null);
  const [reviewedReports, setReviewedReports] = React.useState<Record<string, "Reviewed" | "Resolved">>({});
  const [reportFilter, setReportFilter] = React.useState<"All" | CommunityReport["status"]>("All");

  /* ---- users / moderation / settings UI state ---- */
  const [planFilter, setPlanFilter] = React.useState<"all" | "free" | "premium">("all");
  const [roleModal, setRoleModal] = React.useState<{ userId: string; name: string; role: string } | null>(null);
  const [roleSaving, setRoleSaving] = React.useState(false);
  const [inviteModal, setInviteModal] = React.useState(false);
  const [linkCopied, setLinkCopied] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [healthOpen, setHealthOpen] = React.useState(false);
  const [activityOpen, setActivityOpen] = React.useState(false);

  /* ---- community posts (Posts section) ---- */
  const [communityPosts, setCommunityPosts] = React.useState<CommunityPostRecord[]>([]);
  const [communityLoading, setCommunityLoading] = React.useState(false);
  const [communityError, setCommunityError] = React.useState<string | null>(null);
  const [postQuery, setPostQuery] = React.useState("");
  const [postCategoryFilter, setPostCategoryFilter] = React.useState("all");

  /* ---- comments (Comments section) ---- */
  const [comments, setComments] = React.useState<AdminCommentRow[]>([]);
  const [commentsLoading, setCommentsLoading] = React.useState(false);
  const [commentsError, setCommentsError] = React.useState<string | null>(null);
  const [commentQuery, setCommentQuery] = React.useState("");

  /* ---- user role modal draft ---- */
  const [roleDraft, setRoleDraft] = React.useState<"user" | "admin">("user");

  /* ---- appointments (Appointments section) ---- */
  const [appointments, setAppointments] = React.useState<AppointmentRecord[]>([]);
  const [appointmentsLoading, setAppointmentsLoading] = React.useState(false);
  const [appointmentsError, setAppointmentsError] = React.useState<string | null>(null);
  const [appointmentFilter, setAppointmentFilter] = React.useState<"all" | AppointmentRecord["status"]>("all");
  const [apptReview, setApptReview] = React.useState<{
    appointment: AppointmentRecord;
    mode: "approve" | "reject" | "postpone";
  } | null>(null);
  const [apptNote, setApptNote] = React.useState("");
  const [apptLink, setApptLink] = React.useState("");
  const [apptDate, setApptDate] = React.useState("");
  const [apptTime, setApptTime] = React.useState("");
  const [apptSaving, setApptSaving] = React.useState(false);
  const [apptActionError, setApptActionError] = React.useState<string | null>(null);

  /* ---- admin preferences (Settings section, stored locally) ---- */
  const [adminPrefs, setAdminPrefs] = React.useState({ newReports: true, weeklyDigest: false });

  /* ---- website content (blog posts) ---- */
  const [posts, setPosts] = React.useState<BlogPostAdminRecord[]>([]);
  const [postsLoading, setPostsLoading] = React.useState(true);
  const [postsError, setPostsError] = React.useState<string | null>(null);
  const [postModal, setPostModal] = React.useState(false);
  const [editingPostId, setEditingPostId] = React.useState<string | null>(null);
  const [postTitle, setPostTitle] = React.useState("");
  const [postCategory, setPostCategory] = React.useState("Wellness");
  const [postAuthor, setPostAuthor] = React.useState("Mindora Team");
  const [postReadMinutes, setPostReadMinutes] = React.useState(4);
  const [postExcerpt, setPostExcerpt] = React.useState("");
  const [postContent, setPostContent] = React.useState("");
  const [postPublished, setPostPublished] = React.useState(true);
  const [postSaving, setPostSaving] = React.useState(false);

  const fetchStats = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await getAdminStats();
      setStats(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }, [getAdminStats]);

  React.useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  /* Load the Firestore profile docs (photo / country / state) independently of
   * the admin Cloud Function so the data still renders without functions. */
  React.useEffect(() => {
    let alive = true;
    listUserProfiles()
      .then((list) => {
        if (alive) setProfiles(list);
      })
      .catch(() => {
        if (alive) setProfiles([]);
      });
    return () => {
      alive = false;
    };
  }, [listUserProfiles]);

  /* ---- website content: load blog posts straight from Firestore ---- */
  const loadPosts = React.useCallback(async () => {
    setPostsLoading(true);
    setPostsError(null);
    try {
      const list = await fetchAllBlogPosts();
      setPosts(list);
    } catch (e) {
      setPostsError(
        e instanceof Error ? e.message : "We couldn't load website content."
      );
    } finally {
      setPostsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  const resolvedSitePages = React.useMemo(
    () => [
      { href: "/", label: "Home" },
      ...footerLinks.product,
      ...footerLinks.company,
      ...footerLinks.support,
    ],
    []
  );

  const filteredPosts = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.author.toLowerCase().includes(q)
    );
  }, [posts, searchQuery]);

  /* ---- community reports ---- */
  const reportsWithStatus = React.useMemo(
    () =>
      (stats?.reports ?? []).map((r) => ({
        ...r,
        currentStatus: (reviewedReports[r.id] ?? r.status) as CommunityReport["status"],
      })),
    [stats?.reports, reviewedReports]
  );

  const reportCounts = React.useMemo(
    () => ({
      Pending: reportsWithStatus.filter((r) => r.currentStatus === "Pending").length,
      Reviewed: reportsWithStatus.filter((r) => r.currentStatus === "Reviewed").length,
      Resolved: reportsWithStatus.filter((r) => r.currentStatus === "Resolved").length,
    }),
    [reportsWithStatus]
  );

  const filteredReports = React.useMemo(
    () =>
      reportFilter === "All"
        ? reportsWithStatus
        : reportsWithStatus.filter((r) => r.currentStatus === reportFilter),
    [reportsWithStatus, reportFilter]
  );

  const setReportStatus = async (reportId: string, status: "Reviewed" | "Resolved") => {
    try {
      await reviewReport(reportId, status);
      setReviewedReports((p) => ({ ...p, [reportId]: status }));
      setConfirmToast(
        status === "Resolved" ? "Report marked as resolved." : "Report marked as reviewed."
      );
    } catch (e) {
      setConfirmToast(
        e instanceof Error ? e.message : "We couldn't update this report right now."
      );
    }
  };

  const openNewPost = () => {
    setEditingPostId(null);
    setPostTitle("");
    setPostCategory("Wellness");
    setPostAuthor("Mindora Team");
    setPostReadMinutes(4);
    setPostExcerpt("");
    setPostContent("");
    setPostPublished(true);
    setPostsError(null);
    setPostModal(true);
  };

  const openEditPost = (p: BlogPostAdminRecord) => {
    setEditingPostId(p.id);
    setPostTitle(p.title);
    setPostCategory(p.category);
    setPostAuthor(p.author);
    setPostReadMinutes(p.readMinutes);
    setPostExcerpt(p.excerpt);
    setPostContent(p.content);
    setPostPublished(p.published);
    setPostsError(null);
    setPostModal(true);
  };

  const submitPost = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!postTitle.trim()) return;
    setPostSaving(true);
    setPostsError(null);
    const payload = {
      title: postTitle,
      excerpt: postExcerpt,
      content: postContent,
      category: postCategory,
      author: postAuthor,
      readMinutes: Number(postReadMinutes) || 1,
      published: postPublished,
    };
    try {
      if (editingPostId) {
        await updateBlogPost(editingPostId, payload);
        setConfirmToast("Article updated successfully.");
      } else {
        await createBlogPost(payload);
        setConfirmToast("Article created successfully.");
      }
      setPostModal(false);
      await loadPosts();
    } catch (err) {
      setPostsError(
        err instanceof Error ? err.message : "We couldn't save this article."
      );
    } finally {
      setPostSaving(false);
    }
  };

  const onDeletePost = async (p: BlogPostAdminRecord) => {
    if (typeof window !== "undefined" && !window.confirm(`Delete “${p.title}”? This can’t be undone.`)) {
      return;
    }
    setPostsError(null);
    try {
      await deleteBlogPost(p.id);
      setConfirmToast("Article deleted successfully.");
      await loadPosts();
    } catch (err) {
      setPostsError(
        err instanceof Error ? err.message : "We couldn't delete this article."
      );
    }
  };

  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  React.useEffect(() => {
    if (!confirmToast) return;
    const t = setTimeout(() => setConfirmToast(null), 2600);
    return () => clearTimeout(t);
  }, [confirmToast]);

  /* ---- merge admin stats users with Firestore profiles (photo/location) ---- */
  const mergedUsers = React.useMemo<AdminUserRow[]>(() => {
    const rows = new Map<string, AdminUserRow>();
    for (const u of stats?.recentUsers ?? []) {
      rows.set(u.id, {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        avatar: u.avatar,
        role: u.role,
        plan: u.plan,
        createdAt: u.createdAt,
      });
    }
    for (const p of profiles) {
      const existing = rows.get(p.id);
      rows.set(p.id, {
        id: p.id,
        fullName: existing?.fullName || p.displayName || p.email || "Mindora user",
        email: existing?.email || p.email,
        avatar: p.photoURL || existing?.avatar,
        role: existing?.role ?? "user",
        plan: existing?.plan ?? "free",
        createdAt: existing?.createdAt || p.createdAt || p.updatedAt || "",
        country: p.country,
        state: p.state,
        profileCompleted: p.profileCompleted,
      });
    }
    return Array.from(rows.values());
  }, [stats?.recentUsers, profiles]);

  /* ---- filter tables/search ---- */
  const filteredRecentUsers = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return mergedUsers.filter((u) => {
      if (planFilter !== "all" && u.plan !== planFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.country ?? "").toLowerCase().includes(q) ||
        (u.state ?? "").toLowerCase().includes(q)
      );
    });
  }, [mergedUsers, searchQuery, planFilter]);

  /* ---- subscription metrics ---- */
  const premiumUsers = React.useMemo(
    () => mergedUsers.filter((u) => u.plan === "premium"),
    [mergedUsers]
  );
  const subMonthly = stats?.subscriptions.monthly ?? 0;
  const subYearly = stats?.subscriptions.yearly ?? 0;
  const subTotal = subMonthly + subYearly;

  /* ---- actions ---- */
  const onLogout = async () => {
    try {
      await logout();
    } finally {
      router.replace("/login");
    }
  };

  /* ---- community posts (Posts section) ---- */
  const loadCommunityPosts = React.useCallback(async () => {
    setCommunityLoading(true);
    setCommunityError(null);
    try {
      const list = await listCommunityPosts({ limit: 50 });
      setCommunityPosts(list);
    } catch (e) {
      setCommunityError(
        e instanceof Error ? e.message : "We couldn't load community posts right now."
      );
    } finally {
      setCommunityLoading(false);
    }
  }, [listCommunityPosts]);

  React.useEffect(() => {
    if (active === "Posts") void loadCommunityPosts();
  }, [active, loadCommunityPosts]);

  /* ---- comments (Comments section) ---- */
  const loadComments = React.useCallback(async () => {
    setCommentsLoading(true);
    setCommentsError(null);
    try {
      const db = getFirebaseFirestore();
      if (!db) throw new Error("Comments can't be reached right now.");
      const snap = await getDocs(query(collection(db, "comments"), fsLimit(100)));
      const rows: AdminCommentRow[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        let createdAt: string | undefined;
        const ts = raw.createdAt as { toDate?: () => Date } | string | undefined;
        if (typeof ts === "string") createdAt = ts;
        else if (ts && typeof ts.toDate === "function") {
          try {
            createdAt = ts.toDate().toISOString();
          } catch {
            createdAt = undefined;
          }
        }
        return {
          id: d.id,
          postId: typeof raw.postId === "string" ? raw.postId : "",
          authorId: typeof raw.authorId === "string" ? raw.authorId : "",
          isAnonymous: raw.isAnonymous === true,
          content: typeof raw.content === "string" ? raw.content : "",
          createdAt,
          likesCount: typeof raw.likesCount === "number" ? raw.likesCount : 0,
        };
      });
      rows.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
      setComments(rows);
    } catch (e) {
      setCommentsError(
        e instanceof Error ? e.message : "We couldn't load comments right now."
      );
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (active === "Comments") void loadComments();
  }, [active, loadComments]);

  /* ---- appointments (Appointments section) ---- */
  const loadAppointments = React.useCallback(async () => {
    setAppointmentsLoading(true);
    setAppointmentsError(null);
    const result = await callables.adminListAppointments();
    if (result.status === "ok") {
      setAppointments(result.data ?? []);
    } else if (result.status === "unconfigured" || result.status === "unavailable") {
      setAppointmentsError(
        "We couldn't reach the appointments service right now. Please check your connection and try again."
      );
    } else {
      setAppointmentsError(result.error ?? "We couldn't load appointments right now.");
    }
    setAppointmentsLoading(false);
  }, []);

  React.useEffect(() => {
    if (active === "Appointments") void loadAppointments();
  }, [active, loadAppointments]);

  const filteredAppointments = React.useMemo(() => {
    if (appointmentFilter === "all") return appointments;
    return appointments.filter((a) => a.status === appointmentFilter);
  }, [appointments, appointmentFilter]);

  const appointmentCounts = React.useMemo(
    () => ({
      pending: appointments.filter((a) => a.status === "pending").length,
      approved: appointments.filter((a) => a.status === "approved").length,
      postponed: appointments.filter((a) => a.status === "postponed").length,
      rejected: appointments.filter((a) => a.status === "rejected").length,
    }),
    [appointments]
  );

  const openAppointmentAction = (
    appointment: AppointmentRecord,
    mode: "approve" | "reject" | "postpone"
  ) => {
    setApptReview({ appointment, mode });
    setApptNote("");
    setApptLink(appointment.meetingLink ?? "");
    setApptDate("");
    setApptTime("");
    setApptActionError(null);
  };

  const submitAppointmentAction = async () => {
    if (!apptReview) return;
    const { appointment, mode } = apptReview;
    setApptActionError(null);
    if (mode === "approve" && appointment.type === "virtual" && !apptLink.trim()) {
      setApptActionError("Please add a meeting link to approve this virtual appointment.");
      return;
    }
    if (mode === "postpone" && (!apptDate || !apptTime)) {
      setApptActionError("Please choose the new date and time.");
      return;
    }
    setApptSaving(true);
    let result: CallableResult<AppointmentRecord>;
    if (mode === "postpone") {
      const proposed = new Date(`${apptDate}T${apptTime}`);
      if (Number.isNaN(proposed.getTime())) {
        setApptSaving(false);
        setApptActionError("Please choose a valid new date and time.");
        return;
      }
      result = await callables.adminPostponeAppointment({
        appointmentId: appointment.id,
        proposedAt: proposed.toISOString(),
        note: apptNote.trim() || undefined,
      });
    } else {
      result = await callables.adminReviewAppointment({
        appointmentId: appointment.id,
        action: mode,
        meetingLink:
          appointment.type === "virtual" ? apptLink.trim() || undefined : undefined,
        note: apptNote.trim() || undefined,
      });
    }
    setApptSaving(false);
    if (result.status === "ok" && result.data) {
      const updated = result.data;
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setApptReview(null);
      setConfirmToast(
        mode === "approve"
          ? "Appointment approved. The user was emailed."
          : mode === "reject"
          ? "Appointment rejected. The user was emailed."
          : "Appointment postponed. The user was emailed."
      );
    } else {
      setApptActionError(result.error ?? "We couldn't update this appointment.");
    }
  };

  const filteredCommunityPosts = React.useMemo(() => {
    const q = postQuery.trim().toLowerCase();
    return communityPosts.filter((p) => {
      if (postCategoryFilter !== "all" && p.category !== postCategoryFilter) return false;
      if (!q) return true;
      return (
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [communityPosts, postQuery, postCategoryFilter]);

  const postCategories = React.useMemo(
    () => Array.from(new Set(communityPosts.map((p) => p.category).filter(Boolean))).sort(),
    [communityPosts]
  );

  const userNameById = React.useMemo(
    () => new Map(mergedUsers.map((u) => [u.id, u.fullName] as const)),
    [mergedUsers]
  );

  const filteredComments = React.useMemo(() => {
    const q = commentQuery.trim().toLowerCase();
    if (!q) return comments;
    return comments.filter(
      (c) =>
        c.content.toLowerCase().includes(q) ||
        (userNameById.get(c.authorId) ?? "").toLowerCase().includes(q) ||
        c.postId.toLowerCase().includes(q)
    );
  }, [comments, commentQuery, userNameById]);

  const commentAuthorName = (c: AdminCommentRow) =>
    c.isAnonymous ? "Anonymous" : userNameById.get(c.authorId) ?? "Mindora user";

  /* ---- user moderation actions ---- */
  const changeUserRole = async (userId: string, role: "user" | "admin") => {
    setRoleSaving(true);
    try {
      await updateUserRole(userId, role);
      await fetchStats();
      setRoleModal(null);
      setConfirmToast(`Role updated to ${role}.`);
    } catch (e) {
      setConfirmToast(
        e instanceof Error ? e.message : "We couldn't update this user's role right now."
      );
    } finally {
      setRoleSaving(false);
    }
  };

  const removeUser = async (userId: string, name: string) => {
    if (typeof window !== "undefined" && !window.confirm(`Remove ${name}? This can’t be undone.`)) {
      return;
    }
    try {
      await deleteUser(userId);
      await fetchStats();
      setConfirmToast("User removed.");
    } catch (e) {
      setConfirmToast(
        e instanceof Error ? e.message : "We couldn't remove this user right now."
      );
    }
  };

  const copyInviteLink = async () => {
    const link =
      typeof window !== "undefined" ? `${window.location.origin}/signup` : "/signup";
    try {
      await navigator.clipboard.writeText(link);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
      setConfirmToast("Copy failed — please copy the link manually.");
    }
  };

  /* ---- admin preferences persistence (local) ---- */
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem("mindora:adminPrefs");
      if (raw) setAdminPrefs(JSON.parse(raw));
    } catch {
      /* ignore storage failures */
    }
  }, []);

  const togglePref = (key: "newReports" | "weeklyDigest") => {
    setAdminPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem("mindora:adminPrefs", JSON.stringify(next));
      } catch {
        /* ignore storage failures */
      }
      return next;
    });
  };

  /* ---- pending reports shown in the Dashboard widget ---- */
  const pendingReports = React.useMemo(
    () => reportsWithStatus.filter((r) => r.currentStatus === "Pending"),
    [reportsWithStatus]
  );

  const notifItems = React.useMemo(() => stats?.recentActivity ?? [], [stats?.recentActivity]);

  const resolveReport = async (reportId: string) => {
    try {
      await reviewReport(reportId, "Resolved");
      setReviewedReports((p) => ({ ...p, [reportId]: "Resolved" }));
      setConfirmToast("Report resolved.");
    } catch (e) {
      setConfirmToast(
        e instanceof Error ? e.message : "We couldn't resolve this report right now."
      );
    }
  };

  /* ------------------------------------------------------------------ */
  /*                           Dashboard section                         */
  /* ------------------------------------------------------------------ */

  const renderDashboard = () => {
    if (loading || !stats) {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-softLavender/50 animate-pulse" />
          ))}
        </div>
      );
    }

    return (
      <>
        {/* 4 stat cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard Icon={Users} tone="#6D3FE8" title="Total Users" value={fmtNum(stats.totalUsers)} delta={stats.userGrowth} vsLabel="vs last 7 days" />
          <StatCard Icon={MessageSquareText} tone="#8B5CF6" title="Community Posts" value={fmtNum(stats.totalPosts)} delta={stats.postGrowth} vsLabel="vs last 7 days" />
          <StatCard Icon={MessageSquare} tone="#3B82F6" title="Comments" value={fmtNum(stats.totalComments)} delta={stats.commentGrowth} vsLabel="vs last 7 days" />
          <StatCard Icon={Crown} tone="#D9B86C" title="Premium Subscribers" value={fmtNum(stats.premiumSubscribers)} delta={stats.premiumGrowth} vsLabel="vs last 7 days" />
        </div>

        {/* User Growth + Content Distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mt-4">
          <div className="lg:col-span-3 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-base font-bold text-brandText">User Growth</div>
                <div className="text-xs text-brandText/60">Total members over the last 30 days</div>
              </div>
              <div className="flex items-center bg-softLavender/60 rounded-xl p-1 gap-1" role="tablist" aria-label="User growth date range">
                {RANGE_TABS.map((t) => {
                  const disabled = t !== "30D";
                return (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={range === t}
                    onClick={() => !disabled && setRange(t)}
                    disabled={disabled}
                    title={disabled ? "Only the 30-day range is available" : `${t} signup growth`}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      range === t
                        ? "bg-offWhite text-brandText shadow-sm"
                        : disabled
                          ? "text-brandText/30 cursor-not-allowed"
                          : "text-brandText/60 hover:text-brandText hover:bg-offWhite/50"
                    }`}
                  >
                    {t}
                  </button>
                );
                })}
              </div>
            </div>
            <UserGrowthChart data={stats.usersGrowthLast30D} />
          </div>

          <div className="lg:col-span-2 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="mb-4">
              <div className="text-base font-bold text-brandText">Content Distribution</div>
              <div className="text-xs text-brandText/60">Community posts by category</div>
            </div>
            <ContentDistribution data={stats.contentDistribution} />
          </div>
        </div>

        {/* Recent Users + Top Topics */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mt-4">
          <div className="lg:col-span-3 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-base font-bold text-brandText">Recent Users</div>
                <div className="text-xs text-brandText/60">Latest members to join Mindora</div>
              </div>
              <button
                onClick={() => setActive("Users")}
                className="text-xs font-semibold text-brightPurple hover:text-primaryPurple inline-flex items-center gap-1"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto -mx-2">
              <table className="w-full min-w-[640px] text-left border-separate border-spacing-0">
                <thead>
                  <tr className="text-xs text-brandText/60">
                    <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">User</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Email</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Location</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Joined</th>
                    <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecentUsers.map((u, i) => (
                    <tr key={u.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {u.avatar ? (
                            <img src={u.avatar} alt={u.fullName} loading="lazy" decoding="async" className="h-9 w-9 rounded-full object-cover ring-2 ring-softLavender" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-softLavender text-primaryPurple flex items-center justify-center text-xs font-bold ring-2 ring-softLavender">
                              {u.fullName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="text-sm font-semibold text-brandText">{u.fullName}</div>
                            <div className="text-xs text-brandText/50">{u.plan === "premium" ? "Premium" : "Free"} plan</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-brandText/70">{u.email}</td>
                      <td className="px-4 py-3 text-sm text-brandText/70">
                        {u.country || u.state ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-brandText/40" />
                            {[u.state, u.country].filter(Boolean).join(", ")}
                          </span>
                        ) : (
                          <span className="text-brandText/40">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-brandText/70">
                        {i === 0 ? "2 hours ago" : i === 1 ? "4 hours ago" : i === 2 ? "6 hours ago" : i === 3 ? "8 hours ago" : "10 hours ago"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold px-2.5 py-1">
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Active
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-2 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-base font-bold text-brandText">Top Community Topics</div>
                <div className="text-xs text-brandText/60">Most active discussion categories</div>
              </div>
              <button
                onClick={() => setActive("Posts")}
                className="text-xs font-semibold text-brightPurple hover:text-primaryPurple inline-flex items-center gap-1"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="space-y-3">
              {stats.topTopics.map((t) => {
                const toneColor = (t as unknown as { tone: string }).tone || "#6D3FE8";
                return (
                  <li key={t.label} className="flex items-center gap-3 p-3 rounded-2xl border border-softLavender/60 bg-offWhite">
                    <div
                      className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ background: t.color }}
                    >
                      <Heart className="h-4 w-4" style={{ color: toneColor }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-brandText truncate">{t.label}</div>
                        <DeltaPill delta={t.growth} />
                      </div>
                      <div className="text-xs text-brandText/60 mt-0.5">{fmtNum(t.posts)} posts</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Pending Reports + System Health */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 mt-4">
          <div className="xl:col-span-3 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-base font-bold text-brandText">Pending Reports</div>
                <div className="text-xs text-brandText/60">Reported posts and comments awaiting review</div>
              </div>
              <button
                onClick={() => setActive("Reports")}
                className="text-xs font-semibold text-brightPurple hover:text-primaryPurple inline-flex items-center gap-1"
              >
                View All <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto -mx-2">
              <table className="w-full min-w-[540px] text-left border-separate border-spacing-0">
                <thead>
                  <tr className="text-xs text-brandText/60">
                    <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">Type</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Content</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Reported By</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Date</th>
                    <th className="bg-softLavender/40 px-4 py-2 font-medium">Status</th>
                    <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingReports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-brandText/50">
                        No pending reports — you&apos;re all caught up.
                      </td>
                    </tr>
                  ) : (
                  pendingReports.map((r, i) => {
                    const currentStatus = (reviewedReports[r.id] ??
                      r.status) as "Pending" | "Reviewed" | "Resolved";
                    return (
                      <tr key={r.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full text-xs font-semibold px-2.5 py-1 ${
                              r.type === "Post" ? "bg-lavender/30 text-primaryPurple" : "bg-orange-50 text-orange-600"
                            }`}
                          >
                            {r.type === "Post" ? <MessageSquare className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />}
                            {r.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-brandText/80 max-w-[200px] truncate">{r.content}</td>
                        <td className="px-4 py-3 text-sm text-brandText/70">{r.reportedBy}</td>
                        <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">{r.date}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 ${
                              currentStatus === "Pending"
                                ? "bg-amber-50 text-amber-700"
                                : currentStatus === "Reviewed"
                                ? "bg-sky-50 text-sky-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {currentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              className="h-8 px-3 text-xs rounded-xl"
                              disabled={currentStatus !== "Pending"}
                              onClick={async () => {
                                await reviewReport(r.id, "Reviewed");
                                setReviewedReports((p) => ({ ...p, [r.id]: "Reviewed" }));
                                setConfirmToast(`Report ${r.id} reviewed.`);
                              }}
                            >
                              Review
                            </Button>
                            <button
                              type="button"
                              disabled={currentStatus === "Resolved"}
                              onClick={() => void resolveReport(r.id)}
                              className="h-8 px-3 text-xs font-semibold rounded-xl border border-softLavender text-brandText/70 hover:bg-softLavender/60 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Resolve
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-2 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-base font-bold text-brandText">System Health</div>
                <div className="text-xs text-brandText/60">Operational status of core services</div>
              </div>
              <button
                onClick={() => setHealthOpen((v) => !v)}
                aria-expanded={healthOpen}
                className="text-xs font-semibold text-brightPurple hover:text-primaryPurple inline-flex items-center gap-1"
              >
                {healthOpen ? "Hide Details" : "View Details"}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${healthOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
            <ul className="space-y-3">
              {stats.systemHealth.map((s) => (
                <li key={s.name} className="flex items-center justify-between p-3 rounded-2xl border border-softLavender/60 bg-offWhite">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-4 w-4" style={{ color: s.tone }} />
                    <div className="text-sm font-semibold text-brandText">{s.name}</div>
                  </div>
                  <span className="inline-flex items-center text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-1">
                    {s.status}
                  </span>
                </li>
              ))}
            </ul>
            {healthOpen && (
              <ul className="mt-3 space-y-2 text-xs">
                {stats.systemHealth.map((s) => (
                  <li
                    key={`detail-${s.name}`}
                    className="flex items-center justify-between gap-2 rounded-xl bg-softLavender/30 px-3 py-2"
                  >
                    <span className="font-semibold text-brandText/70">{s.name}</span>
                    <span className="text-brandText/50">Last checked just now · {s.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 rounded-2xl bg-gradient-to-r from-softLavender to-lavender/40 p-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primaryPurple" />
              <span className="text-xs font-semibold text-primaryPurple">All systems operational</span>
            </div>
          </div>
        </div>
      </>
    );
  };

  /* -------------------- Modals for Quick Actions -------------------- */
  const [affText, setAffText] = React.useState("");
  const [affCat, setAffCat] = React.useState("Self Love");

  const [audioTitle, setAudioTitle] = React.useState("");
  const [audioCat, setAudioCat] = React.useState("Sleep");
  const [audioFile, setAudioFile] = React.useState<File | null>(null);
  const [audioUploading, setAudioUploading] = React.useState(false);

  const [chTitle, setChTitle] = React.useState("");
  const [chDays, setChDays] = React.useState(7);

  /* ==================================================================
   *                              Return JSX
   * ================================================================== */
  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-offWhite via-softLavender/20 to-offWhite">
      {/* mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          role="presentation"
          className="fixed inset-0 z-30 bg-brandText/40 backdrop-blur-sm lg:hidden"
        />
      )}

      <div className="flex w-full">
        {/* Sidebar */}
        <aside
          className={`fixed lg:sticky top-0 z-40 h-screen w-64 shrink-0 bg-offWhite/90 backdrop-blur-xl border-r border-softLavender flex flex-col transition-transform duration-300 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="px-5 pt-6 pb-5 flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-brightPurple to-primaryPurple flex items-center justify-center shadow-glow">
              <Flower2 className="h-5 w-5 text-offWhite" />
            </div>
            <div>
              <div className="text-lg font-black tracking-tight text-brandText">Mindora</div>
              <div className="text-[11px] text-brandText/60 -mt-0.5">Elevate Your Mind Daily</div>
            </div>
          </div>

          <nav className="flex-1 px-3 overflow-y-auto pb-6 space-y-1">
            {ADMIN_SIDEBAR.map((item, idx) => {
              const prev = ADMIN_SIDEBAR[idx - 1];
              const showHeader = item.group && (!prev || prev.group !== item.group);
              const isActive = active === item.section;
              return (
                <React.Fragment key={item.sectionLabel}>
                  {showHeader && (
                    <div className="text-[10px] uppercase font-bold tracking-[0.18em] text-brandText/40 px-3 pt-4 pb-2">
                      {item.group}
                    </div>
                  )}
                  <button
                    onClick={() => {
                      setActive(item.section);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                      isActive
                        ? "bg-primaryPurple/10 text-primaryPurple shadow-inner border border-primaryPurple/20"
                        : "text-brandText/70 hover:bg-softLavender/60 hover:text-brandText"
                    }`}
                  >
                    <item.Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.sectionLabel}</span>
                  </button>
                </React.Fragment>
              );
            })}
            <button
              onClick={onLogout}
              className="mt-2 w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-brandText/70 hover:bg-softLavender/60 hover:text-brandText"
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" />
              <span>Log Out</span>
            </button>
          </nav>

          <div className="px-4 pb-6">
            <div className="rounded-2xl bg-gradient-to-br from-softLavender via-lavender/40 to-primaryPurple/10 p-4 border border-primaryPurple/10 relative overflow-hidden">
              <div className="absolute -bottom-6 -right-6 opacity-30">
                <Flower2 className="h-20 w-20 text-primaryPurple" />
              </div>
              <div className="relative">
                <div className="text-xs text-brandText/70 mb-2">
                  A healthier mind
                  <br /> builds a brighter future.
                </div>
                <div className="mx-auto w-fit mt-1">
                  <div className="h-1.5 w-1.5 rounded-full bg-brightPurple" />
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0">
          {/* Top Bar */}
          <header className="sticky top-0 z-20 bg-offWhite/80 backdrop-blur-xl border-b border-softLavender">
            <div className="flex items-center gap-3 px-4 md:px-6 py-4">
              <button
                onClick={() => setMobileOpen(true)}
                className="h-10 w-10 rounded-2xl hover:bg-softLavender flex lg:hidden items-center justify-center text-brandText"
                aria-label="Open menu"
              >
                <div className="flex flex-col gap-[5px]">
                  <span className="h-0.5 w-5 bg-brandText rounded" />
                  <span className="h-0.5 w-5 bg-brandText rounded" />
                  <span className="h-0.5 w-4 bg-brandText rounded" />
                </div>
              </button>

              <div className="flex-1 max-w-md hidden md:block">
                <label className="flex items-center rounded-2xl border border-softLavender bg-offWhite pl-3.5 pr-2 py-2 focus-within:ring-2 focus-within:ring-primaryPurple/30 focus-within:border-primaryPurple/40 transition-colors">
                  <Search className="h-4 w-4 text-brandText/50" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search users, posts, or content..."
                    className="flex-1 bg-transparent outline-none text-sm text-brandText placeholder:text-brandText/40 px-3"
                  />
                  <span aria-hidden="true" className="h-8 w-8 rounded-xl bg-primaryPurple text-offWhite flex items-center justify-center">
                    <Search className="h-4 w-4" />
                  </span>
                </label>
              </div>
              <div className="md:hidden flex-1">
                <label className="flex items-center rounded-2xl border border-softLavender bg-offWhite px-3 py-2 focus-within:ring-2 focus-within:ring-primaryPurple/30">
                  <Search className="h-4 w-4 text-brandText/50 mr-2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search..."
                    className="flex-1 bg-transparent outline-none text-sm text-brandText placeholder:text-brandText/40"
                  />
                </label>
              </div>

              {(notifOpen || menuOpen) && (
                <div
                  role="presentation"
                  onClick={() => {
                    setNotifOpen(false);
                    setMenuOpen(false);
                  }}
                  className="fixed inset-0 z-30"
                />
              )}
              <div className="flex items-center gap-2">
                {/* Notifications */}
                <div className="relative z-40">
                  <button
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setMenuOpen(false);
                    }}
                    aria-label="Notifications"
                    aria-expanded={notifOpen}
                    className="relative h-10 w-10 rounded-2xl hover:bg-softLavender flex items-center justify-center text-brandText/80"
                  >
                    <Bell className="h-5 w-5" />
                    {notifItems.length > 0 && (
                      <span className="absolute top-2 right-2.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-offWhite" />
                    )}
                  </button>
                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-softLavender bg-offWhite shadow-card p-2">
                      <div className="px-2 py-1.5 text-xs font-bold uppercase tracking-wide text-brandText/50">
                        Recent activity
                      </div>
                      <ul className="max-h-72 overflow-y-auto">
                        {notifItems.length === 0 ? (
                          <li className="px-2 py-3 text-sm text-brandText/50">You&apos;re all caught up.</li>
                        ) : (
                          notifItems.map((a) => (
                            <li key={a.id} className="flex items-start gap-2 rounded-xl px-2 py-2 hover:bg-softLavender/50">
                              <ActivityIconTone icon={a.icon} tone={a.tone} />
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-brandText truncate">{a.title}</div>
                                <div className="text-xs text-brandText/60 truncate">{a.detail}</div>
                              </div>
                            </li>
                          ))
                        )}
                      </ul>
                      <button
                        onClick={() => {
                          setNotifOpen(false);
                          setActive("Reports");
                        }}
                        className="mt-1 w-full rounded-xl px-2 py-2 text-xs font-semibold text-brightPurple hover:bg-softLavender/60"
                      >
                        Review pending reports
                      </button>
                    </div>
                  )}
                </div>

                {/* Admin account menu */}
                <div className="relative z-40">
                  <button
                    onClick={() => {
                      setMenuOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    aria-expanded={menuOpen}
                    className="flex items-center gap-2 rounded-2xl hover:bg-softLavender px-2 py-1"
                  >
                    <div className="relative h-8 w-8 overflow-hidden rounded-full ring-2 ring-softLavender bg-lavender">
                      {user?.avatar ? (
                        <img
                          src={user.avatar}
                          alt={user?.fullName || "Admin"}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            const tgt = e.currentTarget;
                            tgt.style.display = "none";
                            const parent = tgt.parentElement;
                            if (parent && !parent.querySelector(".avatar-fallback")) {
                              const initials = document.createElement("span");
                              initials.className = "avatar-fallback absolute inset-0 flex items-center justify-center text-xs font-bold text-primaryPurple";
                              initials.textContent = ((user?.fullName ?? "A").match(/\b\p{L}/gu) ?? ["A"]).slice(0, 2).join("").toUpperCase();
                              parent.appendChild(initials);
                            }
                          }}
                        />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-primaryPurple">
                          {((user?.fullName ?? "Admin").match(/\b\p{L}/gu) ?? ["A"])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="hidden sm:block text-left">
                      <div className="text-sm font-bold text-brandText leading-tight">{user?.fullName || "Admin"}</div>
                      <div className="text-[11px] text-brandText/60 leading-tight">Super Admin</div>
                    </div>
                    <ChevronDown className={`h-4 w-4 text-brandText/50 hidden sm:block transition-transform ${menuOpen ? "rotate-180" : ""}`} />
                  </button>
                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-softLavender bg-offWhite shadow-card p-2">
                      <div className="px-3 py-2">
                        <div className="text-sm font-bold text-brandText truncate">{user?.fullName || "Admin"}</div>
                        <div className="text-xs text-brandText/60 truncate">{user?.email}</div>
                      </div>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          setActive("Settings");
                        }}
                        className="w-full text-left rounded-xl px-3 py-2 text-sm font-semibold text-brandText/80 hover:bg-softLavender/60"
                      >
                        Admin settings
                      </button>
                      <button
                        onClick={() => void onLogout()}
                        className="w-full text-left rounded-xl px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                      >
                        Log out
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          {/* Page content */}
          <section className="px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-9 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs uppercase tracking-[0.18em] text-brightPurple font-bold mb-1">
                    {active === "Dashboard" ? "Admin Panel · Overview" : `Admin · ${active}`}
                  </div>
                  <h1 className="text-2xl md:text-3xl font-black text-brandText">Dashboard</h1>
                  <p className="text-sm text-brandText/60 mt-1">
                    Welcome back, {user?.firstName || "Admin"}. Here&apos;s what&apos;s happening with Mindora.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 rounded-2xl border border-softLavender bg-offWhite px-4 py-2 text-sm font-semibold text-brandText/80">
                    <Calendar className="h-4 w-4 text-brightPurple" />
                    {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="font-semibold mb-0.5">Something went wrong</div>
                    <div>{error}</div>
                  </div>
                  <Button size="sm" className="h-8 rounded-xl" onClick={fetchStats}>
                    Retry
                  </Button>
                </div>
              )}

              {active === "Dashboard" && renderDashboard()}

              {active === "Users" && (
                <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <div className="text-lg font-bold text-brandText">User Management</div>
                      <div className="text-xs text-brandText/60">Search, filter, and manage all Mindora users</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-2 rounded-xl border border-softLavender px-3 py-2 text-sm font-semibold text-brandText/70">
                        <Filter className="h-4 w-4" />
                        <select
                          value={planFilter}
                          onChange={(e) => setPlanFilter(e.target.value as "all" | "free" | "premium")}
                          className="bg-transparent outline-none text-brandText/70 cursor-pointer"
                          aria-label="Filter users by plan"
                        >
                          <option value="all">All plans</option>
                          <option value="free">Free</option>
                          <option value="premium">Premium</option>
                        </select>
                      </label>
                      <Button className="rounded-xl h-9" onClick={() => setInviteModal(true)}>
                        <Plus className="h-4 w-4 mr-1.5" /> Invite User
                      </Button>
                    </div>
                  </div>
                  <div className="overflow-x-auto -mx-2">
                    <table className="w-full min-w-[860px] text-left border-separate border-spacing-0">
                      <thead>
                        <tr className="text-xs text-brandText/60">
                          <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">User</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">Email</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">Plan</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">Country</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">State</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">Joined</th>
                          <th className="bg-softLavender/40 px-4 py-2 font-medium">Status</th>
                          <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecentUsers.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-8 text-center text-sm text-brandText/50">
                              No users to display yet.
                            </td>
                          </tr>
                        ) : (
                          filteredRecentUsers.map((u, i) => (
                            <tr key={u.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  {u.avatar ? (
                                    <img src={u.avatar} loading="lazy" decoding="async" className="h-9 w-9 rounded-full object-cover ring-2 ring-softLavender" alt={u.fullName} />
                                  ) : (
                                    <div className="h-9 w-9 rounded-full bg-softLavender text-primaryPurple flex items-center justify-center text-xs font-bold ring-2 ring-softLavender">
                                      {u.fullName.slice(0, 1).toUpperCase()}
                                    </div>
                                  )}
                                  <div>
                                    <div className="text-sm font-semibold text-brandText">{u.fullName}</div>
                                    <div className="text-xs text-brandText/50">Role: {u.role}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-sm text-brandText/70">{u.email}</td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 ${
                                    u.plan === "premium"
                                      ? "bg-amber-50 text-amber-700"
                                      : "bg-softLavender text-primaryPurple"
                                  }`}
                                >
                                  {u.plan === "premium" ? <CrownIcon className="h-3 w-3 mr-1" /> : null}
                                  {u.plan}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-sm text-brandText/70">{u.country ?? "—"}</td>
                              <td className="px-4 py-3 text-sm text-brandText/70">{u.state ?? "—"}</td>
                              <td className="px-4 py-3 text-sm text-brandText/70">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}</td>
                              <td className="px-4 py-3">
                                <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold px-2.5 py-1">
                                  Active
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 rounded-xl"
                                    onClick={() => {
                                      setRoleModal({ userId: u.id, name: u.fullName, role: u.role });
                                      setRoleDraft(u.role === "admin" ? "admin" : "user");
                                    }}
                                  >
                                    Edit
                                  </Button>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${u.fullName}`}
                                    onClick={() => void removeUser(u.id, u.fullName)}
                                    className="h-8 w-8 rounded-xl hover:bg-red-50 flex items-center justify-center text-red-500"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {active === "Appointments" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Appointments</div>
                        <div className="text-xs text-brandText/60">
                          Approve, reject or postpone in-person and virtual session requests.
                          The user is emailed automatically for each decision.
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        className="rounded-xl h-9"
                        onClick={() => void loadAppointments()}
                        disabled={appointmentsLoading}
                      >
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${appointmentsLoading ? "animate-spin" : ""}`} />
                        Refresh
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        { label: "Pending", value: appointmentCounts.pending, tone: "#D9B86C", Icon: CalendarClock },
                        { label: "Approved", value: appointmentCounts.approved, tone: "#10B981", Icon: CheckCircle2 },
                        { label: "Postponed", value: appointmentCounts.postponed, tone: "#3B82F6", Icon: RefreshCw },
                        { label: "Rejected", value: appointmentCounts.rejected, tone: "#F37474", Icon: XCircle },
                      ].map((s) => (
                        <div key={s.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center mb-2"
                            style={{ background: s.tone + "22", color: s.tone }}
                          >
                            <s.Icon className="h-4 w-4" />
                          </div>
                          <div className="text-2xl font-bold text-brandText">{fmtNum(s.value)}</div>
                          <div className="text-xs font-semibold text-brandText/60">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div className="text-base font-bold text-brandText">All Appointments</div>
                      <div className="flex items-center bg-softLavender/60 rounded-xl p-1 gap-1" role="tablist" aria-label="Filter appointments">
                        {(["all", "pending", "approved", "postponed", "rejected"] as const).map((f) => (
                          <button
                            key={f}
                            role="tab"
                            aria-selected={appointmentFilter === f}
                            onClick={() => setAppointmentFilter(f)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                              appointmentFilter === f
                                ? "bg-offWhite text-brandText shadow-sm"
                                : "text-brandText/60 hover:text-brandText hover:bg-offWhite/50"
                            }`}
                          >
                            {f === "all" ? "All" : APPT_STATUS_LABEL[f]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {appointmentsError && (
                      <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <div className="flex-1">{appointmentsError}</div>
                        <Button size="sm" className="h-8 rounded-xl" onClick={() => void loadAppointments()}>
                          Retry
                        </Button>
                      </div>
                    )}

                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[900px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">User</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Type</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Requested</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Details</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Status</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {appointmentsLoading ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-8 text-center text-sm text-brandText/50">
                                Loading appointments…
                              </td>
                            </tr>
                          ) : filteredAppointments.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-8 text-center text-sm text-brandText/50">
                                No appointments in this view.
                              </td>
                            </tr>
                          ) : (
                            filteredAppointments.map((a, i) => (
                              <tr key={a.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3">
                                  <div className="text-sm font-semibold text-brandText">{a.userName || "Mindora user"}</div>
                                  <div className="text-xs text-brandText/50">{a.userEmail}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-full text-xs font-semibold px-2.5 py-1 ${
                                      a.type === "virtual" ? "bg-lavender/30 text-primaryPurple" : "bg-orange-50 text-orange-600"
                                    }`}
                                  >
                                    {a.type === "virtual" ? <Video className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                                    {a.type === "virtual" ? "Virtual" : "In-person"}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">
                                  {fmtDateTime(a.scheduledAt)}
                                  {a.status === "postponed" && a.proposedAt && (
                                    <div className="text-xs text-sky-700">New: {fmtDateTime(a.proposedAt)}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70 max-w-[240px]">
                                  {a.type === "physical" && a.location && (
                                    <div className="flex items-start gap-1.5">
                                      <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brandText/40" />
                                      <span className="truncate">{a.location}</span>
                                    </div>
                                  )}
                                  {a.reason && <div className="text-xs text-brandText/50 truncate">{a.reason}</div>}
                                  {a.adminNote && (
                                    <div className="text-xs text-brandText/50 truncate">Note: {a.adminNote}</div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 ${APPT_STATUS_STYLE[a.status]}`}
                                  >
                                    {APPT_STATUS_LABEL[a.status]}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                                    <Button
                                      size="sm"
                                      className="h-8 px-3 text-xs rounded-xl"
                                      disabled={a.status === "approved"}
                                      onClick={() => openAppointmentAction(a, "approve")}
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-8 px-3 text-xs rounded-xl"
                                      onClick={() => openAppointmentAction(a, "postpone")}
                                    >
                                      Postpone
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-8 px-3 text-xs rounded-xl text-rose-600 hover:bg-rose-50"
                                      disabled={a.status === "rejected"}
                                      onClick={() => openAppointmentAction(a, "reject")}
                                    >
                                      Reject
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {apptReview && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                      <button
                        type="button"
                        aria-label="Close dialog"
                        className="absolute inset-0 bg-deepPurple/40 backdrop-blur-sm"
                        onClick={() => setApptReview(null)}
                      />
                      <div className="relative w-full max-w-md rounded-3xl bg-offWhite border border-softLavender shadow-card p-6">
                        <div className="flex items-start justify-between gap-3 mb-1">
                          <h2 className="text-lg font-bold text-brandText capitalize">
                            {apptReview.mode === "approve"
                              ? "Approve appointment"
                              : apptReview.mode === "reject"
                              ? "Reject appointment"
                              : "Postpone appointment"}
                          </h2>
                          <button
                            type="button"
                            aria-label="Close"
                            onClick={() => setApptReview(null)}
                            className="h-8 w-8 rounded-xl border border-lavender/60 flex items-center justify-center text-brandText/60 hover:text-brandText"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="text-sm text-brandText/60 mb-4">
                          {apptReview.appointment.userName || "Mindora user"} ·{" "}
                          {fmtDateTime(apptReview.appointment.scheduledAt)}
                        </p>

                        {apptReview.mode === "postpone" ? (
                          <div className="grid grid-cols-2 gap-3 mb-3">
                            <label className="block">
                              <span className="mb-1 block text-xs font-semibold text-brandText/70">New date</span>
                              <input
                                type="date"
                                value={apptDate}
                                onChange={(e) => setApptDate(e.target.value)}
                                className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm text-brandText outline-none focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                              />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-xs font-semibold text-brandText/70">New time</span>
                              <input
                                type="time"
                                value={apptTime}
                                onChange={(e) => setApptTime(e.target.value)}
                                className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm text-brandText outline-none focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                              />
                            </label>
                          </div>
                        ) : null}

                        {apptReview.mode === "approve" && apptReview.appointment.type === "virtual" ? (
                          <label className="block mb-3">
                            <span className="mb-1 block text-xs font-semibold text-brandText/70">
                              Meeting link (sent to the user)
                            </span>
                            <input
                              type="url"
                              value={apptLink}
                              onChange={(e) => setApptLink(e.target.value)}
                              placeholder="https://meet.example.com/abc-defg"
                              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm text-brandText outline-none placeholder:text-brandText/40 focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                            />
                          </label>
                        ) : null}

                        <label className="block mb-3">
                          <span className="mb-1 block text-xs font-semibold text-brandText/70">
                            Note to user <span className="text-brandText/40">(optional)</span>
                          </span>
                          <textarea
                            value={apptNote}
                            onChange={(e) => setApptNote(e.target.value)}
                            rows={3}
                            maxLength={1000}
                            className="w-full resize-y rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm text-brandText outline-none focus:border-primaryPurple/50 focus:ring-2 focus:ring-primaryPurple/20"
                          />
                        </label>

                        {apptActionError && (
                          <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>{apptActionError}</span>
                          </div>
                        )}

                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            className="rounded-xl h-10"
                            onClick={() => setApptReview(null)}
                            disabled={apptSaving}
                          >
                            Cancel
                          </Button>
                          <Button
                            className="rounded-xl h-10"
                            loading={apptSaving}
                            onClick={() => void submitAppointmentAction()}
                          >
                            {apptReview.mode === "approve"
                              ? "Approve & email"
                              : apptReview.mode === "reject"
                              ? "Reject & email"
                              : "Postpone & email"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {active === "Posts" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Community Posts</div>
                        <div className="text-xs text-brandText/60">
                          Browse and review the latest community discussions
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        className="rounded-xl h-9"
                        onClick={() => void loadCommunityPosts()}
                        disabled={communityLoading}
                      >
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${communityLoading ? "animate-spin" : ""}`} />
                        Refresh
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        { label: "Total Posts", value: fmtNum(stats?.totalPosts ?? communityPosts.length), tone: "#6D3FE8", Icon: MessageSquareText },
                        { label: "Likes", value: fmtNum(communityPosts.reduce((s, p) => s + p.likesCount, 0)), tone: "#EC4899", Icon: Heart },
                        { label: "Comments", value: fmtNum(communityPosts.reduce((s, p) => s + p.commentsCount, 0)), tone: "#3B82F6", Icon: MessageSquare },
                        { label: "Categories", value: fmtNum(postCategories.length), tone: "#D9B86C", Icon: Filter },
                      ].map((s) => (
                        <div key={s.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center mb-2"
                            style={{ background: s.tone + "22", color: s.tone }}
                          >
                            <s.Icon className="h-4 w-4" />
                          </div>
                          <div className="text-2xl font-bold text-brandText">{s.value}</div>
                          <div className="text-xs font-semibold text-brandText/60">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div className="text-base font-bold text-brandText">All Posts</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center rounded-xl border border-softLavender bg-offWhite pl-3 pr-2 py-2">
                          <Search className="h-4 w-4 text-brandText/50" />
                          <input
                            value={postQuery}
                            onChange={(e) => setPostQuery(e.target.value)}
                            placeholder="Search posts..."
                            className="w-44 bg-transparent outline-none text-sm text-brandText placeholder:text-brandText/40 px-2"
                          />
                        </label>
                        <label className="inline-flex items-center gap-2 rounded-xl border border-softLavender px-3 py-2 text-sm font-semibold text-brandText/70">
                          <Filter className="h-4 w-4" />
                          <select
                            value={postCategoryFilter}
                            onChange={(e) => setPostCategoryFilter(e.target.value)}
                            className="bg-transparent outline-none text-brandText/70 cursor-pointer"
                            aria-label="Filter posts by category"
                          >
                            <option value="all">All categories</option>
                            {postCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[760px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">Author</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Category</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Content</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Engagement</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium">Posted</th>
                          </tr>
                        </thead>
                        <tbody>
                          {communityLoading ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-brandText/50">
                                Loading posts…
                              </td>
                            </tr>
                          ) : communityError ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-red-600">
                                {communityError}
                              </td>
                            </tr>
                          ) : filteredCommunityPosts.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-brandText/50">
                                {communityPosts.length === 0
                                  ? "No community posts yet."
                                  : "No posts match this view."}
                              </td>
                            </tr>
                          ) : (
                            filteredCommunityPosts.map((p, i) => (
                              <tr key={p.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3 text-sm font-semibold text-brandText whitespace-nowrap">
                                  {p.isAnonymous ? "Anonymous" : p.authorName}
                                </td>
                                <td className="px-4 py-3">
                                  <span className="inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 bg-lavender/30 text-primaryPurple">
                                    {p.category}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/80 max-w-[280px] truncate">{p.content}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1 mr-3">
                                    <Heart className="h-3.5 w-3.5 text-pink-500" />
                                    {p.likesCount}
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <MessageSquare className="h-3.5 w-3.5 text-sky-500" />
                                    {p.commentsCount}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">
                                  {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {active === "Comments" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Comments</div>
                        <div className="text-xs text-brandText/60">
                          Review the latest comments shared across community posts
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        className="rounded-xl h-9"
                        onClick={() => void loadComments()}
                        disabled={commentsLoading}
                      >
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${commentsLoading ? "animate-spin" : ""}`} />
                        Refresh
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        { label: "Total Comments", value: fmtNum(stats?.totalComments ?? comments.length), tone: "#3B82F6", Icon: MessageSquare },
                        { label: "Loaded", value: fmtNum(comments.length), tone: "#6D3FE8", Icon: MessagesSquare },
                        { label: "Likes", value: fmtNum(comments.reduce((s, c) => s + c.likesCount, 0)), tone: "#EC4899", Icon: Heart },
                        { label: "Unique Authors", value: fmtNum(new Set(comments.map((c) => commentAuthorName(c))).size), tone: "#D9B86C", Icon: Users },
                      ].map((s) => (
                        <div key={s.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center mb-2"
                            style={{ background: s.tone + "22", color: s.tone }}
                          >
                            <s.Icon className="h-4 w-4" />
                          </div>
                          <div className="text-2xl font-bold text-brandText">{s.value}</div>
                          <div className="text-xs font-semibold text-brandText/60">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div className="text-base font-bold text-brandText">All Comments</div>
                      <label className="flex items-center rounded-xl border border-softLavender bg-offWhite pl-3 pr-2 py-2">
                        <Search className="h-4 w-4 text-brandText/50" />
                        <input
                          value={commentQuery}
                          onChange={(e) => setCommentQuery(e.target.value)}
                          placeholder="Search comments..."
                          className="w-44 bg-transparent outline-none text-sm text-brandText placeholder:text-brandText/40 px-2"
                        />
                      </label>
                    </div>
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[720px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">Author</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Comment</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Likes</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Post</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium">Posted</th>
                          </tr>
                        </thead>
                        <tbody>
                          {commentsLoading ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-brandText/50">
                                Loading comments…
                              </td>
                            </tr>
                          ) : commentsError ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-red-600">
                                {commentsError}
                              </td>
                            </tr>
                          ) : filteredComments.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-brandText/50">
                                {comments.length === 0
                                  ? "No comments yet."
                                  : "No comments match this view."}
                              </td>
                            </tr>
                          ) : (
                            filteredComments.map((c, i) => (
                              <tr key={c.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3 text-sm font-semibold text-brandText whitespace-nowrap">{commentAuthorName(c)}</td>
                                <td className="px-4 py-3 text-sm text-brandText/80 max-w-[320px] truncate">{c.content}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1">
                                    <Heart className="h-3.5 w-3.5 text-pink-500" />
                                    {c.likesCount}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-xs text-brandText/50 whitespace-nowrap">
                                  {c.postId ? c.postId.slice(0, 8) + "…" : "—"}
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">
                                  {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "—"}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {active === "Affirmations" && stats && (
                <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <div className="text-lg font-bold text-brandText">Affirmations Library</div>
                      <div className="text-xs text-brandText/60">Create, edit, and remove daily affirmations</div>
                    </div>
                    <Button className="rounded-xl h-9" onClick={() => setAffModal(true)}>
                      <Plus className="h-4 w-4 mr-1.5" /> New Affirmation
                    </Button>
                  </div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {stats.affirmations.map((a) => (
                      <li key={a.id} className="p-4 rounded-2xl border border-softLavender bg-gradient-to-br from-offWhite to-softLavender/30">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-primaryPurple bg-primaryPurple/10 rounded-full px-2 py-0.5 mb-2">
                              {a.category}
                            </span>
                            <p className="text-brandText font-semibold">“{a.text}”</p>
                            <div className="text-[11px] text-brandText/50 mt-2">
                              Added by {a.author} · {new Date(a.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label="Delete affirmation"
                            onClick={async () => {
                              await deleteAffirmation(a.id);
                              await fetchStats();
                              setConfirmToast("Affirmation deleted.");
                            }}
                            className="h-8 w-8 rounded-xl hover:bg-red-50 text-brandText/40 hover:text-red-500 flex items-center justify-center"
                          >
                            <MoreHorizontal className="h-4 w-4 rotate-90" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {active === "Audio" && stats && (
                <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <div className="text-lg font-bold text-brandText">Audio Library</div>
                      <div className="text-xs text-brandText/60">Manage sleep, meditation, and ambient audio tracks</div>
                    </div>
                    <Button className="rounded-xl h-9" onClick={() => setAudioModal(true)}>
                      <Upload className="h-4 w-4 mr-1.5" /> Upload Audio
                    </Button>
                  </div>
                  <ul className="space-y-2">
                    {stats.audios.map((a) => (
                      <li key={a.id} className="p-4 rounded-2xl border border-softLavender flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-brightPurple to-primaryPurple flex items-center justify-center text-offWhite shrink-0">
                            <Music className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-brandText truncate">{a.title}</div>
                            <div className="text-xs text-brandText/60">
                              {a.category} · {Math.round(a.sizeKb / 1024 * 10) / 10} MB · {Math.round(a.durationSec / 60)}m {a.durationSec % 60}s
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-700">
                            {a.published ? "Published" : "Draft"}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${a.title}`}
                            onClick={async () => {
                              setAudioBusyId(a.id);
                              try {
                                await deleteAudio(a.id);
                                await fetchStats();
                                setConfirmToast("Audio track removed.");
                              } catch (e) {
                                setConfirmToast(
                                  e instanceof Error
                                    ? e.message
                                    : "We couldn't remove this audio track right now."
                                );
                              } finally {
                                setAudioBusyId(null);
                              }
                            }}
                            disabled={audioBusyId === a.id}
                            className="h-8 w-8 rounded-xl hover:bg-red-50 text-brandText/40 hover:text-red-500 flex items-center justify-center disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {active === "Challenges" && stats && (
                <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <div className="text-lg font-bold text-brandText">Challenges</div>
                      <div className="text-xs text-brandText/60">Create engaging challenges for the community</div>
                    </div>
                    <Button className="rounded-xl h-9" onClick={() => setChallengeModal(true)}>
                      <Plus className="h-4 w-4 mr-1.5" /> New Challenge
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {stats.challenges.map((c) => (
                      <div key={c.id} className="p-4 rounded-2xl border border-softLavender bg-gradient-to-br from-offWhite to-softLavender/30">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="h-12 w-12 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                              <Trophy className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-brandText">{c.title}</div>
                              <div className="text-xs text-brandText/60 mt-1">
                                {c.days}-day challenge · {fmtNum(c.participants)} participants
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 bg-brightPurple/10 text-brightPurple">
                            {c.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {active === "Subscriptions" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Subscriptions</div>
                        <div className="text-xs text-brandText/60">
                          Track premium plans, revenue, trials, and churn
                        </div>
                      </div>
                      <Button className="rounded-xl h-9" onClick={() => void fetchStats()} disabled={loading}>
                        <TrendingUp className="h-4 w-4 mr-1.5" /> Refresh
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        {
                          label: "Monthly Recurring Revenue",
                          value: `$${(stats?.subscriptions.mrr ?? 0).toLocaleString()}`,
                          hint: "Recurring revenue per month",
                          Icon: CreditCard,
                          tone: "#6D3FE8",
                        },
                        {
                          label: "Active Subscribers",
                          value: fmtNum(stats?.premiumSubscribers ?? 0),
                          hint: "Premium members",
                          Icon: Crown,
                          tone: "#D9B86C",
                        },
                        {
                          label: "Monthly Plans",
                          value: fmtNum(subMonthly),
                          hint: "Billed monthly",
                          Icon: Calendar,
                          tone: "#3B82F6",
                        },
                        {
                          label: "Yearly Plans",
                          value: fmtNum(subYearly),
                          hint: "Billed annually",
                          Icon: CheckCircle2,
                          tone: "#10B981",
                        },
                      ].map((m) => (
                        <div key={m.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                              style={{ background: m.tone + "22", color: m.tone }}
                            >
                              <m.Icon className="h-4 w-4" />
                            </div>
                            <div className="text-xs font-semibold text-brandText/60">{m.label}</div>
                          </div>
                          <div className="mt-3 text-2xl font-bold text-brandText">{m.value}</div>
                          <div className="mt-1 text-xs text-brandText/50">{m.hint}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="lg:col-span-2 rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                      <div className="text-base font-bold text-brandText mb-4">Plan Breakdown</div>
                      {subTotal === 0 ? (
                        <p className="text-sm text-brandText/50">No active subscriptions yet.</p>
                      ) : (
                        <div className="space-y-4">
                          {[
                            { label: "Monthly", value: subMonthly, color: "#6D3FE8" },
                            { label: "Yearly", value: subYearly, color: "#D9B86C" },
                          ].map((r) => {
                            const pct = Math.round((r.value / subTotal) * 100);
                            return (
                              <div key={r.label}>
                                <div className="flex items-center justify-between text-sm mb-1.5">
                                  <span className="font-semibold text-brandText">{r.label}</span>
                                  <span className="text-brandText/60">
                                    {fmtNum(r.value)} · {pct}%
                                  </span>
                                </div>
                                <div className="h-2.5 rounded-full bg-softLavender/60 overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${pct}%`, background: r.color }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                      <div className="text-base font-bold text-brandText mb-4">At a glance</div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="rounded-2xl bg-softLavender/40 p-4">
                          <div className="text-xs font-semibold text-brandText/60">Free Trials</div>
                          <div className="mt-1 text-2xl font-bold text-brandText">
                            {fmtNum(stats?.subscriptions.trials ?? 0)}
                          </div>
                        </div>
                        <div className="rounded-2xl bg-softLavender/40 p-4">
                          <div className="text-xs font-semibold text-brandText/60">Churn Rate</div>
                          <div className="mt-1 text-2xl font-bold text-brandText">
                            {stats?.subscriptions.churn ?? 0}%
                          </div>
                        </div>
                        <div className="rounded-2xl bg-softLavender/40 p-4 col-span-2">
                          <div className="text-xs font-semibold text-brandText/60">Total Subscriptions</div>
                          <div className="mt-1 text-2xl font-bold text-brandText">
                            {fmtNum(stats?.subscriptions.total ?? 0)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="mb-4">
                      <div className="text-base font-bold text-brandText">Premium Subscribers</div>
                      <div className="text-xs text-brandText/60">Members currently on a paid plan</div>
                    </div>
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[720px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">User</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Email</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Country</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">State</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {premiumUsers.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-brandText/50">
                                No premium subscribers yet.
                              </td>
                            </tr>
                          ) : (
                            premiumUsers.map((u, i) => (
                              <tr key={u.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    {u.avatar ? (
                                      <img src={u.avatar} alt={u.fullName} loading="lazy" decoding="async" className="h-9 w-9 rounded-full object-cover ring-2 ring-softLavender" />
                                    ) : (
                                      <div className="h-9 w-9 rounded-full bg-softLavender text-primaryPurple flex items-center justify-center text-xs font-bold ring-2 ring-softLavender">
                                        {u.fullName.slice(0, 1).toUpperCase()}
                                      </div>
                                    )}
                                    <span className="text-sm font-semibold text-brandText">{u.fullName}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{u.email}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{u.country ?? "—"}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{u.state ?? "—"}</td>
                                <td className="px-4 py-3">
                                  <span className="inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold px-2.5 py-1">
                                    Active
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {active === "Content" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Website Content</div>
                        <div className="text-xs text-brandText/60">
                          Create and manage the articles shown on your public blog
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          className="rounded-xl h-9"
                          onClick={() => void loadPosts()}
                          disabled={postsLoading}
                        >
                          <RefreshCw className={`h-4 w-4 mr-1.5 ${postsLoading ? "animate-spin" : ""}`} />
                          Refresh
                        </Button>
                        <Button className="rounded-xl h-9" onClick={openNewPost}>
                          <Plus className="h-4 w-4 mr-1.5" /> New Post
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      {[
                        { label: "Published", value: posts.filter((p) => p.published).length, tone: "#10B981", Icon: CheckCircle2 },
                        { label: "Drafts", value: posts.filter((p) => !p.published).length, tone: "#D9B86C", Icon: FileText },
                        { label: "Total Articles", value: posts.length, tone: "#6D3FE8", Icon: Newspaper },
                      ].map((s) => (
                        <div key={s.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center mb-2"
                            style={{ background: s.tone + "22", color: s.tone }}
                          >
                            <s.Icon className="h-4 w-4" />
                          </div>
                          <div className="text-2xl font-bold text-brandText">{fmtNum(s.value)}</div>
                          <div className="text-xs font-semibold text-brandText/60">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {postsError && (
                    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
                      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
                      <span>{postsError}</span>
                    </div>
                  )}

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-base font-bold text-brandText mb-4">Blog Articles</div>
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[860px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">Article</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Category</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Author</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Read</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Date</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Status</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {postsLoading ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-sm text-brandText/50">
                                Loading content…
                              </td>
                            </tr>
                          ) : filteredPosts.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-sm text-brandText/50">
                                No articles yet. Click “New Post” to publish your first one.
                              </td>
                            </tr>
                          ) : (
                            filteredPosts.map((p, i) => (
                              <tr key={p.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3">
                                  <div className="text-sm font-semibold text-brandText line-clamp-1">{p.title || "Untitled"}</div>
                                  <div className="text-xs text-brandText/50 line-clamp-1 max-w-[320px]">{p.excerpt}</div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="inline-flex items-center rounded-full bg-softLavender text-primaryPurple text-xs font-semibold px-2.5 py-1">
                                    {p.category}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{p.author}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{p.readMinutes} min</td>
                                <td className="px-4 py-3 text-sm text-brandText/70">
                                  {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}
                                </td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 ${
                                      p.published
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-amber-50 text-amber-700"
                                    }`}
                                  >
                                    {p.published ? "Published" : "Draft"}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex gap-1.5">
                                    {p.published && (
                                      <Link
                                        href="/blog"
                                        target="_blank"
                                        aria-label={`View ${p.title}`}
                                        className="h-8 w-8 rounded-xl hover:bg-softLavender flex items-center justify-center text-brandText/60"
                                      >
                                        <Eye className="h-4 w-4" aria-hidden />
                                      </Link>
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Edit ${p.title}`}
                                      onClick={() => openEditPost(p)}
                                      className="h-8 w-8 rounded-xl hover:bg-softLavender flex items-center justify-center text-brandText/60"
                                    >
                                      <Pencil className="h-4 w-4" aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Delete ${p.title}`}
                                      onClick={() => void onDeletePost(p)}
                                      className="h-8 w-8 rounded-xl hover:bg-red-50 flex items-center justify-center text-red-500"
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-base font-bold text-brandText">Public Pages</div>
                    <div className="text-xs text-brandText/60 mb-4">Jump to any page visitors can see</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {resolvedSitePages.map((pg, idx) => (
                        <Link
                          key={`${pg.href}-${idx}`}
                          href={pg.href}
                          target="_blank"
                          className="flex items-center justify-between gap-2 rounded-2xl border border-softLavender px-3 py-2.5 text-sm font-semibold text-brandText/80 hover:bg-softLavender/50 transition-colors"
                        >
                          <span className="truncate">{pg.label}</span>
                          <ArrowRight className="h-4 w-4 text-brandText/40 shrink-0" aria-hidden />
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {active === "Reports" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <div className="text-lg font-bold text-brandText">Reports</div>
                        <div className="text-xs text-brandText/60">
                          Review reported posts and comments from the community
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        className="rounded-xl h-9"
                        onClick={() => void fetchStats()}
                        disabled={loading}
                      >
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
                        Refresh
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {[
                        { label: "Pending", value: reportCounts.Pending, tone: "#D9B86C", Icon: AlertTriangle },
                        { label: "Reviewed", value: reportCounts.Reviewed, tone: "#3B82F6", Icon: MessageSquare },
                        { label: "Resolved", value: reportCounts.Resolved, tone: "#10B981", Icon: CheckCircle2 },
                        { label: "Total Reports", value: reportsWithStatus.length, tone: "#6D3FE8", Icon: FileBarChart },
                      ].map((s) => (
                        <div key={s.label} className="rounded-2xl border border-softLavender bg-offWhite p-4">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center mb-2"
                            style={{ background: s.tone + "22", color: s.tone }}
                          >
                            <s.Icon className="h-4 w-4" />
                          </div>
                          <div className="text-2xl font-bold text-brandText">{fmtNum(s.value)}</div>
                          <div className="text-xs font-semibold text-brandText/60">{s.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div className="text-base font-bold text-brandText">All Reports</div>
                      <div className="flex items-center bg-softLavender/60 rounded-xl p-1 gap-1" role="tablist" aria-label="Filter reports">
                        {(["All", "Pending", "Reviewed", "Resolved"] as const).map((f) => (
                          <button
                            key={f}
                            role="tab"
                            aria-selected={reportFilter === f}
                            onClick={() => setReportFilter(f)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                              reportFilter === f
                                ? "bg-offWhite text-brandText shadow-sm"
                                : "text-brandText/60 hover:text-brandText hover:bg-offWhite/50"
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="overflow-x-auto -mx-2">
                      <table className="w-full min-w-[880px] text-left border-separate border-spacing-0">
                        <thead>
                          <tr className="text-xs text-brandText/60">
                            <th className="bg-softLavender/40 first:rounded-l-xl px-4 py-2 font-medium">Type</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Content</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Reported By</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Date</th>
                            <th className="bg-softLavender/40 px-4 py-2 font-medium">Status</th>
                            <th className="bg-softLavender/40 last:rounded-r-xl px-4 py-2 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredReports.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-8 text-center text-sm text-brandText/50">
                                No reports in this view.
                              </td>
                            </tr>
                          ) : (
                            filteredReports.map((r, i) => (
                              <tr key={r.id} className={i === 0 ? "" : "border-t border-softLavender/60"}>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-full text-xs font-semibold px-2.5 py-1 ${
                                      r.type === "Post" ? "bg-lavender/30 text-primaryPurple" : "bg-orange-50 text-orange-600"
                                    }`}
                                  >
                                    {r.type === "Post" ? <MessageSquare className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />}
                                    {r.type}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-sm text-brandText/80 max-w-[260px] truncate">{r.content}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70">{r.reportedBy}</td>
                                <td className="px-4 py-3 text-sm text-brandText/70 whitespace-nowrap">{r.date}</td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex items-center rounded-full text-xs font-semibold px-2.5 py-1 ${
                                      r.currentStatus === "Pending"
                                        ? "bg-amber-50 text-amber-700"
                                        : r.currentStatus === "Reviewed"
                                        ? "bg-sky-50 text-sky-700"
                                        : "bg-emerald-50 text-emerald-700"
                                    }`}
                                  >
                                    {r.currentStatus}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex gap-1.5">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-8 px-3 text-xs rounded-xl"
                                      disabled={r.currentStatus !== "Pending"}
                                      onClick={() => void setReportStatus(r.id, "Reviewed")}
                                    >
                                      Review
                                    </Button>
                                    <Button
                                      size="sm"
                                      className="h-8 px-3 text-xs rounded-xl"
                                      disabled={r.currentStatus === "Resolved"}
                                      onClick={() => void setReportStatus(r.id, "Resolved")}
                                    >
                                      Resolve
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {active === "Settings" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-lg font-bold text-brandText">Admin Settings</div>
                    <div className="text-xs text-brandText/60 mb-4">
                      Manage your admin account, notifications, and team access
                    </div>
                    <div className="flex items-center gap-4 rounded-2xl border border-softLavender p-4">
                      <div className="relative h-14 w-14 rounded-full overflow-hidden ring-2 ring-softLavender bg-lavender shrink-0">
                        {user?.avatar ? (
                          <img src={user.avatar} alt={user.fullName} className="h-full w-full object-cover" />
                        ) : (
                          <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-primaryPurple">
                            <User className="h-6 w-6" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-bold text-brandText truncate">{user?.fullName || "Admin"}</div>
                        <div className="text-sm text-brandText/60 truncate">{user?.email}</div>
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-primaryPurple/10 text-primaryPurple text-xs font-semibold px-2.5 py-0.5">
                          <Crown className="h-3 w-3" /> Super Admin
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-base font-bold text-brandText mb-1">Notifications</div>
                    <div className="text-xs text-brandText/60 mb-4">Choose what lands in your inbox</div>
                    <ul className="space-y-2">
                      {[
                        { key: "newReports" as const, label: "New reports", detail: "Get notified when a post or comment is reported." },
                        { key: "weeklyDigest" as const, label: "Weekly digest", detail: "A weekly summary of community and growth metrics." },
                      ].map((p) => (
                        <li key={p.key} className="flex items-center justify-between gap-3 rounded-2xl border border-softLavender/60 p-4">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-brandText">{p.label}</div>
                            <div className="text-xs text-brandText/60">{p.detail}</div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={adminPrefs[p.key]}
                            aria-label={`Toggle ${p.label}`}
                            onClick={() => togglePref(p.key)}
                            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                              adminPrefs[p.key] ? "bg-primaryPurple" : "bg-softLavender"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 h-5 w-5 rounded-full bg-offWhite shadow transition-transform ${
                                adminPrefs[p.key] ? "translate-x-[22px]" : "translate-x-0.5"
                              }`}
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-base font-bold text-brandText mb-1">Team Access</div>
                    <div className="text-xs text-brandText/60 mb-4">Invite new members to Mindora</div>
                    <div className="flex flex-wrap gap-2">
                      <Button className="rounded-xl h-9" onClick={() => setInviteModal(true)}>
                        <UserPlus className="h-4 w-4 mr-1.5" /> Invite User
                      </Button>
                      <Button variant="outline" className="rounded-xl h-9" onClick={() => void copyInviteLink()}>
                        {linkCopied ? <CheckCircle2 className="h-4 w-4 mr-1.5" /> : <Copy className="h-4 w-4 mr-1.5" />}
                        {linkCopied ? "Link copied" : "Copy invite link"}
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                    <div className="text-base font-bold text-brandText mb-1">Session</div>
                    <div className="text-xs text-brandText/60 mb-4">Refresh data or sign out of the admin panel</div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="rounded-xl h-9" onClick={() => void fetchStats()} disabled={loading}>
                        <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh data
                      </Button>
                      <button
                        type="button"
                        onClick={() => void onLogout()}
                        className="rounded-xl h-9 px-4 text-sm font-semibold text-red-600 border border-red-200 hover:bg-red-50 inline-flex items-center"
                      >
                        <LogOut className="h-4 w-4 mr-1.5" /> Log out
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right column */}
            <aside className="lg:col-span-3 space-y-4">
              {/* Quick Actions */}
              <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                <div className="text-base font-bold text-brandText mb-3">Quick Actions</div>
                <ul className="space-y-2">
                  {[
                    { label: "Add New Affirmation", I: Sparkles, c: "#6D3FE8", onClick: () => setAffModal(true) },
                    { label: "Upload Audio", I: Upload, c: "#8B5CF6", onClick: () => setAudioModal(true) },
                    { label: "Create Challenge", I: Trophy, c: "#D9B86C", onClick: () => setChallengeModal(true) },
                    { label: "Manage Users", I: Users, c: "#3B82F6", onClick: () => setActive("Users") },
                  ].map((a) => (
                    <li key={a.label}>
                      <button
                        onClick={a.onClick}
                        className="w-full flex items-center justify-between gap-2 rounded-2xl px-3 py-3 hover:bg-softLavender/60 border border-transparent hover:border-softLavender transition-all"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                            style={{ background: a.c + "18", color: a.c }}
                          >
                            <a.I className="h-4 w-4" />
                          </div>
                          <div className="text-sm font-semibold text-brandText text-left truncate">{a.label}</div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-brandText/40 shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Premium Content card */}
              <div
                className="rounded-2xl shadow-card text-offWhite p-5 relative overflow-hidden"
                style={{
                  background:
                    "linear-gradient(135deg, #24143D 0%, #3D2478 45%, #5B3FA8 100%)",
                }}
              >
                <div className="absolute -top-6 -right-6 opacity-30">
                  <Flower2 className="h-32 w-32 text-offWhite" />
                </div>
                <div className="relative">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-9 w-9 rounded-xl bg-softGold/20 flex items-center justify-center">
                      <CrownIcon className="h-4 w-4 text-softGold" />
                    </div>
                    <div>
                      <div className="text-sm font-bold">Premium Content</div>
                      <div className="text-[11px] text-offWhite/70">
                        Unlock exclusive features, manage subscriptions and more.
                      </div>
                    </div>
                  </div>
                  <Link href="/premium" target="_blank" rel="noreferrer noopener">
                    <Button className="mt-3 bg-offWhite hover:bg-softLavender text-brandText rounded-xl h-9">
                      Go to Premium <ArrowRight className="h-4 w-4 ml-1.5" />
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="rounded-2xl bg-offWhite border border-softLavender shadow-soft p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-base font-bold text-brandText">Recent Activity</div>
                  <button
                    onClick={() => setActivityOpen(true)}
                    className="text-xs font-semibold text-brightPurple hover:text-primaryPurple inline-flex items-center gap-1"
                  >
                    View All <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ul className="space-y-3">
                  {stats ? (
                    stats.recentActivity.length > 0 ? (
                      stats.recentActivity.map((a) => (
                        <li key={a.id} className="flex items-start gap-3">
                          <ActivityIconTone icon={a.icon} tone={a.tone} />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-brandText truncate">{a.title}</div>
                            <div className="text-xs text-brandText/60 truncate">{a.detail}</div>
                            <div className="text-[11px] text-brandText/40 mt-0.5">{a.time}</div>
                          </div>
                        </li>
                      ))
                    ) : (
                      <li className="text-sm text-brandText/50">No recent activity yet.</li>
                    )
                  ) : (
                    Array.from({ length: 4 }).map((_, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-xl bg-softLavender animate-pulse" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 w-2/3 bg-softLavender rounded animate-pulse" />
                          <div className="h-2.5 w-1/2 bg-softLavender/70 rounded animate-pulse" />
                        </div>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </aside>
          </section>
        </main>
      </div>

      {/* ---------------- Modals ---------------- */}
      <Modal open={affModal} onClose={() => setAffModal(false)} title="Add New Affirmation">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!affText.trim()) return;
            await addAffirmation({ text: affText, category: affCat });
            setAffText("");
            setAffModal(false);
            await fetchStats();
            setConfirmToast("Affirmation added successfully.");
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Category</label>
            <select
              value={affCat}
              onChange={(e) => setAffCat(e.target.value)}
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            >
              {["Self Love", "Motivation", "Anxiety Support", "Gratitude", "Daily Wins", "Mental Health"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Affirmation Text</label>
            <textarea
              rows={4}
              value={affText}
              onChange={(e) => setAffText(e.target.value)}
              placeholder="You are worthy of peace and joy."
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="rounded-xl h-9" onClick={() => setAffModal(false)}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl h-9">
              <Plus className="h-4 w-4 mr-1.5" /> Publish
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={audioModal} onClose={() => (audioUploading ? null : setAudioModal(false))} title="Upload Audio">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (audioUploading) return;
            if (!audioFile) {
              setConfirmToast("Please choose an audio file to upload.");
              return;
            }
            setAudioUploading(true);
            try {
              const form = new FormData();
              form.append("file", audioFile);
              form.append("folder", "mindora/audio");
              const res = await fetch("/api/cloudinary/upload", { method: "POST", body: form });
              const json: { url?: string; duration?: number; error?: string } = await res
                .json()
                .catch(() => ({}));
              if (!res.ok || !json.url) {
                throw new Error(json.error || "We couldn't upload this audio file.");
              }
              const durationSec =
                typeof json.duration === "number" && json.duration > 0
                  ? Math.round(json.duration)
                  : Math.round(await readAudioDuration(audioFile).catch(() => 240));
              await uploadAudio({
                title: audioTitle || audioFile.name.replace(/\.[^.]+$/, "") || "Untitled",
                category: audioCat,
                sizeKb: Math.round(audioFile.size / 1024),
                audioUrl: json.url,
                durationSec,
              });
              setAudioTitle("");
              setAudioFile(null);
              setAudioModal(false);
              await fetchStats();
              setConfirmToast("Audio uploaded successfully.");
            } catch (err) {
              setConfirmToast(
                err instanceof Error ? err.message : "We couldn't upload this audio file."
              );
            } finally {
              setAudioUploading(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Category</label>
            <select
              value={audioCat}
              onChange={(e) => setAudioCat(e.target.value)}
              disabled={audioUploading}
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            >
              {["Sleep", "Nature", "Guided", "Breathing", "Ambient", "Piano"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Title</label>
            <input
              value={audioTitle}
              onChange={(e) => setAudioTitle(e.target.value)}
              disabled={audioUploading}
              placeholder="Rain Sounds · Deep Relaxation"
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Audio File</label>
            <label className={`block rounded-2xl border-2 border-dashed border-softLavender bg-softLavender/20 transition-colors px-4 py-6 text-center ${audioUploading ? "opacity-60" : "cursor-pointer hover:bg-softLavender/40"}`}>
              <Upload className="h-6 w-6 mx-auto mb-2 text-brightPurple" />
              <div className="text-sm font-semibold text-brandText">
                {audioFile ? audioFile.name : "Click to select MP3 / WAV / FLAC"}
              </div>
              <div className="text-[11px] text-brandText/50 mt-1">
                Up to 50 MB · Recommended 160kbps stereo
              </div>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                disabled={audioUploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setAudioFile(f);
                }}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl h-9"
              onClick={() => setAudioModal(false)}
              disabled={audioUploading}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl h-9" disabled={audioUploading}>
              <Upload className="h-4 w-4 mr-1.5" />
              {audioUploading ? "Uploading…" : "Upload"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={challengeModal} onClose={() => setChallengeModal(false)} title="Create Challenge">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!chTitle.trim() || chDays < 1) return;
            await createChallenge({ title: chTitle, days: chDays });
            setChTitle("");
            setChDays(7);
            setChallengeModal(false);
            await fetchStats();
            setConfirmToast("Challenge created successfully.");
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Challenge Name</label>
            <input
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              placeholder="21 Days of Mindfulness"
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Duration (days)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={chDays}
              onChange={(e) => setChDays(parseInt(e.target.value || "1", 10))}
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="rounded-xl h-9" onClick={() => setChallengeModal(false)}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl h-9">
              <Trophy className="h-4 w-4 mr-1.5" /> Launch
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={postModal}
        onClose={() => setPostModal(false)}
        title={editingPostId ? "Edit Article" : "New Article"}
      >
        <form onSubmit={submitPost} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Title</label>
            <input
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="5 Ways to Calm an Anxious Mind"
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Category</label>
              <select
                value={postCategory}
                onChange={(e) => setPostCategory(e.target.value)}
                className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
              >
                {["Wellness", "Mindfulness", "Anxiety", "Sleep", "Self Love", "Productivity", "Community"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Author</label>
              <input
                value={postAuthor}
                onChange={(e) => setPostAuthor(e.target.value)}
                className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Read time (minutes)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={postReadMinutes}
                onChange={(e) => setPostReadMinutes(parseInt(e.target.value || "1", 10))}
                className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
              />
            </div>
            <label className="inline-flex items-center gap-2 pb-2.5 text-sm font-semibold text-brandText/70">
              <input
                type="checkbox"
                checked={postPublished}
                onChange={(e) => setPostPublished(e.target.checked)}
                className="h-4 w-4 rounded border-softLavender text-primaryPurple focus:ring-primaryPurple/30"
              />
              Publish immediately
            </label>
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Excerpt</label>
            <textarea
              rows={4}
              value={postExcerpt}
              onChange={(e) => setPostExcerpt(e.target.value)}
              placeholder="A short summary shown on the blog card."
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Article content</label>
            <textarea
              rows={10}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder="Write the full article. Separate paragraphs with a blank line."
              className="w-full rounded-xl border border-softLavender bg-offWhite px-3 py-2.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
            />
            <p className="mt-1 text-[11px] text-brandText/50">
              Blank lines create new paragraphs on the published article page.
            </p>
          </div>
          {postsError && (
            <p role="alert" className="text-xs text-red-600">
              {postsError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" className="rounded-xl h-9" onClick={() => setPostModal(false)}>
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl h-9" loading={postSaving}>
              {editingPostId ? "Save changes" : "Create post"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manage user role modal */}
      <Modal
        open={!!roleModal}
        onClose={() => setRoleModal(null)}
        title={roleModal ? `Manage ${roleModal.name}` : "Manage user"}
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-brandText/70 mb-1.5 block">Role</label>
            <div className="grid grid-cols-2 gap-2">
              {(["user", "admin"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={roleDraft === r}
                  onClick={() => setRoleDraft(r)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition-colors ${
                    roleDraft === r
                      ? "border-primaryPurple bg-primaryPurple/10 text-primaryPurple"
                      : "border-softLavender text-brandText/70 hover:bg-softLavender/60"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (roleModal) {
                  const { userId, name } = roleModal;
                  setRoleModal(null);
                  void removeUser(userId, name);
                }
              }}
              className="rounded-xl h-9 px-4 text-sm font-semibold text-red-600 border border-red-200 hover:bg-red-50"
            >
              Remove user
            </button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="rounded-xl h-9" onClick={() => setRoleModal(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="rounded-xl h-9"
                loading={roleSaving}
                disabled={!roleModal || roleDraft === roleModal.role}
                onClick={() => roleModal && void changeUserRole(roleModal.userId, roleDraft)}
              >
                Save role
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Invite user modal */}
      <Modal open={inviteModal} onClose={() => setInviteModal(false)} title="Invite a new member">
        <div className="space-y-4">
          <p className="text-sm text-brandText/70">
            Share this sign-up link with anyone you&apos;d like to invite to Mindora.
          </p>
          <div className="flex items-center gap-2 rounded-xl border border-softLavender bg-softLavender/30 px-3 py-2.5">
            <span className="flex-1 truncate text-sm text-brandText/80">
              {typeof window !== "undefined" ? `${window.location.origin}/signup` : "/signup"}
            </span>
            <button
              type="button"
              onClick={() => void copyInviteLink()}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-primaryPurple text-offWhite text-xs font-semibold px-3 py-1.5 hover:bg-deepPurple"
            >
              {linkCopied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {linkCopied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="flex justify-end pt-1">
            <Button type="button" className="rounded-xl h-9" onClick={() => setInviteModal(false)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>

      {/* Recent activity modal */}
      <Modal open={activityOpen} onClose={() => setActivityOpen(false)} title="Recent Activity">
        <ul className="space-y-3 max-h-[60vh] overflow-y-auto">
          {notifItems.length === 0 ? (
            <li className="text-sm text-brandText/50">You&apos;re all caught up.</li>
          ) : (
            notifItems.map((a) => (
              <li key={a.id} className="flex items-start gap-3">
                <ActivityIconTone icon={a.icon} tone={a.tone} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-brandText truncate">{a.title}</div>
                  <div className="text-xs text-brandText/60 truncate">{a.detail}</div>
                  <div className="text-[11px] text-brandText/40 mt-0.5">{a.time}</div>
                </div>
              </li>
            ))
          )}
        </ul>
      </Modal>

      {/* Confirm toast */}
      {confirmToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-3 rounded-2xl bg-brandText text-offWhite shadow-card border border-brandText/10 flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {confirmToast}
        </div>
      )}
    </div>
  );
}

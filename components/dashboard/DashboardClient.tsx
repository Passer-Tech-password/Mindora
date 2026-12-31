"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useAuth, type MindoraUser, type CommunityPostRecord, type DailyAffirmation as DailyAffirmationType, type SavedItemRecord, type AudioItem } from "@/components/auth/AuthContext";
import {
  LayoutDashboard,
  UserCircle2,
  Bookmark,
  History,
  Users2,
  Crown,
  Settings as SettingsIcon,
  LogOut,
  Search,
  Bell,
  ChevronDown,
  SmilePlus,
  Heart,
  Flame,
  Play,
  Sparkles,
  Headphones,
  ArrowRight,
  Quote,
  Share2,
  Share,
  BookmarkCheck,
  MoreHorizontal,
  MessageCircle,
  SkipBack,
  SkipForward,
  Volume2,
  ListPlus,
  Plus,
  Flower2,
  Menu,
  Check,
  Lock,
  X,
  CalendarCheck,
} from "lucide-react";
import { computeMoodStreak } from "@/lib/utils";
import type { MoodRecord } from "@/lib/firebase/functions";

/* ---------------- Nav ----------------- */

const SIDEBAR_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/profile", label: "My Profile", icon: UserCircle2 },
  { href: "/appointments", label: "Appointments", icon: CalendarCheck },
  { href: "/saved", label: "Saved Content", icon: Bookmark },
  { href: "/mood-history", label: "Mood History", icon: History },
  { href: "/community", label: "Community", icon: Users2 },
  { href: "/premium", label: "Premium", icon: Crown },
];

const MOODS = [
  { e: "😊", label: "Happy", bg: "#FEF3C7", ring: "#FACC15" },
  { e: "😌", label: "Calm", bg: "#E0E7FF", ring: "#6D3FE8" },
  { e: "😔", label: "Low", bg: "#EFF6FF", ring: "#93A6F1" },
  { e: "😟", label: "Anxious", bg: "#F3E8FF", ring: "#6D3FE8", active: true },
  { e: "😴", label: "Tired", bg: "#F3E8FF", ring: "#A78BFA" },
  { e: "😤", label: "Stressed", bg: "#FEE2E2", ring: "#F87171" },
];

/* How many tracks free members can preview before hitting the paywall.
   Configurable via NEXT_PUBLIC_FREE_TRACK_LIMIT (defaults to 2). */
const parsedFreeTrackLimit = Number(process.env.NEXT_PUBLIC_FREE_TRACK_LIMIT);
const FREE_TRACK_LIMIT =
  Number.isFinite(parsedFreeTrackLimit) && parsedFreeTrackLimit >= 0
    ? parsedFreeTrackLimit
    : 2;

type UpsellReason = "audio" | "saves" | "insights";

const UPSELL_COPY: Record<
  UpsellReason,
  {title: string; body: string; bullets: string[]}
> = {
  audio: {
    title: "Unlock the full audio library",
    body: `The free plan plays the first ${FREE_TRACK_LIMIT} tracks. Go Premium for unlimited sleep sounds, guided breathing, and calming sessions.`,
    bullets: [
      "Unlimited access to every track",
      "New calming sessions every week",
      "Ad-free listening and offline access",
    ],
  },
  saves: {
    title: "Save without limits",
    body: "You've hit the free plan's saved-items limit. Upgrade to Premium to keep everything you love in one place.",
    bullets: [
      "Unlimited saved affirmations, audio and articles",
      "Your collection synced across devices",
      "Ad-free, distraction-free experience",
    ],
  },
  insights: {
    title: "See the full picture",
    body: "Advanced mood insights — trends, patterns and streaks — are part of Premium.",
    bullets: [
      "Mood trends and emotional patterns",
      "Streaks and weekly progress tracking",
      "Personalised wellness insights",
    ],
  },
};

function isPremiumLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /premium|saved items|upgrade|limit/i.test(msg);
}

type UITrack = {
  id: string;
  label: string;
  icon: string;
  bg: string;
  title: string;
  sub: string;
  minutes: number;
  url?: string;
};

/* Default visuals used when the admin hasn't published any tracks yet, or when
   a track has no uploaded file. These are UI-only (no audio source). */
const AUDIO_ICONS: UITrack[] = [
  { id: "rain", label: "Rain", icon: "💧", bg: "linear-gradient(135deg,#3B1F6B,#5B3FA8)", title: "Rain Sounds", sub: "Deep relaxation", minutes: 10 },
  { id: "ocean", label: "Ocean", icon: "🌊", bg: "linear-gradient(135deg,#4B6BFF,#5B3FA8)", title: "Ocean Waves", sub: "Calm and steady", minutes: 12 },
  { id: "forest", label: "Forest", icon: "🌲", bg: "linear-gradient(135deg,#14532D,#1E6F5C)", title: "Forest Ambience", sub: "Focus and grounding", minutes: 15 },
  { id: "night", label: "Night", icon: "🌙", bg: "linear-gradient(135deg,#1a0f30,#3B1F6B)", title: "Night Sounds", sub: "Drift into sleep", minutes: 20 },
  { id: "breathing", label: "Breathing", icon: "🫧", bg: "linear-gradient(135deg,#5B3FA8,#8B5CF6)", title: "Guided Breathing", sub: "4-7-8 reset", minutes: 8 },
  { id: "piano", label: "Piano", icon: "🎵", bg: "linear-gradient(135deg,#6D3FE8,#C9B8F3)", title: "Soft Piano", sub: "Gentle meditation", minutes: 30 },
];

const AUDIO_CATEGORY_STYLE: Record<string, { icon: string; bg: string }> = {
  Sleep: { icon: "🌙", bg: "linear-gradient(135deg,#1a0f30,#3B1F6B)" },
  Nature: { icon: "🌲", bg: "linear-gradient(135deg,#14532D,#1E6F5C)" },
  Guided: { icon: "🫧", bg: "linear-gradient(135deg,#5B3FA8,#8B5CF6)" },
  Breathing: { icon: "🌬️", bg: "linear-gradient(135deg,#4B6BFF,#5B3FA8)" },
  Ambient: { icon: "🎵", bg: "linear-gradient(135deg,#6D3FE8,#C9B8F3)" },
  Piano: { icon: "🎹", bg: "linear-gradient(135deg,#6D3FE8,#C9B8F3)" },
};

/** Map an admin-published audio document into the player's track shape. */
function trackFromAudioItem(a: AudioItem): UITrack {
  const style = AUDIO_CATEGORY_STYLE[a.category] ?? AUDIO_CATEGORY_STYLE.Ambient;
  const minutes = Math.max(1, Math.round((a.durationSec || 240) / 60));
  return {
    id: a.id,
    label: a.title.split(/\s+/)[0] || "Track",
    icon: style.icon,
    bg: style.bg,
    title: a.title,
    sub: a.category,
    minutes,
    url: a.audioUrl ?? undefined,
  };
}

/* 4-7-8 breathing cycle used by the 2-minute reset */
const RESET_TOTAL_SECONDS = 120;
const BREATH_CYCLE_SECONDS = 19;

function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

const SAVED_TABS = ["Affirmations", "Audio", "Articles"] as const;

const FEED_TABS = ["Top", "Recent", "Following"] as const;

type SearchResult = {
  id: string;
  label: string;
  sub: string;
  href: string;
};

const SEARCH_INDEX: SearchResult[] = [
  { id: "dashboard", label: "Dashboard", sub: "Page", href: "/dashboard" },
  { id: "profile", label: "My Profile", sub: "Page", href: "/profile" },
  { id: "saved", label: "Saved Content", sub: "Page", href: "/saved" },
  { id: "mood-history", label: "Mood History", sub: "Page", href: "/mood-history" },
  { id: "community", label: "Community", sub: "Page", href: "/community" },
  { id: "premium", label: "Premium", sub: "Page", href: "/premium" },
  { id: "settings", label: "Settings", sub: "Page", href: "/settings" },
  { id: "features", label: "Features", sub: "Page", href: "/features" },
  { id: "how-it-works", label: "How It Works", sub: "Page", href: "/how-it-works" },
  { id: "about", label: "About", sub: "Page", href: "/about" },
  { id: "blog", label: "Blog", sub: "Page", href: "/blog" },
  { id: "careers", label: "Careers", sub: "Page", href: "/careers" },
  { id: "contact", label: "Contact", sub: "Page", href: "/contact" },
  { id: "help-center", label: "Help Center", sub: "Page", href: "/help-center" },
];

/* ------------- Greeting helper ------------- */
function greetingFor(fullName: string) {
  const first = fullName.split(" ")[0] ?? "Friend";
  const hour =
    typeof window !== "undefined" ? new Date().getHours() : 9;
  if (hour < 12) return { phrase: "Good morning", emoji: "👋" };
  if (hour < 18) return { phrase: "Good afternoon", emoji: "☀️" };
  return { phrase: "Good evening", emoji: "🌙" };
}

/* =========================================================
    MAIN
========================================================= */

export function DashboardClient() {
  const {
    user,
    logout,
    updateProfile,
    saveMoodCheckIn,
    getMoodHistory,
    getDailyAffirmation,
    toggleSavedItem,
    getSavedItems,
    listCommunityPosts,
    likePost,
    createCommunityPost,
    listAudios,
    refreshProfile,
    openBillingPortal,
  } = useAuth();
  const router = useRouter();

  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);
  const [activeTabSaved, setActiveTabSaved] =
    React.useState<(typeof SAVED_TABS)[number]>("Affirmations");
  const [feedTab, setFeedTab] =
    React.useState<(typeof FEED_TABS)[number]>("Top");
  const [moodPicked, setMoodPicked] = React.useState<string | null>(null);
  const [likedPosts, setLikedPosts] = React.useState<Record<string, boolean>>({});
  const [postLikeCounts, setPostLikeCounts] = React.useState<Record<string, number>>({});
  const [savedSaved, setSavedSaved] = React.useState<Record<number, boolean>>({});
  const [likedAffirmation, setLikedAffirmation] = React.useState(false);
  const [savedAffirmation, setSavedAffirmation] = React.useState(false);
  const [audioPlaying, setAudioPlaying] = React.useState(false);
  const [affirmationPlaying, setAffirmationPlaying] = React.useState(false);
  const [audioTime, setAudioTime] = React.useState(0);
  const [audioDuration, setAudioDuration] = React.useState(0);
  const [volume, setVolume] = React.useState(70);
  const [activeAudioIdx, setActiveAudioIdx] = React.useState(0);
  const [audioPlaylistOpen, setAudioPlaylistOpen] = React.useState(false);
  const [tracks, setTracks] = React.useState<UITrack[]>(AUDIO_ICONS);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notificationsRead, setNotificationsRead] = React.useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);
  const [billingNotice, setBillingNotice] = React.useState<string | null>(null);
  const [upsell, setUpsell] = React.useState<UpsellReason | null>(null);

  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetRunning, setResetRunning] = React.useState(false);
  const [resetElapsed, setResetElapsed] = React.useState(0);

  const audioSectionRef = React.useRef<HTMLElement | null>(null);
  const affirmationSectionRef = React.useRef<HTMLElement | null>(null);

  const [dailyAffirmation, setDailyAffirmation] =
    React.useState<DailyAffirmationType | null>(null);
  const [communityPosts, setCommunityPosts] = React.useState<CommunityPostRecord[]>([]);
  const [savedItems, setSavedItems] = React.useState<SavedItemRecord[]>([]);
  const [moodHistory, setMoodHistory] = React.useState<MoodRecord[]>([]);

  const [newPostOpen, setNewPostOpen] = React.useState(false);
  const [newPostContent, setNewPostContent] = React.useState("");
  const [newPostCategory, setNewPostCategory] = React.useState("Daily Wins");
  const [newPostSubmitting, setNewPostSubmitting] = React.useState(false);
  const [postActionError, setPostActionError] = React.useState<string | null>(null);

  const POST_CATEGORIES = [
    "Daily Wins",
    "Self Love",
    "Anxiety Support",
    "Mindfulness",
    "Gratitude",
    "General",
  ] as const;

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSidebarOpen(false);
      setNotifOpen(false);
      setProfileMenuOpen(false);
      setAudioPlaylistOpen(false);
      setResetOpen(false);
      setResetRunning(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  /* ------- Calming audio: real <audio> playback ------- */
  const currentTrack = tracks[Math.min(activeAudioIdx, tracks.length - 1)] ?? tracks[0];
  const hasAudioUrl = Boolean(currentTrack?.url);
  const audioProgress =
    audioDuration > 0 ? Math.min(100, (audioTime / audioDuration) * 100) : 0;

  /* Premium gating: free members can preview a limited number of tracks. */
  const isPremium = user?.plan === "premium";
  const isTrackLocked = (idx: number) => !isPremium && idx >= FREE_TRACK_LIMIT;

  /* Real check-in streak and last 7 days for the member */
  const { streak: moodStreak, week: moodWeek } = React.useMemo(
    () => computeMoodStreak(moodHistory),
    [moodHistory]
  );

  /* Keep the element volume in sync with the slider */
  React.useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume / 100;
  }, [volume]);

  /* Play / pause the active track, and switch sources when the track changes */
  React.useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (audioPlaying && currentTrack?.url) {
      const p = el.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => setAudioPlaying(false));
      }
    } else {
      el.pause();
    }
  }, [audioPlaying, activeAudioIdx, currentTrack?.url]);

  /* Drive the 2-minute reset countdown */
  React.useEffect(() => {
    if (!resetRunning) return;
    const id = window.setInterval(() => {
      setResetElapsed((s) => {
        if (s + 1 >= RESET_TOTAL_SECONDS) {
          setResetRunning(false);
          return RESET_TOTAL_SECONDS;
        }
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [resetRunning]);

  /* Load initial dynamic data from backend */
  React.useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const [aff, posts, saved, moods, audios] = await Promise.all([
          getDailyAffirmation().catch(() => null),
          listCommunityPosts({limit: 12}).catch(() => []),
          getSavedItems({limit: 100}).catch(() => []),
          getMoodHistory({limit: 60}).catch(() => []),
          listAudios(true).catch(() => []),
        ]);
        if (!active) return;
        if (audios.length) {
          setTracks(audios.map(trackFromAudioItem));
          setActiveAudioIdx(0);
        }
        if (aff) {
          setDailyAffirmation(aff);
          const alreadySaved = saved.some(
            (s) => s.kind === "affirmation" && s.refId === aff.id
          );
          setSavedAffirmation(alreadySaved);
        }
        if (posts.length) setCommunityPosts(posts);
        if (saved.length) setSavedItems(saved);
        setMoodHistory(moods);
        if (moods.length && moods[0]) {
          setMoodPicked(moods[0].label);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, [
    user,
    getDailyAffirmation,
    listCommunityPosts,
    getSavedItems,
    getMoodHistory,
    listAudios,
  ]);

  /* When saved tab changes, re-filter to ensure fresh data */
  React.useEffect(() => {
    if (!user) return;
    let active = true;
    (async () => {
      try {
        const kind =
          activeTabSaved === "Affirmations"
            ? "affirmation"
            : activeTabSaved === "Audio"
              ? "audio"
              : "article";
        const list = await getSavedItems({kind, limit: 50});
        if (active) setSavedItems(list);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, [activeTabSaved, user, getSavedItems]);

  const pathname = usePathname();

  const searchResults = React.useMemo<SearchResult[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pages = SEARCH_INDEX.filter((item) =>
      `${item.label} ${item.sub}`.toLowerCase().includes(q)
    );
    const saved = savedItems
      .filter((item) => (item.title ?? "").toLowerCase().includes(q))
      .slice(0, 4)
      .map((item) => ({
        id: `saved-${item.id}`,
        label: item.title,
        sub: "Saved content",
        href: "/saved",
      }));
    const posts = communityPosts
      .filter((post) => (post.content ?? "").toLowerCase().includes(q))
      .slice(0, 4)
      .map((post) => ({
        id: `post-${post.id}`,
        label: post.content.slice(0, 56),
        sub: "Community post",
        href: "/community",
      }));
    return [...pages, ...saved, ...posts].slice(0, 8);
  }, [searchQuery, savedItems, communityPosts]);

  const notifications = React.useMemo(() => {
    const items: { id: string; title: string; body: string; href: string }[] = [];

    const checkedInToday = moodWeek.length > 0 && moodWeek[moodWeek.length - 1].done;
    if (!checkedInToday) {
      items.push({
        id: "streak",
        title: moodStreak > 0 ? "Keep your streak alive" : "Start a new streak today",
        body:
          moodStreak > 0
            ? `You're on a ${moodStreak}-day streak. Check in today to keep it going.`
            : "Log how you're feeling today and begin your check-in streak.",
        href: "/mood-history",
      });
    } else if (moodStreak >= 3) {
      items.push({
        id: "streak",
        title: `${moodStreak} days strong`,
        body: "You've checked in today — your streak is safe. See your progress.",
        href: "/mood-history",
      });
    }

    if (dailyAffirmation) {
      items.push({
        id: "affirmation",
        title: "Your daily affirmation is ready",
        body: dailyAffirmation.text,
        href: "/dashboard",
      });
    }

    if (savedItems.length > 0) {
      items.push({
        id: "saved",
        title: "Revisit your saved content",
        body: `${savedItems.length} saved ${
          savedItems.length === 1 ? "item is" : "items are"
        } waiting in your library.`,
        href: "/saved",
      });
    }

    if (communityPosts.length > 0) {
      items.push({
        id: "community",
        title: "The community is active",
        body: `${communityPosts.length} ${
          communityPosts.length === 1 ? "post is" : "posts are"
        } waiting in the community feed.`,
        href: "/community",
      });
    }

    return items;
  }, [moodStreak, moodWeek, dailyAffirmation, savedItems.length, communityPosts.length]);

  const visiblePosts = React.useMemo(() => {
    const list = [...communityPosts];
    if (feedTab === "Top") {
      return list.sort((a, b) => b.likesCount - a.likesCount);
    }
    if (feedTab === "Recent") {
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return list.filter((post) => post.authorId === user?.id);
  }, [communityPosts, feedTab, user?.id]);

  /* After a successful Stripe checkout, refresh the plan and confirm it. */
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "success") return;
    void refreshProfile();
    setBillingNotice("Welcome to Premium! Your subscription is now active.");
    window.history.replaceState(null, "", window.location.pathname);
    const timer = window.setTimeout(() => setBillingNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [refreshProfile]);

  const greeting = user ? greetingFor(user.fullName) : greetingFor("Friend");

  if (!user) return null;

  const onLogout = async () => {
    await logout();
    router.push("/login");
  };

  const onMoodPick = async (m: { e: string; label: string }) => {
    setMoodPicked(m.label);
    try {
      await saveMoodCheckIn({label: m.label, emoji: m.e});
    } catch {
      /* ignore - state already optimistic */
    }
  };

  const onToggleDailyAffirmationSaved = async () => {
    if (!dailyAffirmation) {
      setSavedAffirmation((s) => !s);
      return;
    }
    const next = !savedAffirmation;
    setSavedAffirmation(next);
    try {
      await toggleSavedItem({
        kind: "affirmation",
        refId: dailyAffirmation.id,
        title: dailyAffirmation.text.slice(0, 80),
        category: dailyAffirmation.category,
        gradient:
          "linear-gradient(150deg,#C7D2FE 0%,#818CF8 25%,#7C3AED 55%,#24143D 100%)",
      });
      /* refresh saved list if in affirmations tab */
      if (activeTabSaved === "Affirmations") {
        const list = await getSavedItems({kind: "affirmation", limit: 50});
        setSavedItems(list);
      }
    } catch (err) {
      setSavedAffirmation((s) => !s); /* revert on failure */
      if (isPremiumLimitError(err)) setUpsell("saves");
    }
  };

  const onToggleSavedItem = async (i: number, kind: "affirmation" | "audio" | "article", refId: string, title: string) => {
    const currentlySaved = savedSaved[i];
    setSavedSaved((s) => ({...s, [i]: !s[i]}));
    try {
      await toggleSavedItem({
        kind,
        refId,
        title,
      });
      const list = await getSavedItems({kind, limit: 50});
      setSavedItems(list);
    } catch (err) {
      setSavedSaved((s) => ({...s, [i]: currentlySaved}));
      if (isPremiumLimitError(err)) setUpsell("saves");
    }
  };

  const onToggleLikePost = async (postId: string, baseLikes: number) => {
    const wasLiked = !!likedPosts[postId];
    const nextLiked = !wasLiked;
    const nextCount = Math.max(0, baseLikes + (nextLiked ? 1 : -1));
    setPostActionError(null);
    setLikedPosts((s) => ({...s, [postId]: nextLiked}));
    setPostLikeCounts((s) => ({...s, [postId]: nextCount}));
    try {
      const res = await likePost(postId);
      setLikedPosts((s) => ({...s, [postId]: res.liked}));
      setPostLikeCounts((s) => ({...s, [postId]: res.likesCount}));
    } catch (err) {
      setLikedPosts((s) => ({...s, [postId]: wasLiked}));
      setPostLikeCounts((s) => ({...s, [postId]: baseLikes}));
      setPostActionError(
        err instanceof Error ? err.message : "Unable to update this post right now."
      );
    }
  };

  const onCreateNewPost = async () => {
    if (!newPostContent.trim() || newPostSubmitting) return;
    setNewPostSubmitting(true);
    setPostActionError(null);
    try {
      const created = await createCommunityPost({
        category: newPostCategory,
        content: newPostContent.trim(),
      });
      setCommunityPosts((prev) => [created, ...prev]);
      setNewPostOpen(false);
      setNewPostContent("");
      setNewPostCategory("Daily Wins");
    } catch (err) {
      /* keep the modal open so the member can retry, but say why it failed */
      setPostActionError(
        err instanceof Error ? err.message : "Unable to publish your post right now."
      );
    } finally {
      setNewPostSubmitting(false);
    }
  };

  const onSharePost = async (postId: string, content: string) => {
    if (typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/community#${postId}`;
    setPostActionError(null);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: "Mindora Community", text: content, url: shareUrl });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        return;
      }
      setPostActionError("Sharing isn't supported in this browser.");
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  const onShareAffirmation = async () => {
    if (typeof window === "undefined") return;
    const text = dailyAffirmation?.text ?? "You are doing better than you think.";
    const shareUrl = `${window.location.origin}/dashboard`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: "Mindora Daily Affirmation",
          text,
          url: shareUrl,
        });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} — ${shareUrl}`);
      }
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  const selectAudioTrack = (idx: number) => {
    if (isTrackLocked(idx)) {
      setUpsell("audio");
      return;
    }
    setActiveAudioIdx(idx);
    setAudioTime(0);
    setAudioDuration(0);
    setAudioPlaying(true);
  };

  const toggleAudioPlay = () => {
    if (!hasAudioUrl) return;
    setAudioPlaying((p) => !p);
  };

  const onPrevTrack = () => {
    selectAudioTrack((activeAudioIdx - 1 + tracks.length) % tracks.length);
  };

  const onNextTrack = () => {
    selectAudioTrack((activeAudioIdx + 1) % tracks.length);
  };

  const onSeekAudio = (clientX: number, trackEl: HTMLElement) => {
    const el = audioRef.current;
    if (!el || !audioDuration) return;
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    el.currentTime = ratio * audioDuration;
    setAudioTime(ratio * audioDuration);
  };

  const openReset = () => {
    setResetElapsed(0);
    setResetRunning(true);
    setResetOpen(true);
  };

  const onQuickAction = (title: string) => {
    switch (title) {
      case "Explore Audio":
        audioSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "Browse Affirmations":
        affirmationSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "Join Community":
        router.push("/community");
        break;
      case "Upgrade to Premium":
        router.push("/premium");
        break;
    }
  };

  const resetRemaining = Math.max(0, RESET_TOTAL_SECONDS - resetElapsed);
  const resetComplete = resetElapsed >= RESET_TOTAL_SECONDS;
  const breathPhase = (() => {
    const t = resetElapsed % BREATH_CYCLE_SECONDS;
    if (t < 4) return { label: "Breathe in", scale: 1.25, dur: 4 };
    if (t < 11) return { label: "Hold", scale: 1.25, dur: 7 };
    return { label: "Breathe out", scale: 0.75, dur: 8 };
  })();

  const categoryColorFor = (cat: string) => {
    switch (cat) {
      case "Daily Wins":
        return "bg-lavender/40 text-primaryPurple border-lavender";
      case "Self Love":
        return "bg-pink-100/60 text-pink-600 border-pink-200/60";
      case "Anxiety Support":
        return "bg-blue-100/60 text-blue-600 border-blue-200/60";
      case "Mindfulness":
        return "bg-emerald-100/60 text-emerald-600 border-emerald-200/60";
      case "Gratitude":
        return "bg-amber-100/60 text-amber-600 border-amber-200/60";
      default:
        return "bg-softLavender/70 text-brightPurple border-lavender/60";
    }
  };

  const formatTimeAgo = (ts: unknown) => {
    try {
      const ms =
        typeof ts === "number"
          ? ts
          : typeof ts === "string"
            ? Date.parse(ts)
            : ts && typeof ts === "object" && "toDate" in ts
              ? (ts as { toDate: () => Date }).toDate().getTime()
              : Date.now() - 2 * 60 * 60 * 1000;
      const diff = Math.max(0, Date.now() - ms);
      const m = Math.floor(diff / 60000);
      if (m < 1) return "just now";
      if (m < 60) return `${m}m ago`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}h ago`;
      const d = Math.floor(h / 24);
      return `${d}d ago`;
    } catch {
      return "2h ago";
    }
  };

  return (
    <div className="min-h-screen flex bg-softLavender/30">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-deepPurple/20 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 z-40 h-[100dvh] w-72 max-w-[85vw] shrink-0 bg-white/95 backdrop-blur-md border-r border-lavender/50 flex flex-col transition-transform duration-300 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex items-center justify-between px-6 py-6 border-b border-lavender/40">
          <Link href="/" className="flex items-center gap-2">
            <div
              aria-hidden
              className="h-9 w-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-primaryPurple to-brightPurple"
            >
              <Flower2 className="h-5 w-5 text-offWhite" strokeWidth={2.2} />
            </div>
            <div className="leading-tight">
              <div className="text-base font-bold text-brandText">Mindora</div>
              <div className="text-[10px] text-brandSecondaryText tracking-widest uppercase">
                Elevate Your Mind Daily
              </div>
            </div>
          </Link>
          <button
            type="button"
            aria-label="Close sidebar"
            className="lg:hidden h-9 w-9 rounded-xl border border-lavender/60 flex items-center justify-center text-brandSecondaryText hover:text-brandText"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 px-4 py-5 space-y-1 overflow-y-auto">
          {SIDEBAR_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brightPurple/10 text-brightPurple"
                    : "text-brandSecondaryText hover:text-brandText hover:bg-softLavender/60"
                }`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon className="h-5 w-5" />
                {label}
              </Link>
            );
          })}

          <div className="my-5 border-t border-lavender/40" />

          <Link
            href="/settings"
            className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-brandSecondaryText hover:text-brandText hover:bg-softLavender/60"
            onClick={() => setSidebarOpen(false)}
          >
            <SettingsIcon className="h-5 w-5" />
            Settings
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium text-brandSecondaryText hover:text-red-500 hover:bg-red-50/60"
          >
            <LogOut className="h-5 w-5" />
            Log Out
          </button>
        </nav>

        <div className="p-5 pt-3">
          <div className="rounded-3xl p-5 text-center bg-gradient-to-b from-softLavender to-lavender">
            <svg viewBox="0 0 120 100" className="w-full h-20 mb-1" aria-hidden>
              <defs>
                <radialGradient id="lg" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(60 30) rotate(90) scale(40 60)">
                  <stop stopColor="#6D3FE8" stopOpacity="0.25" />
                  <stop offset="1" stopColor="#C9B8F3" stopOpacity="0" />
                </radialGradient>
              </defs>
              <ellipse cx="60" cy="54" rx="46" ry="26" fill="url(#lg)" />
              <path d="M60 76 L32 60 C 24 46 32 30 50 30 C 56 24 68 24 74 30 C 92 30 100 46 92 60 L60 76Z" fill="#5B3FA8" opacity="0.9" />
              <path d="M60 68 L44 58 C 40 52 44 44 54 44 C 58 40 66 40 70 44 C 80 44 84 52 80 58 L60 68Z" fill="#6D3FE8" />
              <path d="M60 62 L50 54 C 48 50 50 46 56 46 C 58 44 66 44 68 46 C 74 46 76 50 74 54 L60 62Z" fill="#8B5CF6" />
              <circle cx="52" cy="50" r="1.4" fill="#D9B86C" />
              <circle cx="72" cy="50" r="1.4" fill="#D9B86C" />
            </svg>
            <div className="text-[13px] font-semibold text-brandText leading-tight">
              A calmer mind builds a brighter future.
            </div>
            <div className="h-1.5 w-4 mx-auto mt-3 rounded-full bg-brightPurple/70" />
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="min-w-0 flex-1 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 bg-offWhite/85 backdrop-blur-md border-b border-lavender/40">
          <div className="flex items-center gap-2 px-3 py-4 sm:gap-3 sm:px-6 lg:px-10">
            <button
              type="button"
              aria-label="Open sidebar"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden h-10 w-10 shrink-0 rounded-2xl border border-lavender/60 bg-white flex items-center justify-center text-brandSecondaryText"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative min-w-0 flex-1 max-w-xl">
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-brandSecondaryText/70">
                <Search className="h-4 w-4" />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 150)}
                aria-label="Search Mindora"
                placeholder="Search Mindora"
                className="block w-full h-11 rounded-2xl border border-lavender/50 bg-white pl-10 pr-3 text-sm text-brandText placeholder:text-brandSecondaryText/50 focus:border-brightPurple focus:outline-none focus:ring-2 focus:ring-brightPurple/20 transition-all sm:pl-11 sm:pr-11"
              />
              <span
                aria-hidden
                className="absolute inset-y-0 right-2 my-1.5 hidden h-auto w-9 rounded-xl bg-lavender text-brandSecondaryText/70 sm:flex items-center justify-center"
              >
                <Search className="h-4 w-4" />
              </span>
              {searchFocused && searchQuery.trim() !== "" && (
                <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 min-w-[15rem] rounded-2xl border border-lavender/60 bg-white shadow-card overflow-hidden">
                  {searchResults.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-brandSecondaryText">
                      No results for &ldquo;{searchQuery.trim()}&rdquo;.
                    </p>
                  ) : (
                    <ul className="max-h-80 overflow-y-auto py-1">
                      {searchResults.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchQuery("");
                              setSearchFocused(false);
                              router.push(r.href);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-softLavender/70 transition"
                          >
                            <span className="h-8 w-8 rounded-xl bg-softLavender text-brightPurple flex items-center justify-center shrink-0">
                              <Search className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-semibold text-brandText truncate">
                                {r.label}
                              </span>
                              <span className="block text-[11px] text-brandSecondaryText">
                                {r.sub}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setNotificationsRead(true);
                  setProfileMenuOpen(false);
                }}
                className="relative h-11 w-11 rounded-2xl border border-lavender/50 bg-white flex items-center justify-center text-brandSecondaryText hover:text-brandText transition"
              >
                <Bell className="h-5 w-5" />
                {!notificationsRead && notifications.length > 0 && (
                  <span className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
                )}
              </button>
              {notifOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close notifications"
                    onClick={() => setNotifOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <div className="fixed inset-x-3 top-20 z-40 rounded-2xl border border-lavender/60 bg-white shadow-card overflow-hidden sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-80">
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-lavender/40">
                      <span className="text-sm font-semibold text-brandText">
                        Notifications
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotificationsRead(true)}
                        className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-brightPurple hover:text-primaryPurple"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    </div>
                    <ul className="max-h-[60vh] overflow-y-auto py-1 sm:max-h-80">
                      {notifications.length === 0 ? (
                        <li className="px-4 py-6 text-center text-[13px] text-brandSecondaryText">
                          You&apos;re all caught up.
                        </li>
                      ) : (
                        notifications.map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                router.push(n.href);
                              }}
                              className="w-full text-left px-4 py-3 hover:bg-softLavender/70 transition"
                            >
                              <span className="block text-[13px] font-semibold text-brandText">
                                {n.title}
                              </span>
                              <span className="mt-0.5 block text-[12px] text-brandSecondaryText leading-snug">
                                {n.body}
                              </span>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Profile menu"
                aria-expanded={profileMenuOpen}
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-2xl border border-lavender/50 bg-white py-1 pl-1 pr-3 h-11 hover:bg-softLavender transition-colors"
              >
                <div className="h-9 w-9 rounded-xl overflow-hidden ring-2 ring-lavender/50 bg-lavender">
                  {user.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.fullName}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display =
                          "none";
                      }}
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center">
                      <UserCircle2 className="h-6 w-6 text-brightPurple" />
                    </div>
                  )}
                </div>
                <ChevronDown className="hidden h-4 w-4 text-brandSecondaryText sm:block" />
              </button>
              {profileMenuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close profile menu"
                    onClick={() => setProfileMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <div className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-60 max-w-[85vw] rounded-2xl border border-lavender/60 bg-white shadow-card overflow-hidden">
                    <div className="px-4 py-3 border-b border-lavender/40">
                      <div className="text-[13px] font-semibold text-brandText truncate">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-brandSecondaryText truncate">
                        {user.email}
                      </div>
                    </div>
                    <div className="py-1">
                      {[
                        { href: "/profile", label: "My Profile", icon: UserCircle2 },
                        { href: "/saved", label: "Saved Content", icon: Bookmark },
                        { href: "/settings", label: "Settings", icon: SettingsIcon },
                      ].map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-3 px-4 py-2.5 text-[13px] font-medium text-brandText hover:bg-softLavender/70 transition"
                        >
                          <Icon className="h-4 w-4 text-brandSecondaryText" />
                          {label}
                        </Link>
                      ))}
                    </div>
                    <div className="border-t border-lavender/40 py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          void onLogout();
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-[13px] font-medium text-red-500 hover:bg-red-50/70 transition"
                      >
                        <LogOut className="h-4 w-4" />
                        Log Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          {billingNotice && (
            <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-300/60 bg-emerald-50 px-5 py-3.5 text-sm font-medium text-emerald-800 shadow-card">
              <Check className="h-5 w-5 shrink-0" />
              <span>{billingNotice}</span>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setBillingNotice(null)}
                className="ml-auto text-emerald-700 transition-colors hover:text-emerald-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {/* Hero Banner */}
          <section className="relative rounded-[2rem] overflow-hidden p-5 sm:p-6 md:p-10 mb-6 lg:mb-8">
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-r from-softLavender via-indigo-100 to-violet-200"
            />
            <svg
              viewBox="0 0 800 220"
              aria-hidden
              className="absolute inset-0 w-full h-full"
              preserveAspectRatio="none"
            >
              <g opacity="0.95">
                <path d="M0,150 L80,110 L140,130 L200,90 L260,120 L320,80 L380,110 L440,95 L500,130 L560,100 L620,125 L680,95 L740,120 L800,100 L800,220 L0,220 Z" fill="#DDD6FE" opacity="0.6" />
                <path d="M0,170 L80,150 L150,165 L220,140 L300,160 L370,140 L430,160 L500,145 L560,170 L630,150 L700,170 L760,155 L800,170 L800,220 L0,220 Z" fill="#C7D2FE" opacity="0.75" />
                <path d="M0,190 L90,178 L170,190 L250,172 L330,190 L410,175 L500,192 L580,170 L660,190 L740,180 L800,195 L800,220 L0,220 Z" fill="#A78BFA" opacity="0.75" />
              </g>
              <g opacity="0.7">
                <path d="M0,200 L90,196 L170,200 L250,192 L330,200 L410,194 L500,200 L580,192 L660,200 L740,196 L800,202 L800,220 L0,220 Z" fill="#5B3FA8" />
              </g>
              <g>
                <path d="M640 34 L648 42 L660 44 L650 52 L652 64 L640 58 L628 64 L630 52 L620 44 L632 42 Z" fill="#24143D" />
                <path d="M680 28 Q684 34 690 34 Q684 38 684 44 Q680 38 674 38 Q676 34 680 28Z" fill="#24143D" />
              </g>
            </svg>
            <div
              aria-hidden
              className="absolute top-0 left-1/2 h-40 w-80 -translate-x-1/2 rounded-full bg-white/40 blur-3xl"
            />
            <div className="relative max-w-2xl">
              <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-semibold tracking-tight text-brandText">
                {greeting.phrase}, {user.firstName}! {greeting.emoji}
              </h1>
              <p className="mt-2 md:mt-3 text-sm md:text-base text-brandSecondaryText/90">
                Take a moment for yourself. You&apos;re doing great.
              </p>
            </div>
            <div
              aria-hidden
              className="hidden md:block absolute right-6 md:right-10 top-6 md:top-10 max-w-[220px]"
            >
              <svg viewBox="0 0 220 80" className="w-full h-auto">
                <text
                  x="0"
                  y="30"
                  fontSize="20"
                  fontFamily="'Dancing Script', cursive, 'Brush Script MT', serif"
                  fill="#5B3FA8"
                  fontStyle="italic"
                  opacity="0.9"
                >
                  Small steps
                </text>
                <text
                  x="44"
                  y="58"
                  fontSize="20"
                  fontFamily="'Dancing Script', cursive, 'Brush Script MT', serif"
                  fill="#6D3FE8"
                  fontStyle="italic"
                  opacity="0.9"
                >
                  make big changes
                </text>
                <text x="170" y="46" fontSize="20" fill="#D946EF" opacity="0.8">
                  ♡
                </text>
              </svg>
            </div>
          </section>

          {/* Grid: left main widgets + right sidebar */}
          <div className="grid gap-6 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* LEFT COLUMN */}
            <div className="flex flex-col space-y-6 lg:space-y-8">
              {/* Mood Check-in + Daily Affirmation + 14 Day Streak row */}
              <div className="grid gap-6 md:grid-cols-2">
                {/* MOOD */}
                <section className="rounded-3xl bg-white border border-lavender/50 shadow-card p-5 md:p-6">
                  <div className="flex items-start justify-between mb-5">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-2xl bg-softLavender flex items-center justify-center text-brightPurple">
                        <SmilePlus className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-brandText tracking-tight">
                          Mood Check-in
                        </h3>
                        <p className="text-[13px] text-brandSecondaryText -mt-0.5">
                          How are you feeling right now?
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 md:gap-3">
                    {MOODS.map((m) => {
                      const picked = moodPicked === m.label || (!moodPicked && !!m.active);
                      return (
                        <button
                          key={m.label}
                          type="button"
                          onClick={() => onMoodPick(m)}
                          className={`group flex flex-col items-center gap-2 rounded-2xl py-3 px-1 border transition-colors ${
                            picked
                              ? "border-brightPurple bg-brightPurple/10 shadow-card"
                              : "border-transparent hover:bg-softLavender/60"
                          }`}
                          style={
                            picked
                              ? { boxShadow: `0 0 0 2px ${m.ring}55` }
                              : undefined
                          }
                          aria-label={`Pick ${m.label} mood`}
                        >
                          <div
                            className="aspect-square w-full max-w-[2.75rem] rounded-2xl flex items-center justify-center text-xl md:max-w-[3rem]"
                            style={{ backgroundColor: m.bg }}
                          >
                            {m.e}
                          </div>
                          <span className="text-[11px] font-medium text-brandText">
                            {m.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="mt-5 rounded-2xl p-5 relative overflow-hidden"
                    style={{
                      background:
                        "linear-gradient(120deg,#F3EDFF 0%,#E0E7FF 55%,#F5F3FF 100%)",
                    }}
                  >
                    <div className="pointer-events-none absolute right-0 -bottom-1 w-28 h-28 opacity-60">
                      <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
                        <g fill="#6D3FE8" opacity="0.55">
                          <path d="M50 10 C 58 20 62 28 56 38 C 66 40 72 48 64 56 C 74 60 82 70 72 80 C 78 88 70 96 60 92 L 50 98 L 40 92 C 30 96 22 88 28 80 C 18 70 26 60 36 56 C 28 48 34 40 44 38 C 38 28 42 20 50 10 Z" />
                          <ellipse cx="50" cy="58" rx="18" ry="14" fill="#C9B8F3" />
                          <path d="M32 62 C 40 72 60 72 68 62" stroke="#5B3FA8" strokeWidth="2.5" strokeLinecap="round" fill="none" />
                        </g>
                      </svg>
                    </div>
                    <div className="relative">
                      <div className="flex items-center gap-2">
                        <Flower2 className="h-4 w-4 text-brightPurple" />
                        <h4 className="font-semibold text-brandText">
                          Feeling anxious?
                        </h4>
                      </div>
                      <p className="mt-1 text-[13px] text-brandSecondaryText leading-snug">
                        Take a breath. You&apos;re allowed to slow down.
                      </p>
                      <button
                        type="button"
                        onClick={openReset}
                        className="mt-4 inline-flex items-center gap-2 rounded-full bg-brightPurple text-offWhite text-sm font-medium px-4 py-2 hover:bg-primaryPurple transition"
                      >
                        Start a 2-Minute Reset
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </section>

                {/* DAILY AFFIRMATION */}
                <section
                  ref={affirmationSectionRef}
                  className="relative rounded-3xl overflow-hidden shadow-card border border-white/40 p-5 md:p-6 text-offWhite"
                  style={{
                    background:
                      "linear-gradient(150deg,#C7D2FE 0%,#818CF8 25%,#7C3AED 55%,#24143D 100%)",
                  }}
                >
                  <div
                    aria-hidden
                    className="absolute inset-0 opacity-80"
                    style={{
                      background:
                        "radial-gradient(circle at 70% 20%, rgba(251,191,36,0.25), transparent 45%), radial-gradient(circle at 30% 30%, rgba(253,224,71,0.35), transparent 40%)",
                    }}
                  />
                  <svg
                    viewBox="0 0 500 340"
                    aria-hidden
                    className="absolute inset-0 w-full h-full"
                    preserveAspectRatio="none"
                  >
                    <g opacity="0.95">
                      <path d="M0,200 L60,170 L110,190 L170,150 L220,180 L280,140 L340,170 L400,160 L460,190 L500,170 L500,340 L0,340 Z" fill="#5B3FA8" opacity="0.55" />
                      <path d="M0,240 L70,215 L140,230 L210,200 L270,230 L340,205 L400,230 L460,215 L500,232 L500,340 L0,340 Z" fill="#3B1F6B" opacity="0.7" />
                      <path d="M0,280 L80,262 L160,280 L240,258 L320,280 L400,260 L500,285 L500,340 L0,340 Z" fill="#1a0f30" opacity="0.9" />
                    </g>
                  </svg>
                  <div className="relative flex items-start justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="h-9 w-9 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center">
                        <Sparkles className="h-4 w-4 text-softGold" />
                      </div>
                      <span className="font-semibold tracking-wider text-[13px]">
                        Daily Affirmation
                      </span>
                    </div>
                    <span className="text-[11px] bg-white/15 border border-white/20 rounded-full px-3 py-1 backdrop-blur-sm">
                      Today
                    </span>
                  </div>

                  <div className="relative py-6 md:py-8 text-center px-2 md:px-6">
                    <div className="absolute left-1/2 top-0 -translate-x-1/2 opacity-80">
                      <Quote className="h-7 w-7 text-softGold/80" />
                    </div>
                    <blockquote className="text-xl sm:text-2xl md:text-3xl font-semibold tracking-tight leading-tight max-w-md mx-auto">
                      &ldquo;{dailyAffirmation?.text ?? "You are doing better than you think."}&rdquo;
                    </blockquote>
                    {dailyAffirmation?.category ? (
                      <div className="mt-4 inline-flex items-center rounded-full bg-white/15 border border-white/20 px-3 py-1 text-[11px] backdrop-blur-sm">
                        {dailyAffirmation.category}
                      </div>
                    ) : null}
                  </div>

                  <div className="relative flex items-center justify-between mt-2 md:mt-4 gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="flex items-center gap-2 rounded-full bg-white/95 text-deepPurple font-semibold text-sm px-4 py-2.5 hover:bg-white transition shadow-card"
                        onClick={() => setAffirmationPlaying((p) => !p)}
                        aria-label={affirmationPlaying ? "Pause affirmation" : "Play affirmation"}
                      >
                        <span className="h-6 w-6 rounded-full bg-brightPurple text-offWhite flex items-center justify-center">
                          <Play className="h-3 w-3 ml-0.5" fill="currentColor" />
                        </span>
                        Listen
                      </button>
                      <button
                        type="button"
                        onClick={onToggleDailyAffirmationSaved}
                        aria-label="Save affirmation"
                        className={`h-10 w-10 rounded-full border backdrop-blur-sm flex items-center justify-center transition ${
                          savedAffirmation
                            ? "bg-softGold/20 border-softGold/60 text-softGold"
                            : "bg-white/15 border-white/25 text-white hover:bg-white/25"
                        }`}
                      >
                        <Bookmark
                          className="h-4 w-4"
                          fill={savedAffirmation ? "currentColor" : "none"}
                        />
                      </button>
                      <button
                        type="button"
                        aria-label="Share affirmation"
                        onClick={onShareAffirmation}
                        className="h-10 w-10 rounded-full bg-white/15 border border-white/25 text-white flex items-center justify-center hover:bg-white/25 backdrop-blur-sm"
                      >
                        <Share2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </section>

                {/* CHECK-IN STREAK */}
                <section className="md:col-span-2 rounded-3xl bg-white border border-lavender/50 shadow-card p-5 md:p-6">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-semibold text-brandText tracking-tight flex items-center gap-2">
                        <Flame className="h-4 w-4 text-orange-500 fill-orange-400" />
                        {moodStreak > 0 ? `${moodStreak} Day Streak` : "Start Your Streak"}
                        {moodStreak >= 3 ? (
                          <Flame className="h-4 w-4 text-orange-500 fill-orange-400" />
                        ) : null}
                      </h3>
                      <p className="text-[12px] text-brandSecondaryText mt-1">
                        {moodStreak > 0
                          ? "Consistency is the key to a better you."
                          : "Log a check-in today to begin your streak."}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 sm:gap-1.5 md:gap-2 mt-4 mb-2">
                    {moodWeek.map((day, i) => {
                      const filled = day.done;
                      return (
                        <div key={`${day.label}-${i}`} className="flex flex-col items-center gap-2">
                          <div
                            className={`aspect-square w-full max-w-[2.25rem] rounded-full flex items-center justify-center text-white text-xs ${
                              filled
                                ? ""
                                : "bg-softLavender text-brandSecondaryText border border-lavender"
                            }`}
                            style={
                              filled
                                ? {
                                    background:
                                      "linear-gradient(135deg,#6D3FE8,#5B3FA8)",
                                    boxShadow:
                                      "0 4px 14px rgba(109,63,232,0.28)",
                                  }
                                : undefined
                            }
                          >
                            {filled ? (
                              <svg viewBox="0 0 20 20" className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-4 md:w-4" fill="none">
                                <path d="M5 10.5L8.5 14L15 7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            ) : null}
                          </div>
                          <span className="text-[10px] text-brandSecondaryText">
                            {day.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => router.push("/mood-history")}
                    className="mt-3 w-full flex items-center justify-between rounded-2xl px-3 py-2.5 text-sm font-medium text-brightPurple hover:bg-softLavender/60 transition"
                  >
                    View Details
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {/* Quick actions card section below */}
                  <div className="mt-5 rounded-2xl bg-softLavender/60 p-4">
                    <h4 className="font-semibold text-brandText mb-3 text-[15px]">
                      Quick Actions
                    </h4>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {[
                        {
                          icon: Headphones,
                          title: "Explore Audio",
                          sub: "Relax, focus, sleep",
                          color: "#6D3FE8",
                        },
                        {
                          icon: Sparkles,
                          title: "Browse Affirmations",
                          sub: "Find your daily boost",
                          color: "#D9B86C",
                        },
                        {
                          icon: Users2,
                          title: "Join Community",
                          sub: "Share and grow",
                          color: "#7C3AED",
                        },
                        {
                          icon: Crown,
                          title: "Upgrade to Premium",
                          sub: "Unlock more features",
                          color: "#F59E0B",
                        },
                      ].map(({ icon: Icon, title, sub, color }) => (
                        <button
                          key={title}
                          type="button"
                          onClick={() => onQuickAction(title)}
                          className="w-full flex items-center gap-3 rounded-2xl bg-white border border-lavender/60 p-3 text-left hover:border-brightPurple/50 hover:shadow-soft transition group"
                        >
                          <span
                            className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: `${color}18`,
                              color,
                            }}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-semibold text-brandText leading-tight">
                              {title}
                            </span>
                            <span className="block text-[11px] text-brandSecondaryText truncate">
                              {sub}
                            </span>
                          </span>
                          <ArrowRight className="h-4 w-4 text-brandSecondaryText group-hover:text-brightPurple transition" />
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              </div>

              {/* CALMING AUDIO + SAVED FOR LATER */}
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                {/* Audio */}
                <section
                  ref={audioSectionRef}
                  className="relative rounded-3xl bg-white border border-lavender/50 shadow-card p-5 md:p-6"
                >
                  <div className="flex items-start justify-between mb-5">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-2xl bg-softLavender flex items-center justify-center text-brightPurple">
                        <Headphones className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-brandText tracking-tight">
                          Calming Audio
                        </h3>
                        <p className="text-[13px] text-brandSecondaryText -mt-0.5">
                          Press play. Let the world slow down.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAudioPlaylistOpen((o) => !o)}
                      className="text-[12px] font-semibold text-brightPurple flex items-center gap-1 hover:text-primaryPurple"
                    >
                      View All
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {!isPremium && (
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-softGold/40 bg-softGold/10 px-4 py-2.5">
                      <p className="text-[12px] font-medium text-brandText">
                        Free plan plays the first {FREE_TRACK_LIMIT} tracks. Unlock
                        the full library with Premium.
                      </p>
                      <Link
                        href="/premium"
                        className="whitespace-nowrap text-[12px] font-semibold text-brightPurple hover:text-primaryPurple"
                      >
                        Upgrade
                      </Link>
                    </div>
                  )}

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 md:gap-3 mb-5">
                    {tracks.map((s, idx) => {
                      const active = idx === activeAudioIdx;
                      const locked = isTrackLocked(idx);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => selectAudioTrack(idx)}
                          aria-pressed={active}
                          aria-label={locked ? `${s.label} (Premium)` : s.label}
                          className={`relative group flex flex-col items-center gap-2 rounded-2xl py-3 border transition-all ${
                            active
                              ? "bg-softLavender border-brightPurple/60 shadow-soft"
                              : "bg-softLavender/40 border-transparent hover:bg-softLavender"
                          }`}
                        >
                          <div
                            className={`aspect-square w-full max-w-[2.75rem] rounded-full flex items-center justify-center text-lg md:max-w-[3rem] ${
                              locked ? "opacity-60" : ""
                            }`}
                            style={{ background: s.bg }}
                          >
                            <span className="drop-shadow">{s.icon}</span>
                          </div>
                          {locked && (
                            <span className="absolute right-1 top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-softGold text-deepPurple shadow-soft">
                              <Lock className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <span className="text-[11px] font-medium text-brandText max-w-full truncate px-0.5">
                            {s.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Real audio element driving playback */}
                  <audio
                    ref={audioRef}
                    src={currentTrack?.url}
                    preload="metadata"
                    onLoadedMetadata={(e) => setAudioDuration(e.currentTarget.duration || 0)}
                    onTimeUpdate={(e) => setAudioTime(e.currentTarget.currentTime)}
                    onEnded={onNextTrack}
                    className="hidden"
                  />

                  {/* Now Playing row */}
                  <div className="rounded-2xl bg-softLavender/70 p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="h-16 w-20 rounded-2xl overflow-hidden shrink-0"
                        style={{ background: currentTrack.bg }}
                      >
                        <div className="relative w-full h-full flex items-end p-2">
                          <div className="absolute top-2 left-3 h-6 w-6 rounded-full bg-white/40 blur-[1px]" />
                          <div
                            className="absolute top-3 right-2 text-[14px]"
                            aria-hidden
                          >
                            {currentTrack.icon}
                          </div>
                          <svg
                            viewBox="0 0 80 40"
                            className="w-full h-6"
                            aria-hidden
                          >
                            <path
                              d="M0 32 L15 24 L30 28 L45 16 L60 26 L80 20"
                              fill="none"
                              stroke="#ffffff"
                              strokeOpacity="0.8"
                              strokeWidth="2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-brandText truncate">
                          {currentTrack.title}
                        </div>
                        <div className="text-[12px] text-brandSecondaryText truncate">
                          {currentTrack.sub} · {currentTrack.minutes} min
                          {!hasAudioUrl && " · no audio yet"}
                        </div>
                        <div
                          className={`mt-2 h-1.5 rounded-full bg-lavender/70 overflow-hidden ${
                            hasAudioUrl ? "cursor-pointer" : ""
                          }`}
                          onClick={(e) => onSeekAudio(e.clientX, e.currentTarget)}
                          role="presentation"
                        >
                          <div
                            className="h-full bg-brightPurple rounded-full transition-all"
                            style={{ width: `${audioProgress}%` }}
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-brandSecondaryText">
                          <span>{formatClock(audioTime)}</span>
                          <span>{formatClock(audioDuration || currentTrack.minutes * 60)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                      <div className="flex items-center gap-1 md:gap-2">
                        <button
                          type="button"
                          aria-label="Previous track"
                          onClick={onPrevTrack}
                          className="h-9 w-9 md:h-10 md:w-10 rounded-full flex items-center justify-center text-brandSecondaryText hover:text-brandText hover:bg-white"
                        >
                          <SkipBack className="h-4 w-4 md:h-5 md:w-5" />
                        </button>
                        <button
                          type="button"
                          aria-label={audioPlaying ? "Pause track" : "Play track"}
                          onClick={toggleAudioPlay}
                          disabled={!hasAudioUrl}
                          className="h-11 w-11 md:h-12 md:w-12 rounded-full text-offWhite flex items-center justify-center shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                          style={{
                            background:
                              "linear-gradient(135deg,#6D3FE8 0%,#5B3FA8 100%)",
                            boxShadow:
                              "0 8px 22px rgba(109,63,232,0.35)",
                          }}
                        >
                          {audioPlaying ? (
                            <svg viewBox="0 0 24 24" className="h-5 w-5 md:h-6 md:w-6" fill="currentColor">
                              <rect x="6" y="5" width="4" height="14" rx="1.5" />
                              <rect x="14" y="5" width="4" height="14" rx="1.5" />
                            </svg>
                          ) : (
                            <Play
                              className="h-5 w-5 md:h-6 md:w-6 ml-0.5"
                              fill="currentColor"
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label="Next track"
                          onClick={onNextTrack}
                          className="h-9 w-9 md:h-10 md:w-10 rounded-full flex items-center justify-center text-brandSecondaryText hover:text-brandText hover:bg-white"
                        >
                          <SkipForward className="h-4 w-4 md:h-5 md:w-5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setLikedAffirmation((p) => !p)}
                          aria-label={likedAffirmation ? "Unlike audio" : "Like audio"}
                          className={`h-9 w-9 md:h-10 md:w-10 rounded-full flex items-center justify-center transition ${
                            likedAffirmation
                              ? "text-pink-500 bg-pink-50"
                              : "text-brandSecondaryText hover:text-pink-500 hover:bg-pink-50"
                          }`}
                        >
                          <Heart
                            className="h-4 w-4"
                            fill={likedAffirmation ? "currentColor" : "none"}
                          />
                        </button>
                        <button
                          type="button"
                          aria-label="Playlist"
                          aria-pressed={audioPlaylistOpen}
                          onClick={() => setAudioPlaylistOpen((o) => !o)}
                          className={`hidden md:flex h-9 w-9 rounded-full items-center justify-center transition ${
                            audioPlaylistOpen
                              ? "text-brightPurple bg-white"
                              : "text-brandSecondaryText hover:text-brandText hover:bg-white"
                          }`}
                        >
                          <ListPlus className="h-4 w-4" />
                        </button>

                        <div className="flex items-center gap-2">
                          <Volume2 className="h-4 w-4 text-brandSecondaryText" />
                          <input
                            aria-label="Volume"
                            type="range"
                            min={0}
                            max={100}
                            value={volume}
                            onChange={(e) => setVolume(Number(e.target.value))}
                            className="accent-brightPurple h-1 w-14 sm:w-16 md:w-20"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {audioPlaylistOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Close playlist"
                        onClick={() => setAudioPlaylistOpen(false)}
                        className="fixed inset-0 z-30 cursor-default"
                      />
                      <div className="absolute right-4 top-16 z-40 w-64 max-w-[85vw] rounded-2xl border border-lavender/60 bg-white shadow-card overflow-hidden">
                        <div className="px-4 py-3 border-b border-lavender/40 text-sm font-semibold text-brandText">
                          Playlist
                        </div>
                        <ul className="max-h-72 overflow-y-auto py-1">
                          {tracks.map((s, idx) => {
                            const active = idx === activeAudioIdx;
                            const locked = isTrackLocked(idx);
                            return (
                              <li key={s.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    selectAudioTrack(idx);
                                    setAudioPlaylistOpen(false);
                                  }}
                                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition ${
                                    active
                                      ? "bg-softLavender text-brightPurple"
                                      : "text-brandText hover:bg-softLavender/70"
                                  }`}
                                >
                                  <span className="h-8 w-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: s.bg }}>
                                    {s.icon}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] font-semibold truncate">
                                      {s.title}
                                    </span>
                                    <span className="block text-[11px] text-brandSecondaryText truncate">
                                      {s.minutes} min
                                    </span>
                                  </span>
                                  {locked ? (
                                    <Lock className="h-3.5 w-3.5 text-softGold" />
                                  ) : (
                                    active && <Play className="h-3.5 w-3.5" fill="currentColor" />
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </>
                  )}
                </section>

                {/* Saved For Later */}
                <section className="rounded-3xl bg-white border border-lavender/50 shadow-card p-5 md:p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-2xl bg-softLavender flex items-center justify-center text-brightPurple">
                        <Bookmark className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-brandText tracking-tight">
                          Saved for Later
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => router.push("/saved")}
                      className="text-[12px] font-semibold text-brightPurple flex items-center gap-1 hover:text-primaryPurple"
                    >
                      View All
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Tab filter */}
                  <div className="flex items-center gap-1 rounded-2xl bg-softLavender/60 p-1 mb-4 w-fit">
                    {SAVED_TABS.map((tab) => {
                      const active = activeTabSaved === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setActiveTabSaved(tab)}
                          className={`px-3.5 py-1.5 rounded-xl text-[12px] font-medium transition ${
                            active
                              ? "bg-white text-brightPurple shadow-card"
                              : "text-brandSecondaryText hover:text-brandText"
                          }`}
                        >
                          {tab}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    {savedItems.length === 0 ? (
                      <div className="rounded-2xl bg-softLavender/40 p-6 text-center">
                        <p className="text-[13px] font-semibold text-brandText">
                          Nothing saved here yet.
                        </p>
                        <p className="mt-1 text-[12px] text-brandSecondaryText">
                          Tap the bookmark on an affirmation, audio track, or
                          article to keep it here.
                        </p>
                      </div>
                    ) : (
                      savedItems.slice(0, 6).map((item, i) => {
                        const isSaved = savedSaved[i] ?? true;
                        return (
                          <div
                            key={`${item.id}_${i}`}
                            className="flex items-center gap-3 rounded-2xl bg-softLavender/40 p-2.5 hover:bg-softLavender/70 transition"
                          >
                            <div
                              className="h-14 w-14 rounded-2xl shrink-0 overflow-hidden"
                              style={{
                                background:
                                  item.gradient ??
                                  "linear-gradient(135deg,#E9D5FF 0%,#6D3FE8 100%)",
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[14px] font-semibold text-brandText truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-brandSecondaryText">
                                {item.kind.charAt(0).toUpperCase() +
                                  item.kind.slice(1)}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={isSaved ? "Unsave" : "Save"}
                              onClick={() =>
                                onToggleSavedItem(
                                  i,
                                  item.kind,
                                  item.refId,
                                  item.title
                                )
                              }
                              className={`h-8 w-8 rounded-xl flex items-center justify-center transition ${
                                isSaved
                                  ? "text-brightPurple bg-white"
                                  : "text-brandSecondaryText hover:text-brightPurple hover:bg-white/80"
                              }`}
                            >
                              <BookmarkCheck
                                className="h-4 w-4"
                                fill={isSaved ? "currentColor" : "none"}
                              />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </div>

              {/* Profile card — shown below xl (where the desktop right column is hidden) and placed after the feed via order-last */}
              <div className="order-last xl:hidden">
                <UserProfileCard user={user} />
              </div>

              {/* COMMUNITY FEED */}
              <section className="rounded-3xl bg-white border border-lavender/50 shadow-card p-5 md:p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-2xl bg-softLavender flex items-center justify-center text-brightPurple">
                      <Users2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-brandText tracking-tight">
                        Community Feed
                      </h3>
                      <p className="text-[12px] text-brandSecondaryText -mt-0.5">
                        You&apos;re not alone. Share, read and grow together.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-1 rounded-2xl bg-softLavender/60 p-1">
                      {FEED_TABS.map((t) => {
                        const active = feedTab === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setFeedTab(t)}
                            className={`px-3 py-1.5 rounded-xl text-[12px] font-medium transition ${
                              active
                                ? "bg-brightPurple text-white shadow-card"
                                : "text-brandSecondaryText hover:text-brandText"
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      rightIcon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setPostActionError(null);
                        setNewPostOpen(true);
                      }}
                    >
                      New Post
                    </Button>
                  </div>
                </div>

                {postActionError && (
                  <p className="mb-4 rounded-2xl bg-red-50 px-3 py-2 text-[12px] text-red-600">
                    {postActionError}
                  </p>
                )}

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visiblePosts.length === 0 ? (
                    <div className="sm:col-span-2 xl:col-span-3 rounded-2xl bg-softLavender/50 p-8 text-center">
                      <p className="text-[13.5px] font-semibold text-brandText">
                        {feedTab === "Following"
                          ? "You haven't posted yet."
                          : "No community posts yet."}
                      </p>
                      <p className="mt-1 text-[12.5px] text-brandSecondaryText">
                        {feedTab === "Following"
                          ? "Share your first post — tap \u201cNew Post\u201d to get started."
                          : "Be the first to share something kind — tap \u201cNew Post\u201d to start the conversation."}
                      </p>
                    </div>
                  ) : (
                    visiblePosts.slice(0, 6).map((post) => {
                      const liked = !!likedPosts[post.id];
                      const likeCount =
                        postLikeCounts[post.id] ??
                        post.likesCount + (liked ? 1 : 0);
                      return (
                        <article
                          key={post.id}
                          className="rounded-2xl bg-softLavender/50 p-4 border border-transparent hover:border-lavender hover:bg-white hover:shadow-soft transition"
                        >
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <span
                              className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold ${categoryColorFor(post.category)}`}
                            >
                              {post.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 mb-3">
                            <div className="h-8 w-8 rounded-full bg-lavender flex items-center justify-center">
                              <UserCircle2 className="h-5 w-5 text-brightPurple/80" />
                            </div>
                            <div className="min-w-0 leading-tight">
                              <div className="text-[13px] font-semibold text-brandText truncate">
                                {post.authorName ?? "Anonymous"}
                              </div>
                              <div className="text-[11px] text-brandSecondaryText">
                                {formatTimeAgo(post.createdAt)}
                              </div>
                            </div>
                          </div>
                          <p className="text-[13.5px] text-brandText leading-relaxed mb-4 break-words">
                            {post.content}
                          </p>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleLikePost(post.id, post.likesCount)
                                }
                                aria-label={liked ? "Unlike post" : "Like post"}
                                className={`inline-flex items-center gap-1.5 text-[12px] font-medium transition ${
                                  liked
                                    ? "text-pink-500"
                                    : "text-brandSecondaryText hover:text-pink-500"
                                }`}
                              >
                                <Heart
                                  className="h-4 w-4"
                                  fill={liked ? "currentColor" : "none"}
                                />
                                {likeCount}
                              </button>
                              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-brandSecondaryText">
                                <MessageCircle className="h-4 w-4" />
                                {post.commentsCount}
                              </span>
                              <button
                                type="button"
                                aria-label="Share post"
                                onClick={() => onSharePost(post.id, post.content)}
                                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-brandSecondaryText hover:text-brightPurple transition"
                              >
                                <Share className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>

              {/* PREMIUM CTA */}
              <section
                className="relative rounded-[1.75rem] overflow-hidden p-6 md:p-7 text-offWhite"
                style={{
                  background:
                    "linear-gradient(120deg,#24143D 0%,#4C1D95 45%,#6D3FE8 100%)",
                }}
              >
                <svg
                  viewBox="0 0 600 200"
                  aria-hidden
                  className="absolute inset-0 w-full h-full"
                  preserveAspectRatio="none"
                >
                  <g opacity="0.45">
                    <path d="M0,160 L60,120 L120,140 L180,110 L240,130 L300,100 L360,130 L420,115 L480,140 L540,120 L600,135 L600,200 L0,200 Z" fill="#3B1F6B" />
                  </g>
                  <g fill="#C9B8F3" opacity="0.12">
                    <circle cx="500" cy="30" r="4" />
                    <circle cx="540" cy="60" r="2" />
                    <circle cx="440" cy="50" r="2.5" />
                    <circle cx="480" cy="90" r="2" />
                  </g>
                </svg>
                <div className="relative flex flex-wrap items-center gap-4 md:gap-6">
                  <div className="h-14 w-14 md:h-16 md:w-16 rounded-2xl shrink-0 flex items-center justify-center"
                    style={{ background: "linear-gradient(135deg,#C9B8F3,#6D3FE8)" }}
                  >
                    <Flower2 className="h-8 w-8 text-white" strokeWidth={1.6} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xl md:text-2xl font-semibold tracking-tight">
                      Ready for more?
                    </h3>
                    <p className="text-[13px] md:text-sm text-white/80 mt-1 max-w-xl">
                      Unlock premium features and get the most out of your
                      Mindora experience.
                    </p>
                  </div>
                  <Button
                    size="md"
                    variant="secondary"
                    asChild
                    className="w-full justify-center bg-white !text-deepPurple hover:!bg-white/90 border-0 shadow-card sm:w-auto"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    <Link href="/premium">Upgrade to Premium</Link>
                  </Button>
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN (desktop only profile etc.) */}
            <div className="hidden xl:flex flex-col gap-6 lg:gap-8">
              <UserProfileCard user={user} />
            </div>
          </div>
        </div>
      </div>

      {/* New Post Modal */}
      {newPostOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-deepPurple/40 backdrop-blur-sm">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-lavender/50 shadow-2xl p-5 sm:p-6">
            <div className="flex items-start justify-between mb-5">
              <div>
                <h3 className="text-lg font-semibold text-brandText">
                  Create a Post
                </h3>
                <p className="text-[12px] text-brandSecondaryText mt-0.5">
                  Share your journey with the community.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => {
                  if (newPostSubmitting) return;
                  setNewPostOpen(false);
                  setNewPostContent("");
                  setNewPostCategory("Daily Wins");
                }}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-brandSecondaryText hover:text-brandText hover:bg-softLavender"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[12px] font-semibold text-brandText mb-1.5">
                  Category
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {POST_CATEGORIES.map((c) => {
                    const active = newPostCategory === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewPostCategory(c)}
                        className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? categoryColorFor(c)
                            : "border-lavender/50 text-brandSecondaryText hover:text-brandText hover:bg-softLavender/50"
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-brandText mb-1.5">
                  What&apos;s on your mind?
                </label>
                <textarea
                  value={newPostContent}
                  onChange={(e) => setNewPostContent(e.target.value)}
                  placeholder="Share a small win, something you're grateful for, or something that's been on your heart..."
                  rows={5}
                  className="w-full resize-none rounded-2xl border border-lavender/50 bg-softLavender/30 px-4 py-3 text-[13.5px] text-brandText placeholder:text-brandSecondaryText/70 focus:outline-none focus:ring-2 focus:ring-brightPurple/40 focus:border-brightPurple/40 transition"
                />
                <div className="mt-1.5 text-right text-[11px] text-brandSecondaryText">
                  {newPostContent.length}/500
                </div>
              </div>
            </div>

            {postActionError && (
              <p className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-[12px] text-red-600">
                {postActionError}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              <Button
                size="md"
                variant="ghost"
                className="flex-1 sm:flex-none"
                onClick={() => {
                  if (newPostSubmitting) return;
                  setNewPostOpen(false);
                  setNewPostContent("");
                  setNewPostCategory("Daily Wins");
                }}
              >
                Cancel
              </Button>
              <Button
                size="md"
                variant="primary"
                className="flex-1 sm:flex-none"
                rightIcon={<Plus className="h-4 w-4" />}
                onClick={onCreateNewPost}
                disabled={!newPostContent.trim() || newPostSubmitting}
              >
                {newPostSubmitting ? "Posting..." : "Share Post"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Minute Reset Modal */}
      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-deepPurple/40 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white border border-lavender/50 shadow-2xl p-6 sm:p-7">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-brandText">
                  2-Minute Reset
                </h3>
                <p className="text-[12px] text-brandSecondaryText mt-0.5">
                  Follow the 4-7-8 rhythm. Let your shoulders drop.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close reset"
                onClick={() => {
                  setResetOpen(false);
                  setResetRunning(false);
                }}
                className="h-8 w-8 rounded-xl flex items-center justify-center text-brandSecondaryText hover:text-brandText hover:bg-softLavender"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="relative rounded-3xl overflow-hidden flex flex-col items-center justify-center py-10"
              style={{
                background:
                  "linear-gradient(150deg,#F3EDFF 0%,#E0E7FF 60%,#EDE9FE 100%)",
              }}
            >
              <div
                className="h-28 w-28 rounded-full flex items-center justify-center text-offWhite font-semibold text-sm"
                style={{
                  background:
                    "linear-gradient(135deg,#6D3FE8 0%,#5B3FA8 100%)",
                  transform: `scale(${resetComplete ? 1 : breathPhase.scale})`,
                  transition: `transform ${breathPhase.dur}s ease-in-out`,
                  boxShadow: "0 10px 30px rgba(109,63,232,0.3)",
                }}
              >
                {resetComplete ? "Done" : breathPhase.label}
              </div>
              <div className="mt-6 text-3xl font-bold text-brandText tracking-tight">
                {formatClock(resetRemaining)}
              </div>
              <div className="text-[12px] text-brandSecondaryText mt-1">
                {resetComplete ? "Great work — carry this calm with you." : "Time remaining"}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              <Button
                size="md"
                variant="ghost"
                className="flex-1 sm:flex-none"
                onClick={() => {
                  setResetElapsed(0);
                  setResetRunning(false);
                }}
              >
                Restart
              </Button>
              {resetComplete ? (
                <Button
                  size="md"
                  variant="primary"
                  className="flex-1 sm:flex-none"
                  onClick={() => {
                    setResetOpen(false);
                    setResetRunning(false);
                  }}
                >
                  Finish
                </Button>
              ) : (
                <Button
                  size="md"
                  variant="primary"
                  className="flex-1 sm:flex-none"
                  rightIcon={
                    resetRunning ? undefined : <Play className="h-4 w-4" fill="currentColor" />
                  }
                  onClick={() => setResetRunning((r) => !r)}
                >
                  {resetRunning ? "Pause" : "Resume"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Premium upsell (locked audio / save limit / advanced insights) */}
      {upsell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-deepPurple/40 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white border border-lavender/50 shadow-2xl overflow-hidden">
            <div className="relative bg-gradient-to-br from-deepPurple via-[#2a1850] to-primaryPurple px-6 py-7 text-offWhite">
              <div
                aria-hidden
                className="pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full bg-brightPurple/40 blur-3xl"
              />
              <div className="relative flex items-start justify-between">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-softGold text-deepPurple shadow-soft">
                  <Lock className="h-6 w-6" />
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setUpsell(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-lavender hover:bg-offWhite/10 hover:text-offWhite"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <h3 className="relative mt-4 text-2xl font-semibold tracking-tight">
                {UPSELL_COPY[upsell].title}
              </h3>
              <p className="relative mt-2 text-sm leading-relaxed text-lavender/85">
                {UPSELL_COPY[upsell].body}
              </p>
            </div>
            <div className="px-6 py-5">
              <ul className="space-y-3">
                {UPSELL_COPY[upsell].bullets.map((f) => (
                  <li key={f} className="flex items-center gap-3">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brightPurple text-offWhite">
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                    <span className="text-sm text-brandText">{f}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button
                  size="md"
                  variant="ghost"
                  className="w-full justify-center sm:w-auto"
                  onClick={() => setUpsell(null)}
                >
                  Maybe later
                </Button>
                <Button
                  size="md"
                  variant="primary"
                  asChild
                  className="w-full justify-center sm:w-auto"
                >
                  <Link
                    href="/premium"
                    onClick={() => setUpsell(null)}
                    className="inline-flex items-center gap-2"
                  >
                    Upgrade to Premium
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------- Subcomponent: right sidebar profile card --------- */
function UserProfileCard({ user }: { user: MindoraUser }) {
  const stats = user.stats;
  const { openBillingPortal } = useAuth();
  const [billingPending, setBillingPending] = React.useState(false);
  const [billingError, setBillingError] = React.useState<string | null>(null);

  const isPremium = user.plan === "premium";
  const canManageBilling = isPremium && user.role !== "admin";

  const handleManageBilling = async () => {
    setBillingError(null);
    setBillingPending(true);
    try {
      await openBillingPortal();
    } catch (err) {
      setBillingError(
        err instanceof Error ? err.message : "Unable to open billing right now."
      );
      setBillingPending(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-lavender/50 shadow-card p-5">
      <div className="flex items-center gap-3">
        <div className="relative h-16 w-16 shrink-0">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-softGold via-brightPurple to-primaryPurple p-[2px]">
            <div className="h-full w-full rounded-[14px] overflow-hidden bg-lavender">
              {user.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.fullName}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display =
                      "none";
                  }}
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center">
                  <UserCircle2 className="h-9 w-9 text-brightPurple" />
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="min-w-0">
          <h4 className="font-semibold text-brandText truncate">
            {user.fullName}
          </h4>
          <p className="text-[12px] text-brandSecondaryText truncate">
            Mindora Member
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-lavender bg-softLavender text-[10.5px] font-semibold text-brightPurple px-2.5 py-0.5 tracking-wide">
              {isPremium ? "Premium Plan" : "Free Plan"}
            </span>
            {canManageBilling && (
              <button
                type="button"
                onClick={handleManageBilling}
                disabled={billingPending}
                className="text-[10.5px] font-semibold text-brightPurple underline-offset-2 hover:underline disabled:opacity-60"
              >
                {billingPending ? "Opening…" : "Manage subscription"}
              </button>
            )}
            {!isPremium && (
              <Link
                href="/premium"
                className="text-[10.5px] font-semibold text-softGold underline-offset-2 hover:underline"
              >
                Upgrade
              </Link>
            )}
          </div>
          {billingError && (
            <p className="mt-2 rounded-xl bg-red-50 px-2.5 py-1.5 text-[10.5px] text-red-600">
              {billingError}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-5">
        {[
          { label: "Day Streak", value: stats.currentStreak },
          { label: "Saved Items", value: stats.savedItems },
          { label: "Community Posts", value: stats.communityPosts },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl bg-softLavender/60 py-3 text-center"
          >
            <div className="text-lg font-bold text-brandText leading-none">
              {s.value}
            </div>
            <div className="text-[10.5px] text-brandSecondaryText mt-1 leading-tight">
              {s.label}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between mb-2">
          <div className="text-[12px] font-semibold text-brandText">
            Your Wellness Journey
          </div>
          <div className="text-[12px] font-bold text-brightPurple">
            Level {stats.level}
          </div>
        </div>
        <div className="h-2.5 rounded-full bg-softLavender overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{
              width: `${stats.wellnessProgress}%`,
              background:
                "linear-gradient(90deg,#D9B86C 0%,#6D3FE8 100%)",
            }}
          />
        </div>
        <p className="mt-2 text-[11px] text-brandSecondaryText">
          Keep going! You&apos;re making progress.
        </p>
      </div>
    </section>
  );
}

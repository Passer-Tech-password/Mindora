"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Hash,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/auth/AuthContext";
import {
  callables,
  type CommunityComment,
  type CommunityPostDetailRecord,
} from "@/lib/firebase/functions";
import { cn } from "@/lib/utils";

type LoadState = "loading" | "ready" | "notfound" | "unavailable" | "auth";

function authorInitial(name: string, isAnonymous: boolean): string {
  if (isAnonymous) return "?";
  const trimmed = name.trim();
  return (trimmed[0] ?? "M").toUpperCase();
}

function relativeTime(value: string): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function CommunityPostClient({ id }: { id: string }) {
  const { user, isLoading: authLoading } = useAuth();
  const [state, setState] = React.useState<LoadState>("loading");
  const [post, setPost] = React.useState<CommunityPostDetailRecord | null>(null);
  const [comments, setComments] = React.useState<CommunityComment[]>([]);
  const [commentsLoading, setCommentsLoading] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [anonymous, setAnonymous] = React.useState(true);
  const [posting, setPosting] = React.useState(false);
  const [liked, setLiked] = React.useState(false);
  const [liking, setLiking] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const cancelledRef = React.useRef(false);

  const load = React.useCallback(async () => {
    setState("loading");
    try {
      const result = await callables.communityGetPost({ id });
      if (cancelledRef.current) return;
      if (result.status === "ok" && result.data) {
        setPost(result.data);
        setState("ready");
        return;
      }
      if (result.status === "error" && /not.?found/i.test(result.error ?? "")) {
        setState("notfound");
        return;
      }
      if (
        result.status === "error" &&
        /unauthenticated|authentication/i.test(result.error ?? "")
      ) {
        setState("auth");
        return;
      }
      setState("unavailable");
    } catch {
      if (!cancelledRef.current) setState("unavailable");
    }
  }, [id]);

  React.useEffect(() => {
    cancelledRef.current = false;
    // Wait for auth to settle so we don't flash a sign-in prompt to
    // already-authenticated users on a hard refresh.
    if (authLoading) return;
    if (!user) {
      setState("auth");
      return;
    }
    void load();
    return () => {
      cancelledRef.current = true;
    };
  }, [load, user, authLoading]);

  React.useEffect(() => {
    if (state !== "ready") return;
    let active = true;
    setCommentsLoading(true);
    (async () => {
      const result = await callables.communityListComments({ postId: id, limit: 50 });
      if (!active) return;
      if (result.status === "ok") setComments(result.data ?? []);
      setCommentsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [id, state]);

  async function onToggleLike() {
    if (!post || liking) return;
    setLiking(true);
    setActionError(null);
    const result = await callables.communityToggleLike({ postId: post.id });
    setLiking(false);
    if (result.status === "ok" && result.data) {
      setLiked(result.data.liked);
      setPost((prev) =>
        prev ? { ...prev, likesCount: result.data!.likesCount } : prev
      );
    } else {
      setActionError("We couldn't update your reaction. Please try again.");
    }
  }

  async function onSubmitComment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!post || posting) return;
    const content = draft.trim();
    if (!content) return;
    setPosting(true);
    setActionError(null);
    const result = await callables.communityAddComment({
      postId: post.id,
      content,
      isAnonymous: anonymous,
    });
    setPosting(false);
    if (result.status === "ok" && result.data) {
      setComments((prev) => [...prev, result.data!]);
      setPost((prev) =>
        prev ? { ...prev, commentsCount: prev.commentsCount + 1 } : prev
      );
      setDraft("");
    } else {
      setActionError("We couldn't post your comment. Please try again.");
    }
  }

  if (state === "loading" || authLoading) {
    return (
      <div aria-busy="true" className="container max-w-2xl py-16 md:py-20">
        <span className="sr-only">Loading post…</span>
        <div className="animate-pulse rounded-3xl border border-lavender/50 bg-white p-6 shadow-card">
          <div className="h-4 w-24 rounded-full bg-softLavender" />
          <div className="mt-5 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-3 w-full rounded-full bg-softLavender" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (state === "auth") {
    return (
      <div className="container max-w-2xl py-20 md:py-28 text-center">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-softLavender text-primaryPurple">
          <ShieldCheck className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-6 text-2xl md:text-3xl font-semibold tracking-tight text-brandText">
          Sign in to read this post
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm md:text-base text-brandSecondaryText leading-relaxed">
          The Mindora community is a safe, supportive space. Please sign in to
          view conversations.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg">
            <Link href={`/login?from=${encodeURIComponent(`/community/${id}`)}`}>
              Sign in
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/community">Back to community</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (state === "notfound") {
    return (
      <div className="container max-w-2xl py-20 md:py-28 text-center">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-softLavender text-primaryPurple">
          <Users className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-6 text-2xl md:text-3xl font-semibold tracking-tight text-brandText">
          We couldn&apos;t find that post.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm md:text-base text-brandSecondaryText leading-relaxed">
          It may have been removed by its author or a moderator.
        </p>
        <div className="mt-8 flex justify-center">
          <Button asChild size="lg" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            <Link href="/community">Back to community</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (state === "unavailable" || !post) {
    return (
      <div role="alert" className="container max-w-2xl py-20 md:py-28 text-center">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-softLavender text-primaryPurple">
          <Users className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-6 text-2xl md:text-3xl font-semibold tracking-tight text-brandText">
          We couldn&apos;t load this post right now.
        </h1>
        <div className="mt-8 flex justify-center gap-3">
          <Button size="lg" onClick={load} leftIcon={<RefreshCw className="h-4 w-4" />}>
            Try again
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/community">Back to community</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container max-w-2xl py-14 md:py-20">
      <Link
        href="/community"
        className="inline-flex items-center gap-2 text-sm font-medium text-primaryPurple hover:text-brightPurple transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to community
      </Link>

      <article className="mt-8 rounded-3xl border border-lavender/50 bg-gradient-to-br from-white to-softLavender/30 p-6 md:p-8 shadow-card">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 shrink-0 rounded-2xl bg-gradient-to-br from-brightPurple/25 to-lavender/50 flex items-center justify-center text-sm font-bold text-primaryPurple">
            {authorInitial(post.authorName, post.isAnonymous)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-bold text-brandText">
                {post.isAnonymous ? "Anonymous" : post.authorName}
              </span>
              <span className="text-xs text-brandSecondaryText">
                {relativeTime(post.createdAt)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-softLavender/70 px-2.5 py-0.5 text-[11px] font-semibold text-primaryPurple">
                <Hash className="h-3 w-3" aria-hidden />
                {post.category}
              </span>
            </div>
            <p className="mt-3 text-base leading-relaxed text-brandText/90 whitespace-pre-wrap break-words">
              {post.content}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3 border-t border-lavender/40 pt-4">
          <button
            type="button"
            onClick={() => void onToggleLike()}
            disabled={liking}
            aria-pressed={liked}
            aria-label={liked ? "Unlike this post" : "Like this post"}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60",
              liked
                ? "bg-pink-100 text-pink-600"
                : "text-brandSecondaryText hover:bg-softLavender/70 hover:text-primaryPurple"
            )}
          >
            <Heart
              className={cn("h-4 w-4", liked && "fill-pink-500 text-pink-500")}
              aria-hidden
            />
            {post.likesCount}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-brandSecondaryText">
            <MessageCircle className="h-4 w-4" aria-hidden />
            {post.commentsCount}
          </span>
        </div>
      </article>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-brandSecondaryText">
          Comments
        </h2>

        <form onSubmit={onSubmitComment} className="mt-4 space-y-3">
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Share something supportive…"
            className="w-full rounded-2xl border border-softLavender bg-offWhite px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primaryPurple/30"
          />
          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-brandSecondaryText">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
                className="h-4 w-4 rounded border-softLavender text-primaryPurple focus:ring-primaryPurple/30"
              />
              Post anonymously
            </label>
            <Button
              type="submit"
              size="sm"
              loading={posting}
              disabled={!draft.trim() || posting}
            >
              Comment
            </Button>
          </div>
          {actionError && (
            <p role="alert" className="text-xs text-red-600">
              {actionError}
            </p>
          )}
        </form>

        <div className="mt-6 space-y-4">
          {commentsLoading ? (
            <div className="flex items-center gap-2 text-sm text-brandSecondaryText">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Loading comments…
            </div>
          ) : comments.length === 0 ? (
            <p className="rounded-2xl border border-lavender/50 bg-white px-4 py-6 text-center text-sm text-brandSecondaryText">
              Be the first to comment.
            </p>
          ) : (
            comments.map((comment) => (
              <div
                key={comment.id}
                className="rounded-2xl border border-lavender/40 bg-white p-4 shadow-soft"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-brandText">
                    {comment.isAnonymous ? "Anonymous" : comment.authorName}
                  </span>
                  <span className="text-xs text-brandSecondaryText">
                    {relativeTime(comment.createdAt)}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-brandText/90 whitespace-pre-wrap break-words">
                  {comment.content}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  FileText,
  RefreshCw,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  callables,
  type BlogPostDetailRecord,
} from "@/lib/firebase/functions";

type LoadState = "loading" | "ready" | "notfound" | "unavailable";

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** Split admin-authored plain text into paragraphs on blank lines. */
function toParagraphs(content: string): string[] {
  return content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function BlogPostClient({ id }: { id: string }) {
  const [state, setState] = React.useState<LoadState>("loading");
  const [post, setPost] = React.useState<BlogPostDetailRecord | null>(null);
  const cancelledRef = React.useRef(false);

  const load = React.useCallback(async () => {
    setState("loading");
    try {
      const result = await callables.blogGetPost({ id });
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
      setState("unavailable");
    } catch {
      if (!cancelledRef.current) setState("unavailable");
    }
  }, [id]);

  React.useEffect(() => {
    cancelledRef.current = false;
    void load();
    return () => {
      cancelledRef.current = true;
    };
  }, [load]);

  if (state === "loading") {
    return (
      <div
        aria-busy="true"
        className="container max-w-3xl py-16 md:py-20"
      >
        <span className="sr-only">Loading article…</span>
        <div className="animate-pulse space-y-5">
          <div className="h-4 w-28 rounded-full bg-softLavender" />
          <div className="h-9 w-3/4 rounded-2xl bg-lavender/40" />
          <div className="h-4 w-1/2 rounded-full bg-softLavender" />
          <div className="space-y-3 pt-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-3 w-full rounded-full bg-softLavender" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (state === "notfound") {
    return (
      <div className="container max-w-2xl py-20 md:py-28 text-center">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-softLavender text-primaryPurple">
          <FileText className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-6 text-2xl md:text-3xl font-semibold tracking-tight text-brandText">
          We couldn&apos;t find that article.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm md:text-base text-brandSecondaryText leading-relaxed">
          The article may have been unpublished or the link is incorrect.
        </p>
        <div className="mt-8 flex justify-center">
          <Button asChild size="lg" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            <Link href="/blog">Back to the blog</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (state === "unavailable" || !post) {
    return (
      <div
        role="alert"
        className="container max-w-2xl py-20 md:py-28 text-center"
      >
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-softLavender text-primaryPurple">
          <FileText className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-6 text-2xl md:text-3xl font-semibold tracking-tight text-brandText">
          We couldn&apos;t load this article right now.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm md:text-base text-brandSecondaryText leading-relaxed">
          Something went wrong on our end. Please try again in a moment.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button
            size="lg"
            onClick={load}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Try again
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/blog">Back to the blog</Link>
          </Button>
        </div>
      </div>
    );
  }

  const published = formatDate(post.createdAt);
  const paragraphs = toParagraphs(post.content);

  return (
    <article className="container max-w-3xl py-14 md:py-20">
      <Link
        href="/blog"
        className="inline-flex items-center gap-2 text-sm font-medium text-primaryPurple hover:text-brightPurple transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to the blog
      </Link>

      <header className="mt-8">
        <span className="inline-flex items-center rounded-full bg-softLavender px-3 py-1 text-xs font-medium text-primaryPurple">
          {post.category}
        </span>
        <h1 className="mt-4 text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight text-brandText leading-[1.1]">
          {post.title}
        </h1>
        {post.excerpt && (
          <p className="mt-5 text-base md:text-lg text-brandSecondaryText leading-relaxed">
            {post.excerpt}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs md:text-sm text-brandSecondaryText">
          <span className="inline-flex items-center gap-1.5">
            <User className="h-4 w-4" aria-hidden />
            {post.author}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4" aria-hidden />
            {post.readMinutes} min read
          </span>
          {published && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" aria-hidden />
              {published}
            </span>
          )}
        </div>
      </header>

      <div className="mt-10 border-t border-lavender/40 pt-8">
        {paragraphs.length > 0 ? (
          <div className="space-y-5">
            {paragraphs.map((paragraph, i) => (
              <p
                key={i}
                className="text-base md:text-lg leading-relaxed text-brandText/90 whitespace-pre-wrap"
              >
                {paragraph}
              </p>
            ))}
          </div>
        ) : (
          <p className="text-base text-brandSecondaryText leading-relaxed">
            The full text of this article will be available soon.
          </p>
        )}
      </div>
    </article>
  );
}

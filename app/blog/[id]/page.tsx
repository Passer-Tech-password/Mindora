import type { Metadata } from "next";
import { Suspense } from "react";
import { BookOpen } from "lucide-react";
import { BlogPostClient } from "@/components/blog/BlogPostClient";
import { CTASection } from "@/components/ui/CTASection";

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  return {
    title: "Article | Mindora",
    description:
      "Read a Mindora article — gentle, grounded reads about mental and emotional wellness.",
    alternates: {
      canonical: `/blog/${params.id}`,
    },
    openGraph: {
      title: "Article | Mindora",
      description:
        "Gentle, grounded reads about mental and emotional wellness.",
      type: "article",
      locale: "en_US",
      siteName: "Mindora",
    },
  };
}

export default function BlogPostPage({ params }: { params: { id: string } }) {
  return (
    <div className="flex-1">
      <section className="relative overflow-hidden pt-24 md:pt-28 pb-6 md:pb-8">
        <div aria-hidden className="absolute inset-0 bg-radial-fade pointer-events-none" />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -right-10 h-96 w-96 rounded-full bg-softGold/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-10 -left-24 h-96 w-96 rounded-full bg-lavender/50 blur-3xl"
        />
        <div className="container relative">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-softLavender px-4 py-1.5 text-xs md:text-sm font-medium text-primaryPurple tracking-wide">
              <BookOpen className="h-3.5 w-3.5 text-brightPurple" />
              Mindora Blog
            </div>
          </div>
        </div>
      </section>

      <Suspense fallback={null}>
        <BlogPostClient id={params.id} />
      </Suspense>

      <section className="container max-w-3xl pb-20 md:pb-24">
        <CTASection
          eyebrow="Never miss a story"
          title="Gentle inspiration, delivered with care."
          description="Subscribe for new articles, mindful tips, and product updates. You can unsubscribe anytime."
          primaryCta={{ label: "Subscribe", href: "/signup" }}
        />
      </section>
    </div>
  );
}

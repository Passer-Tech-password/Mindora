import type { Metadata } from "next";
import { Suspense } from "react";
import { Heart } from "lucide-react";
import { CommunityPostClient } from "@/components/home/CommunityPostClient";

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  return {
    title: "Community Post | Mindora",
    description:
      "Read and reply to a conversation in the Mindora community — a safe, supportive space for mental and emotional wellness.",
    alternates: {
      canonical: `/community/${params.id}`,
    },
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title: "Community Post | Mindora",
      description: "A safe, supportive conversation from the Mindora community.",
      type: "article",
      locale: "en_US",
      siteName: "Mindora",
    },
  };
}

export default function CommunityPostPage({
  params,
}: {
  params: { id: string };
}) {
  return (
    <div className="flex-1">
      <section className="relative isolate overflow-hidden pt-24 md:pt-28 pb-6 md:pb-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-softLavender/60 via-softLavender/30 to-transparent"
        />
        <div className="container relative">
          <div className="max-w-2xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/70 border border-lavender/50 px-4 py-1.5 text-xs md:text-sm font-medium text-primaryPurple backdrop-blur-sm">
              <Heart className="h-3.5 w-3.5 fill-brightPurple/60 text-brightPurple" />
              Community
            </div>
          </div>
        </div>
      </section>

      <Suspense fallback={null}>
        <CommunityPostClient id={params.id} />
      </Suspense>
    </div>
  );
}

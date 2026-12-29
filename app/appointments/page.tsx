import type { Metadata } from "next";
import { Suspense } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppointmentsClient } from "@/components/dashboard/AppointmentsClient";

export const metadata: Metadata = {
  title: "Appointments | Mindora",
  description:
    "Book an in-person or virtual wellness appointment with Mindora and track its status — approval, rescheduling and confirmations arrive in your inbox.",
  alternates: {
    canonical: "/appointments",
  },
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    title: "Appointments | Mindora",
    description:
      "Request an in-person or virtual session and follow its status from your Mindora dashboard.",
    type: "website",
    locale: "en_US",
    siteName: "Mindora",
  },
};

export default function AppointmentsPage() {
  return (
    <Suspense fallback={null}>
      <ProtectedRoute>
        <AppointmentsClient />
      </ProtectedRoute>
    </Suspense>
  );
}

"use client";

import * as React from "react";
import { useAuth } from "@/components/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { uploadImageToCloudinary, isCloudinaryConfigured } from "@/lib/cloudinary";
import { COUNTRIES, statesForCountry } from "@/lib/locations";
import {
  Camera,
  Globe,
  MapPin,
  Loader2,
  AlertCircle,
  Sparkles,
  X,
} from "lucide-react";

const fieldClass =
  "block w-full h-12 rounded-2xl border border-lavender/50 bg-softLavender/40 px-4 text-brandText placeholder:text-brandSecondaryText/60 focus:border-brightPurple focus:outline-none focus:ring-2 focus:ring-brightPurple/20 transition-all disabled:opacity-70";

export function ProfileOnboardingModal({
  onClose,
  onCompleted,
}: {
  onClose: () => void;
  onCompleted?: () => void;
}) {
  const { user, profile, saveUserProfile } = useAuth();

  const [country, setCountry] = React.useState(profile?.country ?? "");
  const [state, setState] = React.useState(profile?.state ?? "");
  const [photoURL, setPhotoURL] = React.useState(profile?.photoURL ?? user?.avatar ?? "");
  const [preview, setPreview] = React.useState(profile?.photoURL ?? user?.avatar ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const inputRef = React.useRef<HTMLInputElement>(null);
  const cloudinaryReady = isCloudinaryConfigured();
  const stateOptions = React.useMemo(() => statesForCountry(country), [country]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const initials =
    `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.toUpperCase() ||
    user?.email?.[0]?.toUpperCase() ||
    "M";

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setError(null);
    if (!picked.type.startsWith("image/")) {
      setError("Please choose an image file (JPG, PNG or WebP).");
      return;
    }
    setFile(picked);
    setPreview(URL.createObjectURL(picked));
  };

  const onSubmit = async () => {
    setError(null);
    if (!country) {
      setError("Please select your country.");
      return;
    }
    if (!state.trim()) {
      setError("Please select or enter your state / region.");
      return;
    }
    if (!photoURL && !file) {
      setError("Please upload a profile picture.");
      return;
    }

    setSaving(true);
    try {
      let nextPhoto = photoURL;
      if (file) {
        setUploading(true);
        nextPhoto = await uploadImageToCloudinary(file, { folder: "mindora/avatars" });
        setUploading(false);
        setPhotoURL(nextPhoto);
      }
      await saveUserProfile({
        photoURL: nextPhoto,
        country,
        state: state.trim(),
      });
      onCompleted?.();
      onClose();
    } catch (err) {
      setUploading(false);
      setError(
        err instanceof Error ? err.message : "We couldn't save your profile right now."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-deepPurple/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-setup-title"
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-softLavender/70 shadow-card p-6 sm:p-8">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-4 top-4 h-9 w-9 rounded-xl flex items-center justify-center text-brandSecondaryText hover:text-brandText hover:bg-softLavender/60"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-softLavender to-lavender/60 text-primaryPurple mb-4">
          <Sparkles className="h-6 w-6" />
        </div>
        <h2
          id="profile-setup-title"
          className="text-xl sm:text-2xl font-semibold tracking-tight text-brandText"
        >
          Welcome to Mindora{user?.firstName ? `, ${user.firstName}` : ""}!
        </h2>
        <p className="mt-2 text-sm text-brandSecondaryText">
          Let&apos;s finish setting up your profile. Add a photo and tell us where
          you&apos;re joining from — it helps us personalise your experience.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
        )}

        {/* Photo */}
        <div className="mt-6 flex flex-col items-center text-center">
          <div className="relative">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt="Profile preview"
                className="h-24 w-24 rounded-[2rem] border-2 border-softGold/60 object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="inline-flex h-24 w-24 items-center justify-center rounded-[2rem] bg-softLavender text-2xl font-bold text-primaryPurple border-2 border-lavender/60">
                {initials}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-brightPurple text-offWhite shadow-glow">
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
            </span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={onPickFile}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => inputRef.current?.click()}
            disabled={saving}
            leftIcon={<Camera className="h-4 w-4" />}
          >
            {preview ? "Change photo" : "Upload photo"}
          </Button>
          {!cloudinaryReady && (
            <p className="mt-2 text-xs text-amber-600">
              Photo uploads aren&apos;t configured yet (missing Cloudinary keys).
            </p>
          )}
        </div>

        {/* Location */}
        <div className="mt-6 space-y-5">
          <div className="space-y-2">
            <label htmlFor="onboard-country" className="block text-sm font-medium text-brandText">
              Country
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-brandSecondaryText">
                <Globe className="h-5 w-5" aria-hidden />
              </span>
              <select
                id="onboard-country"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setState("");
                }}
                className={`${fieldClass} pl-12 pr-10 appearance-none cursor-pointer`}
              >
                <option value="">Select your country</option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="onboard-state" className="block text-sm font-medium text-brandText">
              State / Region
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-brandSecondaryText">
                <MapPin className="h-5 w-5" aria-hidden />
              </span>
              {stateOptions.length > 0 ? (
                <select
                  id="onboard-state"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  disabled={!country}
                  className={`${fieldClass} pl-12 pr-10 appearance-none cursor-pointer`}
                >
                  <option value="">Select your state</option>
                  {stateOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="onboard-state"
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  disabled={!country}
                  placeholder={country ? "Enter your state / region" : "Select a country first"}
                  className={`${fieldClass} pl-12`}
                />
              )}
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Skip for now
          </Button>
          <Button type="button" onClick={() => void onSubmit()} loading={saving}>
            {saving ? "Saving…" : "Save and continue"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Auto-opens the profile setup modal once the signed-in user's profile loads
 * and is still incomplete. Dismissing it (skip or close) suppresses it for the
 * rest of the browser session so it never nags; users can finish later from the
 * Profile page.
 */
export function ProfileOnboardingPrompt() {
  const { user, profile, profileLoaded } = useAuth();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!user || user.role === "admin") return;
    if (!profileLoaded) return;
    if (profile?.profileCompleted) return;

    const key = `mindora:profilePrompt:${user.id}`;
    let alreadyShown = false;
    try {
      alreadyShown = window.sessionStorage.getItem(key) === "1";
    } catch {
      alreadyShown = false;
    }
    if (alreadyShown) return;
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {
      /* ignore storage failures (private mode) */
    }
    setOpen(true);
  }, [user, profileLoaded, profile]);

  if (!open) return null;
  return <ProfileOnboardingModal onClose={() => setOpen(false)} />;
}

"use client";

/**
 * Minimal Cloudinary upload helper.
 *
 * Uses an *unsigned* upload preset, so the browser uploads directly to
 * Cloudinary's REST API with no server secret. Configure it with:
 *   NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME    — your Cloudinary cloud name
 *   NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET — an unsigned upload preset
 *
 * Both values must be written as static `process.env.NEXT_PUBLIC_*` reads so
 * Next.js can inline them into the browser bundle.
 */

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
      process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  );
}

export async function uploadImageToCloudinary(
  file: File,
  opts?: { folder?: string }
): Promise<string> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error(
      "Image uploads aren't configured yet. Add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET."
    );
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPG, PNG or WebP).");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("That image is too large. Please choose one under 5 MB.");
  }

  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", uploadPreset);
  if (opts?.folder) form.append("folder", opts.folder);

  let res: Response;
  try {
    res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      { method: "POST", body: form }
    );
  } catch {
    throw new Error(
      "We couldn't reach the image service. Please check your connection and try again."
    );
  }

  if (!res.ok) {
    let detail = "";
    try {
      const data = (await res.json()) as { error?: { message?: string } };
      detail = data?.error?.message ?? "";
    } catch {
      /* ignore non-JSON error bodies */
    }
    throw new Error(detail || "We couldn't upload your image. Please try again.");
  }

  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error("The image upload did not return a URL. Please try again.");
  }
  return data.secure_url;
}

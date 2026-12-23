"use client";

/**
 * Cloudinary upload helper (signed).
 *
 * The browser posts the image to our own Next.js API route
 * (/api/cloudinary/upload), which signs the upload with the Cloudinary API
 * secret server-side and returns the resulting URL. The secret never reaches
 * the client bundle.
 *
 * `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` is read only to show a "not configured"
 * hint in the UI — the cloud name is not a secret.
 */

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
      process.env.NEXT_PUBLIC_CLOUDINARY_ENABLED
  );
}

export async function uploadImageToCloudinary(
  file: File,
  opts?: { folder?: string }
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPG, PNG or WebP).");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("That image is too large. Please choose one under 5 MB.");
  }

  const form = new FormData();
  form.append("file", file);
  if (opts?.folder) form.append("folder", opts.folder);

  let res: Response;
  try {
    res = await fetch("/api/cloudinary/upload", { method: "POST", body: form });
  } catch {
    throw new Error(
      "We couldn't reach the image service. Please check your connection and try again."
    );
  }

  if (!res.ok) {
    let detail = "";
    try {
      const data = (await res.json()) as { error?: string };
      detail = data?.error ?? "";
    } catch {
      /* ignore non-JSON error bodies */
    }
    throw new Error(detail || "We couldn't upload your image. Please try again.");
  }

  const data = (await res.json()) as { url?: string };
  if (!data.url) {
    throw new Error("The image upload did not return a URL. Please try again.");
  }
  return data.url;
}

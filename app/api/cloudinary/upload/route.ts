import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

/**
 * Signed Cloudinary upload endpoint.
 *
 * The browser posts a single image or audio file to this route; the API secret
 * stays here on the server and is never shipped to the client. Images are
 * uploaded as image resources and audio as video resources (Cloudinary stores
 * audio under the "video" resource type). Configure either with the single env
 * var (server-only):
 *   CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
 * or the three separate values:
 *   CLOUDINARY_CLOUD_NAME (defaults to NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME),
 *   CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 */
export async function POST(request: Request) {
  const hasUrlConfig = Boolean(process.env.CLOUDINARY_URL);
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME ?? process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (hasUrlConfig) {
    // The SDK reads CLOUDINARY_URL from the environment on first use.
    cloudinary.config();
  } else if (cloudName && apiKey && apiSecret) {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
  } else {
    return NextResponse.json(
      {
        error:
          "Image uploads aren't configured yet. Add CLOUDINARY_URL (or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET).",
      },
      { status: 500 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was provided." }, { status: 400 });
  }

  const isImage = file.type.startsWith("image/");
  const isAudio = file.type.startsWith("audio/");
  if (!isImage && !isAudio) {
    return NextResponse.json(
      { error: "Please choose an image (JPG, PNG, WebP) or audio (MP3, WAV, M4A) file." },
      { status: 400 }
    );
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "That image is too large. Please choose one under 5 MB." },
      { status: 400 }
    );
  }
  if (isAudio && file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "That audio file is too large. Please choose one under 50 MB." },
      { status: 400 }
    );
  }

  const folderRaw = form.get("folder");
  const folder = typeof folderRaw === "string" && folderRaw ? folderRaw : undefined;

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const dataUri = `data:${file.type};base64,${buffer.toString("base64")}`;

    const result = await cloudinary.uploader.upload(dataUri, {
      folder,
      resource_type: isAudio ? "video" : "image",
      overwrite: false,
    });

    return NextResponse.json({
      url: result.secure_url,
      duration: typeof result.duration === "number" ? result.duration : undefined,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "We couldn't upload your file. Please try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

const IMAGE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "tif",
  "tiff",
  "heic",
  "heif",
  "avif",
  "svg",
];
const AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "weba"];

type CloudinaryModule = typeof import("cloudinary");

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
 *
 * IMPORTANT: the Cloudinary SDK parses and validates `CLOUDINARY_URL` at
 * *module load* time and throws when the value is malformed (for example an
 * `https://res.cloudinary.com/...` URL pasted in by mistake). A top-level
 * `import` would therefore crash this whole route module before any handler
 * code runs, and Next.js would serve an opaque HTML 500 page ("Request failed
 * (500)"). We instead import the SDK lazily inside the handler so a bad env var
 * always produces a clear JSON error instead of a module-load crash.
 */
async function loadCloudinary(): Promise<CloudinaryModule> {
  return import("cloudinary");
}

/** Detect whether a file is an image or audio, falling back to its extension. */
function detectKind(file: File): "image" | "audio" | null {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("audio/")) return "audio";

  const name = (file.name || "").toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  if (IMAGE_EXTENSIONS.includes(ext)) return "image";
  if (AUDIO_EXTENSIONS.includes(ext)) return "audio";
  return null;
}

function configErrorMessage(): string {
  return "Image uploads aren't available right now. Please try again later.";
}

export async function POST(request: Request) {
  // 1. Validate configuration up front, without loading the SDK, so a bad
  //    CLOUDINARY_URL can never crash the module.
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME ?? process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const urlConfig = process.env.CLOUDINARY_URL;

  const hasTrioConfig = Boolean(cloudName && apiKey && apiSecret);
  const hasUrlConfig = Boolean(urlConfig);

  if (!hasUrlConfig && !hasTrioConfig) {
    console.error(
      "[cloudinary/upload] missing configuration: set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME/CLOUDINARY_API_KEY/CLOUDINARY_API_SECRET"
    );
    return NextResponse.json({ error: configErrorMessage() }, { status: 503 });
  }

  if (hasUrlConfig && !/^cloudinary:\/\//i.test(urlConfig as string)) {
    console.error(
      "[cloudinary/upload] invalid CLOUDINARY_URL: it must begin with 'cloudinary://' (an https://res.cloudinary.com/... value is a common mistake)"
    );
    return NextResponse.json({ error: configErrorMessage() }, { status: 503 });
  }

  // 2. Parse and validate the uploaded file.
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

  if (file.size === 0) {
    return NextResponse.json({ error: "That file is empty. Please choose another file." }, { status: 400 });
  }

  const kind = detectKind(file);
  if (!kind) {
    return NextResponse.json(
      { error: "Please choose an image (JPG, PNG, WebP) or audio (MP3, WAV, M4A) file." },
      { status: 400 }
    );
  }

  const isAudio = kind === "audio";
  if (!isAudio && file.size > MAX_IMAGE_BYTES) {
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

  // 3. Load the SDK lazily and configure it.
  let cloudinary: CloudinaryModule["v2"];
  try {
    const mod = await loadCloudinary();
    cloudinary = mod.v2;
  } catch (err) {
    console.error("[cloudinary/upload] failed to load Cloudinary SDK", err);
    return NextResponse.json({ error: configErrorMessage() }, { status: 503 });
  }

  try {
    if (hasTrioConfig) {
      cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
    } else {
      // The SDK reads CLOUDINARY_URL from the environment on first use.
      cloudinary.config();
    }
  } catch (err) {
    console.error("[cloudinary/upload] failed to configure Cloudinary", err);
    return NextResponse.json({ error: configErrorMessage() }, { status: 503 });
  }

  // 4. Upload.
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const dataUri = `data:${file.type || (isAudio ? "audio/mpeg" : "image/jpeg")};base64,${buffer.toString("base64")}`;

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
    const raw = err instanceof Error ? err.message : "";
    console.error("[cloudinary/upload] upload failed", err);

    // Surface a user-friendly message; keep genuinely helpful validation hints.
    const invalid = /invalid|unsupported|not a valid|corrupt|too large|exceed/i.test(raw);
    const message = invalid && raw
      ? raw
      : "We couldn't upload your file. Please try again.";
    return NextResponse.json({ error: message }, { status: invalid ? 400 : 502 });
  }
}

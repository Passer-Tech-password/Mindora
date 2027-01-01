/**
 * TEMPORARY production diagnostic endpoint. Delete after use.
 *
 * Reports the runtime's module-load + env status as JSON so we can see the
 * real error behind a plain 500 on Vercel. It never imports the DB/auth chain
 * at module scope, so it can always respond.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Probe = { name: string; ok: boolean; detail: string };

async function probe(name: string, fn: () => Promise<unknown>): Promise<Probe> {
  try {
    const mod = await fn();
    return { name, ok: true, detail: typeof mod === "object" && mod !== null ? "loaded" : typeof mod };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return { name, ok: false, detail: `${e?.code ?? ""} ${e?.message ?? String(err)}`.trim() };
  }
}

export async function GET(): Promise<Response> {
  const versions = process.versions as unknown as Record<string, string>;

  const env = {
    NODE_ENV: process.env.NODE_ENV ?? null,
    VERCEL: process.env.VERCEL ?? null,
    MONGODB_URI: Boolean(process.env.MONGODB_URI),
    MONGODB_DB_NAME: process.env.MONGODB_DB_NAME ?? null,
    FIREBASE_ADMIN_PROJECT_ID: Boolean(process.env.FIREBASE_ADMIN_PROJECT_ID),
    FIREBASE_ADMIN_CLIENT_EMAIL: Boolean(process.env.FIREBASE_ADMIN_CLIENT_EMAIL),
    FIREBASE_ADMIN_PRIVATE_KEY: Boolean(process.env.FIREBASE_ADMIN_PRIVATE_KEY),
  };

  const probes: Probe[] = [];
  probes.push(await probe("firebase-admin/app", () => import("firebase-admin/app")));
  probes.push(await probe("firebase-admin/auth", () => import("firebase-admin/auth")));
  probes.push(await probe("mongoose", () => import("mongoose")));
  probes.push(await probe("mongodb", () => import("mongodb")));

  let dbDetail = "";
  let dbOk = false;
  try {
    const mod = await import("@/lib/mongodb");
    const mongoose = await mod.connectToDatabase();
    dbOk = true;
    dbDetail = `connected=${mongoose.connection.readyState}`;
  } catch (err: unknown) {
    const e = err as { name?: string; message?: string };
    dbDetail = `${e?.name ?? ""} ${e?.message ?? String(err)}`.trim();
  }

  return Response.json({
    node: versions.node,
    platform: process.platform,
    arch: process.arch,
    cwd: process.cwd(),
    requireModule: (process.features as unknown as Record<string, unknown>).require_module ?? null,
    nodeOptions: process.env.NODE_OPTIONS ?? null,
    env,
    modules: probes,
    database: { ok: dbOk, detail: dbDetail },
  });
}

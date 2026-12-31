/**
 * Server-only MongoDB (Mongoose) connection helper.
 *
 * A module-level cache keeps a single connection alive across serverless
 * invocations instead of opening a new one on every request.
 *
 * Never import this module from a client component.
 */

import dns from "node:dns";
import mongoose, { type Mongoose } from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME;

type MongooseCache = {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
};

declare global {
  // eslint-disable-next-line no-var
  var __mindoraMongoose: MongooseCache | undefined;
}

const cached: MongooseCache =
  global.__mindoraMongoose ?? { conn: null, promise: null };
global.__mindoraMongoose = cached;

export function isMongoConfigured(): boolean {
  return Boolean(MONGODB_URI);
}

/**
 * Return the shared Mongoose connection, creating it on first use.
 * Rejects with `mongodb-unconfigured` when MONGODB_URI is missing so callers
 * can surface a clear 503 instead of a generic server error.
 */
export async function connectToDatabase(): Promise<Mongoose> {
  if (cached.conn) return cached.conn;
  if (!MONGODB_URI) throw new Error("mongodb-unconfigured");

  if (!cached.promise) {
    cached.promise = openConnection().catch((err) => {
      cached.promise = null;
      logConnectionError(err);
      throw err;
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}

const PUBLIC_DNS_SERVERS = ["8.8.8.8", "1.1.1.1"];

const CONNECT_OPTIONS = {
  dbName: MONGODB_DB_NAME || undefined,
  bufferCommands: false,
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 8000,
};

/** Host portion of a `mongodb+srv://` URI (credentials stripped), or null. */
function srvHost(uri: string): string | null {
  const match = /^mongodb\+srv:\/\//i.exec(uri);
  if (!match) return null;
  const authority = uri.slice(match[0].length).split(/[/?]/)[0];
  const host = authority.includes("@")
    ? authority.slice(authority.lastIndexOf("@") + 1)
    : authority;
  return host || null;
}

/**
 * Some networks' DNS resolvers refuse the SRV lookup that `mongodb+srv://`
 * requires (`querySrv ECONNREFUSED`). When that happens, point the c-ares
 * resolvers at public DNS *before* connecting — retrying a failed
 * `mongoose.connect()` on the same connection is unreliable. This only affects
 * SRV/TXT lookups (dns.resolve*), never the OS resolver used by fetch.
 */
async function ensureSrvResolvable(uri: string): Promise<void> {
  const host = srvHost(uri);
  if (!host) return;
  try {
    await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
  } catch {
    console.warn(
      "[mongodb] SRV lookup was refused by the system resolver; using " +
        `public DNS servers (${PUBLIC_DNS_SERVERS.join(", ")}).`
    );
    dns.setServers(PUBLIC_DNS_SERVERS);
  }
}

async function openConnection(): Promise<Mongoose> {
  const uri = MONGODB_URI as string;
  await ensureSrvResolvable(uri);
  return mongoose.connect(uri, CONNECT_OPTIONS);
}

/**
 * Log a clear, actionable server-side message for connection failures without
 * leaking the connection string or credentials. The client still receives a
 * generic 500 from `apiErrorResponse`.
 */
function logConnectionError(err: unknown): void {
  const name = err instanceof Error ? err.name : "UnknownError";
  const message = err instanceof Error ? err.message : String(err);
  if (name === "MongooseServerSelectionError") {
    console.error(
      "[mongodb] Could not reach the MongoDB Atlas cluster. Confirm the " +
        "cluster is running and that this environment's IP is allowed in " +
        "Atlas → Network Access. Raw error:",
      message
    );
    return;
  }
  if (name === "MongoServerError" && /auth/i.test(message)) {
    console.error(
      "[mongodb] Authentication failed. Check the username/password in " +
        "MONGODB_URI (URL-encode special characters). Raw error:",
      message
    );
    return;
  }
  console.error("[mongodb] Connection failed:", message);
}

/**
 * Shared schema serialization: expose `id` instead of `_id`, drop `__v` and
 * convert any Date values to ISO strings so API responses match the existing
 * TypeScript record shapes (string ids + ISO timestamps).
 */
export function schemaToJSON(
  _doc: unknown,
  ret: Record<string, unknown>
): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
    delete ret._id;
  }
  for (const [key, value] of Object.entries(ret)) {
    if (value instanceof Date) ret[key] = value.toISOString();
  }
  return ret;
}

export const schemaOptions = {
  timestamps: true,
  // Store `_id` as a string so the migration can preserve the original
  // Firestore document IDs verbatim (their references stay intact) and so
  // new Mongoose documents still expose an opaque string id to the client.
  _id: String as unknown as boolean,
  toJSON: { virtuals: false, versionKey: false, transform: schemaToJSON },
  toObject: { virtuals: false, versionKey: false, transform: schemaToJSON },
};


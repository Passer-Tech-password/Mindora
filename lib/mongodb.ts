/**
 * Server-only MongoDB (Mongoose) connection helper.
 *
 * A module-level cache keeps a single connection alive across serverless
 * invocations instead of opening a new one on every request.
 *
 * Never import this module from a client component.
 */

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
    cached.promise = mongoose.connect(MONGODB_URI, {
      dbName: MONGODB_DB_NAME || undefined,
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
  }
  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }
  return cached.conn;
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


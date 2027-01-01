#!/usr/bin/env node
/**
 * Firestore → MongoDB Atlas one-way data migration.
 *
 * Design goals (see .trae/specs/mongodb-vercel-migration/plan.md, Stage 5):
 *   - NON-DESTRUCTIVE: never deletes documents and never overwrites documents
 *     that already exist in MongoDB (inserts are guarded with `$setOnInsert`).
 *   - IDEMPOTENT: each Firestore document id is preserved as the MongoDB `_id`,
 *     so re-running the script is a no-op for already-migrated documents.
 *   - DRY-RUN BY DEFAULT: pass `--apply` to actually write to MongoDB.
 *   - Firestore is left completely untouched (read-only).
 *
 * Usage:
 *   node scripts/migrate-firestore-to-mongo.mjs                 # dry run (default)
 *   node scripts/migrate-firestore-to-mongo.mjs --apply         # write to MongoDB
 *   node scripts/migrate-firestore-to-mongo.mjs --apply --collections=users,posts
 *
 * Required environment (read from .env.local / .env or the process env):
 *   MONGODB_URI, MONGODB_DB_NAME (optional)
 *   FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY
 */

import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import mongoose from "mongoose";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ----------------------------- Env loading ------------------------------- */

function loadEnvFile(file) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) return;
  for (const rawLine of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

/* --------------------------- Value conversion ---------------------------- */

/** Convert a Firestore value into a plain value Mongoose can store. */
function toMongoValue(value) {
  if (value === null || value === undefined) return value;

  const ctor = value.constructor?.name;

  // Firestore Timestamp → Date
  if (typeof value.toDate === "function" && typeof value.toMillis === "function") {
    return value.toDate();
  }
  // Firestore DocumentReference → path string
  if (ctor === "DocumentReference" && typeof value.path === "string") {
    return value.path;
  }
  // Firestore GeoPoint → { lat, lng }
  if (ctor === "GeoPoint" && typeof value.latitude === "number") {
    return { lat: value.latitude, lng: value.longitude };
  }
  if (Array.isArray(value)) return value.map(toMongoValue);
  if (typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value)) out[key] = toMongoValue(val);
    return out;
  }
  return value;
}

/* ------------------------------ Collections ------------------------------ */

// Firestore collection name === MongoDB collection name (1:1), matching the
// Mongoose models in lib/models/index.ts.
const COLLECTIONS = [
  "users",
  "userSettings",
  "moods",
  "savedItems",
  "notifications",
  "posts",
  "comments",
  "likes",
  "reports",
  "affirmations",
  "audios",
  "challenges",
  "blogPosts",
  "jobOpenings",
  "subscriptions",
  "newsletterSubscribers",
  "contactMessages",
  "appointments",
];

/* --------------------------------- Main ---------------------------------- */

function parseArgs(argv) {
  const apply = argv.includes("--apply");
  const filterArg = argv.find((a) => a.startsWith("--collections="));
  const selected = filterArg
    ? filterArg
        .slice("--collections=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : COLLECTIONS;
  return { apply, selected };
}

function initFirebase() {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY."
    );
  }
  if (!getApps().length) {
    initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
    });
  }
  return getFirestore();
}

/** Host portion of a mongodb+srv URI (credentials stripped), or null. */
function srvHost(uri) {
  const match = /^mongodb\+srv:\/\//i.exec(uri);
  if (!match) return null;
  const authority = uri.slice(match[0].length).split(/[/?]/)[0];
  const host = authority.includes("@")
    ? authority.slice(authority.lastIndexOf("@") + 1)
    : authority;
  return host || null;
}

/**
 * Some network resolvers refuse the SRV lookup required by `mongodb+srv://`
 * (querySrv ECONNREFUSED). Switch to public DNS before connecting when that
 * happens — retrying a failed mongoose.connect() is unreliable.
 */
async function connectMongo(uri) {
  const host = srvHost(uri);
  if (host) {
    try {
      await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
    } catch {
      console.warn(
        "[mongodb] SRV lookup refused by the system resolver; using public DNS servers (8.8.8.8, 1.1.1.1)."
      );
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
    }
  }
  await mongoose.connect(uri, {
    dbName: process.env.MONGODB_DB_NAME || undefined,
    serverSelectionTimeoutMS: 15000,
  });
}

async function main() {
  const { apply, selected } = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Missing MONGODB_URI.");

  console.log(`\nMindora Firestore → MongoDB migration`);
  console.log(`Mode: ${apply ? "APPLY (writing to MongoDB)" : "DRY RUN (no writes)"}`);
  console.log(`Collections: ${selected.join(", ")}\n`);

  const firestore = initFirebase();

  await connectMongo(uri);
  const db = mongoose.connection.db;

  let totalRead = 0;
  let totalInserted = 0;
  let totalExisting = 0;
  let totalFailed = 0;
  const problems = [];

  for (const name of selected) {
    if (!COLLECTIONS.includes(name)) {
      console.warn(`  ! skipping unknown collection "${name}"`);
      continue;
    }

    let snap;
    try {
      snap = await firestore.collection(name).get();
    } catch (err) {
      problems.push(`${name}: read failed — ${err.message}`);
      console.error(`  ✗ ${name}: read failed — ${err.message}`);
      continue;
    }

    const docs = snap.docs.map((doc) => ({
      _id: doc.id,
      ...toMongoValue(doc.data()),
    }));
    totalRead += docs.length;

    const collection = db.collection(name);
    let inserted = 0;
    let existing = 0;

    for (const doc of docs) {
      const already = await collection.findOne({ _id: doc._id }, { projection: { _id: 1 } });
      if (already) {
        existing += 1;
        continue;
      }
      if (apply) {
        try {
          // $setOnInsert: never overwrite an existing document.
          await collection.updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
        } catch (err) {
          totalFailed += 1;
          problems.push(`${name}/${doc._id}: write failed — ${err.message}`);
          console.error(`  ✗ ${name}/${doc._id}: ${err.message}`);
          continue;
        }
      }
      inserted += 1;
    }

    totalInserted += inserted;
    totalExisting += existing;

    const mongoCount = await collection.countDocuments();
    console.log(
      `  ${apply ? "✔" : "•"} ${name.padEnd(22)} firestore=${String(docs.length).padStart(5)} ` +
        `already_in_mongo=${String(existing).padStart(5)} ${apply ? "inserted" : "to_insert"}=${String(
          inserted
        ).padStart(5)} mongo_total=${mongoCount}`
    );
  }

  console.log("\nSummary");
  console.log(`  read from Firestore : ${totalRead}`);
  console.log(`  ${apply ? "inserted" : "would insert"}    : ${totalInserted}`);
  console.log(`  already in MongoDB  : ${totalExisting}`);
  if (totalFailed) console.log(`  failed              : ${totalFailed}`);

  if (problems.length) {
    console.log("\nProblems:");
    for (const p of problems) console.log(`  - ${p}`);
  }

  if (!apply) {
    console.log("\nThis was a dry run. Re-run with --apply to write to MongoDB.\n");
  } else {
    console.log("\nMigration complete. Firestore was not modified.\n");
  }

  await mongoose.disconnect();
  if (totalFailed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`\nMigration aborted: ${err.message}\n`);
  process.exit(1);
});

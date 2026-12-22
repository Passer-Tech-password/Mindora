"use client";

import type { FirebaseApp, FirebaseOptions } from "firebase/app";
import { initializeApp, getApps, getApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import { getAuth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { getFirestore } from "firebase/firestore";
import type { FirebaseStorage } from "firebase/storage";
import { getStorage } from "firebase/storage";

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let firestore: Firestore | null = null;
let storage: FirebaseStorage | null = null;
let initialized = false;

function readConfig(): FirebaseOptions | null {
  // These must be written as static `process.env.NEXT_PUBLIC_*` accesses so
  // Next.js can inline them into the client bundle. Dynamic lookups such as
  // `process.env[key]` are NOT inlined and resolve to undefined in the browser.
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;

  if (
    !apiKey ||
    !authDomain ||
    !projectId ||
    !storageBucket ||
    !messagingSenderId ||
    !appId
  ) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
  };
}

export function isFirebaseConfigured(): boolean {
  return readConfig() !== null;
}

function ensureInit(): { ok: boolean } {
  if (initialized) return { ok: !!app };
  initialized = true;
  const config = readConfig();
  if (!config) return { ok: false };
  try {
    app = getApps().length ? getApp() : initializeApp(config);
    auth = getAuth(app);
    firestore = getFirestore(app);
    storage = getStorage(app);
    return { ok: true };
  } catch {
    app = null;
    auth = null;
    firestore = null;
    storage = null;
    return { ok: false };
  }
}

export function getFirebaseApp(): FirebaseApp | null {
  ensureInit();
  return app;
}

export function getFirebaseAuth(): Auth | null {
  ensureInit();
  return auth;
}

export function getFirebaseFirestore(): Firestore | null {
  ensureInit();
  return firestore;
}

export function getFirebaseStorage(): FirebaseStorage | null {
  ensureInit();
  return storage;
}

export const COLLECTIONS = {
  users: "users",
  posts: "posts",
  comments: "comments",
  likes: "likes",
  reports: "reports",
  communityChallenges: "communityChallenges",
  notifications: "notifications",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

"use client";

/**
 * Website content (blog posts) backed directly by Cloud Firestore so the admin
 * dashboard keeps working on the free Spark plan, where Cloud Functions cannot
 * be deployed. Reads/writes are guarded by the Firestore rules in
 * firestore.rules (public read for published posts, admin-only writes).
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { getFirebaseFirestore } from "./config";

const BLOG_POSTS = "blogPosts";

export interface BlogPostAdminRecord {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  author: string;
  readMinutes: number;
  published: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface BlogPostInput {
  title: string;
  excerpt: string;
  content: string;
  category: string;
  author: string;
  readMinutes: number;
  published: boolean;
}

function requireDb() {
  const db = getFirebaseFirestore();
  if (!db) {
    throw new Error(
      "Website content can't be reached right now. Please refresh and try again."
    );
  }
  return db;
}

function toIsoOrUndefined(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === "object" && value !== null && "toDate" in value) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function normalizePost(
  id: string,
  raw: Record<string, unknown>
): BlogPostAdminRecord {
  return {
    id,
    title: String(raw.title ?? ""),
    excerpt: String(raw.excerpt ?? ""),
    content: String(raw.content ?? ""),
    category: String(raw.category ?? "Wellness"),
    author: String(raw.author ?? "Mindora Team"),
    readMinutes: Number(raw.readMinutes ?? 4),
    published: raw.published === true,
    createdAt: toIsoOrUndefined(raw.createdAt),
    updatedAt: toIsoOrUndefined(raw.updatedAt),
  };
}

export async function fetchAllBlogPosts(): Promise<BlogPostAdminRecord[]> {
  const db = requireDb();
  const snapshot = await getDocs(query(collection(db, BLOG_POSTS)));
  return snapshot.docs
    .map((d) => normalizePost(d.id, d.data()))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function createBlogPost(
  input: BlogPostInput
): Promise<BlogPostAdminRecord> {
  const db = requireDb();
  const payload = {
    title: input.title.trim(),
    excerpt: input.excerpt.trim(),
    content: input.content.trim(),
    category: input.category.trim() || "Wellness",
    author: input.author.trim() || "Mindora Team",
    readMinutes: input.readMinutes,
    published: input.published,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, BLOG_POSTS), payload);
  const now = new Date().toISOString();
  return normalizePost(ref.id, { ...payload, createdAt: now, updatedAt: now });
}

export async function updateBlogPost(
  id: string,
  patch: Partial<BlogPostInput>
): Promise<void> {
  const db = requireDb();
  await updateDoc(doc(db, BLOG_POSTS, id), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteBlogPost(id: string): Promise<void> {
  const db = requireDb();
  await deleteDoc(doc(db, BLOG_POSTS, id));
}

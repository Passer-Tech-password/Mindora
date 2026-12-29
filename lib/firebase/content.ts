"use client";

/**
 * Website content (blog posts) served by the Next.js admin API routes backed
 * by MongoDB Atlas. Direct browser→Firestore access was removed because
 * MongoDB has no client SDK or security-rules equivalent; the Firebase ID
 * token authorises each admin request instead.
 */

import { apiRequest, type CallableResult } from "./functions";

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

const UNREACHABLE =
  "Website content can't be reached right now. Please refresh and try again.";

function unwrap<T>(result: CallableResult<T>): T {
  if (result.status === "ok") return result.data as T;
  throw new Error(result.error ?? UNREACHABLE);
}

/** List all blog posts (drafts included). Admin-only. */
export async function fetchAllBlogPosts(): Promise<BlogPostAdminRecord[]> {
  const result = await apiRequest<BlogPostAdminRecord[]>("/api/admin/blog");
  return unwrap(result) ?? [];
}

/** Create a blog post. Admin-only. */
export async function createBlogPost(
  input: BlogPostInput
): Promise<BlogPostAdminRecord> {
  const result = await apiRequest<BlogPostAdminRecord>("/api/admin/blog", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return unwrap(result);
}

/** Update a blog post. Admin-only. */
export async function updateBlogPost(
  id: string,
  patch: Partial<BlogPostInput>
): Promise<void> {
  const result = await apiRequest(`/api/admin/blog/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  unwrap(result);
}

/** Delete a blog post. Admin-only. */
export async function deleteBlogPost(id: string): Promise<void> {
  const result = await apiRequest(`/api/admin/blog/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  unwrap(result);
}

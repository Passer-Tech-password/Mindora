/**
 * Mongoose models mirroring the existing Firestore collections.
 *
 * Server-only: import these from API routes / server code, never from client
 * components. Collection names match the Firestore collections so migrated
 * data maps 1:1.
 */

import { Schema, model, models, Types, type Model } from "mongoose";
import { schemaOptions } from "@/lib/mongodb";

/** Reuse the existing model on hot-reload instead of recompiling it. */
function defineModel(name: string, collection: string, schema: Schema): Model<unknown> {
  const existing = models[name] as Model<unknown> | undefined;
  if (existing) return existing;

  // `_id` must be declared as a *path*: setting it in the schema options is a
  // no-op in Mongoose, which would silently leave the default ObjectId `_id`
  // in place. String ids let the Firestore → MongoDB migration keep document
  // ids verbatim (so references stay intact) and stop `findById` from throwing
  // a CastError when it is handed a non-ObjectId id.
  schema.add({
    _id: { type: String, default: () => new Types.ObjectId().toHexString() },
  });

  return model(name, schema, collection) as unknown as Model<unknown>;
}

const timestamps = schemaOptions;
const ids = { _id: false } as const;

/* --------------------------------- Users -------------------------------- */

const notificationPrefsSchema = new Schema(
  {
    dailyCheckIn: { type: Boolean, default: true },
    eveningWindDown: { type: Boolean, default: true },
    communityReplies: { type: Boolean, default: false },
    productUpdates: { type: Boolean, default: true },
    reminderTime: { type: String, default: "08:30" },
  },
  ids
);

const privacyPrefsSchema = new Schema(
  {
    postsPrivate: { type: Boolean, default: true },
    showInDirectory: { type: Boolean, default: false },
    shareStreakBadge: { type: Boolean, default: true },
    defaultVisibility: { type: String, default: "anonymous" },
    allowFriendRequests: { type: Boolean, default: false },
  },
  ids
);

const userSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true, index: true },
    displayName: { type: String, default: "" },
    fullName: { type: String, default: "" },
    firstName: { type: String, default: "" },
    lastName: { type: String, default: "" },
    email: { type: String, default: "", index: true },
    avatar: { type: String, default: null },
    photoURL: { type: String, default: null },
    country: { type: String, default: null },
    state: { type: String, default: null },
    profileCompleted: { type: Boolean, default: false },
    lastMood: { type: String, default: "" },
    role: { type: String, default: "user" },
    plan: { type: String, default: null },
    subscriptionStatus: { type: String, default: "free" },
    subscriptionPlan: { type: String, default: null },
    subscriptionCurrentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    stripeCustomerId: { type: String, default: null, index: true },
    stripeSubscriptionId: { type: String, default: null },
  },
  timestamps
);

const userSettingsSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true, index: true },
    timezone: { type: String, default: "America/Los_Angeles" },
    notifications: { type: notificationPrefsSchema, default: () => ({}) },
    privacy: { type: privacyPrefsSchema, default: () => ({}) },
  },
  timestamps
);

/* ------------------------------- User data ------------------------------- */

const moodSchema = new Schema(
  {
    uid: { type: String, required: true, index: true },
    label: { type: String, required: true },
    emoji: { type: String, required: true },
    note: { type: String, default: "" },
  },
  timestamps
);

const savedItemSchema = new Schema(
  {
    uid: { type: String, required: true, index: true },
    kind: { type: String, required: true },
    refId: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, default: "" },
    gradient: { type: String, default: "" },
  },
  timestamps
);
savedItemSchema.index({ uid: 1, kind: 1, refId: 1 }, { unique: true });

const notificationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, default: "" },
    body: { type: String, default: "" },
    read: { type: Boolean, default: false },
  },
  timestamps
);

/* ------------------------------- Community ------------------------------- */

const postSchema = new Schema(
  {
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, default: "" },
    isAnonymous: { type: Boolean, default: false },
    category: { type: String, default: "General", index: true },
    content: { type: String, required: true },
    likesCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
  },
  timestamps
);

const commentSchema = new Schema(
  {
    postId: { type: String, required: true, index: true },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, default: "" },
    isAnonymous: { type: Boolean, default: false },
    content: { type: String, required: true },
    likesCount: { type: Number, default: 0 },
  },
  timestamps
);

const likeSchema = new Schema(
  {
    postId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
  },
  timestamps
);
likeSchema.index({ postId: 1, userId: 1 }, { unique: true });

const reportSchema = new Schema(
  {
    targetType: { type: String, required: true },
    targetId: { type: String, required: true, index: true },
    reporterId: { type: String, required: true, index: true },
    reason: { type: String, default: "" },
    details: { type: String, default: "" },
    status: { type: String, default: "pending", index: true },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
  },
  timestamps
);

/* -------------------------------- Content -------------------------------- */

const affirmationSchema = new Schema(
  {
    text: { type: String, required: true },
    category: { type: String, default: "General", index: true },
    author: { type: String, default: "Admin" },
    authorUid: { type: String, default: null },
  },
  timestamps
);

const audioSchema = new Schema(
  {
    title: { type: String, required: true },
    category: { type: String, default: "Ambient", index: true },
    durationSec: { type: Number, default: 240 },
    sizeKb: { type: Number, default: 4200 },
    audioUrl: { type: String, default: null },
    storagePath: { type: String, default: null },
    published: { type: Boolean, default: true, index: true },
  },
  timestamps
);

const challengeSchema = new Schema(
  {
    title: { type: String, required: true },
    days: { type: Number, default: 7 },
    participants: { type: Number, default: 0 },
    status: { type: String, default: "Active" },
  },
  timestamps
);

const blogPostSchema = new Schema(
  {
    title: { type: String, required: true },
    excerpt: { type: String, default: "" },
    category: { type: String, default: "General" },
    author: { type: String, default: "Mindora Team" },
    readMinutes: { type: Number, default: 5 },
    content: { type: String, default: "" },
    published: { type: Boolean, default: false, index: true },
  },
  timestamps
);

const jobOpeningSchema = new Schema(
  {
    title: { type: String, required: true },
    team: { type: String, default: "" },
    location: { type: String, default: "" },
    type: { type: String, default: "Full-time" },
    description: { type: String, default: "" },
    status: { type: String, default: "open", index: true },
  },
  timestamps
);

/* ---------------------------- System / misc ------------------------------ */

const subscriptionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    stripeCustomerId: { type: String, default: null, index: true },
    stripeSubscriptionId: { type: String, default: null, index: true },
    status: { type: String, default: "free" },
    plan: { type: String, default: null },
    pricePaid: { type: Number, default: 0 },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
  },
  timestamps
);

const newsletterSubscriberSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, index: true },
  },
  timestamps
);

const contactMessageSchema = new Schema(
  {
    name: { type: String, default: "" },
    email: { type: String, default: "" },
    subject: { type: String, default: "" },
    message: { type: String, required: true },
    uid: { type: String, default: null },
    status: { type: String, default: "new" },
  },
  timestamps
);

const appointmentSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, default: "" },
    userName: { type: String, default: "" },
    type: { type: String, default: "physical" },
    scheduledAt: { type: Date, required: true, index: true },
    location: { type: String, default: null },
    meetingLink: { type: String, default: null },
    reason: { type: String, default: "" },
    status: { type: String, default: "pending", index: true },
    adminNote: { type: String, default: null },
    proposedAt: { type: Date, default: null },
    notifiedAt: { type: Date, default: null },
  },
  timestamps
);

/* -------------------------------- Exports -------------------------------- */

export const User = defineModel("User", "users", userSchema);
export const UserSettings = defineModel("UserSettings", "userSettings", userSettingsSchema);
export const Mood = defineModel("Mood", "moods", moodSchema);
export const SavedItem = defineModel("SavedItem", "savedItems", savedItemSchema);
export const Notification = defineModel("Notification", "notifications", notificationSchema);
export const Post = defineModel("Post", "posts", postSchema);
export const Comment = defineModel("Comment", "comments", commentSchema);
export const Like = defineModel("Like", "likes", likeSchema);
export const Report = defineModel("Report", "reports", reportSchema);
export const Affirmation = defineModel("Affirmation", "affirmations", affirmationSchema);
export const Audio = defineModel("Audio", "audios", audioSchema);
export const Challenge = defineModel("Challenge", "challenges", challengeSchema);
export const BlogPost = defineModel("BlogPost", "blogPosts", blogPostSchema);
export const JobOpening = defineModel("JobOpening", "jobOpenings", jobOpeningSchema);
export const Subscription = defineModel("Subscription", "subscriptions", subscriptionSchema);
export const NewsletterSubscriber = defineModel(
  "NewsletterSubscriber",
  "newsletterSubscribers",
  newsletterSubscriberSchema
);
export const ContactMessage = defineModel("ContactMessage", "contactMessages", contactMessageSchema);
export const Appointment = defineModel("Appointment", "appointments", appointmentSchema);

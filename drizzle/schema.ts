import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, mediumtext, unique } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  profileName: varchar("profileName", { length: 120 }),
  avatarUrl: mediumtext("avatarUrl"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const guestProfiles = mysqlTable("facehot_guest_profiles", {
  accessToken: varchar("accessToken", { length: 128 }).primaryKey(),
  recoveryCodeHash: varchar("recoveryCodeHash", { length: 64 }).unique(),
  profileName: varchar("profileName", { length: 120 }).notNull(),
  avatarUrl: mediumtext("avatarUrl"),
  location: varchar("location", { length: 120 }),
  countryCode: varchar("countryCode", { length: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const posts = mysqlTable("facehot_posts", {
  id: varchar("id", { length: 64 }).primaryKey(),
  authorKey: varchar("authorKey", { length: 64 }).notNull(),
  authorName: varchar("authorName", { length: 120 }).notNull(),
  text: text("text").notNull(),
  mediaType: mysqlEnum("mediaType", ["image", "video"]),
  mediaUrl: mediumtext("mediaUrl"),
  viewCount: int("viewCount").default(0).notNull(),
  playCount: int("playCount").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Post = typeof posts.$inferSelect;
export type InsertPost = typeof posts.$inferInsert;

export const comments = mysqlTable("facehot_comments", {
  id: varchar("id", { length: 64 }).primaryKey(),
  postId: varchar("postId", { length: 64 }).notNull(),
  authorKey: varchar("authorKey", { length: 64 }).notNull(),
  authorName: varchar("authorName", { length: 120 }).notNull(),
  text: text("text").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Comment = typeof comments.$inferSelect;
export type InsertComment = typeof comments.$inferInsert;

export const postLikes = mysqlTable("facehot_post_likes", {
  postId: varchar("postId", { length: 64 }).notNull(),
  authorKey: varchar("authorKey", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({
  postAuthorUnique: unique("facehot_post_likes_post_author_unique").on(table.postId, table.authorKey),
}));

export const postViews = mysqlTable("facehot_post_views", {
  postId: varchar("postId", { length: 64 }).notNull(),
  viewerKey: varchar("viewerKey", { length: 128 }).notNull(),
  viewerOpenId: varchar("viewerOpenId", { length: 64 }),
  viewerName: varchar("viewerName", { length: 120 }),
  viewerAvatarUrl: mediumtext("viewerAvatarUrl"),
  viewerLocation: varchar("viewerLocation", { length: 160 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => ({
  postViewerUnique: unique("facehot_post_views_post_viewer_unique").on(table.postId, table.viewerKey),
}));

export const messages = mysqlTable("facehot_messages", {
  id: varchar("id", { length: 64 }).primaryKey(),
  senderOpenId: varchar("senderOpenId", { length: 64 }).notNull(),
  recipientOpenId: varchar("recipientOpenId", { length: 64 }).notNull(),
  text: text("text").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  readAt: timestamp("readAt"),
});

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

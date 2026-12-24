import { and, asc, desc, eq, inArray, like, ne, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2";
import { comments, InsertComment, InsertMessage, InsertPost, messages, posts, postLikes, postViews, InsertUser, users, guestProfiles } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const pool = mysql.createPool({
        uri: process.env.DATABASE_URL,
        waitForConnections: true,
        connectionLimit: 10,
        maxIdle: 5,
        idleTimeout: 240_000,
        enableKeepAlive: true,
      });
      _db = drizzle(pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getFaceHotGuestProfile(accessToken: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.select().from(guestProfiles).where(eq(guestProfiles.accessToken, accessToken)).limit(1);
  return result[0] ?? null;
}

export async function saveFaceHotGuestProfile(accessToken: string, profileName: string, avatarUrl?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await getFaceHotGuestProfile(accessToken);
  const values = { accessToken, profileName: profileName.trim().slice(0, 120), avatarUrl: avatarUrl ?? null };
  if (existing) await db.update(guestProfiles).set(values).where(eq(guestProfiles.accessToken, accessToken));
  else await db.insert(guestProfiles).values(values);
  return values;
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function listFaceHotPosts() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  const [postRows, commentRows, likeRows] = await Promise.all([
    db.select().from(posts).orderBy(desc(posts.createdAt)),
    db.select().from(comments).orderBy(comments.createdAt),
    db.select().from(postLikes),
  ]);

  return postRows.map(post => ({
    ...post,
    likes: likeRows.filter(like => like.postId === post.id).map(like => like.authorKey),
    comments: commentRows
      .filter(comment => comment.postId === post.id)
      .map(comment => ({
        id: comment.id,
        authorKey: comment.authorKey,
        author: comment.authorName,
        text: comment.text,
        createdAt: comment.createdAt,
      })),
  }));
}

export async function searchFaceHotPosts(query: string) {
  const normalized = query.trim();
  if (!normalized) return [];
  const allPosts = await listFaceHotPosts();
  const needle = normalized.toLocaleLowerCase();
  return allPosts.filter(post => `${post.text} ${post.authorName}`.toLocaleLowerCase().includes(needle)).slice(0, 50);
}

export async function getFaceHotProfile(openId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const profile = await db.select({
    openId: users.openId,
    name: users.name,
    profileName: users.profileName,
    avatarUrl: users.avatarUrl,
    email: users.email,
  }).from(users).where(eq(users.openId, openId)).limit(1);
  if (profile.length === 0) return null;
  const profilePosts = (await listFaceHotPosts()).filter(post => post.authorKey === openId);
  return { user: profile[0], posts: profilePosts };
}

export async function updateFaceHotProfile(openId: string, profileName: string, avatarUrl?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(users).set({ profileName: profileName.trim().slice(0, 120), avatarUrl: avatarUrl ?? null }).where(eq(users.openId, openId));
}

export async function recordFaceHotView(postId: string, viewerKey: string, viewerOpenId?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await db.select({ postId: postViews.postId }).from(postViews)
    .where(and(eq(postViews.postId, postId), eq(postViews.viewerKey, viewerKey))).limit(1);
  if (existing.length > 0) return false;
  const viewer = viewerOpenId
    ? (await db.select({ name: users.name, profileName: users.profileName, avatarUrl: users.avatarUrl }).from(users).where(eq(users.openId, viewerOpenId)).limit(1))[0]
    : undefined;
  await db.insert(postViews).values({
    postId,
    viewerKey,
    viewerOpenId: viewerOpenId ?? null,
    viewerName: viewer?.profileName ?? viewer?.name ?? null,
    viewerAvatarUrl: viewer?.avatarUrl ?? null,
  });
  await db.update(posts).set({ viewCount: sql`${posts.viewCount} + 1` }).where(eq(posts.id, postId));
  return true;
}

export async function listFaceHotViewers(postId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select({
    viewerKey: postViews.viewerKey,
    viewerOpenId: postViews.viewerOpenId,
    viewerName: postViews.viewerName,
    viewerAvatarUrl: postViews.viewerAvatarUrl,
    createdAt: postViews.createdAt,
  }).from(postViews)
    .where(eq(postViews.postId, postId))
    .orderBy(desc(postViews.createdAt));
}

export async function createFaceHotPost(post: InsertPost) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(posts).values(post);
  return post;
}

export async function updateFaceHotPost(postId: string, authorKey: string, text: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(posts).set({ text }).where(and(eq(posts.id, postId), eq(posts.authorKey, authorKey)));
}

export async function deleteFaceHotPost(postId: string, authorKey: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const ownedPost = await db.select({ id: posts.id }).from(posts).where(and(eq(posts.id, postId), eq(posts.authorKey, authorKey))).limit(1);
  if (ownedPost.length === 0) return;
  await db.delete(comments).where(eq(comments.postId, postId));
  await db.delete(postLikes).where(eq(postLikes.postId, postId));
  await db.delete(posts).where(and(eq(posts.id, postId), eq(posts.authorKey, authorKey)));
}

export async function createFaceHotComment(comment: InsertComment) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const post = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, comment.postId)).limit(1);
  if (post.length === 0) throw new Error("Post not found");
  await db.insert(comments).values(comment);
  return comment;
}

export async function toggleFaceHotLike(postId: string, authorKey: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await db.select().from(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.authorKey, authorKey))).limit(1);
  if (existing.length > 0) {
    await db.delete(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.authorKey, authorKey)));
    return false;
  }
  await db.insert(postLikes).values({ postId, authorKey });
  return true;
}

export async function searchFaceHotUsers(currentOpenId: string, query: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const normalized = query.trim();
  if (!normalized) return [];
  return db.select({ openId: users.openId, name: users.name, profileName: users.profileName, avatarUrl: users.avatarUrl, email: users.email })
    .from(users)
    .where(and(
      ne(users.openId, currentOpenId),
      or(like(users.name, `%${normalized}%`), like(users.profileName, `%${normalized}%`), like(users.email, `%${normalized}%`)),
    ))
    .limit(20);
}

export async function listFaceHotConversationUsers(currentOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(messages)
    .where(or(eq(messages.senderOpenId, currentOpenId), eq(messages.recipientOpenId, currentOpenId)))
    .orderBy(desc(messages.createdAt));
  const partnerIds = Array.from(new Set(rows.map(row => row.senderOpenId === currentOpenId ? row.recipientOpenId : row.senderOpenId)));
  if (partnerIds.length === 0) return [];
  const partnerUsers = await db.select({ openId: users.openId, name: users.name, profileName: users.profileName, avatarUrl: users.avatarUrl, email: users.email })
    .from(users).where(inArray(users.openId, partnerIds));
  return partnerIds.map(openId => ({
    user: partnerUsers.find(partner => partner.openId === openId) ?? { openId, name: "Usuario", profileName: null, avatarUrl: null, email: null },
    lastMessage: rows.find(row => row.senderOpenId === currentOpenId ? row.recipientOpenId === openId : row.senderOpenId === openId),
  }));
}

export async function listFaceHotMessages(currentOpenId: string, otherOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(messages)
    .where(or(
      and(eq(messages.senderOpenId, currentOpenId), eq(messages.recipientOpenId, otherOpenId)),
      and(eq(messages.senderOpenId, otherOpenId), eq(messages.recipientOpenId, currentOpenId)),
    ))
    .orderBy(asc(messages.createdAt));
}

export async function createFaceHotMessage(message: InsertMessage) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const recipient = await db.select({ openId: users.openId }).from(users).where(eq(users.openId, message.recipientOpenId)).limit(1);
  if (recipient.length === 0) throw new Error("Recipient not found");
  await db.insert(messages).values(message);
  return message;
}

export async function markFaceHotMessagesRead(currentOpenId: string, otherOpenId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(messages).set({ readAt: new Date() }).where(and(
    eq(messages.senderOpenId, otherOpenId),
    eq(messages.recipientOpenId, currentOpenId),
  ));
}

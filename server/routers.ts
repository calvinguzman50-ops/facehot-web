import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  createFaceHotComment,
  createFaceHotPost,
  deleteFaceHotPost,
  listFaceHotPosts,
  listFaceHotConversationUsers,
  listFaceHotMessages,
  listFaceHotViewers,
  markFaceHotMessagesRead,
  searchFaceHotUsers,
  createFaceHotMessage,
  getFaceHotProfile,
  recordFaceHotView,
  searchFaceHotPosts,
  toggleFaceHotLike,
  updateFaceHotProfile,
  updateFaceHotPost,
  getFaceHotGuestProfile,
  saveFaceHotGuestProfile,
} from "./db";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),
  facehot: router({
    list: publicProcedure.query(async () => listFaceHotPosts()),
    searchPosts: publicProcedure.input(z.object({ query: z.string().max(120) })).query(({ input }) => searchFaceHotPosts(input.query)),
    profile: publicProcedure.input(z.object({ openId: z.string().min(1).max(64) })).query(({ input }) => getFaceHotProfile(input.openId)),
    guestProfile: publicProcedure.input(z.object({ accessToken: z.string().min(1).max(128) })).query(({ input }) => getFaceHotGuestProfile(input.accessToken)),
    saveGuestProfile: publicProcedure.input(z.object({ accessToken: z.string().max(128).optional(), profileName: z.string().min(1).max(120), avatarUrl: z.string().max(5_000_000).optional() })).mutation(({ input }) => saveFaceHotGuestProfile(input.accessToken ?? randomUUID(), input.profileName, input.avatarUrl)),
    viewers: publicProcedure.input(z.object({ postId: z.string().min(1).max(64) })).query(({ input }) => listFaceHotViewers(input.postId)),
    recordView: publicProcedure.input(z.object({ postId: z.string().min(1).max(64), viewerKey: z.string().min(1).max(128) })).mutation(({ ctx, input }) => recordFaceHotView(input.postId, input.viewerKey, ctx.user?.openId)),
    createPost: publicProcedure.input(z.object({
      id: z.string().min(1).max(64),
      authorKey: z.string().min(1).max(64),
      authorName: z.string().min(1).max(120),
      text: z.string().max(10000),
      mediaType: z.enum(["image", "video"]).optional(),
      mediaUrl: z.string().max(50_000_000).optional(),
    })).mutation(async ({ input }) => {
      await createFaceHotPost({ ...input, text: input.text.trim() });
      return { success: true } as const;
    }),
    updatePost: publicProcedure.input(z.object({
      postId: z.string().min(1).max(64),
      authorKey: z.string().min(1).max(64),
      text: z.string().max(10000),
    })).mutation(async ({ input }) => {
      await updateFaceHotPost(input.postId, input.authorKey, input.text.trim());
      return { success: true } as const;
    }),
    deletePost: publicProcedure.input(z.object({
      postId: z.string().min(1).max(64),
      authorKey: z.string().min(1).max(64),
    })).mutation(async ({ input }) => {
      await deleteFaceHotPost(input.postId, input.authorKey);
      return { success: true } as const;
    }),
    addComment: publicProcedure.input(z.object({
      id: z.string().min(1).max(64),
      postId: z.string().min(1).max(64),
      authorKey: z.string().min(1).max(64),
      authorName: z.string().min(1).max(120),
      text: z.string().min(1).max(5000),
    })).mutation(async ({ input }) => {
      await createFaceHotComment({ ...input, text: input.text.trim() });
      return { success: true } as const;
    }),
    toggleLike: publicProcedure.input(z.object({
      postId: z.string().min(1).max(64),
      authorKey: z.string().min(1).max(64),
    })).mutation(async ({ input }) => ({ liked: await toggleFaceHotLike(input.postId, input.authorKey) })),
    searchUsers: protectedProcedure.input(z.object({
      query: z.string().max(120),
    })).query(({ ctx, input }) => searchFaceHotUsers(ctx.user.openId, input.query)),
    conversations: protectedProcedure.query(({ ctx }) => listFaceHotConversationUsers(ctx.user.openId)),
    messages: protectedProcedure.input(z.object({
      otherOpenId: z.string().min(1).max(64),
    })).query(async ({ ctx, input }) => {
      const result = await listFaceHotMessages(ctx.user.openId, input.otherOpenId);
      await markFaceHotMessagesRead(ctx.user.openId, input.otherOpenId);
      return result;
    }),
    sendMessage: protectedProcedure.input(z.object({
      id: z.string().min(1).max(64),
      recipientOpenId: z.string().min(1).max(64),
      text: z.string().min(1).max(5000),
    })).mutation(({ ctx, input }) => createFaceHotMessage({
      ...input,
      senderOpenId: ctx.user.openId,
      text: input.text.trim(),
    })),
    updateProfile: protectedProcedure.input(z.object({
      profileName: z.string().min(1).max(120),
      avatarUrl: z.string().max(5_000_000).optional(),
    })).mutation(({ ctx, input }) => updateFaceHotProfile(ctx.user.openId, input.profileName, input.avatarUrl)),
  }),
});

export type AppRouter = typeof appRouter;

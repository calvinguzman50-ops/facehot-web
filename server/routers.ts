import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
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
  createFaceHotGuestProfile,
  saveFaceHotGuestProfile,
  verifyFaceHotGuestProfile,
  getFaceHotPostOwner,
  listFaceHotUsers,
  recordFaceHotVideoPlay,
} from "./db";

function isValidMediaUrl(value: string): boolean {
  return (
    value.startsWith("/manus-storage/") ||
    value.startsWith("https://") ||
    value.startsWith("http://") ||
    value.startsWith("data:image/") ||
    value.startsWith("data:video/")
  );
}

async function authorizePostOwner(user: { openId: string } | null, authorKey: string, recoveryCode?: string) {
  if (user?.openId === authorKey) return;
  if (user) {
    throw new TRPCError({ code: "FORBIDDEN", message: "No puedes modificar publicaciones de otra cuenta." });
  }
  if (recoveryCode && (await verifyFaceHotGuestProfile(authorKey, recoveryCode))) return;
  throw new TRPCError({
    code: "UNAUTHORIZED",
    message: "Se requiere el código de recuperación del perfil visitante.",
  });
}

export const appRouter = router({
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
    searchPosts: publicProcedure
      .input(z.object({ query: z.string().max(120) }))
      .query(({ input }) => searchFaceHotPosts(input.query)),
    profile: publicProcedure
      .input(z.object({ openId: z.string().min(1).max(128) }))
      .query(({ input }) => getFaceHotProfile(input.openId)),
    guestProfile: publicProcedure
      .input(z.object({ recoveryCode: z.string().min(1).max(128) }))
      .query(({ input }) => getFaceHotGuestProfile(input.recoveryCode)),
    createGuestProfile: publicProcedure
      .input(
        z.object({
          profileName: z.string().min(1).max(120),
          avatarUrl: z.string().max(5_000_000).refine(isValidMediaUrl, "Formato de imagen no válido.").optional(),
          location: z.string().max(120).optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        createFaceHotGuestProfile(input.profileName, input.avatarUrl, input.location, ctx.countryCode)
      ),
    updateGuestProfile: publicProcedure
      .input(
        z.object({
          accessToken: z.string().min(1).max(128),
          recoveryCode: z.string().min(1).max(128),
          profileName: z.string().min(1).max(120),
          avatarUrl: z.string().max(5_000_000).refine(isValidMediaUrl, "Formato de imagen no válido.").optional(),
          location: z.string().max(120).optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        saveFaceHotGuestProfile(
          input.accessToken,
          input.recoveryCode,
          input.profileName,
          input.avatarUrl,
          input.location,
          ctx.countryCode
        )
      ),
    viewers: publicProcedure
      .input(
        z.object({
          postId: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
          recoveryCode: z.string().max(128).optional(),
        })
      )
      .query(async ({ ctx, input }) => {
        const ownerKey = await getFaceHotPostOwner(input.postId);
        if (!ownerKey) throw new TRPCError({ code: "NOT_FOUND", message: "Publicación no encontrada." });
        if (ownerKey !== input.authorKey) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Solo quien publicó puede ver quién vio esta publicación.",
          });
        }
        await authorizePostOwner(ctx.user, ownerKey, input.recoveryCode);
        return listFaceHotViewers(input.postId);
      }),
    recordView: publicProcedure
      .input(z.object({ postId: z.string().min(1).max(64), viewerKey: z.string().min(1).max(128) }))
      .mutation(({ ctx, input }) =>
        recordFaceHotView(input.postId, input.viewerKey, ctx.user?.openId, ctx.countryCode)
      ),
    recordVideoPlay: publicProcedure
      .input(z.object({ postId: z.string().min(1).max(64) }))
      .mutation(({ input }) => recordFaceHotVideoPlay(input.postId)),
    createPost: publicProcedure
      .input(
        z.object({
          id: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
          authorName: z.string().min(1).max(120),
          recoveryCode: z.string().max(128).optional(),
          text: z.string().max(10000),
          mediaType: z.enum(["image", "video"]).optional(),
          mediaUrl: z.string().max(16_000_000).refine(isValidMediaUrl, "URL de archivo no válida.").optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await authorizePostOwner(ctx.user, input.authorKey, input.recoveryCode);
        const trimmedText = input.text.trim();
        if (!trimmedText && !input.mediaUrl) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Escribe algo o selecciona un archivo." });
        }
        const profile = !ctx.user ? await verifyFaceHotGuestProfile(input.authorKey, input.recoveryCode!) : null;
        const { recoveryCode: _recoveryCode, ...postInput } = input;
        await createFaceHotPost({
          ...postInput,
          authorName: profile?.profileName ?? ctx.user?.profileName ?? ctx.user?.name ?? input.authorName,
          text: trimmedText,
        });
        return { success: true } as const;
      }),
    updatePost: publicProcedure
      .input(
        z.object({
          postId: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
          recoveryCode: z.string().max(128).optional(),
          text: z.string().max(10000),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await authorizePostOwner(ctx.user, input.authorKey, input.recoveryCode);
        await updateFaceHotPost(input.postId, input.authorKey, input.text.trim());
        return { success: true } as const;
      }),
    deletePost: publicProcedure
      .input(
        z.object({
          postId: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
          recoveryCode: z.string().max(128).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await authorizePostOwner(ctx.user, input.authorKey, input.recoveryCode);
        await deleteFaceHotPost(input.postId, input.authorKey);
        return { success: true } as const;
      }),
    addComment: publicProcedure
      .input(
        z.object({
          id: z.string().min(1).max(64),
          postId: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
          authorName: z.string().min(1).max(120),
          text: z.string().min(1).max(5000),
        })
      )
      .mutation(async ({ input }) => {
        await createFaceHotComment({ ...input, text: input.text.trim() });
        return { success: true } as const;
      }),
    toggleLike: publicProcedure
      .input(
        z.object({
          postId: z.string().min(1).max(64),
          authorKey: z.string().min(1).max(64),
        })
      )
      .mutation(async ({ input }) => ({ liked: await toggleFaceHotLike(input.postId, input.authorKey) })),
    searchUsers: protectedProcedure
      .input(z.object({ query: z.string().max(120) }))
      .query(({ ctx, input }) => searchFaceHotUsers(ctx.user.openId, input.query)),
    listUsers: protectedProcedure.query(({ ctx }) => listFaceHotUsers(ctx.user.openId)),
    conversations: protectedProcedure.query(({ ctx }) => listFaceHotConversationUsers(ctx.user.openId)),
    messages: protectedProcedure
      .input(z.object({ otherOpenId: z.string().min(1).max(64) }))
      .query(async ({ ctx, input }) => {
        const result = await listFaceHotMessages(ctx.user.openId, input.otherOpenId);
        await markFaceHotMessagesRead(ctx.user.openId, input.otherOpenId);
        return result;
      }),
    sendMessage: protectedProcedure
      .input(
        z.object({
          id: z.string().min(1).max(64),
          recipientOpenId: z.string().min(1).max(64),
          text: z.string().min(1).max(5000),
        })
      )
      .mutation(({ ctx, input }) =>
        createFaceHotMessage({
          ...input,
          senderOpenId: ctx.user.openId,
          text: input.text.trim(),
        })
      ),
    updateProfile: protectedProcedure
      .input(
        z.object({
          profileName: z.string().min(1).max(120),
          avatarUrl: z.string().max(5_000_000).refine(isValidMediaUrl, "Formato de imagen no válido.").optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        updateFaceHotProfile(ctx.user.openId, input.profileName, input.avatarUrl)
      ),
  }),
});

export type AppRouter = typeof appRouter;
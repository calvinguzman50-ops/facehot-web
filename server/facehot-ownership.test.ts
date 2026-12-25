import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function createContext(user: TrpcContext["user"] = null): TrpcContext {
  return {
    user,
    countryCode: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("FaceHot post ownership", () => {
  it("does not allow anonymous publishing with only a display name", async () => {
    const caller = appRouter.createCaller(createContext());

    await expect(
      caller.facehot.createPost({
        id: "post-1",
        authorKey: "guest-profile",
        authorName: "Invitado",
        text: "Publicación de prueba",
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("requires a recovery code before a visitor can delete a post", async () => {
    const caller = appRouter.createCaller(createContext());

    await expect(
      caller.facehot.deletePost({
        postId: "post-1",
        authorKey: "guest-profile",
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("prevents an authenticated user from deleting another user's post", async () => {
    const caller = appRouter.createCaller(
      createContext({
        id: 1,
        openId: "signed-in-user",
        email: null,
        name: "Signed in",
        profileName: null,
        avatarUrl: null,
        loginMethod: "manus",
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      })
    );

    await expect(
      caller.facehot.deletePost({
        postId: "post-1",
        authorKey: "another-user",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
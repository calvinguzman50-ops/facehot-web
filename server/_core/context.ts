import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  countryCode: string | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    countryCode: [opts.req.headers["cf-ipcountry"], opts.req.headers["x-vercel-ip-country"]]
      .find((value): value is string => typeof value === "string" && /^[A-Za-z]{2}$/.test(value) && value.toUpperCase() !== "XX")
      ?.toUpperCase() ?? null,
  };
}

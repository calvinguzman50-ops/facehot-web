import type { Express } from "express";
import { ENV } from "./env";

function decodePercentOnce(value: string): string {
  return value.replace(/%[0-9a-fA-F]{2}/g, (match) => {
    try {
      return decodeURIComponent(match);
    } catch {
      return match;
    }
  });
}

function isStorageGatewayKeyAllowed(rawKey: string): boolean {
  if (!rawKey) return false;
  const once = decodePercentOnce(rawKey);
  const twice = decodePercentOnce(once);
  for (const candidate of [rawKey, once, twice]) {
    if (/[\\\u0000-\u001f\u007f]/.test(candidate)) return false;
    if (candidate.split("/").some((seg) => seg === "." || seg === "..")) return false;
  }
  const rawSegs = rawKey.replace(/^\/+/, "").split("/");
  const onceSegs = once.replace(/^\/+/, "").split("/");
  const twiceSegs = twice.replace(/^\/+/, "").split("/");
  if (rawSegs[0] === "private" || onceSegs[0] === "private" || twiceSegs[0] === "private") {
    return false;
  }
  const mode = (process.env.MANUS_STORAGE_GATEWAY_MODE ?? "").trim();
  if (mode === "" || mode === "legacy_all") return true;
  if (mode !== "strict_public_only") return false;
  return (
    !rawKey.startsWith("/") &&
    !once.startsWith("/") &&
    !twice.startsWith("/") &&
    rawSegs[0] === "public" &&
    onceSegs[0] === "public" &&
    twiceSegs[0] === "public" &&
    onceSegs.length >= 2 &&
    onceSegs.every((seg) => seg !== "")
  );
}

export function registerStorageProxy(app: Express) {
  app.get("/manus-storage/*", async (req, res) => {
    const key = (req.params as Record<string, string>)[0];
    if (!key) {
      res.status(400).send("Missing storage key");
      return;
    }
    if (!isStorageGatewayKeyAllowed(key)) {
      res.set("Cache-Control", "no-store");
      res.status(404).send("Not found");
      return;
    }

    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(500).send("Storage proxy not configured");
      return;
    }

    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/",
      );
      forgeUrl.searchParams.set("path", key);

      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
      });

      if (!forgeResp.ok) {
        const body = await forgeResp.text().catch(() => "");
        console.error(`[StorageProxy] forge error: ${forgeResp.status} ${body}`);
        res.status(502).send("Storage backend error");
        return;
      }

      const { url } = (await forgeResp.json()) as { url: string };
      if (!url) {
        res.status(502).send("Empty signed URL from backend");
        return;
      }

      res.set("Cache-Control", "no-store");
      res.redirect(307, url);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      res.status(502).send("Storage proxy error");
    }
  });
}

import express, { type Express, type Request } from "express";
import { ENV } from "./_core/env";
import { sdk } from "./_core/sdk";
import { verifyFaceHotGuestProfile } from "./db";
import { storagePutPublic } from "./storage";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  ogv: "video/ogg",
  ogg: "video/ogg",
  "3gp": "video/3gpp",
  "3g2": "video/3gpp2",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/ogg": "ogv",
  "video/3gpp": "3gp",
  "video/3gpp2": "3g2",
  "video/x-matroska": "mkv",
  "video/x-msvideo": "avi",
};

function getHeader(req: Request, name: string): string {
  const raw = req.headers[name];
  if (typeof raw === "string") return raw.trim();
  if (Array.isArray(raw)) return raw[0]?.trim() ?? "";
  return "";
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveMimeAndType(contentType: string, fileName: string) {
  const cleanMime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const fileExt = extMatch?.[1] ?? "";

  let mimeType = cleanMime;
  if (!mimeType || mimeType === "application/octet-stream") {
    mimeType = EXT_TO_MIME[fileExt] ?? "";
  }

  if (mimeType.startsWith("video/")) {
    return {
      mimeType,
      mediaType: "video" as const,
      ext: MIME_TO_EXT[mimeType] ?? (EXT_TO_MIME[fileExt]?.startsWith("video/") ? fileExt : "mp4"),
    };
  }

  if (mimeType.startsWith("image/")) {
    return {
      mimeType,
      mediaType: "image" as const,
      ext: MIME_TO_EXT[mimeType] ?? (EXT_TO_MIME[fileExt]?.startsWith("image/") ? fileExt : "jpg"),
    };
  }

  return null;
}

export function registerUploadRoutes(app: Express) {
  app.post(
    "/api/upload",
    express.raw({
      type: ["image/*", "video/*", "application/octet-stream"],
      limit: `${MAX_UPLOAD_BYTES}b`,
    }),
    async (req, res) => {
      if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
        res.status(503).json({
          error: "El almacenamiento en la nube no está configurado.",
          code: "STORAGE_UNCONFIGURED",
        });
        return;
      }

      let authorized = false;
      try {
        await sdk.authenticateRequest(req);
        authorized = true;
      } catch {
        const authorKey = getHeader(req, "x-facehot-author-key");
        const recoveryCode = getHeader(req, "x-facehot-recovery-code");
        if (authorKey && recoveryCode) {
          const guest = await verifyFaceHotGuestProfile(authorKey, recoveryCode);
          authorized = Boolean(guest);
        }
      }

      if (!authorized) {
        res.status(401).json({
          error: "Inicia sesión o verifica tu perfil visitante antes de subir archivos.",
        });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: "No se recibió ningún archivo válido." });
        return;
      }

      if (req.body.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: "El archivo supera el límite de 50 MB." });
        return;
      }

      const fileName = safeDecode(getHeader(req, "x-file-name"));
      const resolved = resolveMimeAndType(getHeader(req, "content-type"), fileName);
      if (!resolved) {
        res.status(400).json({ error: "Solo se permiten imágenes y videos." });
        return;
      }

      try {
        const relKey = `facehot/${resolved.mediaType}s/${Date.now()}.${resolved.ext}`;
        const { url } = await storagePutPublic(relKey, req.body, resolved.mimeType);
        res.status(200).json({
          url,
          mediaType: resolved.mediaType,
          size: req.body.length,
        });
      } catch (error) {
        console.error("[Upload] Failed to store media:", error);
        res.status(502).json({
          error: "No se pudo guardar el archivo en el almacenamiento en la nube.",
        });
      }
    }
  );
}
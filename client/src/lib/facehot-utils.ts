const VIDEO_EXTENSIONS = /\.(mp4|webm|mov|m4v|ogv|ogg|3gp|3g2|mkv|avi)$/i;
const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp|bmp|avif|heic|heif)$/i;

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

export function timeAgo(timestamp: number, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return new Date(timestamp).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export function mediaTypeForFile(fileType: string, fileName = "") {
  const normalizedType = fileType.trim().toLowerCase();
  if (normalizedType.startsWith("video")) return "video" as const;
  if (normalizedType.startsWith("image")) return "image" as const;
  if (!normalizedType || normalizedType === "application/octet-stream") {
    if (VIDEO_EXTENSIONS.test(fileName)) return "video" as const;
    if (IMAGE_EXTENSIONS.test(fileName)) return "image" as const;
  }
  return undefined;
}

export function inferMimeType(fileType: string, fileName = "") {
  const clean = fileType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (clean && clean !== "application/octet-stream") return clean;
  const ext = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  return EXT_TO_MIME[ext] ?? "application/octet-stream";
}
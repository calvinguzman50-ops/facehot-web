export function timeAgo(timestamp: number, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return new Date(timestamp).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export function mediaTypeForFile(fileType: string) {
  if (fileType.startsWith("video")) return "video" as const;
  if (fileType.startsWith("image")) return "image" as const;
  return undefined;
}

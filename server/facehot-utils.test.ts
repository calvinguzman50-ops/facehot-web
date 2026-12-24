import { describe, expect, it } from "vitest";
import { mediaTypeForFile, timeAgo } from "../client/src/lib/facehot-utils";

describe("FaceHot utilities", () => {
  it("formats recent publication times", () => {
    const now = 1_700_000_000_000;
    expect(timeAgo(now - 12_000, now)).toBe("12s");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5m");
    expect(timeAgo(now - 3 * 60 * 60_000, now)).toBe("3h");
  });

  it("recognizes image and video uploads", () => {
    expect(mediaTypeForFile("image/jpeg")).toBe("image");
    expect(mediaTypeForFile("video/mp4")).toBe("video");
    expect(mediaTypeForFile("application/pdf")).toBeUndefined();
  });
});

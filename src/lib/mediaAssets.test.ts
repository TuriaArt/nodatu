import { beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import { isLocalMedia, loadMedia, saveMedia } from "./mediaAssets";

beforeEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("nodatu-media-v1");
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
});

describe("local media storage", () => {
  it("stores separate files and retrieves their bytes via stable references", async () => {
    const image = new File(["image bytes"], "image.png", { type: "image/png" });
    const video = new File(["video bytes"], "video.webm", { type: "video/webm" });
    const imageId = await saveMedia(image);
    const videoId = await saveMedia(video);
    expect(isLocalMedia(imageId)).toBe(true);
    expect(imageId).not.toBe(videoId);
    expect(await (await loadMedia(imageId))?.text()).toBe("image bytes");
    expect((await loadMedia(videoId))?.type).toBe("video/webm");
    expect(await (await loadMedia(videoId))?.text()).toBe("video bytes");
    expect(await loadMedia("nodatu-media:missing")).toBeNull();
    expect(await loadMedia("blob:temporary")).toBeNull();
  });

  it("reports storage failures instead of returning a broken reference", async () => {
    const open = vi.spyOn(indexedDB, "open").mockImplementation(() => { throw new Error("storage unavailable"); });
    await expect(saveMedia(new File(["x"], "x.png"))).rejects.toThrow("storage unavailable");
    await expect(loadMedia("nodatu-media:missing")).rejects.toThrow("storage unavailable");
    open.mockRestore();
  });
});

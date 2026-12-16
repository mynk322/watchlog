import { afterEach, describe, expect, it, vi } from "vitest";

const encode = vi.hoisted(() => vi.fn());
vi.mock("next/og", () => ({ ImageResponse: class { arrayBuffer = encode; } }));
import { previewPoster, renderSharePreview } from "./share-preview-image";
import { filmPreview } from "./share-preview";

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("preview artwork resilience", () => {
  const poster = "https://image.tmdb.org/t/p/w500/abc123.jpg";

  it("never fetches artwork supplied by an arbitrary URL", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    for (const value of [null, "http://127.0.0.1/", "https://image.tmdb.org.evil.test/t/p/w500/a.jpg", "https://image.tmdb.org/t/p/w500/../../x.jpg"]) {
      expect(await previewPoster(value)).toBeNull();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("bounds network time and refuses redirects", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.stubGlobal("fetch", fetcher);
    expect(await previewPoster(poster)).toBeNull();
    expect(fetcher).toHaveBeenCalledWith(poster, expect.objectContaining({ signal: expect.any(AbortSignal), redirect: "error" }));
  });

  it("rejects failed, non-image and oversized responses", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    for (const response of [new Response("missing", { status: 404 }), new Response("html", { headers: { "content-type": "text/html" } }), new Response("large", { headers: { "content-type": "image/jpeg", "content-length": "3000001" } })]) {
      fetcher.mockResolvedValueOnce(response);
      expect(await previewPoster(poster)).toBeNull();
    }
  });

  it("retries corrupt artwork as an illustrated card before returning a cacheable PNG", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad image bytes", { headers: { "content-type": "image/jpeg" } })));
    const png = new Uint8Array([137, 80, 78, 71]).buffer;
    encode.mockRejectedValueOnce(new Error("Cannot decode image")).mockResolvedValueOnce(png);
    const result = await renderSharePreview({ ...filmPreview(new URLSearchParams({ film: "27205:MOVIE" })), posterUrl: poster });
    expect(encode).toHaveBeenCalledTimes(2);
    expect(result.status).toBe(200);
    expect(result.headers.get("content-type")).toBe("image/png");
    expect(result.headers.get("cache-control")).toContain("s-maxage=86400");
    expect(await result.arrayBuffer()).toEqual(png);
  });
});

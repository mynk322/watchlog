import { describe, expect, it } from "vitest";
import { encodeCustomListToken } from "./custom-list-share";
import { bracketPreview, doubleFeaturePreview, filmPreview, listPreview, previewMetadata, TASTE_PREVIEW } from "./share-preview";
import { tasteBlendUrl } from "./taste-blend";
import { STARTER_CATALOG } from "./starter-catalog";
import { encodeBracket } from "./watchlist-bracket";

describe("public share previews", () => {
  it("uses the named winner for a bracket card, not an unplayed challenge", () => {
    const films = STARTER_CATALOG.slice(0, 4);
    const token = encodeBracket(films);
    expect(bracketPreview(token, null)).toBeNull();
    expect(bracketPreview(token, "7")).toBeNull();
    const preview = bracketPreview(token, "2")!;
    expect(previewMetadata(preview).openGraph).toMatchObject({
      title: `Tonight’s Pick: ${films[2].title} · Watchlog`,
      images: [{ url: preview.image, width: 1200, height: 630 }],
    });
    expect(preview.posterUrl).toBe(films[2].posterUrl);
    expect(new URL(preview.image).searchParams.get("kind")).toBe("bracket");
    expect(new URL(preview.url).searchParams.get("w")).toBe("2");
  });

  it("resolves an exact film from the public catalog, not an untrusted title hint", () => {
    const preview = filmPreview(new URLSearchParams({ film: "27205:MOVIE", q: "Wrong film", userId: "private" }));
    expect(preview.heading).toBe("Inception");
    expect(preview.posterUrl).toMatch(/^https:\/\/image.tmdb.org\//);
    expect(preview.detail).toContain("2010");
    expect(JSON.stringify(preview)).not.toMatch(/Wrong film|private|userId/);
    const metadata = previewMetadata(preview);
    expect(metadata.openGraph).toMatchObject({ title: "Inception · Watchlog", url: preview.url, images: [{ url: preview.image, width: 1200, height: 630, type: "image/png", alt: "Inception" }] });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images: [{ url: preview.image }] });
  });

  it("supports off-catalog series without confusing a movie with the same ID", () => {
    const preview = filmPreview(new URLSearchParams({ film: "27205:TV", q: "A Series" }));
    expect(preview.heading).toBe("A Series");
    expect(preview.posterUrl).toBeNull();
    expect(preview.detail).toContain("series");
    expect(new URL(preview.image).searchParams.get("film")).toBe("27205:TV");
  });

  it("bounds and normalizes unknown titles, omitting unrelated query data", () => {
    const preview = filmPreview(new URLSearchParams({ film: "9999999999:MOVIE", q: `\n\0暗黒 café ${"long ".repeat(100)}`, token: "secret" }));
    expect(Array.from(preview.heading).length).toBeLessThanOrEqual(90);
    expect(preview.heading).toMatch(/^暗黒 café/);
    expect(preview.heading).not.toMatch(/[\n\0]/);
    expect(preview.posterUrl).toBeNull();
    expect(new URL(preview.image).origin).toBe("https://watchlog.mynk322.in");
    expect(JSON.stringify(preview)).not.toContain("secret");
  });

  it.each(["", "0:MOVIE", "12:PERSON", "-1:MOVIE", "12345678901:TV", "https://evil.test/x"])("degrades invalid identity %s to a generic invitation", film => {
    const preview = filmPreview(new URLSearchParams({ film, q: "Untrusted title" }));
    expect(preview.kind).toBe("home");
    expect(JSON.stringify(preview)).not.toContain("Untrusted title");
  });

  it("keeps the taste payload out of crawler metadata and image URLs", () => {
    const link = new URL(tasteBlendUrl([{ ...STARTER_CATALOG[0], title: "Private favourite sentinel" }]));
    expect(link.hash).toContain("taste=");
    link.hash = "";
    expect(TASTE_PREVIEW.url).toBe(link.toString());
    const serialized = JSON.stringify(previewMetadata(TASTE_PREVIEW));
    expect(serialized).not.toMatch(/Private favourite|taste=|favourites|27205/);
    expect(new URL(TASTE_PREVIEW.image).search).toBe("?kind=taste");
    expect(previewMetadata(TASTE_PREVIEW).robots).toEqual({ index: false, follow: false });
  });

  it("builds a rich poster-collage preview for a valid custom list token", () => {
    const token = encodeCustomListToken({
      name: "Rainy Sunday Thrillers",
      description: "Slow-burn twists for a grey afternoon.",
      movies: STARTER_CATALOG.slice(0, 6),
    });
    const preview = listPreview(token, "rainy-sunday-thrillers");
    expect(preview.kind).toBe("list");
    expect(preview.heading).toBe("Rainy Sunday Thrillers");
    expect(preview.filmCount).toBe(6);
    expect(preview.posterUrls).toHaveLength(4);
    expect(preview.detail).toContain("6 titles");
    expect(new URL(preview.image).searchParams.get("kind")).toBe("list");
    expect(new URL(preview.image).searchParams.get("d")).toBe(token);
    const meta = previewMetadata(preview);
    expect(meta.openGraph).toMatchObject({ title: "Rainy Sunday Thrillers · Watchlog", images: [{ url: preview.image, width: 1200, height: 630 }] });
  });

  it("degrades tampered or missing list tokens to a safe fallback preview", () => {
    const preview = listPreview("tampered!token", "bad-slug");
    expect(preview.kind).toBe("list");
    expect(preview.heading).toBe("Themed movie lists, ready to swipe.");
    expect(preview.posterUrls?.length).toBeGreaterThan(0);
    expect(new URL(preview.image).search).toBe("?kind=list");
  });

  it("builds a rich Double-Feature OG preview with both posters and total runtime", () => {
    const preview = doubleFeaturePreview(new URLSearchParams({ a: "244786:MOVIE", b: "313369:MOVIE" }));
    expect(preview.kind).toBe("double-feature");
    expect(preview.heading).toBe("Whiplash + La La Land");
    expect(preview.detail).toContain("3h 55m total");
    expect(preview.detail).toContain("Damien Chazelle");
    expect(preview.posterUrls).toHaveLength(2);
    expect(new URL(preview.image).searchParams.get("kind")).toBe("double-feature");
    expect(new URL(preview.image).searchParams.get("a")).toBe("244786:MOVIE");
    expect(new URL(preview.image).searchParams.get("b")).toBe("313369:MOVIE");
    const meta = previewMetadata(preview);
    expect(meta.openGraph).toMatchObject({ title: "Whiplash + La La Land · Double Feature · Watchlog", images: [{ url: preview.image, width: 1200, height: 630 }] });
  });

  it("degrades invalid Double-Feature params to a safe fallback preview", () => {
    const preview = doubleFeaturePreview(new URLSearchParams({ a: "244786:MOVIE", b: "244786:MOVIE" }));
    expect(preview.kind).toBe("double-feature");
    expect(preview.heading).toBe("Two great films. One unforgettable night.");
    expect(new URL(preview.image).search).toBe("?kind=double-feature");
  });

  it("preserves positional poster slots when feature one lacks artwork", () => {
    const preview = doubleFeaturePreview(new URLSearchParams({ a: "999999:MOVIE", b: "313369:MOVIE", at: "Unknown Gem" }));
    expect(preview.posterUrls).toHaveLength(2);
    expect(preview.posterUrls?.[0]).toBeNull();
    expect(preview.posterUrls?.[1]).toBeTruthy();
  });
});

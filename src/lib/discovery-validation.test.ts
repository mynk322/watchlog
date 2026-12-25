import { expect, it } from "vitest";
import { parseTasteEntry } from "./discovery-validation";

const movie = { tmdbId: 123, mediaType: "MOVIE", title: "A movie" };
const parse = (fields: object) => parseTasteEntry({ movie: { ...movie, ...fields }, action: "love" })?.movie;

it("preserves and normalizes thematic metadata on saved taste entries", () => {
  expect(parse({
    directorIds: [12, 12, 34], castIds: [56, 78], keywords: [" A Theme ", "a theme", "Mystery"], originalLanguage: "fr",
  })).toMatchObject({ directorIds: [12, 34], castIds: [56, 78], keywords: ["a theme", "mystery"], originalLanguage: "fr" });
});

it("distinguishes missing metadata from known empty values", () => {
  const absent = parse({});
  for (const key of ["directorIds", "castIds", "keywords", "originalLanguage"]) expect(absent).not.toHaveProperty(key);
  expect(parse({ directorIds: [], castIds: [], keywords: [], originalLanguage: null }))
    .toMatchObject({ directorIds: [], castIds: [], keywords: [], originalLanguage: null });
});

it("discards invalid metadata without rejecting otherwise valid taste", () => {
  const result = parse({ directorIds: [1, -2, "3"], castIds: "8", keywords: [" ", 23, "keeper"], originalLanguage: "INVALID" });
  expect(result).toMatchObject({ directorIds: [1], keywords: ["keeper"] });
  expect(result).not.toHaveProperty("castIds");
  expect(result).not.toHaveProperty("originalLanguage");
});

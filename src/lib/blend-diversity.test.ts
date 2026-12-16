import { describe, expect, it } from "vitest";
import { diverseBlendPicks } from "./blend-diversity";
import { STARTER_CATALOG } from "./starter-catalog";
import type { DiscoveryMovie } from "./discovery-types";

const movie = (title: string, id = 1, collectionId?: number): DiscoveryMovie => ({ ...STARTER_CATALOG[0], title, tmdbId: id, collectionId });

describe("blend-only franchise diversity", () => {
  it("keeps one Harry Potter film and fills the list from later distinct films", () => {
    const potter = STARTER_CATALOG.filter(movie => movie.title.startsWith("Harry Potter"));
    const other = ["Inception", "Interstellar", "Parasite", "Whiplash", "Arrival"].map(title => STARTER_CATALOG.find(movie => movie.title === title)!);
    expect(diverseBlendPicks([...potter, ...other]).map(movie => movie.title)).toEqual([potter[0].title, ...other.map(movie => movie.title)]);
  });
  it("recognises differently named instalments and spin-offs", () => {
    const ranked = ["Batman Begins", "The Dark Knight", "The Dark Knight Rises", "Harry Potter and the Chamber of Secrets", "Fantastic Beasts and Where to Find Them", "Star Wars", "The Empire Strikes Back", "Return of the Jedi", "Finding Nemo", "Finding Dory"];
    expect(diverseBlendPicks(ranked.map((title, id) => movie(title, id + 1))).map(movie => movie.title)).toEqual(["Batman Begins", "Harry Potter and the Chamber of Secrets", "Star Wars", "Finding Nemo"]);
  });
  it("groups collection identities, numbered sequels, Roman parts and subtitles", () => {
    const ranked = [movie("Unrelated-looking title", 1, 900), movie("A completely new title", 2, 900), ...["Iron Man", "Iron Man 3", "The Godfather", "The Godfather Part II", "Dune", "Dune: Part Two", "Blade Runner", "Blade Runner 2049"].map((title, id) => movie(title, id + 3))];
    expect(diverseBlendPicks(ranked).map(movie => movie.title)).toEqual(["Unrelated-looking title", "Iron Man", "The Godfather", "Dune", "Blade Runner"]);
  });
  it("does not collapse unrelated numbered titles, shared genres or directors", () => {
    const ranked = ["1917", "2012", "Inception", "Interstellar", "The Prestige", "Whiplash"].map((title, id) => movie(title, id + 1));
    expect(diverseBlendPicks(ranked)).toEqual(ranked);
  });
  it("returns fewer titles rather than backfilling with duplicate franchises", () => {
    expect(diverseBlendPicks([movie("Toy Story", 1), movie("Toy Story 2", 2), movie("Toy Story 3", 3)])).toHaveLength(1);
  });
  it("joins collection/title bridges before selecting, regardless of their positions", () => {
    expect(diverseBlendPicks([movie("New title", 1, 900), movie("Toy Story", 2), movie("Toy Story 2", 3, 900)]).map(movie => movie.title)).toEqual(["New title"]);
  });
  it("does not mistake common words in unrelated titles for franchise aliases", () => {
    const titles = ["Glass", "Glass Onion: A Knives Out Mystery", "Logan", "Logan Lucky", "Alien", "Monsters vs. Aliens"];
    expect(diverseBlendPicks(titles.map((title, id) => movie(title, id + 1)))).toHaveLength(6);
  });
  it("keeps crossover titles connected to each of their franchise families", () => {
    const titles = ["Deadpool & Wolverine", "Deadpool", "Deadpool 2", "Logan", "X-Men"];
    expect(diverseBlendPicks(titles.map((title, id) => movie(title, id + 1))).map(movie => movie.title)).toEqual([titles[0]]);
  });
  it("keeps Wicked Little Letters separate from the Oz collection", () => {
    const titles = ["Wicked", "Wicked Little Letters", "The Wizard of Oz", "Wicked: For Good"];
    expect(diverseBlendPicks(titles.map((title, id) => movie(title, id + 1))).map(movie => movie.title)).toEqual(titles.slice(0, 2));
  });
});

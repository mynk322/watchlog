import { expect, it } from "vitest";
import { type DiscoveryMovie } from "./discovery-types";
import { similarFilmCandidates, watchableSimilarFilms } from "./similar-films";
import type { WatchAvailability } from "./watch-providers";

const film = (tmdbId: number): DiscoveryMovie => ({
  tmdbId, mediaType: "MOVIE", title: `Film ${tmdbId}`, releaseYear: 2020, releaseDate: "2020-10-10",
  posterUrl: null, backdropUrl: null, overview: "", genres: [], runtime: null, voteAverage: 7, voteCount: 500,
});

it("keeps TMDB order while excluding the seed, duplicates, series and ineligible releases", () => {
  const seed = film(1);
  const items = [
    seed, { ...film(2), mediaType: "TV" as const }, { ...film(3), voteCount: 499 },
    { ...film(4), releaseYear: 2027, releaseDate: "2027-01-01" }, { ...film(5), voteAverage: 5.9 },
    film(6), film(7), film(6),
  ];
  expect(similarFilmCandidates(items, seed, "2026-12-20")).toEqual([film(6), film(7)]);
});

it("requires confirmed at-home offers and applies existing streaming service priorities without rental-only matches", () => {
  const base: WatchAvailability = {
    status: "available", link: "https://www.themoviedb.org/movie/1/watch", subscription: [], free: [], ads: [], rent: [], buy: [],
  };
  const availability = {
    "1:MOVIE": { ...base, rent: [{ id: 8, name: "Selected service" }] },
    "2:MOVIE": base,
    "3:MOVIE": { ...base, subscription: [{ id: 8, name: "Selected service" }] },
    "4:MOVIE": { ...base, link: null, subscription: [{ id: 8, name: "Selected service" }] },
  };
  const movies = [film(1), film(2), film(3), film(4), film(5)];
  expect(watchableSimilarFilms(movies, availability, [], false, [])).toEqual([film(1), film(3)]);
  expect(watchableSimilarFilms(movies, availability, [8], false, [])).toEqual([film(3), film(1)]);
  expect(watchableSimilarFilms(movies, availability, [8], true, [])).toEqual([film(3)]);
});

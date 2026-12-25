import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export const VERSUS_ROUND_COUNT = 5;
export type VersusRound = [DiscoveryMovie, DiscoveryMovie];

function uniqueFilms(catalog: readonly DiscoveryMovie[]) {
  return [...new Map(catalog.filter(movie => movie.mediaType === "MOVIE" &&
    Number.isSafeInteger(movie.tmdbId) && movie.tmdbId > 0).map(movie => [movie.tmdbId, movie])).values()];
}

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function contrast(left: DiscoveryMovie, right: DiscoveryMovie) {
  const union = new Set([...left.genres, ...right.genres]);
  const overlap = new Set(left.genres.filter(genre => right.genres.includes(genre)));
  const genres = union.size ? 1 - overlap.size / union.size : 0;
  const era = left.releaseYear && right.releaseYear
    ? Math.min(Math.abs(left.releaseYear - right.releaseYear) / 30, 1) : 0;
  return genres * 2 + era;
}

export function buildVersusRounds(
  catalog: readonly DiscoveryMovie[],
  existingEntries: readonly TasteEntry[],
  seed = Date.now(),
): VersusRound[] {
  const known = new Set(existingEntries.map(entry => movieKey(entry.movie)));
  const random = seededRandom(seed);
  const available = uniqueFilms(catalog).map(movie => ({ movie, fresh: !known.has(movieKey(movie)), draw: random() }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.draw - b.draw);
  const rounds: VersusRound[] = [];
  while (available.length >= 2 && rounds.length < VERSUS_ROUND_COUNT) {
    const left = available.shift()!.movie;
    let best = 0;
    let bestScore = -Infinity;
    for (const [i, entry] of available.entries()) {
      const score = (entry.fresh ? 4 : 0) + contrast(left, entry.movie) + entry.draw / 2;
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    }
    const [right] = available.splice(best, 1);
    rounds.push(random() < .5 ? [left, right.movie] : [right.movie, left]);
  }
  return rounds;
}

export function encodeVersusWinners(movies: readonly DiscoveryMovie[]) {
  return uniqueFilms(movies).slice(0, VERSUS_ROUND_COUNT).map(movie => movie.tmdbId.toString(36)).join(".");
}

export function decodeVersusWinners(param: string | undefined | null, catalog: readonly DiscoveryMovie[]) {
  if (!param || !/^[1-9a-z][0-9a-z]{0,10}(\.[1-9a-z][0-9a-z]{0,10}){0,4}$/.test(param)) return [];
  const films = new Map(uniqueFilms(catalog).map(movie => [movie.tmdbId.toString(36), movie]));
  const ids = param.split(".");
  const winners = ids.flatMap(id => {
    const movie = films.get(id);
    return movie ? [movie] : [];
  });
  return winners.length === ids.length && new Set(ids).size === ids.length ? winners : [];
}

const VIBES: Record<string, string> = {
  Action: "Adrenaline Seeker", Adventure: "Big-Screen Explorer", Animation: "Imagination First",
  Comedy: "Joy Chaser", Crime: "Case File Detective", Drama: "Human Story Seeker",
  Fantasy: "World Builder", Horror: "Midnight Moviegoer", Mystery: "Puzzle Solver",
  Romance: "Hopeless Romantic", "Science Fiction": "Future Thinker", Thriller: "Edge-of-Seat Fan",
};

export function summarizeVersusWinners(winners: readonly DiscoveryMovie[]) {
  const counts = new Map<string, number>();
  for (const movie of uniqueFilms(winners).slice(0, VERSUS_ROUND_COUNT)) {
    for (const genre of new Set(movie.genres)) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  }
  const genres = [...counts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).slice(0, 3).map(([genre]) => genre);
  const lead = genres[0];
  return { genres, vibe: lead && (counts.get(lead) ?? 0) > 1 ? VIBES[lead] ?? `${lead} Devotee` : "Eclectic Explorer" };
}

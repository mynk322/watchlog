import "server-only";
import snapshot from "./filmography-snapshot.json";
import type { DiscoveryMovie } from "./discovery-types";
import { FILMOGRAPHY_MIN_VOTES, selectFilmography, type FeaturedFilmography, type Filmography, type FilmographyRole, type FilmPerson } from "./filmography";
import { getCredits, getPersonMovieCredits } from "./tmdb";

// Bundled TMDB metadata keeps the tracker usable without any key; see /data-sources.txt.
const people = snapshot.people as (FilmPerson & { films: number[]; capped: boolean })[];
const films = snapshot.films as unknown as Record<string, DiscoveryMovie>;

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED = 500;
const cache = new Map<string, { until: number; value: Promise<unknown> }>();

/** Shares one upstream request per key; failures and empty answers are never kept. */
function cached<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T | null>;
  const value = load().catch(() => null).then(result => {
    if (result === null) cache.delete(key);
    return result;
  });
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + TTL_MS, value });
  return value;
}

function bundledFilmography(id: number, role: FilmographyRole): Filmography | null {
  const found = people.find(person => person.id === id && person.role === role);
  if (!found) return null;
  const { films: ids, capped, ...person } = found;
  return { person, capped, films: ids.map(filmId => films[filmId]) };
}

export async function loadFilmography(id: number, role: FilmographyRole, day: string): Promise<{ data: Filmography | null; live: boolean }> {
  if (process.env.TMDB_API_KEY) {
    const data = await cached<Filmography>(`person:${id}:${role}:${day}`, async () => {
      const credits = await getPersonMovieCredits(id, FILMOGRAPHY_MIN_VOTES);
      const selected = selectFilmography(role === "director" ? credits.crew : credits.cast, role, day);
      return selected.films.length ? { person: { id, name: credits.name, role, profilePath: credits.profilePath }, ...selected } : null;
    });
    if (data) return { data, live: true };
  }
  return { data: bundledFilmography(id, role), live: false };
}

export async function loadFilmPeople(filmId: number): Promise<{ people: FilmPerson[]; live: boolean }> {
  if (process.env.TMDB_API_KEY) {
    const found = await cached<FilmPerson[]>(`film:${filmId}`, async () => {
      const { directors, cast } = await getCredits(filmId, "movie");
      const result = [
        ...directors.map(({ id, name, profilePath }) => ({ id, name, profilePath, role: "director" as const })),
        ...cast.slice(0, 4).map(({ id, name, profilePath }) => ({ id, name, profilePath, role: "actor" as const })),
      ];
      return result.length ? result : null;
    });
    if (found) return { people: found, live: true };
  }
  return {
    live: false,
    people: people.filter(person => person.films.includes(filmId)).map(({ id, name, role, profilePath }) => ({ id, name, role, profilePath })),
  };
}

export async function loadFeaturedFilmographies(day: string): Promise<{ featured: FeaturedFilmography[]; live: boolean }> {
  const featured: FeaturedFilmography[] = [];
  let live = true;
  // Bounded concurrency even for a cold cache.
  for (let i = 0; i < people.length; i += 4) {
    const batch = await Promise.all(people.slice(i, i + 4).map(person => loadFilmography(person.id, person.role, day)));
    for (const result of batch) {
      live &&= result.live;
      if (result.data) featured.push({ person: result.data.person, filmIds: result.data.films.map(film => film.tmdbId) });
    }
  }
  return { featured, live };
}

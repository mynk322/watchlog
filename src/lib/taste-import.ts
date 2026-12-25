import { isDiscoveryDay } from "./discovery-day";
import { backfillSavedRuntime, getTasteSnapshot, writeTaste } from "./discovery-store";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { filmForWatchlist } from "./tonight-plan";
import { watchAction } from "./watch-log";

export const CSV_ROW_LIMIT = 5_000;
export const SAMPLE_CINEPHILE_CSVS = [
  {
    name: "sample-cinephile-ratings.csv",
    text: `Date,Name,Year,Rating
2024-01-05,Arrival,2016,5
2024-01-06,Interstellar,2014,4.5
2024-01-07,Spirited Away,2001,5
2024-01-08,Parasite,2019,4.5
2024-01-09,The Grand Budapest Hotel,2014,4
2024-01-10,Ant-Man and the Wasp: Quantumania,2023,2.5`,
  },
  {
    name: "sample-cinephile-watchlist.csv",
    text: `Date,Name,Year
2024-01-11,Blade Runner,1982
2024-01-11,The Prestige,2006`,
  },
] as const;
const RUNTIME_LOOKUP_LIMIT = 8;

export type ImportSignal = "loved" | "liked" | "meh" | "watchlist";
type UnratedMode = "watched" | "watchlist";
export type ImportFormat = "letterboxd-ratings" | "imdb-ratings" | UnratedMode;
export interface ImportRow {
  title: string;
  year: number | null;
  signal: ImportSignal;
  explicitRating?: true;
  date?: string;
}
export interface ParsedImport {
  format: ImportFormat | null;
  rows: ImportRow[];
  malformedCount: number;
  truncated: boolean;
  error?: string;
}
export interface ImportedTaste {
  movie: DiscoveryMovie;
  signal: ImportSignal;
  explicitRating?: true;
  date?: string;
}

function* csvRecords(text: string) {
  let fields: string[] = [];
  let field = "";
  let state: "start" | "plain" | "quoted" | "closed" = "start";
  let malformed = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (state === "quoted") {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else state = "closed";
    } else if (char === ",") {
      fields.push(field);
      field = "";
      state = "start";
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      if (malformed || fields.length || field.trim()) yield { fields: [...fields, field], malformed };
      fields = [];
      field = "";
      malformed = false;
      state = "start";
    } else if (char === '"' && state === "start") {
      state = "quoted";
    } else {
      if (char === '"' || state === "closed") malformed = true;
      field += char;
      state = "plain";
    }
  }
  if (malformed || state === "quoted" || fields.length || field.trim()) {
    yield { fields: [...fields, field], malformed: malformed || state === "quoted" };
  }
}

export function normalizeImportTitle(title: string) {
  return title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/['’]/g, "").replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function parseTasteCsv(text: string, filename = "", mode?: UnratedMode): ParsedImport {
  const records = csvRecords(text);
  const header = records.next().value;
  const result: ParsedImport = { format: null, rows: [], malformedCount: 0, truncated: false };
  if (!header) return { ...result, error: "The CSV is empty." };
  const columns = header.fields.map(field => field.trim().toLowerCase());
  const yearColumn = columns.indexOf("year");
  const titleColumn = columns.indexOf("title");
  const nameColumn = columns.indexOf("name");
  const imdbRating = columns.indexOf("your rating");
  const letterboxdRating = columns.indexOf("rating");
  if (header.malformed || yearColumn < 0 || !(nameColumn >= 0 || titleColumn >= 0 && imdbRating >= 0)) {
    return { ...result, error: "Unrecognized CSV headers. Choose a Letterboxd or IMDb ratings export." };
  }
  const imdb = titleColumn >= 0 && imdbRating >= 0;
  const format = imdb ? "imdb-ratings" : letterboxdRating >= 0 ? "letterboxd-ratings"
    : mode ?? (/watchlist/i.test(filename) ? "watchlist" : "watched");
  result.format = format;
  const ratingColumn = imdb ? imdbRating : letterboxdRating;
  const dateColumn = columns.indexOf(imdb ? "date rated" : "date");
  let read = 0;
  for (const record of records) {
    if (read++ === CSV_ROW_LIMIT) { result.truncated = true; break; }
    const { fields, malformed } = record;
    const title = fields[imdb ? titleColumn : nameColumn]?.trim();
    const rawYear = fields[yearColumn]?.trim() ?? "";
    const year = rawYear ? Number(rawYear) : null;
    const rawRating = fields[ratingColumn]?.trim();
    const rating = Number(rawRating);
    if (malformed || fields.length !== columns.length || !title || !normalizeImportTitle(title)
      || year !== null && (!/^\d{4}$/.test(rawYear) || year <= 1800 || year >= 2200)
      || ratingColumn >= 0 && (!rawRating || !/^\d+(?:\.\d+)?$/.test(rawRating)
        || (imdb ? rating < 1 || rating > 10 || !Number.isInteger(rating) : rating < 0.5 || rating > 5 || !Number.isInteger(rating * 2)))) {
      result.malformedCount++;
      continue;
    }
    const date = fields[dateColumn]?.trim();
    const signal = format === "watchlist" ? "watchlist" : format === "watched" ? "liked"
      : rating >= (imdb ? 9 : 4.5) ? "loved" : rating >= (imdb ? 7 : 3.5) ? "liked" : "meh";
    result.rows.push({ title, year, signal, ...(ratingColumn >= 0 ? { explicitRating: true } : {}), ...(isDiscoveryDay(date) ? { date } : {}) });
  }
  return result;
}

export const importRowKey = (row: ImportRow) => `${normalizeImportTitle(row.title)}:${row.year ?? ""}`;
const strength: Record<ImportSignal, number> = { loved: 3, liked: 2, meh: 1, watchlist: 0 };
const prefer = (candidate: ImportedTaste | ImportRow, current: ImportedTaste | ImportRow) =>
  candidate.explicitRating !== current.explicitRating ? candidate.explicitRating === true
    : strength[candidate.signal] > strength[current.signal]
    || candidate.signal === current.signal && (candidate.date ?? "") > (current.date ?? "");

function uniqueBySignal<T extends ImportedTaste | ImportRow>(items: T[], keyFor: (item: T) => string) {
  const unique = new Map<string, T>();
  for (const item of items) {
    const key = keyFor(item);
    const current = unique.get(key);
    if (!current || prefer(item, current)) unique.set(key, item);
  }
  return [...unique.values()];
}

function indexCatalog(movies: DiscoveryMovie[]) {
  const index = new Map<string, DiscoveryMovie[]>();
  for (const movie of new Map(movies.map(movie => [movieKey(movie), movie])).values()) {
    const title = normalizeImportTitle(movie.title);
    const group = index.get(title);
    if (group) group.push(movie);
    else index.set(title, [movie]);
  }
  return index;
}

function resolveTitle(row: ImportRow, choices: DiscoveryMovie[]) {
  const year = row.year;
  if (year !== null) {
    const exact = choices.filter(movie => movie.releaseYear === year);
    if (exact.length) return exact.length === 1 ? exact[0] : undefined;
    const close = choices.filter(movie => movie.releaseYear !== null && Math.abs(movie.releaseYear - year) === 1);
    if (close.length) return close.length === 1 ? close[0] : undefined;
  }
  return choices.length === 1 && (year === null || choices[0].releaseYear === null) ? choices[0] : undefined;
}

export function matchTasteImport(rows: ImportRow[], catalog: DiscoveryMovie[], lookups?: ReadonlyMap<string, DiscoveryMovie>) {
  const unique = uniqueBySignal(rows, importRowKey);
  const index = indexCatalog(catalog);
  const matches: ImportedTaste[] = [];
  const unmatched: ImportRow[] = [];
  for (const row of unique) {
    const movie = resolveTitle(row, index.get(normalizeImportTitle(row.title)) ?? []) ?? lookups?.get(importRowKey(row));
    if (movie) matches.push({ movie, signal: row.signal, date: row.date, ...(row.explicitRating ? { explicitRating: true } : {}) });
    else unmatched.push(row);
  }
  const matched = uniqueBySignal(matches, item => movieKey(item.movie));
  return { matched, unmatched, duplicateCount: rows.length - matched.length - unmatched.length };
}

function hasWatchedTaste(entry: TasteEntry) {
  return ["love", "dislike", "seen"].includes(entry.action) || !!entry.watchLog?.watchedAt;
}

export function protectedWatchedKeys(library: Pick<DiscoveryLibraryItem, "tmdbId" | "mediaType" | "status">[], initialTaste: TasteEntry[]) {
  return [...new Set([
    ...library.filter(item => item.status === "WATCHED").map(movieKey),
    ...initialTaste.filter(hasWatchedTaste).map(entry => movieKey(entry.movie)),
  ])];
}

export function applyImportedTaste(items: ImportedTaste[], scope?: string, accountWatchedKeys: readonly string[] = []) {
  const entries = new Map(getTasteSnapshot(scope).map(entry => [movieKey(entry.movie), entry]));
  const accountWatched = new Set(accountWatchedKeys);
  const updates: TasteEntry[] = [];
  const updatedAt = new Date().toISOString();
  for (const item of uniqueBySignal(items, item => movieKey(item.movie))) {
    const { movie, signal, date, explicitRating } = item;
    const key = movieKey(movie);
    const previous = entries.get(key);
    const log = previous?.watchLog;
    if (signal === "watchlist" && (accountWatched.has(key) || previous && (previous.action === "save" || hasWatchedTaste(previous)))) continue;
    const entry: TasteEntry = { movie: !movie.runtime && previous?.movie.runtime ? { ...movie, runtime: previous.movie.runtime } : movie,
      action: signal === "watchlist" ? "save" : watchAction(signal), updatedAt };
    if (signal !== "watchlist") {
      const importedAt = isDiscoveryDay(date) ? new Date(date).toISOString() : undefined;
      if (log && (log.reaction !== "skip" || log.watchedAt)) {
        const favoriteSeed = signal === "loved" && !importedAt && !explicitRating;
        entry.watchLog = favoriteSeed && watchAction(log.reaction) === "love" ? log : { ...log, reaction: signal };
      } else if (importedAt) {
        entry.watchLog = { reaction: signal, loggedAt: importedAt, watchedAt: importedAt, note: log?.note ?? "" };
      } else if (signal !== "loved") {
        entry.watchLog = { reaction: signal, loggedAt: updatedAt, note: log?.note ?? "" };
      } else if (!explicitRating && log) {
        entry.watchLog = log;
      }
    }
    updates.push(entry);
    entries.delete(key);
  }
  if (updates.length) writeTaste([...updates, ...entries.values()], scope);
  return updates;
}

export async function backfillImportedWatchlist(entries: TasteEntry[], catalog: DiscoveryMovie[], scope?: string) {
  const missing = entries.filter(entry => entry.action === "save" && entry.movie.mediaType === "MOVIE" && !(entry.movie.runtime && entry.movie.runtime > 0));
  await Promise.all(missing.slice(0, RUNTIME_LOOKUP_LIMIT).map(async entry => {
    const { runtime } = await filmForWatchlist(entry.movie, catalog);
    if (runtime && runtime > 0) backfillSavedRuntime(entry, runtime, scope);
  }));
}

import { readFileSync } from "node:fs";
import type { DiscoveryMovie } from "@/lib/discovery-types";

type Movie = Pick<DiscoveryMovie, "tmdbId" | "title" | "releaseYear" | "genres">;
export type Rating = [rating: number, timestamp: number];
type RatedMovie = { id: number; rating: number; timestamp: number };

export interface TasteUser {
  id: string;
  train: RatedMovie[];
  heldOut: Set<number>;
  dislikes: Set<number>;
  genres: string[];
  holdoutStart?: number;
}

function shuffle<T>(items: T[], seed: number) {
  for (let i = items.length - 1; i > 0; i--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const j = (seed >>> 0) % (i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

type Temporal = { peerCutoff: number; chronologicalUsers: boolean };

export function splitTasteUser(id: string, ratings: Record<string, Rating>, movies: ReadonlyMap<number, Movie>,
  seed: number, temporal?: Temporal): TasteUser | undefined {
  const cutoff = temporal?.peerCutoff;
  const cutoffYear = cutoff === undefined ? Infinity : new Date(cutoff * 1000).getUTCFullYear();
  const releasedBeforeSnapshot = (id: number) => (movies.get(id)?.releaseYear ?? Infinity) < cutoffYear;
  const chronological = (a: RatedMovie, b: RatedMovie) => a.timestamp - b.timestamp || a.id - b.id;
  const rated = Object.entries(ratings).map(([movie, [rating, timestamp]]) => ({ id: Number(movie), rating, timestamp }));
  const liked = rated.filter((r) => r.rating >= 4);
  if (liked.length < 12) return;
  if (cutoff === undefined) shuffle(liked, seed + Number(id));
  const holdoutCount = Math.round(liked.length * 0.25);
  const holdoutStart = temporal?.chronologicalUsers ? liked.sort(chronological).at(-holdoutCount)!.timestamp : cutoff;
  if (cutoff !== undefined && holdoutStart !== undefined && holdoutStart < cutoff) return;
  const heldOut = holdoutStart === undefined ? liked.slice(0, holdoutCount) : liked.filter((row) => row.timestamp >= holdoutStart);
  const train = (holdoutStart === undefined ? liked.slice(holdoutCount) : liked.filter((row) => row.timestamp < holdoutStart))
    .sort(chronological);
  if (train.length < 9 || heldOut.length < 3) return;
  if (temporal?.chronologicalUsers && heldOut.filter(({ id }) => releasedBeforeSnapshot(id)).length < 3) return;
  const genreCounts = new Map<string, number>();
  for (const { id: tmdbId } of train) {
    for (const genre of movies.get(tmdbId)!.genres) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }
  const genres = [...genreCounts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).map(([genre]) => genre).slice(0, 3);
  return {
    id,
    train,
    heldOut: new Set(heldOut.map((r) => r.id)),
    dislikes: new Set(rated.filter((r) => r.rating <= 2 && (holdoutStart === undefined || r.timestamp < holdoutStart)).map((r) => r.id)),
    genres,
    holdoutStart,
  };
}

export function loadMovieLens(count: number, seed: number, temporal?: Temporal, cohortIds?: string[]) {
  const data = JSON.parse(readFileSync("eval/.data/movielens.json", "utf8")) as {
    movies: Movie[];
    users: Record<string, Record<string, Rating>>;
    tags: Record<string, [string, number, string][]>;
  };
  const movies = new Map(data.movies.map((movie) => [movie.tmdbId, movie]));
  const cutoff = temporal?.peerCutoff;
  const cutoffYear = cutoff === undefined ? Infinity : new Date(cutoff * 1000).getUTCFullYear();
  const releasedBeforeSnapshot = (id: number) => (movies.get(id)?.releaseYear ?? Infinity) < cutoffYear;
  const cohorts = new Map<string, TasteUser[]>();
  for (const [id, ratings] of Object.entries(data.users)) {
    const user = splitTasteUser(id, ratings, movies, seed, temporal);
    if (!user) continue;
    const label = user.genres[0] ?? "Unknown";
    const bucket = cohorts.get(label) ?? [];
    bucket.push(user);
    cohorts.set(label, bucket);
  }
  const queues = [...cohorts].sort(([a], [b]) => a.localeCompare(b)).map(([, users], i) => shuffle(users, seed + i));
  if (temporal && !temporal.chronologicalUsers) count = Math.min(count, queues.reduce((n, group) => n + group.length, 0));
  const users: TasteUser[] = [];
  if (cohortIds) {
    const eligible = new Map([...cohorts.values()].flat().map((user) => [user.id, user]));
    users.push(...cohortIds.map((id) => {
      const user = eligible.get(id);
      if (!user) throw new Error(`Fixed cohort account ${id} is not eligible`);
      return user;
    }));
  }
  for (let i = 0; !cohortIds && users.length < count; i++) {
    if (queues.every((queue) => i >= queue.length)) throw new Error("Not enough eligible MovieLens users");
    for (const queue of queues) {
      if (queue[i]) users.push(queue[i]);
      if (users.length === count) break;
    }
  }

  const evalUsers = new Set(users.map(({ id }) => id));
  const stats = new Map<number, { likes: number; ratings: number; sum: number }>();
  const peerLikes: (RatedMovie & { userId: string })[] = [];
  for (const [userId, ratings] of Object.entries(data.users)) {
    if (evalUsers.has(userId)) continue;
    for (const [movie, [rating, timestamp]] of Object.entries(ratings)) {
      if (cutoff !== undefined && timestamp >= cutoff) continue;
      const id = Number(movie);
      const stat = stats.get(id) ?? { likes: 0, ratings: 0, sum: 0 };
      stat.likes += Number(rating >= 4);
      stat.ratings++;
      stat.sum += rating;
      stats.set(id, stat);
      if (rating >= 4) peerLikes.push({ id, rating, timestamp, userId });
    }
  }
  const catalog = [...movies.values()].filter(({ tmdbId }) => cutoff === undefined || stats.has(tmdbId) || releasedBeforeSnapshot(tmdbId));
  const popular = catalog.map((movie) => movie.tmdbId).sort((a, b) => (stats.get(b)?.likes ?? 0) - (stats.get(a)?.likes ?? 0) || a - b);
  const keywords = () => Object.fromEntries(Object.entries(data.tags).flatMap(([id, tags]) => {
    const names = [...new Set(tags.filter(([, timestamp, userId]) => !evalUsers.has(userId) &&
      (cutoff === undefined || timestamp < cutoff)).map(([name]) => name))].slice(0, 24);
    return names.length ? [[id, names] as const] : [];
  }));
  return {
    movies, users, stats, popular, peerLikes, catalog, keywords,
    accountIds: Object.keys(data.users),
    eligibleUsers: () => [...cohorts.values()].flat(),
  };
}

export function weeklyPeerTrending(popular: number[], likes: readonly RatedMovie[], cutoff?: number) {
  const end = cutoff ?? likes.reduce((latest, { timestamp }) => Math.max(latest, timestamp + 1), 0);
  const week = new Map<number, number>();
  let observations = 0;
  for (const { id, timestamp } of likes) {
    if (timestamp < end - 7 * 86_400 || timestamp >= end) continue;
    week.set(id, (week.get(id) ?? 0) + 1);
    observations++;
  }
  return {
    ids: popular.toSorted((a, b) => (week.get(b) ?? 0) - (week.get(a) ?? 0)),
    observations,
    titles: week.size,
  };
}

export function hitAt10Interval(rows: { user: TasteUser; recommendations: number[] }[]) {
  const n = rows.length;
  if (!n) return null;
  const hits = rows.filter(({ user, recommendations }) => recommendations.slice(0, 10).some(id => user.heldOut.has(id))).length;
  const p = hits / n;
  const z = 1.95996398454;
  const divisor = 1 + z ** 2 / n;
  const center = (p + z ** 2 / (2 * n)) / divisor;
  const margin = z * Math.sqrt(p * (1 - p) / n + z ** 2 / (4 * n ** 2)) / divisor;
  const percent = (value: number) => Number((100 * value).toFixed(2));
  return { hits, percent: percent(p), wilson95: [percent(Math.max(0, center - margin)), percent(Math.min(1, center + margin))] };
}

function jaccard<T>(a: Set<T>, b: Set<T>) {
  const intersection = [...a].filter((value) => b.has(value)).length;
  return intersection / (a.size + b.size - intersection || 1);
}

export function summarize(rows: { user: TasteUser; recommendations: number[]; popular: number[] }[], movies: Map<number, Movie>, popularity: Map<number, number>) {
  const exposed = new Set<number>();
  const topLists = rows.map(({ recommendations }) => new Set(recommendations.slice(0, 10)));
  let overlap = 0;
  for (let i = 0; i < topLists.length; i++) {
    for (let j = 0; j < i; j++) overlap += jaccard(topLists[i], topLists[j]);
  }
  const metrics = rows.map(({ user, recommendations, popular }) => {
    const first10 = recommendations.slice(0, 10);
    const first20 = recommendations.slice(0, 20);
    first20.forEach((id) => { if (movies.has(id)) exposed.add(id); });
    const hits = first10.filter((id) => user.heldOut.has(id)).length;
    const dcg = first10.reduce((sum, id, i) => sum + Number(user.heldOut.has(id)) / Math.log2(i + 2), 0);
    const idcg = Array.from({ length: Math.min(10, user.heldOut.size) }, (_, i) => 1 / Math.log2(i + 2)).reduce((a, b) => a + b, 0);
    const tags = first10.map((id) => new Set(movies.get(id)?.genres)).filter((genres) => genres.size > 0);
    let genreDistance = 0;
    for (let i = 0; i < tags.length; i++) {
      for (let j = 0; j < i; j++) genreDistance += 1 - jaccard(tags[i], tags[j]);
    }
    return {
      hitRate10: Number(hits > 0),
      precision10: hits / 10,
      recall20: first20.filter((id) => user.heldOut.has(id)).length / user.heldOut.size,
      ndcg10: dcg / idcg,
      genreMatch10: first10.filter((id) => movies.get(id)?.genres.some((genre) => user.genres.includes(genre))).length / 10,
      knownDislike10: first10.filter((id) => user.dislikes.has(id)).length / 10,
      genreDiversity10: genreDistance / (tags.length * (tags.length - 1) / 2 || 1),
      popularOverlap10: first10.filter((id) => popular.slice(0, 10).includes(id)).length / 10,
    };
  });
  type MetricName = keyof typeof metrics[number];
  const averages = Object.fromEntries((Object.keys(metrics[0]) as MetricName[]).map((name) => {
    const sum = metrics.reduce((total, row) => total + row[name], 0);
    return [name, (100 * sum / rows.length).toFixed(2) + "%"];
  })) as Record<MetricName, string>;
  const rankValues = topLists.flatMap((list) => [...list].flatMap((id) => popularity.get(id) ?? []));
  return {
    ...averages,
    catalogCoverage20: (100 * exposed.size / movies.size).toFixed(2) + "%",
    uniqueMapped20: exposed.size,
    noveltyRank10: Math.round(rankValues.reduce((sum, rank) => sum + rank, 0) / (rankValues.length || 1)),
    pairwiseJaccard10: (100 * overlap / (rows.length * (rows.length - 1) / 2 || 1)).toFixed(2) + "%",
  };
}

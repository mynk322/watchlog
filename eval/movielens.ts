import { readFileSync } from "node:fs";
import type { DiscoveryMovie } from "@/lib/discovery-types";

type Movie = Pick<DiscoveryMovie, "tmdbId" | "title" | "releaseYear" | "genres">;
type Rating = [rating: number, timestamp: number];
type RatedMovie = { id: number; rating: number; timestamp: number };

export interface TasteUser {
  id: string;
  train: RatedMovie[];
  heldOut: Set<number>;
  dislikes: Set<number>;
  genres: string[];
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

export function loadMovieLens(count: number, seed: number, cutoff?: number) {
  const data = JSON.parse(readFileSync("eval/.data/movielens.json", "utf8")) as {
    movies: Movie[];
    users: Record<string, Record<string, Rating>>;
  };
  const movies = new Map(data.movies.map((movie) => [movie.tmdbId, movie]));
  const cohorts = new Map<string, TasteUser[]>();
  for (const [id, ratings] of Object.entries(data.users)) {
    const rated = Object.entries(ratings).map(([movie, [rating, timestamp]]) => ({ id: Number(movie), rating, timestamp }));
    const liked = rated.filter((r) => r.rating >= 4);
    if (liked.length < 12) continue;
    if (cutoff === undefined) shuffle(liked, seed + Number(id));
    const holdoutCount = Math.round(liked.length * 0.25);
    const heldOut = cutoff === undefined ? liked.slice(0, holdoutCount) : liked.filter((row) => row.timestamp >= cutoff);
    const train = (cutoff === undefined ? liked.slice(holdoutCount) : liked.filter((row) => row.timestamp < cutoff))
      .sort((a, b) => a.timestamp - b.timestamp || a.id - b.id);
    if (train.length < 9 || heldOut.length < 3) continue;
    const genreCounts = new Map<string, number>();
    for (const { id: tmdbId } of train) {
      for (const genre of movies.get(tmdbId)!.genres) {
        genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
      }
    }
    const genres = [...genreCounts].sort(([a, n], [b, m]) => m - n || a.localeCompare(b)).map(([genre]) => genre).slice(0, 3);
    const label = genres[0] ?? "Unknown";
    const bucket = cohorts.get(label) ?? [];
    bucket.push({
      id,
      train,
      heldOut: new Set(heldOut.map((r) => r.id)),
      dislikes: new Set(rated.filter((r) => r.rating <= 2 && (cutoff === undefined || r.timestamp < cutoff)).map((r) => r.id)),
      genres,
    });
    cohorts.set(label, bucket);
  }
  const queues = [...cohorts].sort(([a], [b]) => a.localeCompare(b)).map(([, users], i) => shuffle(users, seed + i));
  if (cutoff !== undefined) count = Math.min(count, queues.reduce((n, group) => n + group.length, 0));
  const users: TasteUser[] = [];
  for (let i = 0; users.length < count; i++) {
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
  const latestYear = cutoff === undefined ? Infinity : new Date(cutoff * 1000).getUTCFullYear();
  const catalog = [...movies.values()].filter((movie) => stats.has(movie.tmdbId) || (movie.releaseYear ?? 0) < latestYear);
  const popular = catalog.map((movie) => movie.tmdbId).sort((a, b) => (stats.get(b)?.likes ?? 0) - (stats.get(a)?.likes ?? 0) || a - b);
  return { movies, users, stats, popular, peerLikes, catalog };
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

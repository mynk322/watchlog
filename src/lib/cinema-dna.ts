import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export const FIRST_SWIPES_GOAL = 5;

const GENRE_ARCHETYPES: Record<string, string> = {
  Action: "The Adrenaline Seeker",
  Adventure: "The Wayfarer",
  Animation: "The Dream Weaver",
  Comedy: "The Bright-Side Curator",
  Crime: "The Noir Detective",
  Documentary: "The Truth Seeker",
  Drama: "The Soul Searcher",
  Family: "The Memory Maker",
  Fantasy: "The World Wanderer",
  History: "The Time Traveller",
  Horror: "The Midnight Maven",
  Music: "The Rhythm Chaser",
  Mystery: "The Clue Collector",
  Romance: "The Hopeless Romantic",
  "Science Fiction": "The Cosmic Explorer",
  Thriller: "The Edge Seeker",
  War: "The History Witness",
  Western: "The Frontier Spirit",
};

export interface CalibrationProgress {
  count: number;
  completed: number;
  remaining: number;
  goal: number;
  unlocked: boolean;
  percent: number;
  label: string;
  shortLabel: string;
}

export interface CinemaDnaProfile {
  archetype: string;
  tone: string;
  tagline: string;
  topGenres: string[];
  avoidedGenres: string[];
  stats: {
    total: number;
    loves: number;
    saves: number;
    dislikes: number;
    seen: number;
  };
}

function activeCalibrationEntries(entries: TasteEntry[]): TasteEntry[] {
  return entries.filter((entry) => entry.action !== "pass");
}

export function calibrationProgress(entries: TasteEntry[]): CalibrationProgress {
  const count = activeCalibrationEntries(entries).length;
  const completed = Math.min(count, FIRST_SWIPES_GOAL);
  const remaining = Math.max(0, FIRST_SWIPES_GOAL - count);
  const unlocked = count >= FIRST_SWIPES_GOAL;
  const percent = Math.round((completed / FIRST_SWIPES_GOAL) * 100);
  return {
    count,
    completed,
    remaining,
    goal: FIRST_SWIPES_GOAL,
    unlocked,
    percent,
    label: unlocked
      ? `${FIRST_SWIPES_GOAL}/${FIRST_SWIPES_GOAL} · Cinema DNA unlocked`
      : `${completed}/${FIRST_SWIPES_GOAL} to unlock your Cinema DNA`,
    shortLabel: unlocked ? "Cinema DNA unlocked" : `${completed}/${FIRST_SWIPES_GOAL} swipes`,
  };
}

function deriveTone(topGenres: string[], positiveEntries: TasteEntry[]): string {
  const runtimes = positiveEntries
    .map((entry) => entry.movie.runtime)
    .filter((runtime): runtime is number => typeof runtime === "number" && runtime > 0);
  if (runtimes.length >= 2) {
    const average = runtimes.reduce((sum, value) => sum + value, 0) / runtimes.length;
    if (average < 105) return "Crisp & punchy";
    if (average >= 140) return "Epic & immersive";
  }
  const lead = topGenres[0];
  if (lead && ["Science Fiction", "Mystery", "Fantasy"].includes(lead)) return "Cerebral & imaginative";
  if (lead && ["Thriller", "Crime", "Action", "Horror"].includes(lead)) return "High-tension & gripping";
  if (lead && ["Comedy", "Family", "Animation", "Romance"].includes(lead)) return "Warm & expressive";
  if (lead && ["Drama", "History", "War", "Documentary"].includes(lead)) return "Deep & character-driven";
  return "Eclectic & story-first";
}

export function computeCinemaDna(entries: TasteEntry[]): CinemaDnaProfile {
  const active = activeCalibrationEntries(entries);
  const loves = active.filter((entry) => entry.action === "love");
  const saves = active.filter((entry) => entry.action === "save");
  const dislikes = active.filter((entry) => entry.action === "dislike");
  const seen = active.filter((entry) => entry.action === "seen");

  const genreScores = new Map<string, number>();
  const addScore = (list: TasteEntry[], weight: number) => {
    for (const entry of list) {
      for (const genre of new Set(entry.movie.genres)) {
        genreScores.set(genre, (genreScores.get(genre) ?? 0) + weight);
      }
    }
  };
  addScore(loves, 3);
  addScore(saves, 1.5);
  addScore(seen, 1);
  addScore(dislikes, -0.75);

  const topGenres = [...genreScores.entries()]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([genre]) => genre);

  const topSet = new Set(topGenres);
  const dislikeCounts = new Map<string, number>();
  for (const entry of dislikes) {
    for (const genre of new Set(entry.movie.genres)) {
      if (!topSet.has(genre)) {
        dislikeCounts.set(genre, (dislikeCounts.get(genre) ?? 0) + 1);
      }
    }
  }
  const avoidedGenres = [...dislikeCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([genre]) => genre);

  const positiveEntries = [...loves, ...saves, ...seen];
  const archetype = topGenres[0]
    ? GENRE_ARCHETYPES[topGenres[0]] ?? "The Story Collector"
    : dislikes.length > 0
      ? "The Discerning Critic"
      : "The Story Collector";

  const tone = deriveTone(topGenres, positiveEntries);

  let tagline: string;
  if (topGenres.length >= 2 && avoidedGenres.length >= 1) {
    tagline = `Drawn to ${topGenres[0]} & ${topGenres[1]}, steering clear of ${avoidedGenres[0]}.`;
  } else if (topGenres.length >= 2) {
    tagline = `Drawn to ${topGenres[0]} & ${topGenres[1]} — tuned for ${tone.toLowerCase()} nights.`;
  } else if (topGenres.length === 1 && avoidedGenres.length >= 1) {
    tagline = `${topGenres[0]} at heart, steering clear of ${avoidedGenres[0]}.`;
  } else if (topGenres.length === 1) {
    tagline = `${topGenres[0]} at heart — tuned for ${tone.toLowerCase()} picks.`;
  } else if (avoidedGenres.length >= 1) {
    tagline = `Selective taste — steering clear of ${avoidedGenres.join(" & ")} for sharper picks.`;
  } else {
    tagline = "Your first 5 choices are locked in — ready for tonight’s picks.";
  }

  return {
    archetype,
    tone,
    tagline,
    topGenres,
    avoidedGenres,
    stats: {
      total: active.length,
      loves: loves.length,
      saves: saves.length,
      dislikes: dislikes.length,
      seen: seen.length,
    },
  };
}

function bestGenreMatch(movie: DiscoveryMovie, entries: TasteEntry[], action: TasteEntry["action"]) {
  const targetKey = movieKey(movie);
  let best: { title: string; shared: string[] } | null = null;
  for (const entry of entries) {
    if (entry.action !== action || movieKey(entry.movie) === targetKey) continue;
    const shared = movie.genres.filter((genre) => entry.movie.genres.includes(genre));
    if (!shared.length) continue;
    if (!best || shared.length > best.shared.length) {
      best = { title: entry.movie.title, shared };
    }
  }
  return best;
}

export function explainTopPick(movie: DiscoveryMovie, entries: TasteEntry[]): string {
  const loveMatch = bestGenreMatch(movie, entries, "love");
  if (loveMatch) {
    if (loveMatch.shared.length >= 2) {
      return `Matches your love for ${loveMatch.title} (${loveMatch.shared[0]} + ${loveMatch.shared[1]})`;
    }
    return `Shares ${loveMatch.shared[0].toLowerCase()} DNA with ${loveMatch.title}`;
  }

  const saveMatch = bestGenreMatch(movie, entries, "save");
  if (saveMatch) {
    return `Fits your watchlist vibe with ${saveMatch.title} (${saveMatch.shared[0]})`;
  }

  const seenMatch = bestGenreMatch(movie, entries, "seen");
  if (seenMatch) {
    return `Echoes the ${seenMatch.shared[0].toLowerCase()} feel of ${seenMatch.title}`;
  }

  const dna = computeCinemaDna(entries);
  const leadGenre = movie.genres[0]?.toLowerCase() ?? "film";
  const rating = `★ ${movie.voteAverage.toFixed(1)}`;
  const skippedAvoided = dna.avoidedGenres.find((genre) => !movie.genres.includes(genre));
  if (skippedAvoided) {
    return `Acclaimed ${leadGenre} (${rating}) · skips ${skippedAvoided}`;
  }

  return `Acclaimed ${leadGenre} (${rating}) to expand your taste`;
}

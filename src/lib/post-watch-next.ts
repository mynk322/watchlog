import { isReleasedDiscoveryTitle } from "./discovery-filters";
import { rankDiscoveryPicks } from "./discovery-picks";
import { recommendationReason } from "./discovery-ranking";
import { movieKey, type DiscoveryMovie, type TasteEntry, type WatchReaction } from "./discovery-types";
import { watchAction } from "./watch-log";

export function buildPostWatchNextUp({ watched, reaction, catalog, entries, day, limit = 3 }: {
  watched: DiscoveryMovie;
  reaction: WatchReaction;
  catalog: DiscoveryMovie[];
  entries: TasteEntry[];
  day: string;
  limit?: number;
}) {
  const watchedKey = movieKey(watched);
  const updatedEntries = [
    ...entries.filter(entry => movieKey(entry.movie) !== watchedKey),
    { movie: watched, action: watchAction(reaction), updatedAt: day, watchLog: { reaction, note: "", loggedAt: day } },
  ];
  const excluded = new Set(updatedEntries.map(entry => movieKey(entry.movie)));
  const ranked = rankDiscoveryPicks(catalog, updatedEntries, "For you", day, false)
    .filter(movie => !excluded.has(movieKey(movie)) && isReleasedDiscoveryTitle(movie, day));
  const positive = reaction === "loved" || reaction === "liked";
  const sharedGenre = (movie: DiscoveryMovie) => watched.genres.find(genre => movie.genres.includes(genre));
  const differentGenre = (movie: DiscoveryMovie) => !!watched.genres[0] && !!movie.genres[0] && watched.genres[0] !== movie.genres[0];
  const preferred = (movie: DiscoveryMovie) => positive ? !!sharedGenre(movie) : reaction === "meh" && differentGenre(movie);
  const ordered = [...ranked.filter(preferred), ...ranked.filter(movie => !preferred(movie))];

  return {
    heading: reaction === "loved" ? `Because you just loved ${watched.title}` : reaction === "liked" ? `Because you liked ${watched.title}` :
      reaction === "meh" ? `Something different after ${watched.title}` : "What to watch next",
    subtitle: positive ? "A few films to keep the good thing going." : reaction === "meh" ?
      "A change of pace, still ordered by your taste." : "A few more films to try.",
    items: ordered.slice(0, Math.max(0, limit)).map(movie => {
      const shared = positive && sharedGenre(movie);
      return { movie, reason: shared ? `Shares ${shared.toLowerCase()} with ${watched.title}` :
        reaction === "meh" && differentGenre(movie) ? `A change of pace: ${movie.genres[0].toLowerCase()}` :
          recommendationReason(movie, updatedEntries) };
    }),
  };
}

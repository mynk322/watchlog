import type { MediaType, TitleStatus } from "./types";

export interface DiscoveryMovie {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  releaseYear: number | null;
  /** Optional evidence for watch-now shortlists; not used by ranking weights. */
  releaseDate?: string | null;
  voteCount?: number;
  /** Rating paired with voteCount for eligibility checks; never changes taste ranking. */
  dailyVoteAverage?: number;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  runtime: number | null;
  shortRuntime?: boolean;
  voteAverage: number;
  popularity?: number;
  coLikeScore?: number;
  tmdbAffinity?: number;
  livePopularity?: true;
  watchUrl?: string | null;
  /** Optional public TMDB collection identity; used only for blend-list diversity. */
  collectionId?: number | null;
  /** Optional TMDB metadata signals used by hybrid taste ranking when present. */
  directorIds?: number[];
  castIds?: number[];
  keywords?: string[];
  originalLanguage?: string | null;
}

export type TasteAction = "love" | "dislike" | "save" | "pass" | "seen";
export type WatchReaction = "loved" | "liked" | "meh" | "skip";
export interface WatchLog {
  reaction: WatchReaction;
  note: string;
  loggedAt: string;
  /** First actual watch, retained even when the current reaction becomes Skip. */
  watchedAt?: string;
}
export interface TasteEntry {
  movie: DiscoveryMovie;
  action: TasteAction;
  updatedAt: string;
  watchLog?: WatchLog;
}

export interface DiscoveryLibraryItem extends DiscoveryMovie {
  id: string;
  status: TitleStatus;
  rating: number | null;
}

export const movieKey = (movie: Pick<DiscoveryMovie, "tmdbId" | "mediaType">) => `${movie.tmdbId}:${movie.mediaType}`;

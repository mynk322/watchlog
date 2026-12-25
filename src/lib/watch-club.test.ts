import { describe, expect, it } from "vitest";
import {
  emptyClubReactions, isClubId, isClubToken, parseClubAction, parseClubCreate, parseClubJoin,
  pickBestUnwatchedFilm, WATCH_CLUB_LIFETIME_MS, WATCH_CLUB_MAX_FILMS, type ClubFilm,
} from "./watch-club";
import { applyClubPreviewAction, makeClubPreview } from "./watch-club-preview";

const posterUrl = "https://image.tmdb.org/t/p/w500/example.jpg";
const watchedAt = "2026-12-20T00:00:00.000Z";
const film = (tmdbId: number, options: Partial<ClubFilm> = {}): ClubFilm => ({
  tmdbId, title: `Film ${tmdbId}`, posterUrl, releaseYear: 2000, rating: 7,
  genres: ["Drama"], addedBy: 0, addedByName: "Sam", watchedAt: null,
  reactions: emptyClubReactions(), myReaction: null, ...options,
});

describe("club input", () => {
  it("checks exact id and token lengths and alphabets", () => {
    expect(isClubId("a1".repeat(16))).toBe(true);
    expect(isClubId("a1".repeat(32))).toBe(false);
    expect(isClubToken("c2".repeat(32))).toBe(true);
    expect(isClubToken("g1".repeat(32))).toBe(false);
  });

  it("trims names and rejects missing, blank, NUL and oversize names", () => {
    expect(parseClubCreate({ name: " Friday Films  ", displayName: " Sam " })).toEqual({ name: "Friday Films", displayName: "Sam" });
    expect(parseClubJoin({ displayName: " Sam " })).toEqual({ displayName: "Sam" });
    expect(parseClubCreate({ name: "x".repeat(60), displayName: "y".repeat(30) })).not.toBeNull();
    expect(parseClubCreate({ name: "x".repeat(61), displayName: "Sam" })).toBeNull();
    expect(parseClubCreate({ name: "Friday", displayName: " " })).toBeNull();
    expect(parseClubJoin({ displayName: "A\0B" })).toBeNull();
    expect(parseClubJoin({ displayName: "y".repeat(31) })).toBeNull();
    expect(parseClubJoin(null)).toBeNull();
  });

  it("normalizes film metadata and strips unrelated values", () => {
    expect(parseClubAction({ type: "add_film", film: { tmdbId: 1, title: "  Film ", posterUrl, releaseYear: 2000,
      genres: [" Drama ", "Drama", "Comedy"], rating: 7, watchedAt } })).toEqual({
      type: "add_film", film: { tmdbId: 1, title: "Film", posterUrl, releaseYear: 2000, rating: 7, genres: ["Drama", "Comedy"] },
    });
    expect(parseClubAction({ type: "add_film", film: { tmdbId: 1, title: "Film" } })).toEqual({
      type: "add_film", film: { tmdbId: 1, title: "Film", posterUrl: null, releaseYear: null, rating: null, genres: [] },
    });
    for (const invalid of [{ tmdbId: 0 }, { tmdbId: 2 ** 31 }, { title: "" }, { rating: 11 }, { rating: NaN },
      { releaseYear: "2000" }, { genres: [null] }, { posterUrl: posterUrl.replace("image.tmdb.org", "example.com") }]) {
      expect(parseClubAction({ type: "add_film", film: { tmdbId: 1, title: "Film", ...invalid } })).toBeNull();
    }
  });

  it("accepts explicit watch states and reaction kinds, not unknown actions", () => {
    for (const action of [
      { type: "remove_film", tmdbId: 1 }, { type: "toggle_watched", tmdbId: 1, watched: false },
      { type: "toggle_watched", tmdbId: 1, watched: true }, { type: "react", tmdbId: 1, kind: "MEH" },
    ]) expect(parseClubAction(action)).toEqual(action);
    for (const action of [{ type: "toggle_watched", tmdbId: 1 }, { type: "react", tmdbId: 1, kind: "Love" },
      { type: "unknown", tmdbId: 1 }, { type: "remove_film", tmdbId: "1" }, []]) {
      expect(parseClubAction(action)).toBeNull();
    }
  });

  it.each([0, -1, null, undefined])("stores a TMDB rating of %s as unrated", rating => {
    expect(parseClubAction({ type: "add_film", film: { tmdbId: 1, title: "Film", rating } }))
      .toMatchObject({ type: "add_film", film: { rating: null } });
  });
});

describe("consensus picker", () => {
  it("returns no pick for empty and fully watched queues", () => {
    expect(pickBestUnwatchedFilm({ films: [] })).toBeNull();
    expect(pickBestUnwatchedFilm({ films: [film(1, { watchedAt })] })).toBeNull();
  });

  it("uses TMDB ratings without reaction history and keeps queue order for ties", () => {
    const winner = film(2, { rating: 9 });
    expect(pickBestUnwatchedFilm({ films: [film(1), winner, film(3, { rating: 9 }), film(4, { watchedAt, rating: 10 })] }))
      .toEqual({ film: winner, reason: "Rated 9.0/10 on TMDB." });
    expect(pickBestUnwatchedFilm({ films: [film(1, { rating: null })] })?.reason).toBe("An unwatched pick from your club’s queue.");
  });

  it.each([0, null])("gives an unrated film (%s) the neutral score without a numeric reason", rating => {
    const unrated = film(2, { rating });
    expect(pickBestUnwatchedFilm({ films: [film(1, { rating: 4 }), unrated] }))
      .toEqual({ film: unrated, reason: "An unwatched pick from your club’s queue." });
  });

  it("uses watched Loved and Liked as positive evidence, Meh as negative, and ignores unwatched reactions", () => {
    const comedy = film(1, { genres: ["Comedy"], rating: 7 });
    const drama = film(2, { rating: 7.8 });
    const watchedComedy = film(3, { genres: ["COMEDY", "comedy"], watchedAt, reactions: { LOVED: 1, LIKED: 1, MEH: 0 } });
    const watchedDrama = film(4, { watchedAt, reactions: { LOVED: 0, LIKED: 0, MEH: 2 } });
    const unwatchedDrama = film(5, { rating: 0, reactions: { LOVED: 6, LIKED: 0, MEH: 0 } });
    expect(pickBestUnwatchedFilm({ films: [drama, comedy, watchedComedy, watchedDrama, unwatchedDrama] }))
      .toEqual({ film: comedy, reason: "The club reacted well to Comedy films." });
    expect(pickBestUnwatchedFilm({ films: [drama, comedy, watchedDrama] })?.film).toBe(comedy);
  });

  it("gives a small boost to a member without a recent pick, without overriding a large quality gap", () => {
    const sam = film(1);
    const alex = film(2, { addedBy: 1, addedByName: "Alex", rating: 6.5 });
    const history = [film(3, { watchedAt }), film(4, { watchedAt: "2026-12-01T00:00:00.000Z", addedBy: 1 })];
    expect(pickBestUnwatchedFilm({ films: [sam, alex, ...history] }))
      .toEqual({ film: alex, reason: "It’s a chance to watch one of Alex’s picks." });
    expect(pickBestUnwatchedFilm({ films: [film(5, { rating: 9 }), alex, ...history] })?.film.tmdbId).toBe(5);
  });
});

describe("local preview", () => {
  const club = makeClubPreview("Club", "Sam", 0);
  const add = { type: "add_film", film: film(1) } as const;
  const watch = { type: "toggle_watched", tmdbId: 1, watched: true } as const;
  const react = { type: "react", tmdbId: 1, kind: "LOVED" } as const;

  it("starts empty and supports adding, watching, changing one reaction, unwatching and removing", () => {
    expect(club).toMatchObject({ me: 0, members: [{ id: 0, displayName: "Sam" }], films: [],
      expiresAt: new Date(WATCH_CLUB_LIFETIME_MS).toISOString() });
    const added = applyClubPreviewAction(club, add);
    expect(applyClubPreviewAction(added, add)).toBe(added);
    const watched = applyClubPreviewAction(added, watch, 1);
    const loved = applyClubPreviewAction(watched, react);
    const liked = applyClubPreviewAction(loved, { ...react, kind: "LIKED" });
    expect(liked.films[0]).toMatchObject({ watchedAt: new Date(1).toISOString(), myReaction: "LIKED", reactions: { LOVED: 0, LIKED: 1, MEH: 0 } });
    const unwatched = applyClubPreviewAction(liked, { ...watch, watched: false });
    expect(unwatched.films[0].watchedAt).toBeNull();
    expect(applyClubPreviewAction(unwatched, { type: "remove_film", tmdbId: 1 }).films).toEqual([]);
  });

  it("keeps a watched film and its reactions on a stale queue removal", () => {
    const watched = applyClubPreviewAction(applyClubPreviewAction(club, add), watch);
    const loved = applyClubPreviewAction(watched, react);
    expect(applyClubPreviewAction(loved, { type: "remove_film", tmdbId: 1 })).toEqual(loved);
  });

  it("rejects missing films, reactions on unwatched films, unjoined viewers and new films at capacity", () => {
    expect(() => applyClubPreviewAction(club, watch)).toThrow("no longer on the watchlist");
    expect(() => applyClubPreviewAction(applyClubPreviewAction(club, add), react)).toThrow("watched before reacting");
    expect(() => applyClubPreviewAction({ ...club, me: null }, add)).toThrow("Join this club");
    expect(() => applyClubPreviewAction({ ...club, films: Array.from({ length: WATCH_CLUB_MAX_FILMS }, (_, i) => film(i + 2)) }, add))
      .toThrow("watchlist is full");
  });
});

import voteCounts from "./tmdb-vote-counts.json";

const knownVoteCounts: Readonly<Record<number, number>> = voteCounts;

const GENRE_IDS: Record<string, number> = {
  Adventure: 12, Fantasy: 14, Animation: 16, Drama: 18, Horror: 27, Action: 28,
  Comedy: 35, Western: 37, Thriller: 53, Crime: 80, Documentary: 99, "Science Fiction": 878,
  Mystery: 9648, Musical: 10402, Romance: 10749, Family: 10751, War: 10752,
};

export function mockTmdb({ movies, stats, popular, catalog }: ReturnType<typeof import("./movielens").loadMovieLens>) {
  let requests = 0;
  const candidates = Array.from(movies.values());
  const neighbors = new Map<number, number[]>();
  const rows = new Map(candidates.map((movie) => {
    const stat = stats.get(movie.tmdbId);
    return [movie.tmdbId, {
      id: movie.tmdbId,
      title: movie.title,
      media_type: "movie",
      genres: movie.genres.map((name) => ({ name })),
      genre_ids: movie.genres.flatMap((name) => GENRE_IDS[name] ?? []),
      runtime: 80 + movie.tmdbId % 80,
      release_date: movie.releaseYear ? `${movie.releaseYear}-01-01` : undefined,
      poster_path: null,
      backdrop_path: null,
      vote_average: stat ? 2 * (stat.sum + 15) / (stat.ratings + 5) : 6,
      vote_count: knownVoteCounts[movie.tmdbId] ?? 0,
      popularity: stat?.likes ?? 0,
    }];
  }));

  return {
    get requests() { return requests; },
    voteCountCoverage: () => ({
      titles: rows.size,
      atLeast500: [...rows.values()].filter(row => row.vote_count >= 500).length,
    }),
    respond(url: URL) {
      requests++;
      const page = (Number(url.searchParams.get("page") ?? 1) - 1) * 20;
      const list = (ids: number[]) => Response.json({ results: ids.slice(page, page + 20).map((id) => rows.get(id)) });
      if (url.pathname === "/3/trending/all/week") return list(popular);
      if (url.pathname === "/3/discover/movie") {
        const genres = url.searchParams.get("with_genres")?.split("|").map(Number);
        const maxRuntime = Number(url.searchParams.get("with_runtime.lte"));
        const minVotes = Number(url.searchParams.get("vote_count.gte") ?? 0);
        const maxVotes = Number(url.searchParams.get("vote_count.lte") ?? Infinity);
        const minAverage = Number(url.searchParams.get("vote_average.gte") ?? 0);
        const matching = popular.filter((id) => {
          const row = rows.get(id)!;
          return (!genres || row.genre_ids.some((genre) => genres.includes(genre))) &&
            (!maxRuntime || row.runtime <= maxRuntime) && row.vote_count >= minVotes &&
            row.vote_count <= maxVotes && row.vote_average >= minAverage;
        });
        if (url.searchParams.get("sort_by") === "vote_count.desc") {
          matching.sort((a, b) => rows.get(b)!.vote_count - rows.get(a)!.vote_count);
        }
        return list(matching);
      }
      const match = /^\/3\/movie\/(\d+)(?:\/(recommendations|credits|watch\/providers))?$/.exec(url.pathname);
      if (!match) return new Response(null, { status: 404 });
      const id = Number(match[1]);
      const seed = movies.get(id);
      if (!seed) return new Response(null, { status: 404 });
      if (match[2] === "credits") return Response.json({ cast: [], crew: [] });
      if (match[2] === "watch/providers") return Response.json({ results: {} });
      if (match[2] !== "recommendations") return Response.json(rows.get(id));
      let ids = neighbors.get(id);
      if (!ids) {
        // A deterministic stand-in for TMDB candidates, not a model of TMDB's ranking.
        ids = catalog.flatMap((movie) => {
          if (movie.tmdbId === id) return [];
          const common = movie.genres.filter((genre) => seed.genres.includes(genre)).length;
          if (!common) return [];
          const union = movie.genres.length + seed.genres.length - common;
          return [{ id: movie.tmdbId, overlap: common / union,
            ageGap: Math.abs((movie.releaseYear ?? 0) - (seed.releaseYear ?? 0)) }];
        }).sort((a, b) => b.overlap - a.overlap || a.ageGap - b.ageGap ||
          (stats.get(b.id)?.likes ?? 0) - (stats.get(a.id)?.likes ?? 0) || a.id - b.id)
          .slice(0, 60).map((movie) => movie.id);
        neighbors.set(id, ids);
      }
      return list(ids);
    },
  };
}

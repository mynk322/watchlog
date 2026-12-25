import { movieKey, type DiscoveryMovie } from "./discovery-types";
import extraShelf from "./starter-shelf.json";
import starterGems from "./starter-gems.json";
import starterMetadata from "./starter-metadata.json";

// An editorial starting collection, not a claim of live availability or trending data.
// Movie metadata and artwork: TMDB. It also keeps first use useful during an API outage.
type Starter = [number, string, number, string, string | null, string[], number, number, string];
const movies: Starter[] = [
  [157336, "Interstellar", 2014, "gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", "xJHokMbljvjADYdit5fK5VQsXEG.jpg", ["Science Fiction", "Drama", "Adventure"], 169, 8.4, "A team of explorers travels beyond this galaxy to discover whether mankind has a future among the stars."],
  [27205, "Inception", 2010, "oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg", "s3TBrRGB1iav7gFOCNx3H31MoES.jpg", ["Action", "Science Fiction", "Thriller"], 148, 8.4, "A thief who enters people's dreams is offered a chance to erase his past — by planting an idea instead of stealing one."],
  [329865, "Arrival", 2016, "x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg", "yIZ1xendyqKvY3FGeeUYUd5X9Mm.jpg", ["Science Fiction", "Drama", "Mystery"], 116, 7.6, "When mysterious spacecraft arrive on Earth, a linguist searches for meaning in an alien language — and in her own life."],
  [496243, "Parasite", 2019, "7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", "TU9NIjwzjoKPwQHoHshkFcQUCG.jpg", ["Thriller", "Drama", "Comedy"], 133, 8.5, "One by one, a struggling family finds a way into the lives of a wealthy household. Then the carefully balanced arrangement begins to unravel."],
  [244786, "Whiplash", 2014, "7fn624j5lj3xTme2SgiLCeuedmO.jpg", "vNXGrknx4GjWLgmuNTftZibNAAW.jpg", ["Drama", "Music"], 107, 8.4, "A young jazz drummer pushes himself to the edge under a teacher whose ruthless methods blur the line between ambition and obsession."],
  [120467, "The Grand Budapest Hotel", 2014, "eWdyYQreja6JGCzqHWXpWHDrrPo.jpg", "nXhPt6D1VRXx8L0j9dN4g4UqCM0.jpg", ["Comedy", "Adventure", "Drama"], 100, 8.1, "A legendary concierge and his young lobby boy become unlikely allies in a caper involving a stolen painting and a family fortune."],
  [545611, "Everything Everywhere All at Once", 2022, "w3LxiVYdWWRvEVdn5RYq6jIqkb1.jpg", "ss0Os3uWJfQAENILHZUdX8Tt1OC.jpg", ["Science Fiction", "Adventure", "Comedy"], 140, 7.8, "An exhausted laundromat owner is swept into a multiverse-spanning adventure. Saving everything might start with understanding her family."],
  [438631, "Dune", 2021, "d5NXSklXo0qyIYkgV94XAgMIckC.jpg", "jYEW5xZkZk2WTrdbMGAPFuBqbDc.jpg", ["Science Fiction", "Adventure", "Drama"], 155, 7.8, "On a desert planet holding the universe's most precious resource, a young heir must confront a destiny far greater than his family."],
  [129, "Spirited Away", 2001, "39wmItIWsg5sZMyRUHLkWBcuVCM.jpg", "6v8ftEHq3XQtK2ISrrCf9w1Ciz6.jpg", ["Animation", "Fantasy", "Adventure"], 125, 8.5, "A young girl enters a world ruled by spirits and must find the courage to save her parents and return home."],
  [313369, "La La Land", 2016, "uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg", "nlPCdZlHtRNcF6C9hzUH4ebmV1w.jpg", ["Romance", "Music", "Drama"], 128, 7.9, "An aspiring actress and a jazz musician fall for each other in Los Angeles, where chasing a dream can mean choosing what to leave behind."],
  [1124, "The Prestige", 2006, "bdN3gXuIZYaJP7ftKK2sU0nPtEA.jpg", "qZitv5zrSXfJafGThxmvbvTsuu5.jpg", ["Drama", "Mystery", "Thriller"], 130, 8.2, "Two rival magicians turn a professional competition into an all-consuming obsession with the perfect illusion."],
  [78, "Blade Runner", 1982, "63N9uy8nd9j7Eog2axPQ8lbr3Wj.jpg", null, ["Science Fiction", "Thriller"], 118, 7.9, "In a rain-soaked future Los Angeles, a detective hunts synthetic humans and begins to question what makes a life real."],
  [335984, "Blade Runner 2049", 2017, "gajva2L0rPYkEWjzgFlBXCAVBE5.jpg", "ilRyazdMJwN05exqhwK4tJtWH4Q.jpg", ["Science Fiction", "Drama", "Mystery"], 164, 7.6, "A new blade runner uncovers a secret that could change society, leading him to a former detective who has been missing for decades."],
  [76341, "Mad Max: Fury Road", 2015, "8tZYtuWezp8JbcsvHYO0O46tFbo.jpg", "gqrnQA6Xppdl8vIb2eJc58VC1tW.jpg", ["Action", "Adventure", "Science Fiction"], 121, 7.6, "A drifter and a rebel commander join forces in a relentless chase across a desert wasteland."],
  [194662, "Birdman", 2014, "rHUg2AuIuLSIYMYFgavVwqt1jtc.jpg", null, ["Drama", "Comedy"], 119, 7.5, "A faded superhero actor bets everything on a Broadway play as his ego, family and career threaten to come apart."],
  [10681, "WALL·E", 2008, "hbhFnRzzg6ZDmm8YAmxBnQpQIPh.jpg", "whvW2J6gcnkdpFZc1A3rtfWf9jj.jpg", ["Animation", "Family", "Science Fiction"], 98, 8.1, "A lonely waste-collecting robot discovers a new purpose when a sleek probe arrives on an abandoned Earth."],
  [424694, "Bohemian Rhapsody", 2018, "lHu1wtNaczFPGFDTrjCSzeLPTKN.jpg", null, ["Music", "Drama"], 135, 8.0, "Freddie Mercury defies expectations and personal struggles as Queen rises toward a defining performance at Live Aid."],
  [13, "Forrest Gump", 1994, "arw2vcBveWOVZr6pxd9XTd1TdQa.jpg", "3h1JZGDhZ8nzxdgvkxha0qBqi05.jpg", ["Drama", "Romance", "Comedy"], 142, 8.5, "With a generous heart and a pair of running shoes, Forrest moves through extraordinary moments while holding on to his childhood love."],
  [680, "Pulp Fiction", 1994, "d5iIlFn5s0ImszYzBPb8JPIfbXD.jpg", "suaEOtk1N1sgg2QM528GluxMcE.jpg", ["Crime", "Thriller", "Drama"], 154, 8.5, "The lives of two hitmen, a boxer and a gangster's wife collide in a darkly funny, time-twisting Los Angeles crime story."],
  [389, "12 Angry Men", 1957, "zhG3vKWyDRaZYoaww1UVAi29T9h.jpg", null, ["Drama", "Crime"], 97, 8.5, "One juror questions an apparently open-and-shut murder case, forcing eleven others to confront their assumptions."],
  [278, "The Shawshank Redemption", 1994, "9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg", "zfbjgQE1uSd9wiPTX4VzsLi0rGG.jpg", ["Drama", "Crime"], 142, 8.7, "Two imprisoned men form a lasting friendship, finding dignity, resourcefulness and a reason to hope over the years."],
  [105, "Back to the Future", 1985, "fNOH9f1aA7XRTzl1sAOx9iF553Q.jpg", null, ["Adventure", "Comedy", "Science Fiction"], 116, 8.3, "A teenager accidentally travels to 1955 and must get his parents to fall in love before he can find his way home."],
  [284054, "Black Panther", 2018, "uxzzxijgPIY7slzFvMotPv8wjKA.jpg", null, ["Action", "Adventure", "Science Fiction"], 134, 7.4, "The new king of Wakanda faces a challenger whose claim to the throne threatens the future of his country."],
  [508442, "Soul", 2020, "hm58Jw4Lw8OIeECIq5qyPYhAeRJ.jpg", null, ["Animation", "Family", "Music"], 101, 8.1, "A jazz pianist on the verge of his big break takes a detour that makes him reconsider what it means to have a life."],
  [210577, "Gone Girl", 2014, "ts996lKsxvjkO2yiYG0ht4qAicO.jpg", null, ["Mystery", "Thriller", "Drama"], 149, 7.9, "When a woman disappears on her wedding anniversary, the media spotlight turns her husband into the prime suspect."],
  [20453, "3 Idiots", 2009, "66A9MqXOyVFCssoloscw79z8Tew.jpg", null, ["Comedy", "Drama"], 170, 8.0, "Two friends search for an old classmate whose unconventional approach to learning changed their lives."],
  [360814, "Dangal", 2016, "cJRPOLEexI7qp2DKtFfCh7YaaUG.jpg", null, ["Drama", "Family"], 161, 7.9, "A former wrestler challenges tradition to train his daughters for the world stage."],
  [640146, "Ant-Man and the Wasp: Quantumania", 2023, "qnqGbB22YJ7dSs4o6M7exTpNxPz.jpg", null, ["Action", "Adventure", "Science Fiction"], 125, 6.3, "A family of heroes is drawn into the Quantum Realm, where strange worlds and an unexpected enemy await."],
  [324857, "Spider-Man: Into the Spider-Verse", 2018, "iiZZdoQBEYBv6id8su7ImL0oCbD.jpg", null, ["Animation", "Action", "Adventure"], 117, 8.4, "Brooklyn teenager Miles Morales meets Spider-people from other dimensions and discovers how to be a hero in his own way."],
  [503919, "The Lighthouse", 2019, "3nk9UoepYmv1G9oP18q6JJCeYwN.jpg", null, ["Drama", "Fantasy", "Thriller"], 109, 7.5, "Two lighthouse keepers on a remote island struggle to hold on to their sanity as a storm closes in."],
];

const originalShelf: DiscoveryMovie[] = movies.map(([tmdbId, title, releaseYear, poster, backdrop, genres, runtime, voteAverage, overview]) => ({
  tmdbId, title, releaseYear, mediaType: "MOVIE", genres, runtime, voteAverage, overview,
  posterUrl: `https://image.tmdb.org/t/p/w500/${poster}`,
  backdropUrl: backdrop ? `https://image.tmdb.org/t/p/w1280/${backdrop}` : null,
}));

// Public metadata snapshot, pinned and attributed in /data-sources.txt (ODC-By 1.0).
// Most extra runtimes are unknown; never invent one to satisfy a mood filter.
// Public TMDB detail metadata verified 2026-12-16. These exact runtimes keep
// short-film filters useful offline; no runtime is inferred from a genre/flag.
const verifiedRuntimes: Record<number, number> = { 862: 81, 8587: 89, 808: 90, 447332: 91, 425: 81, 19908: 88, 49047: 91, 240832: 89, 863: 92, 809: 92 };
const snapshot: DiscoveryMovie[] = extraShelf.map(m => ({
  tmdbId:m.id, mediaType:"MOVIE", title:m.title, releaseYear:Number(m.release_year) || null,
  posterUrl:m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
  backdropUrl:m.backdrop_path ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}` : null,
  overview:m.overview, genres:m.genres.split(", "), runtime:m.runtime ?? verifiedRuntimes[m.id] ?? null,
  voteAverage:Number(m.vote_average), popularity:Number(m.popularity), voteCount:m.vote_count,
}));
const canonical = new Map(snapshot.map(m => [m.tmdbId,m]));
const core = originalShelf.map(m => {
  const current = canonical.get(m.tmdbId);
  return current ? {...current,runtime:m.runtime} : m;
});
const chosen = new Map<number,DiscoveryMovie>();
const add = (m: DiscoveryMovie | undefined) => { if (m) chosen.set(m.tmdbId,m); };
// Recognisable opening cards, then rotate editorial genres rather than 30 dramas in a row.
core.slice(0,3).forEach(add);
// Verified public TMDB details keep lesser-known picks available without API keys.
const all = [...core,...starterGems as DiscoveryMovie[],...snapshot.filter(m => !core.some(c => c.tmdbId === m.tmdbId))];
const genreOrder = ["Horror","Romance","Animation","Comedy","Action","Thriller","Drama","Science Fiction","Crime","Adventure","Fantasy","War","History","Family","Western"];
while (chosen.size < all.length) {
  const before = chosen.size;
  for (const genre of genreOrder) add(all.find(m => !chosen.has(m.tmdbId) && m.genres.includes(genre)));
  if (chosen.size === before) all.filter(m => !chosen.has(m.tmdbId)).forEach(add);
}
const metadata: Record<number, Pick<DiscoveryMovie, "directorIds" | "castIds" | "keywords" | "originalLanguage">> = starterMetadata;
export const STARTER_CATALOG = [...chosen.values()].map(movie => ({ ...movie, ...metadata[movie.tmdbId] }));
export const STARTER_BY_KEY = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));

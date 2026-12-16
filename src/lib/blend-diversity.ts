import { movieKey, type DiscoveryMovie } from "./discovery-types";

// Collections with differently named instalments or spin-offs need explicit aliases.
// These are title families, not actors/directors/genres: unrelated films stay eligible.
const FRANCHISE_ALIASES = [
  /\b(harry potter|fantastic beasts)\b/,
  /\b(lord of the rings|hobbit)\b/,
  /\b(star wars|empire strikes back|return of the jedi)\b/,
  /\b(batman|dark knight)\b/,
  /\b(spider man|spider verse)\b/,
  /\b(jurassic park|jurassic world)\b/,
  /\b(finding nemo|finding dory)\b/,
  /\b(monsters inc|monsters university)\b/,
  /\b(raiders of the lost ark|indiana jones)\b/,
  /\b(james bond|casino royale|quantum of solace|skyfall|spectre|no time to die)\b/,
  /\b(x men|wolverine)\b|^logan$/,
  /^(?:the )?aliens?(?:$|:| \d| resurrection| romulus| covenant| vs predator)/,
  /\b(fast and furious|fast furious|fast five|fast x|hobbs and shaw|fate of the furious|furious 7|2 fast 2 furious)\b/,
  /\b(despicable me|minions)\b/,
  /^(?:unbreakable|split|glass)$/,
  /\b(shining|doctor sleep)\b/,
  /^(?:rocky(?: balboa| [ivx\d]+)?|creed(?: [ivx\d]+)?)$/,
  /^(?:(?:the )?wizard of oz|return to oz|oz the great and powerful|wicked(?:: for good)?)$/,
  /\b(mad max|furiosa)\b/,
  /^deadpool\b/,
  /^(?:the )?matrix\b/,
  /^ant man\b/,
  /^shrek\b/,
  /^mission impossible\b/,
];

export function blendFamilyKeys(movie: DiscoveryMovie): string[] {
  if (movie.mediaType !== "MOVIE") return [movieKey(movie)];
  const title = movie.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[-–—·]/g, " ").replace(/[^\p{L}\p{N}:\s]/gu, "").replace(/\s+/g, " ").trim();
  // Crossovers bridge every matching family rather than hiding the later alias.
  const aliases = FRANCHISE_ALIASES.flatMap((pattern, index) => pattern.test(title) ? [`franchise:${index}`] : []);
  // A numbered sequel or subtitle inherits the base title (Iron Man 3, Dune: Part Two).
  const root = title.split(":")[0].replace(/^the\s+/, "").replace(/^amazing\s+/, "")
    .replace(/\s+(?:(?:part|chapter|vol|volume)\s+)?(?:\d+(?:\s+\d+)?|[ivx]+)$/, "").trim();
  const keys = aliases.length ? aliases : [`title:${root || title}`];
  if (Number.isSafeInteger(movie.collectionId) && movie.collectionId! > 0) keys.push(`collection:${movie.collectionId}`);
  return keys;
}

export function diverseBlendPicks(ranked: DiscoveryMovie[], limit = 6) {
  if (limit <= 0) return [];
  // Join aliases and collection identities before selection, including metadata bridges.
  const parent = ranked.map((_, index) => index);
  const root = (index: number): number => parent[index] === index ? index : (parent[index] = root(parent[index]));
  const identities = new Map<string, number>();
  ranked.forEach((movie, index) => {
    for (const key of blendFamilyKeys(movie)) {
      const previous = identities.get(key);
      if (previous !== undefined) parent[root(index)] = root(previous);
      identities.set(key, index);
    }
  });
  const seen = new Set<number>();
  const picks: DiscoveryMovie[] = [];
  for (const [index, movie] of ranked.entries()) {
    const family = root(index);
    if (seen.has(family)) continue;
    seen.add(family);
    picks.push(movie);
    if (picks.length >= limit) break;
  }
  return picks;
}

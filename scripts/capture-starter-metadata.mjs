import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const token = process.env.TMDB_READ_TOKEN;
if (!token) throw new Error("Set TMDB_READ_TOKEN before capturing starter metadata");

const root = new URL("../src/lib/", import.meta.url);
const read = name => readFile(new URL(name, root), "utf8");
const [catalog, shelf, gems] = await Promise.all([
  read("starter-catalog.ts"),
  read("starter-shelf.json").then(JSON.parse),
  read("starter-gems.json").then(JSON.parse),
]);
const ids = [...new Set([
  ...Array.from(catalog.matchAll(/^\s*\[(\d+), "/gm), match => Number(match[1])),
  ...shelf.map(movie => movie.id),
  ...gems.map(movie => movie.tmdbId),
])].sort((a, b) => a - b);

let blockedUntil = 0;
async function capture(id) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await delay(250 * 2 ** attempt);
    while (Date.now() < blockedUntil) await delay(blockedUntil - Date.now());
    const response = await fetch(`https://api.themoviedb.org/3/movie/${id}?append_to_response=credits,keywords`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (response?.ok) {
      const raw = await response.json();
      if (raw.id !== id || !raw.credits || !Array.isArray(raw.keywords?.keywords)) {
        throw new Error(`Missing TMDB metadata for movie ${id}`);
      }
      return {
        directorIds: [...new Set(raw.credits.crew.filter(credit => credit.job === "Director").map(credit => credit.id))].slice(0, 3),
        castIds: [...new Set(raw.credits.cast.sort((a, b) => a.order - b.order).map(credit => credit.id))].slice(0, 8),
        keywords: [...new Set(raw.keywords.keywords.map(keyword => keyword.name.trim().toLowerCase()).filter(Boolean))],
        originalLanguage: raw.original_language || null,
      };
    }
    await response?.body?.cancel();
    if (response?.status === 429) {
      const retryAfter = response.headers.get("retry-after");
      const wait = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
      blockedUntil = Math.max(blockedUntil, Date.now() + Math.max(wait || 0, 1000 * 2 ** attempt));
    } else if (response && response.status < 500) {
      throw new Error(`TMDB returned HTTP ${response.status} for movie ${id}`);
    }
  }
  throw new Error(`TMDB metadata retries exhausted for movie ${id}`);
}

const metadata = {};
let cursor = 0;
await Promise.all(Array.from({ length: 5 }, async () => {
  while (cursor < ids.length) {
    const id = ids[cursor++];
    metadata[id] = await capture(id);
  }
}));
const rows = ids.map(id => `  "${id}": ${JSON.stringify(metadata[id])}`);
await writeFile(new URL("starter-metadata.json", root), `{\n${rows.join(",\n")}\n}\n`);
console.log(`Captured TMDB thematic metadata for ${ids.length} starter movies.`);

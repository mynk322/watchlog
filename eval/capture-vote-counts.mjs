import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) throw new Error("Supply a snapshot date (YYYY-MM-DD)");

const cache = join("eval/.data", `tmdb-vote-counts-${date}`);
const maxPages = 350;
const threshold = 500;
await mkdir(cache, { recursive: true, mode: 0o700 });

async function loadPage(page) {
  const path = join(cache, `${page}.json`);
  const saved = await readFile(path, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (saved) return JSON.parse(saved);
  const token = process.env.TMDB_READ_TOKEN;
  if (!token || token.startsWith("secret:")) throw new Error("Cache misses require TMDB_READ_TOKEN");
  const url = new URL("https://api.themoviedb.org/3/discover/movie");
  url.search = new URLSearchParams({
    page: String(page), sort_by: "vote_count.desc", include_adult: "false",
    "vote_count.gte": String(threshold), "primary_release_date.lte": "2018-12-31",
  }).toString();
  const response = await fetch(url, {
    method: "GET", headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`TMDB vote counts: page ${page} returned HTTP ${response.status}`);
  const { total_results: total, total_pages: pages, results } = await response.json();
  const value = { total, pages, counts: results.map(({ id, vote_count }) => [id, vote_count]) };
  await writeFile(path, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  await setTimeout(350);
  return value;
}

const first = await loadPage(1);
if (!Number.isSafeInteger(first.pages) || first.pages < 1 || first.pages > maxPages) {
  throw new Error(`TMDB results need ${first.pages} pages; budget is ${maxPages}`);
}
const counts = new Map();
for (let page = 1; page <= first.pages; page++) {
  const { total, pages, counts: rows } = page === 1 ? first : await loadPage(page);
  if (total !== first.total || pages !== first.pages) throw new Error("TMDB pagination changed during capture");
  for (const [id, votes] of rows) {
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(votes) || votes < threshold || counts.has(id)) {
      throw new Error(`Invalid or duplicate TMDB row on page ${page}`);
    }
    counts.set(id, votes);
  }
}
if (counts.size !== first.total) throw new Error("TMDB vote snapshot is incomplete");
console.log(JSON.stringify(Object.fromEntries(counts)));

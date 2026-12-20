import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";

const root = "eval/.data";
const cache = `${root}/tmdb-genre-v1`;
const refresh = process.argv.includes("--refresh");
const BATCH_SIZE = 6;
const BATCH_DELAY_MS = 350;
const MAX_ATTEMPTS = 5;

const { movies, stats } = JSON.parse(await readFile(`${root}/genre-v1-peers.json`, "utf8"));
const voteCounts = JSON.parse(await readFile("eval/tmdb-vote-counts.json", "utf8"));
const ids = Object.keys(voteCounts)
  .filter(id => {
    const stat = stats[id];
    const movie = movies[id];
    if (!stat || stat[2] <= 0 || !movie) return false;
    const [ratings, sum] = stat;
    const year = movie[1];
    const voteAverage = 2 * (sum + 15) / (ratings + 5);
    return voteAverage >= 6 && year !== null && year < 2017 && voteCounts[id] >= 500;
  })
  .sort((a, b) => Number(a) - Number(b));

function hasFullMetadata(value) {
  return value === null || (
    typeof value === "object" &&
    Array.isArray(value.directors) &&
    Array.isArray(value.cast) &&
    Array.isArray(value.keywords) &&
    "language" in value &&
    "runtime" in value
  );
}

async function readCached(id) {
  if (refresh) return undefined;
  const saved = await readFile(`${cache}/${id}.json`, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (saved === null) return undefined;
  const parsed = JSON.parse(saved);
  return hasFullMetadata(parsed) ? parsed : undefined;
}

async function fetchMovie(id, token) {
  const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
  url.searchParams.set("append_to_response", "credits,keywords");
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) throw error;
      await setTimeout(1000 * 2 ** (attempt - 1));
      continue;
    }
    if (response.status === 429 || response.status >= 500) {
      if (attempt === MAX_ATTEMPTS) throw new Error(`TMDB movie ${id} returned HTTP ${response.status}`);
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** (attempt - 1);
      await setTimeout(delay);
      continue;
    }
    if (![200, 404].includes(response.status)) throw new Error(`TMDB movie ${id} returned HTTP ${response.status}`);
    const body = response.ok ? await response.json() : null;
    if (body && (body.id !== Number(id) || !body.credits || !body.keywords)) {
      throw new Error(`Incomplete TMDB movie ${id}`);
    }
    return body && {
      directors: [...new Set(body.credits.crew.filter(({ job }) => job === "Director").map(person => person.id))],
      cast: body.credits.cast.slice(0, 8).map(person => person.id),
      keywords: [...new Set(body.keywords.keywords.map(({ name }) => name.trim().toLowerCase()).filter(Boolean))],
      language: typeof body.original_language === "string" && body.original_language.trim()
        ? body.original_language.trim().toLowerCase()
        : null,
      runtime: typeof body.runtime === "number" && Number.isFinite(body.runtime) && body.runtime > 0
        ? Math.round(body.runtime)
        : null,
    };
  }
  throw new Error(`TMDB movie ${id} exhausted retries`);
}

await mkdir(cache, { recursive: true, mode: 0o700 });
const records = {};
const missing = [];
for (const id of ids) {
  const cached = await readCached(id);
  if (cached !== undefined) {
    records[id] = cached;
  } else {
    missing.push(id);
  }
}

if (missing.length > 0) {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token || token.startsWith("secret:")) {
    throw new Error("Metadata refresh and cache misses need TMDB_READ_TOKEN");
  }
  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    const fetched = await Promise.all(batch.map(async id => {
      const record = await fetchMovie(id, token);
      const file = `${cache}/${id}.json`;
      const tmp = `${file}.part`;
      await writeFile(tmp, JSON.stringify(record), { mode: 0o600 });
      await rename(tmp, file);
      return [id, record];
    }));
    for (const [id, record] of fetched) records[id] = record;
    const done = Math.min(i + BATCH_SIZE, missing.length);
    if (missing.length >= 100 && (done % 300 < BATCH_SIZE || done === missing.length)) {
      process.stderr.write(`Captured ${done}/${missing.length} uncached titles (${ids.length} total)\n`);
    }
    if (done < missing.length) await setTimeout(BATCH_DELAY_MS);
  }
}

const lines = ids.map(id => `  "${id}": ${JSON.stringify(records[id])}`);
console.log(`{\n${lines.join(",\n")}\n}`);

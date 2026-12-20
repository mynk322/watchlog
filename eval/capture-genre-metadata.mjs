import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";

const root = "eval/.data";
const cache = `${root}/tmdb-genre-v1`;
const refresh = process.argv.includes("--refresh");
const { movies, stats } = JSON.parse(await readFile(`${root}/genre-v1-peers.json`, "utf8"));
const voteCounts = JSON.parse(await readFile("eval/tmdb-vote-counts.json", "utf8"));
const genres = ["Horror", "Romance", "Thriller", "Science Fiction", "Comedy", "Drama"];
const ranked = Object.keys(voteCounts).filter(id => stats[id]?.[2] > 0 && movies[id]?.[1] < 2017 && movies[id][1] !== null)
  .sort((a, b) => stats[b][2] - stats[a][2] || Number(a) - Number(b));
const pools = genres.map(genre => ranked.filter(id => movies[id][2].includes(genre)));
const ids = new Set();
for (let i = 0; i < 30; i++) {
  for (const pool of pools) {
    const id = pool.find(movie => !ids.has(movie));
    if (id !== undefined) ids.add(id);
  }
}

await mkdir(cache, { recursive: true, mode: 0o700 });
const records = {};
for (const id of ids) {
  const file = `${cache}/${id}.json`;
  const saved = refresh ? null : await readFile(file, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (saved) {
    records[id] = JSON.parse(saved);
    continue;
  }
  const token = process.env.TMDB_READ_TOKEN;
  if (!token || token.startsWith("secret:")) throw new Error("Metadata refresh and cache misses need TMDB_READ_TOKEN");
  const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
  url.searchParams.set("append_to_response", "credits,keywords");
  const response = await fetch(url, {
    method: "GET", headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
    redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  if (![200, 404].includes(response.status)) throw new Error(`TMDB movie ${id} returned HTTP ${response.status}`);
  const body = response.ok ? await response.json() : null;
  if (body && (body.id !== Number(id) || !body.credits || !body.keywords)) throw new Error(`Incomplete TMDB movie ${id}`);
  const record = body && {
    directors: [...new Set(body.credits.crew.filter(({ job }) => job === "Director").map(person => person.id))],
    cast: body.credits.cast.slice(0, 8).map(person => person.id),
    keywords: body.keywords.keywords.map(({ name }) => name.trim().toLowerCase()).filter(Boolean),
  };
  await writeFile(file, JSON.stringify(record), { flag: refresh ? "w" : "wx", mode: 0o600 });
  records[id] = record;
  await setTimeout(350);
}

const lines = Object.entries(records).map(([id, metadata]) => `  "${id}": ${JSON.stringify(metadata)}`);
console.log(`{\n${lines.join(",\n")}\n}`);

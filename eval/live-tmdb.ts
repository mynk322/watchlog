import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const CACHE_DIR = "eval/.data/tmdb-live-v1";
const REQUEST_LIMIT = 220;
const REQUEST_INTERVAL_MS = 350;
type CachedResponse = { status: number; body?: unknown };
type ListResponse = { results: { id: number }[] };

export async function budgetedTmdb(nativeFetch: typeof fetch) {
  await mkdir(CACHE_DIR, { recursive: true, mode: 0o700 });
  let stored = (await readdir(CACHE_DIR)).filter((name) => name.endsWith(".json")).length;
  let reads = 0;
  let cached = 0;
  let blocked = false;
  let transportErrors = 0;
  const failures = new Map<number, number>();
  const pending = new Map<string, Promise<CachedResponse>>();
  let queue = Promise.resolve();

  const load = async (url: URL): Promise<CachedResponse> => {
    const key = createHash("sha256").update(url.pathname + url.search).digest("hex");
    const path = join(CACHE_DIR, key + ".json");
    const saved = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (saved) {
      cached++;
      return JSON.parse(saved) as CachedResponse;
    }
    if (blocked) return { status: 503 };
    const token = process.env.TMDB_READ_TOKEN;
    if (!token || token.startsWith("secret:")) throw new Error("Live TMDB needs the injected read-only test token for cache misses");
    if (stored >= REQUEST_LIMIT) throw new Error("Live TMDB request budget exhausted");
    await writeFile(path, JSON.stringify({ status: 503 }), { flag: "wx", mode: 0o600 });
    stored++;
    reads++;
    let result: CachedResponse;
    try {
      const response = await nativeFetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
      });
      result = response.ok ? { status: response.status, body: await response.json() } : { status: response.status };
    } catch {
      result = { status: 502 };
    }
    await writeFile(path, JSON.stringify(result), { mode: 0o600 });
    if (![200, 404].includes(result.status)) blocked = true;
    await setTimeout(REQUEST_INTERVAL_MS);
    return result;
  };

  return {
    async respond(url: URL) {
      if (url.origin !== "https://api.themoviedb.org" ||
          !/^\/3\/(?:discover\/movie|trending\/all\/week|movie\/\d+\/(?:recommendations|similar))$/.test(url.pathname)) {
        throw new Error("Unapproved live TMDB read path");
      }
      const safeUrl = new URL(url.origin + url.pathname);
      for (const field of ["page", "sort_by", "include_adult", "with_genres", "with_runtime.lte"]) {
        const value = url.searchParams.get(field);
        if (value !== null) safeUrl.searchParams.set(field, value);
      }
      const key = safeUrl.toString();
      let item = pending.get(key);
      if (!item) {
        item = queue.then(() => load(safeUrl)).catch((error: unknown) => {
          transportErrors++;
          throw error;
        });
        queue = item.then(() => undefined, () => undefined);
        pending.set(key, item);
      }
      const result = await item;
      if (result.status !== 200) failures.set(result.status, (failures.get(result.status) ?? 0) + 1);
      return result.body === undefined ? new Response(null, { status: result.status })
        : Response.json(result.body, { status: result.status });
    },
    summary: () => ({
      reads, cached, unique: pending.size, requestLimit: REQUEST_LIMIT, transportErrors, failures: Object.fromEntries(failures),
    }),
    async snapshot() {
      const metadata = new Map<string, { vote_average?: number; vote_count?: number }>();
      const recommendations = new Map<string, Set<string>>();
      await Promise.all([...pending].map(async ([key, response]) => {
        const url = new URL(key);
        const { body } = await response;
        const rows = (body as { results: {
          id: number; media_type?: string; vote_average?: number; vote_count?: number;
        }[] } | undefined)?.results ?? [];
        const ids = new Set<string>();
        for (const row of rows) {
          if (row.media_type === "person") continue;
          const id = `${row.id}:${row.media_type === "tv" ? "TV" : "MOVIE"}`;
          ids.add(id);
          metadata.set(id, row);
        }
        const seed = /^\/3\/movie\/(\d+)\/recommendations$/.exec(url.pathname);
        if (seed) recommendations.set(`${seed[1]}:MOVIE`, ids);
      }));
      return { metadata, recommendations };
    },
  };
}

export async function blendListResponses(recommendations: Response, similar: Response) {
  const lists = await Promise.all([recommendations, similar].map(async (response) =>
    response.ok ? (await response.json() as ListResponse).results : []));
  const results = new Map<number, ListResponse["results"][number]>();
  for (let rank = 0; rank < Math.max(...lists.map((list) => list.length)); rank++) {
    for (const list of lists) {
      const row = list[rank];
      if (row && !results.has(row.id)) results.set(row.id, row);
    }
  }
  return Response.json({ results: [...results.values()] });
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { getTasteSnapshot, recordWatchLog, writeTaste } from "./discovery-store";
import { readOfflineCache } from "./offline-cache";
import { STARTER_CATALOG } from "./starter-catalog";
import { applyImportedTaste, backfillImportedWatchlist, CSV_ROW_LIMIT, matchTasteImport, parseTasteCsv, protectedWatchedKeys, SAMPLE_CINEPHILE_CSVS, type ImportRow } from "./taste-import";
import { weekInFilm } from "./week-in-film";

const [first, second, third] = STARTER_CATALOG;

describe("parseTasteCsv", () => {
  it("reads Letterboxd ratings, including BOM, RFC 4180 quoting and multiline fields", () => {
    const csv = '\uFEFFDate,Name,Year,Letterboxd URI,Rating\r\n\r\n2020-01-02,"The Film, ""Again""\r\nPart 2",2018,https://boxd.it/a,4.5\r\n';
    expect(parseTasteCsv(csv, "ratings.csv")).toEqual({
      format: "letterboxd-ratings", malformedCount: 0, truncated: false,
      rows: [{ title: 'The Film, "Again"\r\nPart 2', year: 2018, signal: "loved", explicitRating: true, date: "2020-01-02" }]
    });
  });

  it("maps every Letterboxd star boundary", () => {
    const ratings = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    const results = parseTasteCsv("Name,Year,Rating\n" + ratings.map(rating => `Film,2000,${rating}`).join("\n"));
    expect(results.rows.map(row => row.signal)).toEqual(["meh", "meh", "meh", "meh", "meh", "meh", "liked", "liked", "loved", "loved"]);
  });

  it("maps all IMDb ratings from a standard export header", () => {
    const ratings = Array.from({ length: 10 }, (_, i) => i + 1);
    const csv = "Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year\n"
      + ratings.map(rating => `tt1234567,${rating},2023-04-15,Film,https://imdb.com/title/tt1234567,Movie,7.4,110,2010`).join("\n");
    const results = parseTasteCsv(csv);
    expect(results.format).toBe("imdb-ratings");
    expect(results.rows[0]).toEqual({ title: "Film", year: 2010, signal: "meh", explicitRating: true, date: "2023-04-15" });
    expect(results.rows.map(row => row.signal)).toEqual(["meh", "meh", "meh", "meh", "meh", "meh", "liked", "liked", "loved", "loved"]);
  });

  it("distinguishes identical watched and watchlist headers by filename or explicit mode", () => {
    const csv = "Date,Name,Year,Letterboxd URI\n2020-01-05,Film,2019,https://boxd.it/a";
    expect(parseTasteCsv(csv, "watched.csv")).toMatchObject({ format: "watched", rows: [{ signal: "liked" }] });
    expect(parseTasteCsv(csv, "my WATCHLIST.csv")).toMatchObject({ format: "watchlist", rows: [{ signal: "watchlist" }] });
    expect(parseTasteCsv(csv, "watched.csv", "watchlist")).toMatchObject({ format: "watchlist", rows: [{ signal: "watchlist" }] });
  });

  it("counts malformed records, retaining safe rows and ignoring blank lines", () => {
    const csv = 'Name,Year,Rating\n\nmissing,2004\n"" ,2005,4\nBad,not a year,4\nBad,1995,0x1\nBad,1995,4.6\nBad,1995,6\nBad,1995,\n"Broken"x,2004,4\nGood,,3.5\n"unterminated,2019,1';
    expect(parseTasteCsv(csv)).toMatchObject({ malformedCount: 9, rows: [{ title: "Good", year: null, signal: "liked" }] });
    expect(parseTasteCsv("Title,Year,Your Rating\nOut of range,1999,11\nNon-integer,1999,7.2")).toMatchObject({ malformedCount: 2, rows: [] });
  });

  it("reports empty and unsupported files without claiming to import anything", () => {
    expect(parseTasteCsv("\uFEFF\r\n")).toMatchObject({ error: "The CSV is empty.", rows: [] });
    expect(parseTasteCsv("Title,Year\nFilm,2018")).toMatchObject({ format: null, error: expect.any(String), rows: [] });
    expect(parseTasteCsv("Name,Year,Rating")).toMatchObject({ format: "letterboxd-ratings", rows: [], truncated: false });
  });

  it("limits logical records, including malformed rows but not blank lines", () => {
    const csv = "Name,Year\n" + "Film,2019\n\n".repeat(CSV_ROW_LIMIT - 1) + "bad row\n";
    expect(parseTasteCsv(csv)).toMatchObject({ truncated: false, malformedCount: 1 });
    const limited = parseTasteCsv(csv + "Another,2000\n".repeat(3));
    expect(limited).toMatchObject({ truncated: true, malformedCount: 1 });
    expect(limited.rows).toHaveLength(CSV_ROW_LIMIT - 1);
  });
});

describe("matchTasteImport", () => {
  it("normalizes titles, favors exact years, and recognizes single near-year and missing-year matches", () => {
    const a = { ...first, title: "Amélie & Friends!", releaseYear: 2001 };
    const b = { ...second, title: a.title, releaseYear: 2002 };
    const c = { ...third, title: "A Different Film", releaseYear: 2010 };
    const input: ImportRow[] = [
      { title: "amelie and friends", year: 2001, signal: "loved" },
      { title: "A Different Film", year: 2011, signal: "liked" },
      { title: "A Different Film", year: null, signal: "meh" },
      { title: a.title, year: null, signal: "liked" },
      { title: c.title, year: 1980, signal: "watchlist" },
    ];
    expect(matchTasteImport(input, [a, b, c])).toMatchObject({
      matched: [{ movie: a, signal: "loved" }, { movie: c, signal: "liked" }],
      unmatched: input.slice(3), duplicateCount: 1,
    });
  });

  it("keeps the strongest duplicate, then the latest dated tie, with honest unmatched counts", () => {
    const input: ImportRow[] = [
      { title: first.title, year: first.releaseYear, signal: "watchlist" },
      { title: first.title.toUpperCase(), year: first.releaseYear, signal: "loved", date: "2021-01-01" },
      { title: first.title, year: first.releaseYear, signal: "loved", date: "2022-01-01" },
      { title: "Not in catalog", year: 2000, signal: "liked" },
      { title: "Not in catalog", year: 2000, signal: "meh" },
    ];
    expect(matchTasteImport(input, [first])).toEqual({
      matched: [{ movie: first, signal: "loved", date: "2022-01-01" }], unmatched: [input[3]], duplicateCount: 3,
    });
    expect(matchTasteImport([], [first])).toEqual({ matched: [], unmatched: [], duplicateCount: 0 });
  });

  it("keeps an explicit Meh rating over unrated watched rows with either exact or near years", () => {
    const rated = parseTasteCsv("Name,Year,Rating\nInterstellar,2014,2", "ratings.csv").rows;
    const watched = parseTasteCsv("Name,Year\nInterstellar,2014\nInterstellar,2015", "watched.csv").rows;
    for (const rows of [[...watched, ...rated], [...rated, ...watched]]) {
      expect(matchTasteImport(rows, [first])).toMatchObject({
        matched: [{ movie: first, signal: "meh", explicitRating: true }], unmatched: [], duplicateCount: 2,
      });
    }
  });
});

describe("applyImportedTaste", () => {
  afterEach(() => vi.unstubAllGlobals());

  function storage() {
    const values = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => values.set(key, value));
    vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem });
    vi.stubGlobal("window", new EventTarget());
    return setItem;
  }

  it("parses, matches, and saves the sample ratings and watchlist using the guest catalog", () => {
    const setItem = storage();
    const samples = SAMPLE_CINEPHILE_CSVS.map(({ text, name }) => parseTasteCsv(text, name));
    expect(samples.map(({ format, error, malformedCount, truncated }) => ({ format, error, malformedCount, truncated }))).toEqual([
      { format: "letterboxd-ratings", error: undefined, malformedCount: 0, truncated: false },
      { format: "watchlist", error: undefined, malformedCount: 0, truncated: false },
    ]);
    const { matched, unmatched, duplicateCount } = matchTasteImport(samples.flatMap(sample => sample.rows), STARTER_CATALOG);
    expect(unmatched).toEqual([]);
    expect(duplicateCount).toBe(0);
    expect(setItem).not.toHaveBeenCalled();

    applyImportedTaste(matched);
    expect(getTasteSnapshot().map(entry => [entry.action, entry.watchLog?.reaction])).toEqual([
      ["love", "loved"], ["love", "loved"], ["love", "loved"], ["love", "loved"],
      ["love", "liked"], ["seen", "meh"], ["save", undefined], ["save", undefined],
    ]);
  });

  it("writes in a single batch, preserving a watched entry and isolating scoped taste", () => {
    const setItem = storage();
    const { entry } = recordWatchLog(first, "loved", "My note", "alice");
    setItem.mockClear();
    expect(applyImportedTaste([
      { movie: first, signal: "watchlist" }, { movie: second, signal: "meh" }, { movie: third, signal: "watchlist" }
    ], "alice")).toHaveLength(2);
    expect(setItem.mock.calls.map(([key]) => key)).toEqual(["watchlog:taste:v1:account:alice", "watchlog:offline:v1:account:alice"]);
    expect(getTasteSnapshot("alice")).toMatchObject([
      { movie: second, action: "seen", watchLog: { reaction: "meh" } }, { movie: third, action: "save" }, entry,
    ]);
    expect(getTasteSnapshot()).toEqual([]);
    expect(readOfflineCache("alice")?.watchlist.map(movie => movie.tmdbId)).toEqual([third.tmdbId]);
    expect(readOfflineCache()).toBeNull();
  });

  it("does not write an empty or redundant batch and surfaces storage failure", () => {
    const setItem = storage();
    expect(applyImportedTaste([])).toEqual([]);
    expect(setItem).not.toHaveBeenCalled();
    applyImportedTaste([{ movie: first, signal: "watchlist" }]);
    expect(applyImportedTaste([{ movie: first, signal: "watchlist" }])).toEqual([]);
    setItem.mockImplementationOnce(() => { throw new Error("Storage unavailable"); });
    expect(() => applyImportedTaste([{ movie: second, signal: "liked" }])).toThrow("Storage unavailable");
    expect(getTasteSnapshot()).toMatchObject([{ movie: first, action: "save" }]);
  });

  it("does not replace account-only watch history or diary entries with local watchlist saves", () => {
    const setItem = storage();
    const date = "2020-01-01T00:00:00.000Z";
    const keys = protectedWatchedKeys([{ ...first, status: "WATCHED" }, { ...third, status: "WATCHLIST" }], [
      { movie: second, action: "pass", updatedAt: date, watchLog: { reaction: "skip", loggedAt: date, watchedAt: date, note: "" } },
    ]);
    expect(getTasteSnapshot("alice")).toEqual([]);
    expect(applyImportedTaste([{ movie: first, signal: "watchlist" }, { movie: second, signal: "watchlist" }], "alice", keys)).toEqual([]);
    expect(setItem).not.toHaveBeenCalled();
    expect(applyImportedTaste([{ movie: first, signal: "liked" }, { movie: third, signal: "watchlist" }], "alice", keys)).toHaveLength(2);
    expect(getTasteSnapshot("alice")).toMatchObject([{ movie: first, action: "love" }, { movie: third, action: "save" }]);
  });

  it("seeds undated favorites without creating watches in Week in Film", () => {
    storage();
    applyImportedTaste([{ movie: first, signal: "loved" }]);
    expect(getTasteSnapshot()[0]).toEqual({ movie: first, action: "love", updatedAt: expect.any(String) });
    expect(weekInFilm(getTasteSnapshot(), new Date().toISOString().slice(0, 10)).count).toBe(0);
    const { entry } = recordWatchLog(first, "liked", "A real diary entry");
    applyImportedTaste([{ movie: first, signal: "loved" }]);
    expect(getTasteSnapshot()[0].watchLog).toEqual(entry.watchLog);
  });

  it("uses the CSV date for both diary timestamps rather than counting the import as a new watch", () => {
    storage();
    const csv = parseTasteCsv("Date Rated,Title,Year,Your Rating\n2017-01-05,Interstellar,2014,10");
    applyImportedTaste(matchTasteImport(csv.rows, [first]).matched);
    const date = "2017-01-05T00:00:00.000Z";
    expect(getTasteSnapshot()[0].watchLog).toEqual({ reaction: "loved", note: "", loggedAt: date, watchedAt: date });
    expect(weekInFilm(getTasteSnapshot(), "2017-01-06").count).toBe(1);
    expect(weekInFilm(getTasteSnapshot(), new Date().toISOString().slice(0, 10)).count).toBe(0);
  });

  it("keeps a skip-only log when quick seeding a favorite", () => {
    storage();
    const { entry } = recordWatchLog(first, "skip", "Keep my note");
    applyImportedTaste([{ movie: first, signal: "loved" }]);
    expect(getTasteSnapshot()[0]).toMatchObject({ action: "love", watchLog: entry.watchLog });
  });

  it.each([["dated", "2017-01-05"], ["undated", ""]])("updates a %s CSV rating without rewriting the existing diary timestamps or note", (_, date) => {
    storage();
    const previousLog = { reaction: "liked" as const, note: "Keep my note", loggedAt: "2020-02-05T12:00:00.000Z", watchedAt: "2020-02-04T09:00:00.000Z" };
    writeTaste([{ movie: first, action: "love", updatedAt: previousLog.loggedAt, watchLog: previousLog }]);
    const csv = parseTasteCsv(`Date Rated,Title,Year,Your Rating\n${date},Interstellar,2014,10`);
    applyImportedTaste(matchTasteImport(csv.rows, [first]).matched);
    expect(getTasteSnapshot()[0]).toMatchObject({ action: "love", watchLog: { ...previousLog, reaction: "loved" } });
  });

  it.each([[8, "liked"], [6, "meh"]])("does not date an undated IMDb rating of %i back to a skip-only log", (rating, reaction) => {
    storage();
    const skippedAt = "2020-02-05T12:00:00.000Z";
    const note = "Keep my note";
    writeTaste([{ movie: first, action: "pass", updatedAt: skippedAt, watchLog: { reaction: "skip", loggedAt: skippedAt, note } }]);
    const csv = parseTasteCsv(`Date Rated,Title,Year,Your Rating\n,Interstellar,2014,${rating}`);
    applyImportedTaste(matchTasteImport(csv.rows, [first]).matched);
    const [entry] = getTasteSnapshot();
    expect(entry.watchLog).toEqual({ reaction, loggedAt: entry.updatedAt, note });
    expect(weekInFilm([entry], "2020-02-05").count).toBe(0);
  });

  it("backfills at most eight missing movie runtimes without replacing a newer rating", async () => {
    storage();
    const movies = STARTER_CATALOG.slice(0, 10).map(movie => ({ ...movie, runtime: null }));
    const updates = applyImportedTaste([
      { movie: { ...second, tmdbId: 1111 }, signal: "watchlist" },
      { movie: { ...third, tmdbId: 2222, mediaType: "TV", runtime: null }, signal: "watchlist" },
      ...movies.map(movie => ({ movie, signal: "watchlist" as const })),
    ], "alice");
    const fetchRuntime = vi.fn().mockImplementation(async () => Response.json({ runtime: 90 }));
    fetchRuntime.mockRejectedValueOnce(new Error("Unavailable"));
    vi.stubGlobal("fetch", fetchRuntime);
    await backfillImportedWatchlist([], [], "alice");
    expect(fetchRuntime).not.toHaveBeenCalled();
    const backfill = backfillImportedWatchlist(updates, [], "alice");
    recordWatchLog(movies[1], "loved", "", "alice");
    await backfill;
    expect(fetchRuntime).toHaveBeenCalledTimes(8);
    expect(fetchRuntime).toHaveBeenCalledWith(`/api/discovery/runtime?id=${movies[2].tmdbId}`, { signal: expect.any(AbortSignal) });
    const current = new Map(getTasteSnapshot("alice").map(entry => [entry.movie.tmdbId, entry]));
    expect(current.get(movies[0].tmdbId)?.movie.runtime).toBeNull();
    expect(current.get(movies[1].tmdbId)).toMatchObject({ action: "love", movie: { runtime: null } });
    expect(current.get(movies[2].tmdbId)).toMatchObject({ action: "save", movie: { runtime: 90 } });
    expect(current.get(movies[8].tmdbId)?.movie.runtime).toBeNull();
    expect(getTasteSnapshot()).toEqual([]);
  });
});

"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, Check, FileUp, Heart, Search, Share2, ShieldCheck, Sparkles, X } from "lucide-react";
import { isReleasedDiscoveryFilm } from "@/lib/discovery-filters";
import { tasteGenres } from "@/lib/discovery-ranking";
import { getTasteSnapshot } from "@/lib/discovery-store";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { parseDiscoveryMovie } from "@/lib/discovery-validation";
import {
  applyImportedTaste, backfillImportedWatchlist, CSV_ROW_LIMIT, importRowKey, matchTasteImport, normalizeImportTitle, parseTasteCsv,
  SAMPLE_CINEPHILE_CSVS,
  type ImportedTaste, type ImportFormat, type ParsedImport,
} from "@/lib/taste-import";
import { MovieArt } from "./movie-art";
import { PendingLink } from "./pending-link";
import { TasteShareDialog } from "./taste-share-dialog";
import "./taste-import.css";

const FORMATS: Record<ImportFormat, string> = {
  "letterboxd-ratings": "Letterboxd ratings", watched: "Letterboxd watched",
  watchlist: "Letterboxd watchlist", "imdb-ratings": "IMDb ratings",
};
const SIGNALS = [
  ["loved", "Loved"], ["liked", "Liked"], ["meh", "Meh"], ["watchlist", "Watchlist"],
] as const;
const MODES = ["favorites", "csv"] as const;
const FILE_LIMIT = 5;
const FILE_SIZE_LIMIT = 4 * 1024 * 1024;
const LOOKUP_LIMIT = 8;
const POSTER_PAGE_SIZE = 12;
type Mode = typeof MODES[number];
type CsvSource = "personal" | "sample";
type CsvFile = ParsedImport & { id: number; name: string; source: CsvSource };
type Success = { count: number; favorites: DiscoveryMovie[]; genres: string[] };
const filmCount = (count: number) => `${count} ${count === 1 ? "film" : "films"}`;

export function TasteImportStudio({ catalog, storageScope, day, tmdbLookupAvailable, accountWatchedKeys }: {
  catalog: DiscoveryMovie[]; storageScope?: string; day: string; tmdbLookupAvailable: boolean; accountWatchedKeys: string[];
}) {
  const [mode, setMode] = useState<Mode>("favorites");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(POSTER_PAGE_SIZE);
  const [picks, setPicks] = useState<DiscoveryMovie[]>([]);
  const [files, setFiles] = useState<CsvFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupStopped, setLookupStopped] = useState(false);
  const [lookups, setLookups] = useState(new Map<string, DiscoveryMovie>());
  const [attempted, setAttempted] = useState(new Set<string>());
  const [unmatchedShown, setUnmatchedShown] = useState(25);
  const [fileNotice, setFileNotice] = useState("");
  const [lookupNotice, setLookupNotice] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState<Success | null>(null);
  const [sharing, setSharing] = useState(false);
  const fileId = useRef(0);
  const fileRead = useRef(false);
  const lookupRequest = useRef<AbortController | null>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const tabList = useRef<HTMLDivElement>(null);
  useEffect(() => () => lookupRequest.current?.abort(), []);
  useEffect(() => { if (success) successHeading.current?.focus(); }, [success]);

  const released = useMemo(() => catalog.filter(movie => isReleasedDiscoveryFilm(movie, day)), [catalog, day]);
  const filter = normalizeImportTitle(query);
  const visibleMovies = released.filter(movie => !filter
    || normalizeImportTitle([movie.title, movie.releaseYear, ...movie.genres].join(" ")).includes(filter));
  const { matched, unmatched, duplicateCount } = useMemo(() =>
    matchTasteImport(files.flatMap(file => file.rows), catalog, lookups), [files, catalog, lookups]);
  const malformedCount = files.reduce((count, file) => count + file.malformedCount, 0);
  const hasParsedFiles = files.some(file => file.format);
  const personalFileCount = files.filter(file => file.source === "personal").length;
  const lookupCandidates = unmatched.filter(row => row.title.length <= 300 && !attempted.has(importRowKey(row)));
  const lookupRemaining = LOOKUP_LIMIT - attempted.size;

  function changeMode(next: Mode) {
    setSaveError("");
    setMode(next);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? MODES[0] : event.key === "End" ? MODES[1] : MODES[mode === "csv" ? 0 : 1];
    changeMode(next);
    tabList.current?.querySelector<HTMLButtonElement>(`#taste-import-tab-${next}`)?.focus();
  }

  function toggleFavorite(movie: DiscoveryMovie) {
    const key = movieKey(movie);
    setPicks(current => current.some(item => movieKey(item) === key)
      ? current.filter(item => movieKey(item) !== key) : [...current, movie]);
  }

  async function readFiles(incoming: File[], source: CsvSource = "personal") {
    if (!incoming.length || lookupRequest.current || fileRead.current) return;
    const replacing = source === "sample" || files.some(file => file.source === "sample");
    const remaining = FILE_LIMIT - (replacing ? 0 : files.length);
    fileRead.current = true;
    setReading(true);
    setSaveError("");
    setFileNotice(incoming.length > remaining ? `Add up to ${FILE_LIMIT} files at a time. Extra files were skipped.` : "");
    setLookupNotice("");
    setUnmatchedShown(25);
    if (replacing) setFiles([]);
    try {
      const parsed = await Promise.all(incoming.slice(0, remaining).map(async file => {
        const id = ++fileId.current;
        let error = !/\.csv$/i.test(file.name) ? "Choose a .csv file."
          : file.size > FILE_SIZE_LIMIT ? "This file exceeds 4 MB. Split it into smaller CSVs and try again." : "";
        if (!error) {
          try { return { id, name: file.name, source, ...parseTasteCsv(await file.text(), file.name) }; }
          catch { error = "This file couldn’t be read. Choose it again to retry."; }
        }
        return { id, name: file.name, source, rows: [], format: null, malformedCount: 0, truncated: false, error };
      }));
      setFiles(current => [...current, ...parsed]);
    } finally {
      fileRead.current = false;
      setReading(false);
    }
  }

  async function lookupMissing() {
    if (lookupRequest.current || fileRead.current) return;
    const controller = new AbortController();
    lookupRequest.current = controller;
    setLookingUp(true);
    setLookupNotice("");
    let found = 0;
    try {
      for (const row of lookupCandidates.slice(0, lookupRemaining)) {
        if (controller.signal.aborted) return;
        const key = importRowKey(row);
        setAttempted(current => new Set(current).add(key));
        const params = new URLSearchParams({ q: row.title, import: "1" });
        if (row.year !== null) params.set("year", String(row.year));
        const response = await fetch(`/api/search?${params}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
        });
        if (response.status === 429) {
          setLookupStopped(true);
          setLookupNotice("TMDB lookup stopped at the search limit. You can still import the matches shown.");
          return;
        }
        if (!response.ok) throw new Error("Lookup unavailable");
        const { results } = await response.json();
        if (!Array.isArray(results)) throw new Error("Invalid lookup response");
        const movies = (results as unknown[]).map(parseDiscoveryMovie).filter((movie): movie is DiscoveryMovie => movie !== null);
        const match = matchTasteImport([row], movies).matched[0];
        if (match) {
          found++;
          setLookups(current => new Map(current).set(key, match.movie));
        }
      }
      setLookupNotice(found ? "TMDB lookup finished. Review the updated matches above." : "TMDB didn’t find any additional matches.");
    } catch {
      if (!controller.signal.aborted) setLookupNotice("TMDB lookup couldn’t finish. You can still import the matches shown.");
    } finally {
      lookupRequest.current = null;
      if (!controller.signal.aborted) setLookingUp(false);
    }
  }

  function save(items: ImportedTaste[]) {
    setSaveError("");
    try {
      const updates = applyImportedTaste(items, storageScope, accountWatchedKeys);
      const entries = getTasteSnapshot(storageScope);
      const favorites = entries.filter(entry => entry.action === "love")
        .sort((a, b) => Number(a.watchLog?.reaction === "liked") - Number(b.watchLog?.reaction === "liked"))
        .slice(0, 4).map(entry => entry.movie);
      setSuccess({ count: updates.length, favorites, genres: tasteGenres(entries).map(genre => genre.name) });
      if (tmdbLookupAvailable) void backfillImportedWatchlist(updates, catalog, storageScope).catch(() => {});
    } catch {
      setSaveError("Your browser couldn’t save these choices. Free up local storage or allow site data, then try again.");
    }
  }

  return <div className="taste-import-page">
    <header className="taste-import-intro">
      <p className="eyebrow"><Sparkles size={14} aria-hidden="true"/> Taste Import &amp; Quick Seed</p>
      <h1>Better picks start with <em>your taste.</em></h1>
      <p>Bring your Letterboxd or IMDb ratings, or pick a few favorites. We’ll find films that feel more like you.</p>
      <p className="taste-import-privacy"><ShieldCheck size={16} aria-hidden="true"/> 100% in your browser · CSV files never uploaded · no signup required</p>
    </header>

    {success ? <section className="taste-import-panel taste-import-success" aria-labelledby="taste-import-done">
      <span className="taste-import-success-icon"><Check size={25} aria-hidden="true"/></span>
      <div>
        <p className="eyebrow">Saved on this device</p>
        <h2 id="taste-import-done" tabIndex={-1} ref={successHeading}>{success.count ? `${filmCount(success.count)} added to your taste.` : "Your matched films are already saved."}</h2>
        <p>{success.favorites.length ? "See what Discover picked for you, or share up to four favorites with friends." : "Explore Discover, or add a favorite to start personalizing your recommendations and taste card."}</p>
      </div>
      <div className="taste-import-actions">
        <PendingLink href="/" className="primary-button">Go to Discover <ArrowRight size={17} aria-hidden="true"/></PendingLink>
        <PendingLink href="/swipe" className="secondary-button">Keep exploring in Swipe</PendingLink>
        {success.favorites.length > 0 && <button type="button" className="secondary-button" onClick={() => setSharing(true)}><Share2 size={16} aria-hidden="true"/> Share Top 4 Taste</button>}
      </div>
      <button type="button" className="text-link" onClick={() => { setSuccess(null); setPicks([]); setFiles([]); setFileNotice(""); setLookupNotice(""); }}>Add more films</button>
    </section> : <>
      <div className="taste-import-tabs" role="tablist" aria-label="Choose how to add taste" ref={tabList}>
        {MODES.map(value => <button type="button" key={value} role="tab" id={`taste-import-tab-${value}`}
          aria-selected={mode === value} aria-controls={`taste-import-${value}`} tabIndex={mode === value ? 0 : -1}
          onClick={() => changeMode(value)} onKeyDown={onTabKey}>
          {value === "favorites" ? <><Heart size={17} aria-hidden="true"/> Pick 3 Favorites</> : <><FileUp size={17} aria-hidden="true"/> Import CSV</>}
        </button>)}
      </div>

      <section id="taste-import-favorites" className="taste-import-panel" role="tabpanel" aria-labelledby="taste-import-tab-favorites" hidden={mode !== "favorites"}>
        <div className="taste-import-panel-header">
          <div><h2>What do you love?</h2><p>Choose at least three films for your first personalized picks.</p></div>
          <label className="taste-import-search"><Search size={18} aria-hidden="true"/>
            <input type="search" value={query} placeholder="Search title or genre" aria-label="Search films by title or genre"
              onChange={event => { setQuery(event.target.value); setShown(POSTER_PAGE_SIZE); }}/>
          </label>
        </div>
        <div className="taste-import-pick-bar">
          <div className="taste-import-progress" role="status">
            <span className="taste-import-dots" aria-hidden="true">{[1, 2, 3].map(i => <span key={i} data-picked={picks.length >= i}>{picks.length >= i && <Check size={12}/>}</span>)}</span>
            <strong>{picks.length} / 3 minimum picked</strong>
          </div>
          <button type="button" className="primary-button" disabled={picks.length < 3} onClick={() => save(picks.map(movie => ({ movie, signal: "loved" })))}>
            Save favorites <ArrowRight size={17} aria-hidden="true"/>
          </button>
        </div>
        {saveError && mode === "favorites" && <p className="taste-import-notice" role="alert">{saveError}</p>}
        {visibleMovies.length ? <ul className="taste-import-posters">
          {visibleMovies.slice(0, shown).map(movie => {
            const key = movieKey(movie);
            const picked = picks.some(item => movieKey(item) === key);
            return <li key={key}><button type="button" aria-pressed={picked}
              aria-label={movie.releaseYear ? `${movie.title} (${movie.releaseYear})` : movie.title} onClick={() => toggleFavorite(movie)}>
              <span className="taste-import-poster" aria-hidden="true">
                <MovieArt movie={movie}/>
                <span className="taste-import-poster-check">{picked ? <Check size={14}/> : <Heart size={14}/>}</span>
              </span>
              <span className="taste-import-movie-title">{movie.title}</span>
              {movie.releaseYear && <small>{movie.releaseYear}</small>}
            </button></li>;
          })}
        </ul> : <p className="taste-import-notice" role="status">No films found in this catalog. Try a different title or genre.</p>}
        {visibleMovies.length > shown && <button type="button" className="secondary-button taste-import-load" onClick={() => setShown(count => count + POSTER_PAGE_SIZE)}>Show more films</button>}
      </section>

      <section id="taste-import-csv" className="taste-import-panel" role="tabpanel" aria-labelledby="taste-import-tab-csv" hidden={mode !== "csv"}>
        <div className="taste-import-panel-header"><div>
          <h2>Bring your film history.</h2>
          <p>Use Letterboxd’s ratings, watched, or watchlist CSV, or an IMDb ratings CSV.</p>
        </div>
          <button type="button" className="secondary-button"
            disabled={reading || lookingUp}
            onClick={() => void readFiles(SAMPLE_CINEPHILE_CSVS.map(({ text, name }) => new File([text], name, { type: "text/csv" })), "sample")}>
            Try Sample Cinephile CSV
          </button>
        </div>
        <label className="taste-import-drop" data-dragging={dragging} data-disabled={reading || lookingUp || personalFileCount >= FILE_LIMIT}
          onDragOver={event => { event.preventDefault(); if (personalFileCount < FILE_LIMIT && !reading && !lookingUp) setDragging(true); }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); void readFiles(Array.from(event.dataTransfer.files)); }}>
          <input type="file" className="sr-only" multiple accept=".csv,text/csv" aria-label="Choose CSV files"
            disabled={reading || lookingUp || personalFileCount >= FILE_LIMIT}
            onChange={event => { void readFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }}/>
          <FileUp size={23} aria-hidden="true"/>
          <strong>{reading ? "Reading files…" : "Choose CSV files or drop them here"}</strong>
          <small>Up to {FILE_LIMIT} files · 4 MB and {CSV_ROW_LIMIT.toLocaleString("en-US")} rows each</small>
        </label>
        {fileNotice && <p className="taste-import-notice" role="status">{fileNotice}</p>}
        {files.length > 0 && <ul className="taste-import-files">
          {files.map(file => <li key={file.id}>
            <div className="taste-import-file-copy">
              <strong>{file.name}</strong>
              {file.format && <span className="taste-import-format">{FORMATS[file.format]}</span>}
              {file.error && <p role="alert">{file.error}</p>}
              {file.truncated && <p>Only the first {CSV_ROW_LIMIT.toLocaleString("en-US")} rows were checked.</p>}
              {(file.format === "watched" || file.format === "watchlist") && <label className="taste-import-file-mode">
                Treat as <select aria-label={`Treat ${file.name} as`} value={file.format} disabled={reading || lookingUp} onChange={event => {
                  const format = event.target.value === "watchlist" ? "watchlist" : "watched";
                  const signal = format === "watchlist" ? "watchlist" : "liked";
                  setFiles(current => current.map(item => item.id === file.id ? { ...item, format, rows: item.rows.map(row => ({ ...row, signal })) } : item));
                }}><option value="watched">Watched</option><option value="watchlist">Watchlist</option></select>
              </label>}
            </div>
            <button type="button" className="icon-button" aria-label={`Remove ${file.name}`} disabled={reading || lookingUp}
              onClick={() => { setFiles(current => current.filter(item => item.id !== file.id)); setFileNotice(""); setLookupNotice(""); }}><X size={17}/></button>
          </li>)}
        </ul>}
        {hasParsedFiles && <div className="taste-import-results">
          <h3>{filmCount(matched.length)} matched</h3>
          <dl className="taste-import-counts">
            {SIGNALS.map(([signal, label]) => <div key={signal}><dt>{label}</dt><dd>{matched.filter(item => item.signal === signal).length}</dd></div>)}
          </dl>
          <p>{duplicateCount} {duplicateCount === 1 ? "duplicate" : "duplicates"} skipped · {malformedCount} malformed rows skipped</p>
          {unmatched.length ? <details className="taste-import-unmatched">
            <summary>{filmCount(unmatched.length)} unmatched</summary>
            <ul>{unmatched.slice(0, unmatchedShown).map(row => <li key={importRowKey(row)}>{row.title}{row.year && ` (${row.year})`}</li>)}</ul>
            {unmatched.length > unmatchedShown && <button type="button" className="text-link" onClick={() => setUnmatchedShown(count => count + 25)}>Show more unmatched titles</button>}
          </details> : <p>0 films unmatched</p>}
          {!matched.length && !unmatched.length && <p>No valid film rows found in these files.</p>}
          {tmdbLookupAvailable && !lookupStopped && unmatched.length > 0 && (lookingUp || lookupRemaining > 0 && lookupCandidates.length > 0) &&
            <div className="taste-import-lookup">
              <button type="button" className="secondary-button" disabled={reading || lookingUp} onClick={() => void lookupMissing()}>
                <Search size={16} aria-hidden="true"/> {lookingUp ? "Looking up titles…" : "Look up missing titles"}
              </button>
              <p>Optional: sends only the title and year of up to {LOOKUP_LIMIT} unmatched films for TMDB search, never ratings or files.</p>
            </div>}
          {lookupNotice && <p className="taste-import-notice" role="status">{lookupNotice}</p>}
          {saveError && mode === "csv" && <p className="taste-import-notice" role="alert">{saveError}</p>}
          <button type="button" className="primary-button" disabled={!matched.length || reading || lookingUp} onClick={() => save(matched)}>Import {filmCount(matched.length)} <ArrowRight size={17} aria-hidden="true"/></button>
        </div>}
      </section>
    </>}
    {sharing && success && <TasteShareDialog movies={success.favorites} genres={success.genres} onClose={() => setSharing(false)}/>}
  </div>;
}

"use client";

import { PendingLink as Link } from "./pending-link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  Compass,
  Copy,
  Layers3,
  ListPlus,
  Plus,
  Share2,
} from "lucide-react";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import {
  getTasteServerSnapshot,
  getTasteSnapshot,
  mergeTasteEntries,
  recordTaste,
  subscribeTaste,
} from "@/lib/discovery-store";
import {
  customListSwipePath,
  type ResolvedSharedList,
} from "@/lib/custom-list-share";
import { MAX_LOCAL_LISTS, upsertCustomList } from "@/lib/custom-lists";
import { MovieArt } from "./movie-art";
import "./custom-lists.css";

function HeroPosterCollage({ movies }: { movies: DiscoveryMovie[] }) {
  const slots = [0, 1, 2, 3];
  return (
    <div className="poster-collage-2x2 is-hero" aria-hidden="true">
      {slots.map((slot) => {
        const movie = movies[slot];
        return (
          <div key={slot} className="poster-collage-slot">
            {movie ? <MovieArt movie={movie} eager={slot < 2} /> : null}
          </div>
        );
      })}
    </div>
  );
}

export function SharedListView({
  list,
  storageScope,
  signedIn,
  library = [],
  initialTaste = [],
  libraryUnavailable = false,
}: {
  list: ResolvedSharedList | null;
  storageScope?: string;
  signedIn: boolean;
  library?: DiscoveryLibraryItem[];
  initialTaste?: TasteEntry[];
  libraryUnavailable?: boolean;
}) {
  const tasteStore = useMemo(
    () => ({
      subscribe: (cb: () => void) => subscribeTaste(cb, storageScope),
      snapshot: () => getTasteSnapshot(storageScope),
    }),
    [storageScope]
  );
  const localEntries = useSyncExternalStore(tasteStore.subscribe, tasteStore.snapshot, getTasteServerSnapshot);
  const serverEntries = useMemo<TasteEntry[]>(
    () =>
      library.map((m) => ({
        movie: m,
        action:
          m.status === "WATCHLIST"
            ? "save"
            : (m.rating ?? 0) >= 4
              ? "love"
              : m.rating !== null && m.rating <= 2
                ? "dislike"
                : "seen",
        updatedAt: "",
      })),
    [library]
  );
  const entries = useMemo(
    () => mergeTasteEntries(serverEntries, initialTaste, localEntries),
    [serverEntries, initialTaste, localEntries]
  );
  const [bulkStatus, setBulkStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [remixed, setRemixed] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3600);
  }

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  if (!list) {
    return (
      <div className="custom-lists-page">
        <div className="tampered-list-card" role="alert">
          <AlertTriangle size={34} style={{ color: "var(--accent)" }} />
          <h1>This list link looks incomplete or tampered with.</h1>
          <p>
            The shared link may have been cut off when copied or altered. Nothing was saved or changed on your device.
            You can create your own themed list or jump back into Watchlog below.
          </p>
          <div className="shared-list-ctas" style={{ justifyContent: "center" }}>
            <Link href="/lists" className="list-btn is-primary">
              <ListPlus size={16} />
              Create a custom list
            </Link>
            <Link href="/" className="list-btn">
              <Compass size={16} />
              Explore Discover
            </Link>
            <Link href="/swipe" className="list-btn">
              <Layers3 size={16} />
              Start swiping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const entryByKey = new Map(entries.map((entry) => [movieKey(entry.movie), entry]));
  const alreadySavedOrWatchedCount = list.movies.filter((m) => {
    const existing = entryByKey.get(movieKey(m));
    return existing && existing.action !== "pass";
  }).length;
  const allSaved = alreadySavedOrWatchedCount === list.movies.length;

  const topGenres = [...new Set(list.movies.flatMap((m) => m.genres))].slice(0, 3);
  const swipeHref = customListSwipePath(list.token, list.slug);

  async function syncSavedMovie(movie: DiscoveryMovie, updatedAt: string) {
    if (!signedIn || libraryUnavailable) return;
    await fetch("/api/discovery/feedback", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        movie,
        action: "save",
        updatedAt,
        expectedUserId: storageScope,
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
  }

  function handleSaveOne(movie: DiscoveryMovie) {
    const existing = entryByKey.get(movieKey(movie));
    if (existing && ["love", "dislike", "seen"].includes(existing.action)) {
      showToast(`“${movie.title}” is already in your watched history.`);
      return;
    }
    if (existing?.action === "save") {
      showToast(`“${movie.title}” is already in your Watchlist.`);
      return;
    }
    try {
      const { entry } = recordTaste(movie, "save", storageScope);
      void syncSavedMovie(movie, entry.updatedAt);
      showToast(`Saved “${movie.title}” to your Watchlist.`);
    } catch {
      showToast("Couldn’t save. Browser storage may be full or disabled.");
    }
  }

  function handleSaveAllToWatchlist() {
    let added = 0;
    let skipped = 0;
    try {
      for (const movie of list!.movies) {
        const existing = entryByKey.get(movieKey(movie));
        if (existing && existing.action !== "pass") {
          skipped += 1;
          continue;
        }
        const { entry } = recordTaste(movie, "save", storageScope);
        void syncSavedMovie(movie, entry.updatedAt);
        added += 1;
      }
      if (added === 0) {
        setBulkStatus("Every title on this list is already in your library.");
      } else if (skipped > 0) {
        setBulkStatus(`Saved ${added} new ${added === 1 ? "title" : "titles"} to your Watchlist (${skipped} already in your library).`);
      } else {
        setBulkStatus(`Saved all ${added} ${added === 1 ? "title" : "titles"} to your Watchlist.`);
      }
      showToast(added > 0 ? `Saved ${added} ${added === 1 ? "title" : "titles"} to your Watchlist.` : "Already in your Watchlist.");
    } catch {
      showToast("Couldn’t save. Browser storage may be full or disabled.");
    }
  }

  function handleSaveCopyToLists() {
    try {
      const saved = upsertCustomList(
        { name: list!.name, description: list!.description, movies: list!.movies },
        storageScope
      );
      if (saved) {
        setRemixed(true);
        showToast("Saved a copy to your custom lists.");
      } else {
        showToast(`You’ve reached the ${MAX_LOCAL_LISTS}-list limit on this device. Delete a list first.`);
      }
    } catch {
      showToast("Couldn’t save copy. Browser storage may be full or disabled.");
    }
  }

  async function handleCopyLink() {
    const url = typeof window !== "undefined" ? window.location.href : list!.shareUrl;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${list!.name} · Watchlog`, url });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
        showToast("List link copied.");
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    showToast("Copy the URL from your browser address bar.");
  }

  return (
    <div className="custom-lists-page">
      <section className="shared-list-hero" aria-labelledby="shared-list-title">
        <HeroPosterCollage movies={list.movies} />
        <div className="shared-list-copy">
          <p className="eyebrow">Shared custom list · No signup needed</p>
          <h1 id="shared-list-title">{list.name}</h1>
          {list.description && <p className="shared-list-desc">{list.description}</p>}
          <p className="shared-list-meta">
            {list.movies.length} {list.movies.length === 1 ? "title" : "titles"}
            {topGenres.length > 0 ? ` · ${topGenres.join(" · ")}` : ""}
          </p>

          <div className="shared-list-ctas">
            <Link href={swipeHref} className="list-btn is-primary">
              <Layers3 size={17} />
              Swipe this list
            </Link>
            <button
              type="button"
              className={`list-btn ${allSaved ? "is-positive" : ""}`}
              onClick={handleSaveAllToWatchlist}
            >
              {allSaved ? <Check size={17} /> : <Bookmark size={17} />}
              {allSaved ? "Saved to Watchlist" : "Save to my Watchlist"}
            </button>
            <button type="button" className="list-btn" onClick={handleCopyLink}>
              {copied ? <Check size={15} /> : <Share2 size={15} />}
              {copied ? "Copied" : "Share"}
            </button>
            <button type="button" className="list-btn" onClick={handleSaveCopyToLists}>
              {remixed ? <Check size={15} /> : <Copy size={15} />}
              {remixed ? "Saved to Lists" : "Save to my Lists"}
            </button>
          </div>

          {(bulkStatus || allSaved) && (
            <div className="shared-list-feedback" role="status">
              <span>{bulkStatus || "All titles from this list are in your library."}</span>
              <Link href="/library">
                View my Watchlist <ArrowRight size={14} style={{ display: "inline", verticalAlign: "middle" }} />
              </Link>
            </div>
          )}
        </div>
      </section>

      <section aria-label="Titles in this list">
        <div className="shared-films-grid">
          {list.movies.map((movie) => {
            const existing = entryByKey.get(movieKey(movie));
            const isSaved = existing?.action === "save";
            const isWatched = existing && ["love", "dislike", "seen"].includes(existing.action);
            return (
              <article key={movieKey(movie)} className="shared-film-card">
                <div className="shared-film-poster">
                  <MovieArt movie={movie} />
                  <button
                    type="button"
                    className={`shared-film-save ${isSaved || isWatched ? "is-saved" : ""}`}
                    onClick={() => handleSaveOne(movie)}
                    aria-label={
                      isSaved
                        ? `${movie.title} is in your Watchlist`
                        : isWatched
                          ? `${movie.title} is already watched`
                          : `Save ${movie.title} to my Watchlist`
                    }
                  >
                    {isSaved || isWatched ? <Check size={16} /> : <Plus size={16} />}
                  </button>
                  {movie.voteAverage > 0 && (
                    <span className="shared-film-rating">★ {movie.voteAverage.toFixed(1)}</span>
                  )}
                </div>
                <h2 className="shared-film-title">{movie.title}</h2>
                <p className="shared-film-sub">
                  {[movie.releaseYear, movie.genres[0] || (movie.mediaType === "TV" ? "Series" : "Film")]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {(isSaved || isWatched) && (
                  <span className="shared-film-status">
                    {isSaved ? "In your Watchlist" : existing.action === "love" ? "♥ Loved" : "Watched"}
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {toast && (
        <div className="lists-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

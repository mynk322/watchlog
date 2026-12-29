"use client";

import { PendingLink as Link } from "./pending-link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Layers3,
  ListPlus,
  Pencil,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { getTasteServerSnapshot, getTasteSnapshot, mergeTasteEntries, subscribeTaste } from "@/lib/discovery-store";
import {
  CUSTOM_LIST_PRESETS,
  getCustomListsServerSnapshot,
  getCustomListsSnapshot,
  MAX_LOCAL_LISTS,
  presetMovies,
  removeCustomList,
  subscribeCustomLists,
  upsertCustomList,
  type CustomList,
  type CustomListPreset,
} from "@/lib/custom-lists";
import {
  customListSharePath,
  customListShareUrl,
  customListSwipePath,
  encodeCustomListToken,
  listSlug,
  MAX_LIST_DESCRIPTION,
  MAX_LIST_NAME,
  MAX_SHARED_LIST_MOVIES,
} from "@/lib/custom-list-share";
import { MovieArt } from "./movie-art";
import "./custom-lists.css";

type PickerSource = "all" | "watchlist" | "loved";

function PosterCollagePreview({ movies, hero = false }: { movies: DiscoveryMovie[]; hero?: boolean }) {
  const slots = [0, 1, 2, 3];
  return (
    <div className={`poster-collage-2x2 ${hero ? "is-hero" : ""}`} aria-hidden="true">
      {slots.map((slot) => {
        const movie = movies[slot];
        return (
          <div key={slot} className="poster-collage-slot">
            {movie ? <MovieArt movie={movie} /> : null}
          </div>
        );
      })}
    </div>
  );
}

export function CustomListsStudio({
  catalog,
  storageScope,
  authEnabled,
  library = [],
  initialTaste = [],
}: {
  catalog: DiscoveryMovie[];
  storageScope?: string;
  authEnabled: boolean;
  library?: DiscoveryLibraryItem[];
  initialTaste?: TasteEntry[];
}) {
  const listsStore = useMemo(
    () => ({
      subscribe: (cb: () => void) => subscribeCustomLists(cb, storageScope),
      snapshot: () => getCustomListsSnapshot(storageScope),
    }),
    [storageScope]
  );
  const tasteStore = useMemo(
    () => ({
      subscribe: (cb: () => void) => subscribeTaste(cb, storageScope),
      snapshot: () => getTasteSnapshot(storageScope),
    }),
    [storageScope]
  );

  const lists = useSyncExternalStore(listsStore.subscribe, listsStore.snapshot, getCustomListsServerSnapshot);
  const localTasteEntries = useSyncExternalStore(tasteStore.subscribe, tasteStore.snapshot, getTasteServerSnapshot);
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
  const tasteEntries = useMemo(
    () => mergeTasteEntries(serverEntries, initialTaste, localTasteEntries),
    [serverEntries, initialTaste, localTasteEntries]
  );

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMovies, setSelectedMovies] = useState<DiscoveryMovie[]>([]);
  const [pickerSource, setPickerSource] = useState<PickerSource>("all");
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<DiscoveryMovie[]>([]);
  const [toast, setToast] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedShareId, setExpandedShareId] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3600);
  }

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  useEffect(() => {
    if (!query.trim() || !authEnabled || pickerSource !== "all") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data?.results)) return;
        const mapped: DiscoveryMovie[] = data.results.map((m: DiscoveryMovie) => {
          const known = catalog.find((c) => movieKey(c) === movieKey(m));
          return {
            ...m,
            genres: m.genres?.length ? m.genres : known?.genres ?? [],
            runtime: m.runtime ?? known?.runtime ?? null,
          };
        });
        setRemoteResults(mapped);
      } catch {
        /* Local catalog search remains available even when live search is unreachable. */
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, authEnabled, pickerSource, catalog]);

  const watchlistMovies = useMemo(
    () => tasteEntries.filter((e) => e.action === "save").map((e) => e.movie),
    [tasteEntries]
  );
  const lovedMovies = useMemo(
    () => tasteEntries.filter((e) => e.action === "love").map((e) => e.movie),
    [tasteEntries]
  );

  const pickerMovies = useMemo(() => {
    const base =
      pickerSource === "watchlist"
        ? watchlistMovies
        : pickerSource === "loved"
          ? lovedMovies
          : catalog;
    const q = query.trim().toLowerCase();
    const filtered = q
      ? base.filter((m) => [m.title, ...m.genres, m.overview].join(" ").toLowerCase().includes(q))
      : base;
    if (pickerSource === "all" && q && remoteResults.length > 0) {
      return [...new Map([...filtered, ...remoteResults].map((m) => [movieKey(m), m])).values()].slice(0, 36);
    }
    return filtered.slice(0, 36);
  }, [pickerSource, watchlistMovies, lovedMovies, catalog, query, remoteResults]);

  const selectedKeys = useMemo(() => new Set(selectedMovies.map(movieKey)), [selectedMovies]);

  function openNewComposer() {
    setEditingId(undefined);
    setName("");
    setDescription("");
    setSelectedMovies([]);
    setQuery("");
    setPickerSource("all");
    setComposerOpen(true);
  }

  function applyPreset(preset: CustomListPreset) {
    setEditingId(undefined);
    setName(preset.name);
    setDescription(preset.description);
    setSelectedMovies(presetMovies(preset, catalog));
    setQuery("");
    setPickerSource("all");
    setComposerOpen(true);
  }

  function startEdit(list: CustomList) {
    setEditingId(list.id);
    setName(list.name);
    setDescription(list.description);
    setSelectedMovies(list.movies);
    setQuery("");
    setPickerSource("all");
    setComposerOpen(true);
  }

  function toggleMovie(movie: DiscoveryMovie) {
    const key = movieKey(movie);
    if (selectedKeys.has(key)) {
      setSelectedMovies((prev) => prev.filter((m) => movieKey(m) !== key));
      return;
    }
    if (selectedMovies.length >= MAX_SHARED_LIST_MOVIES) {
      showToast(`Lists can hold up to ${MAX_SHARED_LIST_MOVIES} titles for instant sharing.`);
      return;
    }
    setSelectedMovies((prev) => [...prev, movie]);
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      showToast("Give your list a name first.");
      return;
    }
    if (selectedMovies.length === 0) {
      showToast("Pick at least one film for your list.");
      return;
    }
    try {
      const saved = upsertCustomList(
        { id: editingId, name, description, movies: selectedMovies },
        storageScope
      );
      if (!saved) {
        if (!editingId && lists.length >= MAX_LOCAL_LISTS) {
          showToast(`You’ve reached the ${MAX_LOCAL_LISTS}-list limit on this device. Delete a list to create a new one.`);
        } else {
          showToast("Couldn’t save list. Check the title and selected films.");
        }
        return;
      }
      setComposerOpen(false);
      setEditingId(undefined);
      setExpandedShareId(saved.id);
      showToast(`Saved “${saved.name}”. Ready to share.`);
    } catch {
      showToast("Browser storage is full or unavailable.");
    }
  }

  async function handleShare(list: CustomList) {
    const base = typeof window !== "undefined" ? window.location.origin : undefined;
    const url = customListShareUrl(list, base);
    if (!url) return;
    setExpandedShareId(list.id);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopiedId(list.id);
        setTimeout(() => setCopiedId((curr) => (curr === list.id ? null : curr)), 2400);
        showToast("Shareable list link copied.");
        return;
      }
    } catch {
      /* Fall back to visible selectable URL box below. */
    }
    showToast("Copy the shareable link below.");
  }

  function handleDelete(list: CustomList) {
    removeCustomList(list.id, storageScope);
    if (editingId === list.id) setComposerOpen(false);
    showToast(`Deleted “${list.name}”.`);
  }

  return (
    <div className="custom-lists-page">
      <div className="custom-lists-header">
        <div>
          <p className="eyebrow">Curated for movie night</p>
          <h1>
            Themed lists. <em>Made to share.</em>
          </h1>
          <p>
            Build a custom movie list in seconds and share a clean public link with rich poster previews.
            Visitors can swipe your list or save it to their Watchlist in one tap — no signup needed.
          </p>
        </div>
        <button type="button" className="list-btn is-primary" onClick={openNewComposer}>
          <ListPlus size={17} />
          New custom list
        </button>
      </div>

      <section className="custom-lists-presets" aria-label="Quick-start list themes">
        <p className="custom-lists-presets-label">Start from a theme (1 tap):</p>
        <div className="preset-chip-row">
          {CUSTOM_LIST_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-chip"
              onClick={() => applyPreset(preset)}
            >
              <Sparkles size={14} />
              <span>{preset.name}</span>
            </button>
          ))}
        </div>
      </section>

      {composerOpen && (
        <form className="list-composer" onSubmit={handleSave} aria-label="Custom movie list composer">
          <div className="list-composer-top">
            <h2>{editingId ? "Edit custom list" : "Create a custom list"}</h2>
            <button
              type="button"
              className="icon-button"
              onClick={() => setComposerOpen(false)}
              aria-label="Close list composer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="composer-fields">
            <div className="composer-field">
              <label htmlFor="custom-list-name">List title</label>
              <input
                id="custom-list-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_LIST_NAME}
                placeholder="e.g. Rainy Sunday Thrillers"
                required
              />
            </div>
            <div className="composer-field">
              <label htmlFor="custom-list-desc">Short vibe or note (optional)</label>
              <input
                id="custom-list-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={MAX_LIST_DESCRIPTION}
                placeholder="e.g. Cozy twists for a grey afternoon"
              />
            </div>
          </div>

          <div className="selected-strip">
            <div className="selected-strip-head">
              <strong>
                Selected titles ({selectedMovies.length} / {MAX_SHARED_LIST_MOVIES})
              </strong>
              <span>First 4 posters appear in your share preview collage.</span>
            </div>
            {selectedMovies.length === 0 ? (
              <p style={{ fontSize: 12, color: "var(--muted)" }}>
                Tap films below to add them to your list.
              </p>
            ) : (
              <div className="selected-pills">
                {selectedMovies.map((movie) => (
                  <span key={movieKey(movie)} className="selected-pill">
                    <span>{movie.title}</span>
                    <button
                      type="button"
                      onClick={() => toggleMovie(movie)}
                      aria-label={`Remove ${movie.title}`}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="picker-toolbar">
            <div className="picker-search">
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setRemoteResults([]);
                }}
                placeholder="Search films to add…"
                aria-label="Search films to add"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setRemoteResults([]);
                  }}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="picker-sources" role="group" aria-label="Filter film source">
              <button
                type="button"
                className="picker-source-btn"
                aria-pressed={pickerSource === "all"}
                onClick={() => setPickerSource("all")}
              >
                Catalog
              </button>
              <button
                type="button"
                className="picker-source-btn"
                aria-pressed={pickerSource === "watchlist"}
                onClick={() => setPickerSource("watchlist")}
              >
                My Watchlist ({watchlistMovies.length})
              </button>
              <button
                type="button"
                className="picker-source-btn"
                aria-pressed={pickerSource === "loved"}
                onClick={() => setPickerSource("loved")}
              >
                Loved ({lovedMovies.length})
              </button>
            </div>
          </div>

          <div className="picker-grid">
            {pickerMovies.map((movie) => {
              const isSelected = selectedKeys.has(movieKey(movie));
              return (
                <button
                  key={movieKey(movie)}
                  type="button"
                  className={`picker-card ${isSelected ? "is-selected" : ""}`}
                  onClick={() => toggleMovie(movie)}
                  aria-pressed={isSelected}
                >
                  <div className="picker-card-art">
                    <MovieArt movie={movie} />
                    <span className="picker-card-badge" aria-hidden="true">
                      {isSelected ? <Check size={14} /> : <Plus size={14} />}
                    </span>
                  </div>
                  <span className="picker-card-title">{movie.title}</span>
                  <span className="picker-card-meta">
                    {[movie.releaseYear, movie.genres[0]].filter(Boolean).join(" · ")}
                  </span>
                </button>
              );
            })}
            {pickerMovies.length === 0 && (
              <p style={{ gridColumn: "1 / -1", fontSize: 13, color: "var(--muted)", padding: 12 }}>
                No matching titles here. Try switching to Catalog or clearing your search.
              </p>
            )}
          </div>

          <div className="composer-actions">
            <span style={{ fontSize: 12, color: "var(--muted)" }}>
              Saved on this device · shareable anywhere with one link
            </span>
            <div className="composer-actions-group">
              <button
                type="button"
                className="list-btn"
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="list-btn is-primary"
                disabled={!name.trim() || selectedMovies.length === 0}
              >
                <Check size={16} />
                {editingId ? "Save changes" : "Create shareable list"}
              </button>
            </div>
          </div>
        </form>
      )}

      {lists.length === 0 ? (
        <div className="empty-state">
          <ListPlus size={34} />
          <h2>No custom lists yet.</h2>
          <p>
            Pick a theme above like “Rainy Sunday Thrillers” or “Date Night”, or create your own list from scratch.
          </p>
          <button type="button" className="primary-button" onClick={openNewComposer}>
            <Plus size={17} />
            Create your first list
          </button>
        </div>
      ) : (
        <section aria-label="Your custom lists">
          <div className="custom-lists-grid">
            {lists.map((list) => {
              const sharePath = customListSharePath(list);
              const token = encodeCustomListToken(list);
              const slug = listSlug(list.name);
              const origin = typeof window !== "undefined" ? window.location.origin : "";
              const fullShareUrl = sharePath && origin ? `${origin}${sharePath}` : sharePath ?? "";
              const topGenres = [...new Set(list.movies.flatMap((m) => m.genres))].slice(0, 3);

              return (
                <article key={list.id} className="custom-list-card">
                  <div className="list-card-top">
                    <PosterCollagePreview movies={list.movies} />
                    <div className="list-card-info">
                      <h3>{list.name}</h3>
                      {list.description && <p>{list.description}</p>}
                      <div className="list-card-meta">
                        {list.movies.length} {list.movies.length === 1 ? "title" : "titles"}
                        {topGenres.length > 0 ? ` · ${topGenres.join(" · ")}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="list-card-actions">
                    <button
                      type="button"
                      className="list-btn is-primary"
                      onClick={() => handleShare(list)}
                    >
                      {copiedId === list.id ? <Check size={15} /> : <Share2 size={15} />}
                      {copiedId === list.id ? "Link copied" : "Share link"}
                    </button>
                    {token && (
                      <Link href={customListSwipePath(token, slug)} className="list-btn">
                        <Layers3 size={15} />
                        Swipe
                      </Link>
                    )}
                    {sharePath && (
                      <Link href={sharePath} className="list-btn">
                        <ExternalLink size={15} />
                        Preview
                      </Link>
                    )}
                    <button
                      type="button"
                      className="list-btn"
                      onClick={() => startEdit(list)}
                      aria-label={`Edit ${list.name}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="list-btn is-danger"
                      onClick={() => handleDelete(list)}
                      aria-label={`Delete ${list.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {expandedShareId === list.id && fullShareUrl && (
                    <div className="share-url-box">
                      <input
                        type="text"
                        readOnly
                        value={fullShareUrl}
                        aria-label={`Shareable link for ${list.name}`}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => handleShare(list)}
                        aria-label="Copy link"
                      >
                        <Copy size={14} />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {toast && (
        <div className="lists-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

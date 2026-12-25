"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeftRight, ArrowRight, Bookmark, Check, Clock, Copy, Film, Share2, Shuffle, Sparkles } from "lucide-react";
import {
  describeDoubleFeature,
  doubleFeatureUrl,
  formatDuration,
  generateDoubleFeatures,
  type DoubleFeaturePairing,
} from "@/lib/double-feature";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import {
  getTasteServerSnapshot,
  getTasteSnapshot,
  mergeTasteEntries,
  recordTaste,
  subscribeTaste,
} from "@/lib/discovery-store";
import { MovieArt } from "./movie-art";
import "./double-feature.css";

interface Props {
  initialPairing: DoubleFeaturePairing | null;
  catalog: DiscoveryMovie[];
  day: string;
  storageScope?: string;
  signedIn?: boolean;
  library?: DiscoveryLibraryItem[];
  initialTaste?: TasteEntry[];
  libraryUnavailable?: boolean;
}

export function DoubleFeaturePageView({
  initialPairing,
  catalog,
  day,
  storageScope,
  signedIn = false,
  library = [],
  initialTaste = [],
  libraryUnavailable = false,
}: Props) {
  const [pairing, setPairing] = useState<DoubleFeaturePairing | null>(initialPairing);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const copyField = useRef<HTMLTextAreaElement>(null);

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
  const entryByKey = useMemo(() => new Map(entries.map(entry => [movieKey(entry.movie), entry])), [entries]);
  const bothHandled = Boolean(
    pairing &&
    [pairing.first, pairing.second].every(film => {
      const existing = entryByKey.get(movieKey(film));
      return existing && (existing.action !== "pass" || Boolean(existing.watchLog));
    })
  );

  const alternatives = useMemo(() => {
    if (!pairing) return [];
    return generateDoubleFeatures(pairing.first, catalog, { day, limit: 6 });
  }, [pairing, catalog, day]);

  function syncUrl(next: DoubleFeaturePairing) {
    const relative = doubleFeatureUrl(next.first, next.second, "https://watchlog.local").replace("https://watchlog.local", "");
    window.history.replaceState(null, "", relative);
  }

  function swapOrder() {
    if (!pairing) return;
    const swapped = describeDoubleFeature(pairing.second, pairing.first);
    setPairing(swapped);
    setManualCopy(false);
    setStatus("Order flipped.");
    syncUrl(swapped);
  }

  function cycleCompanion() {
    if (!pairing || alternatives.length < 2) return;
    const currentIndex = alternatives.findIndex(item => item.second.tmdbId === pairing.second.tmdbId && item.second.mediaType === pairing.second.mediaType);
    const next = alternatives[(currentIndex + 1) % alternatives.length];
    setPairing(next);
    setManualCopy(false);
    setStatus(`Paired with ${next.second.title}.`);
    syncUrl(next);
  }

  function surpriseMe() {
    const anchor = catalog[0];
    if (!anchor) return;
    const generated = generateDoubleFeatures(anchor, catalog, { day, limit: 3 })[0];
    if (!generated) return;
    setPairing(generated);
    setStatus(`Built a double feature: ${generated.first.title} + ${generated.second.title}.`);
    syncUrl(generated);
  }

  async function syncSavedMovie(movie: DiscoveryMovie, updatedAt: string): Promise<boolean> {
    if (!signedIn || libraryUnavailable) return true;
    const res = await fetch("/api/discovery/feedback", {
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
    return Boolean(res?.ok);
  }

  async function saveBoth() {
    if (!pairing || saving) return;
    if (signedIn && libraryUnavailable) {
      setStatus("Your account library couldn’t load. Refresh before saving so watched history stays intact.");
      return;
    }
    setSaving(true);
    try {
      const savedTitles: string[] = [];
      const watchedTitles: string[] = [];
      let alreadyInWatchlist = 0;
      let syncFailed = false;

      for (const film of [pairing.first, pairing.second]) {
        const existing = entryByKey.get(movieKey(film));
        if (existing && (["love", "dislike", "seen"].includes(existing.action) || existing.watchLog)) {
          watchedTitles.push(film.title);
          continue;
        }
        if (existing?.action === "save") {
          alreadyInWatchlist += 1;
          continue;
        }
        const { entry } = recordTaste(film, "save", storageScope);
        savedTitles.push(film.title);
        if (signedIn && !(await syncSavedMovie(entry.movie, entry.updatedAt))) {
          syncFailed = true;
        }
      }

      if (savedTitles.length === 0) {
        if (watchedTitles.length === 2) {
          setStatus("Both films are already in your watched history.");
        } else if (watchedTitles.length === 1 && alreadyInWatchlist === 1) {
          setStatus(`${watchedTitles[0]} is already watched and the other is already in your watchlist.`);
        } else {
          setStatus("Both films are already in your watchlist.");
        }
        return;
      }

      const baseMsg = savedTitles.length === 2
        ? `Saved ${savedTitles[0]} and ${savedTitles[1]} to your watchlist.`
        : watchedTitles.length === 1
          ? `Saved ${savedTitles[0]} to your watchlist. ${watchedTitles[0]} stays in your watched history.`
          : `Saved ${savedTitles[0]} to your watchlist (the other was already saved).`;

      setStatus(
        syncFailed
          ? `${baseMsg} Saved on this device; account sync is unavailable right now.`
          : baseMsg
      );
    } catch {
      setStatus("Couldn’t save to browser storage. Please check available space.");
    } finally {
      setSaving(false);
    }
  }

  async function shareOrCopy(preferNative: boolean) {
    if (!pairing) return;
    const url = doubleFeatureUrl(pairing.first, pairing.second);
    const title = `Double Feature: ${pairing.first.title} + ${pairing.second.title}`;
    const text = `${pairing.first.title} + ${pairing.second.title} (${pairing.runtimeLabel}) — ${pairing.connectionLabel}`;
    try {
      if (preferNative && typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, text, url });
        setStatus("Opened your share app.");
        return;
      }
      await navigator.clipboard.writeText(url);
      setManualCopy(false);
      setStatus("Double-feature link copied. Anyone opening it sees the full card.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setManualCopy(true);
        setStatus("Select and copy your double-feature link below.");
        requestAnimationFrame(() => {
          copyField.current?.focus();
          copyField.current?.select();
        });
      }
    }
  }

  if (!pairing) {
    return (
      <div className="df-page">
        <div className="df-empty">
          <Film size={34} aria-hidden="true" />
          <h1>Pick two films for a Double-Feature Night.</h1>
          <p>This double-feature link was missing one of its films. Start from any film card on Discover, or spin up a curated pairing right now.</p>
          <div className="df-actions">
            <button className="primary-button" onClick={surpriseMe}><Sparkles size={17} aria-hidden="true" /> Build a Double Feature</button>
            <Link href="/" className="secondary-button">Browse Discover <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </div>
    );
  }

  const shareUrl = doubleFeatureUrl(pairing.first, pairing.second);
  const ogParams = new URLSearchParams({ kind: "double-feature" });
  const shareSearch = new URL(shareUrl).searchParams;
  for (const key of ["a", "b", "at", "bt"]) {
    const value = shareSearch.get(key);
    if (value) ogParams.set(key, value);
  }
  const ogPreviewSrc = `/share/preview?${ogParams.toString()}`;

  return (
    <div className="df-page">
      <div className="df-page-head">
        <p className="eyebrow">Double-Feature Night · No signup needed</p>
        <h1>{pairing.first.title} + {pairing.second.title}</h1>
        <p>{pairing.connectionReason}</p>
      </div>

      <section className="df-page-card" aria-label="Double-feature pairing">
        <div className="df-summary-bar">
          <span className="df-pill df-pill-accent"><Sparkles size={13} aria-hidden="true" /> {pairing.connectionLabel}</span>
          <span className="df-pill"><Clock size={13} aria-hidden="true" /> {pairing.runtimeLabel}</span>
        </div>

        <div className="df-stage">
          <article className="df-film">
            <span className="df-film-label">Feature 1</span>
            <div className="df-poster"><MovieArt movie={pairing.first} eager /></div>
            <h3>{pairing.first.title}</h3>
            <p className="df-film-meta">
              {[pairing.first.releaseYear, pairing.first.runtime ? formatDuration(pairing.first.runtime) : null, pairing.first.genres[0]].filter(Boolean).join(" · ") || "Film"}
            </p>
          </article>
          <span className="df-plus" aria-hidden="true">+</span>
          <article className="df-film">
            <span className="df-film-label">Feature 2</span>
            <div className="df-poster"><MovieArt movie={pairing.second} eager /></div>
            <h3>{pairing.second.title}</h3>
            <p className="df-film-meta">
              {[pairing.second.releaseYear, pairing.second.runtime ? formatDuration(pairing.second.runtime) : null, pairing.second.genres[0]].filter(Boolean).join(" · ") || "Film"}
            </p>
          </article>
        </div>

        <div className="df-controls-row">
          <button className="secondary-button" onClick={cycleCompanion} disabled={alternatives.length < 2}><Shuffle size={15} aria-hidden="true" /> Try another companion</button>
          <button className="secondary-button" onClick={swapOrder}><ArrowLeftRight size={15} aria-hidden="true" /> Flip order</button>
        </div>

        <div className="df-actions">
          <button className="primary-button" disabled={saving} onClick={() => void saveBoth()}>
            {bothHandled ? <Check size={17} aria-hidden="true" /> : <Bookmark size={17} aria-hidden="true" />}
            {bothHandled ? "Saved to your library" : "Save both to Watchlist"}
          </button>
          <button className="secondary-button" onClick={() => void shareOrCopy(false)}>
            <Copy size={16} aria-hidden="true" /> Copy share link
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button className="secondary-button" onClick={() => void shareOrCopy(true)}>
              <Share2 size={16} aria-hidden="true" /> Share
            </button>
          )}
        </div>

        {status && <p className="df-status" role="status" aria-live="polite">{status}</p>}
        {manualCopy && (
          <textarea
            ref={copyField}
            readOnly
            rows={2}
            value={shareUrl}
            aria-label="Double-feature link to copy"
            className="taste-share-copy"
          />
        )}

        <details className="df-og-preview">
          <summary>Preview share card image (OpenGraph 1200×630)</summary>
          <div className="df-og-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ogPreviewSrc} alt={`Share preview card for ${pairing.first.title} and ${pairing.second.title}`} loading="lazy" />
          </div>
        </details>
      </section>

      <Link href="/" className="text-link">Explore more films on Discover <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>
  );
}

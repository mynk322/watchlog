"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Bookmark, Check, Clock, Copy, ExternalLink, Share2, Shuffle, Sparkles, X } from "lucide-react";
import {
  describeDoubleFeature,
  doubleFeatureUrl,
  formatDuration,
  generateDoubleFeatures,
} from "@/lib/double-feature";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import "./double-feature.css";

interface Props {
  anchor: DiscoveryMovie;
  catalog: DiscoveryMovie[];
  day: string;
  onClose: () => void;
  onSavePair: (first: DiscoveryMovie, second: DiscoveryMovie) => Promise<void>;
}

export function DoubleFeatureDialog({ anchor, catalog, day, onClose, onSavePair }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const pairings = useMemo(() => generateDoubleFeatures(anchor, catalog, { day, limit: 5 }), [anchor, catalog, day]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [savedBoth, setSavedBoth] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);

  const basePairing = pairings[index % Math.max(pairings.length, 1)] ?? null;
  const pairing = useMemo(() => {
    if (!basePairing) return null;
    return flipped ? describeDoubleFeature(basePairing.second, basePairing.first) : basePairing;
  }, [basePairing, flipped]);

  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      el?.close();
      previous?.focus();
    };
  }, []);

  if (!pairing) return null;

  const shareUrl = doubleFeatureUrl(pairing.first, pairing.second);
  const relativeUrl = doubleFeatureUrl(pairing.first, pairing.second, "https://watchlog.local").replace("https://watchlog.local", "");
  const ogParams = new URLSearchParams({ kind: "double-feature" });
  const shareSearch = new URL(shareUrl).searchParams;
  for (const key of ["a", "b", "at", "bt"]) {
    const value = shareSearch.get(key);
    if (value) ogParams.set(key, value);
  }
  const ogPreviewSrc = `/share/preview?${ogParams.toString()}`;

  function nextPairing() {
    if (pairings.length < 2) return;
    setIndex(current => (current + 1) % pairings.length);
    setFlipped(false);
    setSavedBoth(false);
    setManualCopy(false);
    setStatus("");
  }

  function flipOrder() {
    setFlipped(current => !current);
    setSavedBoth(false);
    setManualCopy(false);
    setStatus("Order flipped.");
  }

  async function saveBoth() {
    if (saving || !pairing) return;
    setSaving(true);
    try {
      await onSavePair(pairing.first, pairing.second);
      setSavedBoth(true);
      setStatus(`Saved ${pairing.first.title} + ${pairing.second.title} to your watchlist.`);
    } finally {
      setSaving(false);
    }
  }

  async function copyOrShare(preferNative: boolean) {
    if (!pairing) return;
    const title = `Double Feature: ${pairing.first.title} + ${pairing.second.title}`;
    const text = `${pairing.first.title} + ${pairing.second.title} (${pairing.runtimeLabel}) — ${pairing.connectionLabel}`;
    try {
      if (preferNative && typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title, text, url: shareUrl });
        setStatus("Opened your share app.");
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setManualCopy(false);
      setStatus("Double-feature link copied with rich preview card.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setManualCopy(true);
        setStatus("Select and copy the double-feature link below.");
        requestAnimationFrame(() => {
          copyField.current?.focus();
          copyField.current?.select();
        });
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      className="df-dialog"
      aria-labelledby="df-dialog-title"
      onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <header className="df-dialog-head">
        <div>
          <p className="eyebrow">Double-Feature Night Builder</p>
          <h2 id="df-dialog-title">Pair {anchor.title} with…</h2>
        </div>
        <button autoFocus className="icon-button" onClick={onClose} aria-label="Close double-feature builder">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="df-dialog-body">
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

        <p className="df-reason">{pairing.connectionReason}</p>

        <div className="df-controls-row">
          <button className="secondary-button" onClick={nextPairing} disabled={pairings.length < 2}>
            <Shuffle size={15} aria-hidden="true" /> Another pairing ({(index % pairings.length) + 1}/{pairings.length})
          </button>
          <button className="secondary-button" onClick={flipOrder}>
            <ArrowLeftRight size={15} aria-hidden="true" /> Flip order
          </button>
        </div>

        <div className="df-actions">
          <button className="primary-button" disabled={saving} onClick={() => void saveBoth()}>
            {savedBoth ? <Check size={17} aria-hidden="true" /> : <Bookmark size={17} aria-hidden="true" />}
            {savedBoth ? "Saved both" : "Save both to Watchlist"}
          </button>
          <button className="secondary-button" onClick={() => void copyOrShare(false)}>
            <Copy size={16} aria-hidden="true" /> Copy share link
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button className="secondary-button" onClick={() => void copyOrShare(true)}>
              <Share2 size={16} aria-hidden="true" /> Share
            </button>
          )}
          <Link className="secondary-button" href={relativeUrl} onClick={onClose}>
            <ExternalLink size={15} aria-hidden="true" /> Open full card
          </Link>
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
      </div>
    </dialog>
  );
}

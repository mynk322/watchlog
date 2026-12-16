"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2, X } from "lucide-react";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { createTasteCard } from "@/lib/taste-card";
import { tasteInvite, WATCHLOG_SHARE_URL } from "@/lib/share-links";

export function TasteShareDialog({ movies, genres, onClose }: { movies: DiscoveryMovie[]; genres: string[]; onClose: () => void }) {
  // Freeze the visible selection while the dialog is open, even if another tab changes taste.
  const [snapshot] = useState(() => ({ movies: movies.slice(0, 6), genres: genres.slice(0, 3) }));
  const [asset, setAsset] = useState<{ file: File; url: string; canShare: boolean } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const invite = tasteInvite(snapshot.movies, snapshot.genres);
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el?.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; el?.close(); previous?.focus(); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    let url: string | undefined;
    void createTasteCard(snapshot.movies, snapshot.genres).then(file => {
      if (cancelled) return;
      url = URL.createObjectURL(file);
      const data = { files: [file], title: "My Watchlog taste", text: invite, url: WATCHLOG_SHARE_URL };
      let canShare = false;
      try { canShare = !!navigator.share && !!navigator.canShare?.(data); } catch { /* Keep download available when native sharing is blocked. */ }
      setAsset({ file, url, canShare });
    }).catch(() => { if (!cancelled) setError("The image couldn’t be made here. You can still copy your invite."); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [snapshot, invite]);
  useEffect(() => { if (manualCopy) { copyField.current?.focus(); copyField.current?.select(); } }, [manualCopy]);

  async function copyInvite() {
    try { await navigator.clipboard.writeText(invite); setStatus("Invite copied. Send it to someone who gets your taste."); }
    catch { setManualCopy(true); setStatus("Select and copy the invite below."); }
  }
  async function shareImage() {
    if (!asset) return;
    try { await navigator.share({ files: [asset.file], title: "My Watchlog taste", text: invite, url: WATCHLOG_SHARE_URL }); setStatus("Your taste card was shared."); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setStatus("Sharing wasn’t available. Download the image or copy your invite instead."); }
  }
  function download() {
    if (!asset) return;
    const link = document.createElement("a");
    link.href = asset.url;
    link.download = asset.file.name;
    document.body.appendChild(link); link.click(); link.remove();
    setStatus("Image downloaded. Share it wherever your film friends are.");
  }
  return <dialog ref={dialog} className="taste-share-dialog" aria-labelledby="taste-share-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header><div><p className="eyebrow">Good taste travels</p><h2 id="taste-share-title">Made for your film friends.</h2></div><button autoFocus className="icon-button" onClick={onClose} aria-label="Close taste card"><X size={20}/></button></header>
    <div className="taste-share-content">
      <p className="taste-share-intro">Your favourites. Your vibe. A little invitation to find their next great watch.</p>
      <div className="taste-share-preview">{asset ? <a href={asset.url} target="_blank" rel="noopener noreferrer" aria-label="Open full-size taste card"><Image unoptimized loading="eager" src={asset.url} width={1080} height={1920} alt={`My taste card: ${snapshot.movies.map(movie => movie.title).join(", ")}. ${snapshot.genres.join(", ")}.`}/></a> : <p role="status">{error || "Making your taste card…"}</p>}</div>
      {asset && <p className="taste-share-hint">Tap the image to see it full-size.</p>}
      <p className="taste-share-privacy">Only these {snapshot.movies.length} favourites and genres are included. No account details. Made on your device.</p>
      <div className="taste-share-actions">{asset?.canShare && <button className="primary-button" onClick={shareImage}><Share2 size={17}/>Share image</button>}<button className={asset?.canShare ? "secondary-button" : "primary-button"} disabled={!asset} onClick={download}><Download size={17}/>Download image</button><button className="secondary-button" onClick={copyInvite}><Copy size={17}/>Copy invite</button></div>
      <p className="taste-share-status" role="status">{status}</p>
      {manualCopy && <textarea ref={copyField} readOnly rows={4} value={invite} aria-label="Taste invite to copy" className="taste-share-copy"/>}
    </div>
  </dialog>;
}

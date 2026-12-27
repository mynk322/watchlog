"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2, X } from "lucide-react";
import { bingoInvite, bingoSummary, createBingoCard } from "@/lib/bingo-card";
import type { BoardProgress, ChallengeBadge } from "@/lib/challenges";

export function BingoShareDialog({ progress, badges, onClose }: { progress: BoardProgress; badges: ChallengeBadge[]; onClose: () => void }) {
  // Freeze the visible board while the dialog is open, even if another tab changes it.
  const [snapshot] = useState(() => ({ progress, badges }));
  const [asset, setAsset] = useState<{ file: File; url: string; canShare: boolean } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const invite = bingoInvite(snapshot.progress);
  const summary = bingoSummary(snapshot.progress);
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
    void createBingoCard(snapshot.progress, snapshot.badges).then(file => {
      if (cancelled) return;
      url = URL.createObjectURL(file);
      let canShare = false;
      try { canShare = !!navigator.share && !!navigator.canShare?.({ files: [file] }); } catch { /* Keep download available when native sharing is blocked. */ }
      setAsset({ file, url, canShare });
    }).catch(() => { if (!cancelled) setError("The image couldn’t be made here. You can still copy your invite."); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [snapshot]);
  useEffect(() => { if (manualCopy) { copyField.current?.focus(); copyField.current?.select(); } }, [manualCopy]);

  async function copyInvite() {
    try { await navigator.clipboard.writeText(invite); setStatus("Bingo invite copied."); }
    catch { setManualCopy(true); setStatus("Select and copy the invite below."); }
  }
  async function shareImage() {
    if (!asset) return;
    try { await navigator.share({ files: [asset.file], title: "My Cinephile Bingo", text: invite }); setStatus("Your bingo card was shared."); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setStatus("Sharing wasn’t available. Download the image or copy your invite instead."); }
  }
  function download() {
    if (!asset) return;
    const link = document.createElement("a");
    link.href = asset.url;
    link.download = asset.file.name;
    document.body.appendChild(link); link.click(); link.remove();
    setStatus("Image downloaded.");
  }
  const filled = snapshot.progress.films.flatMap(film => film ? [film.movie.title] : []);
  return <dialog ref={dialog} className="taste-share-dialog" aria-labelledby="bingo-share-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header><div><p className="eyebrow">Good taste travels</p><h2 id="bingo-share-title">Share your Bingo card</h2></div><button autoFocus className="icon-button" onClick={onClose} aria-label="Close bingo card"><X size={20}/></button></header>
    <div className="taste-share-content">
      <p className="taste-share-intro">{summary}</p>
      <div className="taste-share-preview">{asset ? <a href={asset.url} target="_blank" rel="noopener noreferrer" aria-label="Open full-size bingo card"><Image unoptimized loading="eager" src={asset.url} width={1080} height={1920} alt={`${summary}.${filled.length ? ` Stamped with ${filled.join(", ")}.` : ""}`}/></a> : <p role="status">{error || "Making your bingo card…"}</p>}</div>
      <p className="taste-share-privacy">The image shows this board, the films stamping it and your badges. It never includes diary notes or account details.</p>
    </div>
    <footer className="taste-share-footer">
      <div className="taste-share-actions">{asset?.canShare && <button className="primary-button" onClick={shareImage}><Share2 size={17}/>Share image</button>}<button className={asset?.canShare ? "secondary-button" : "primary-button"} disabled={!asset} onClick={download}><Download size={17}/>Download image</button><button className="secondary-button" onClick={copyInvite}><Copy size={17}/>Copy invite</button></div>
      <p className="taste-share-status" role="status">{status}</p>
      {manualCopy && <textarea ref={copyField} readOnly rows={4} value={invite} aria-label="Bingo invite to copy" className="taste-share-copy"/>}
    </footer>
  </dialog>;
}

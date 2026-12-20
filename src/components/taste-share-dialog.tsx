"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Share2, X } from "lucide-react";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { createTasteCard } from "@/lib/taste-card";
import { movieShareUrl, tasteInvite, WATCHLOG_SHARE_URL } from "@/lib/share-links";
import { tasteBlendUrl } from "@/lib/taste-blend";
import { weekInvite, type WeekInFilm } from "@/lib/week-in-film";

export function TasteShareDialog({ movies, genres, week, onClose }: { movies: DiscoveryMovie[]; genres: string[]; week?: WeekInFilm; onClose: () => void }) {
  // Freeze the visible selection while the dialog is open, even if another tab changes taste.
  const [snapshot] = useState(() => ({ movies: movies.slice(0, 4), genres: genres.slice(0, 3), week }));
  const [asset, setAsset] = useState<{ file: File; url: string; canShare: boolean } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const recap = snapshot.week;
  const invite = recap ? weekInvite(recap) : tasteInvite(snapshot.movies, snapshot.genres);
  const blendUrl = recap ? recap.top ? movieShareUrl(recap.top) : WATCHLOG_SHARE_URL : tasteBlendUrl(snapshot.movies);
  const title = recap ? "My Week in Film" : "My Watchlog taste";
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
    void createTasteCard(snapshot.movies, snapshot.genres, snapshot.week).then(file => {
      if (cancelled) return;
      url = URL.createObjectURL(file);
      const data = { files: [file], title, text: invite, url: blendUrl };
      let canShare = false;
      try { canShare = !!navigator.share && !!navigator.canShare?.(data); } catch { /* Keep download available when native sharing is blocked. */ }
      setAsset({ file, url, canShare });
    }).catch(() => { if (!cancelled) setError("The image couldn’t be made here. You can still copy your invite."); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [snapshot, invite, blendUrl, title]);
  useEffect(() => { if (manualCopy) { copyField.current?.focus(); copyField.current?.select(); } }, [manualCopy]);

  async function copyInvite() {
    try { await navigator.clipboard.writeText(recap ? invite : blendUrl); setStatus(recap ? "Week invite copied. Send a little cinema their way." : "Taste link copied. Send it to a friend to compare."); }
    catch { setManualCopy(true); setStatus(recap ? "Select and copy the invite below." : "Select and copy the taste link below."); }
  }
  async function shareImage() {
    if (!asset) return;
    try { await navigator.share({ files: [asset.file], title, text: invite, url: blendUrl }); setStatus(recap ? "Your week card was shared." : "Your taste card was shared."); }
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
  return <dialog ref={dialog} className={`taste-share-dialog${recap ? " week-share-dialog" : ""}`} aria-labelledby="taste-share-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header><div><p className="eyebrow">Good taste travels</p><h2 id="taste-share-title">{recap ? "Your Week in Film." : "Share your Taste Profile"}</h2></div><button autoFocus className="icon-button" onClick={onClose} aria-label={recap ? "Close week card" : "Close taste card"}><X size={20}/></button></header>
    <div className="taste-share-content">
      <p className="taste-share-intro">{recap ? `${recap.range} · ${recap.count} ${recap.count === 1 ? "film" : "films"} · ${recap.archetype}. ${recap.rhythm}. A little premiere for your group chat.` : "Share up to four favourites. Your friend can check your compatibility in five quick swipes and get picks for movie night. No signup needed."}</p>
      <div className="taste-share-preview">{asset ? <a href={asset.url} target="_blank" rel="noopener noreferrer" aria-label={recap ? "Open full-size week card" : "Open full-size taste card"}><Image unoptimized loading="eager" src={asset.url} width={1080} height={1920} alt={recap ? `${title}: ${recap.range}. ${recap.archetype}. ${recap.reason} ${recap.count} films logged. ${recap.rhythm}. ${recap.top ? `${recap.pickLabel}: ${recap.top.title}.` : "Your next chapter awaits."} Start your own week on Watchlog, no signup.` : `My taste card: ${snapshot.movies.map(movie => movie.title).join(", ")}. ${snapshot.genres.join(", ")}.`}/></a> : <p role="status">{error || (recap ? "Making your week card…" : "Making your taste card…")}</p>}</div>
      {asset && <p className="taste-share-hint">Tap the image to see it full-size.</p>}
      <p className="taste-share-privacy">{recap ? "The image includes this recap, not your notes or account. The invite opens the top film (or Watchlog) without signup; it doesn’t upload your diary. Your guest history stays on this device." : `The invite includes only these ${snapshot.movies.length} favourites and their genres. Anyone with the link can compare. No account details or library history; your tastes stay separate.`}</p>
    </div>
    <footer className="taste-share-footer">
      <div className="taste-share-actions">{!recap && <button className="primary-button" onClick={copyInvite}><Copy size={17}/>Copy taste link</button>}{asset?.canShare && <button className={recap ? "primary-button" : "secondary-button"} onClick={shareImage}><Share2 size={17}/>Share image</button>}<button className={recap && !asset?.canShare ? "primary-button" : "secondary-button"} disabled={!asset} onClick={download}><Download size={17}/>Download image</button>{recap && <button className="secondary-button" onClick={copyInvite}><Copy size={17}/>Copy invite</button>}</div>
      <p className="taste-share-status" role="status">{status}</p>
      {manualCopy && <textarea ref={copyField} readOnly rows={4} value={recap ? invite : blendUrl} aria-label={recap ? "Week invite to copy" : "Taste link to copy"} className="taste-share-copy"/>}
    </footer>
  </dialog>;
}

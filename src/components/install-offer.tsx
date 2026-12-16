"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Download, Share2, X } from "lucide-react";
import { canOfferInstall, INSTALL_OFFER_KEY, isIosSafari, readInstallHistory, updateInstallEngagement, visitInstallHistory } from "@/lib/install-offer";
import "./install-offer.css";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
const RESUME_KEY = "watchlog:install-resume";

export function InstallOffer({ authEnabled, signedIn }: { authEnabled: boolean; signedIn: boolean }) {
  const pathname = usePathname();
  const discoveryPage = ["/", "/swipe", "/library", "/taste"].includes(pathname);
  const [{ ratingCount, interacted }, setEngagement] = useState({ ratingCount: 0, interacted: false });
  const deferred = useRef<InstallPromptEvent | null>(null);
  const [available, setAvailable] = useState<"native" | "ios" | null>(null);
  const [visible, setVisible] = useState(false);
  const [instructions, setInstructions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const installed = () => standalone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (installed()) return;
    try {
      const history = visitInstallHistory(readInstallHistory(localStorage.getItem(INSTALL_OFFER_KEY)), new Date().toISOString().slice(0, 10));
      localStorage.setItem(INSTALL_OFFER_KEY, JSON.stringify(history));
    } catch { return; } // With storage blocked, stay quiet instead of nagging on every visit.
    const beforeInstall = (event: Event) => {
      event.preventDefault(); // The native dialog only opens after an explicit tap.
      if (installed()) return;
      deferred.current = event as InstallPromptEvent;
      setAvailable("native");
    };
    const stopOffering = () => {
      deferred.current = null;
      setAvailable(null);
      setVisible(false);
      try {
        const history = readInstallHistory(localStorage.getItem(INSTALL_OFFER_KEY));
        localStorage.setItem(INSTALL_OFFER_KEY, JSON.stringify({ ...history, offered: true }));
      } catch { /* This session still stays quiet. */ }
    };
    const modeChanged = () => { if (installed()) stopOffering(); };
    const engagement = (event: Event) => {
      const { ratingCount, rated } = (event as CustomEvent<{ ratingCount: number; rated?: boolean }>).detail;
      setEngagement(current => updateInstallEngagement(current, ratingCount, rated));
    };
    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", stopOffering);
    window.addEventListener("watchlog:install-engagement", engagement);
    standalone.addEventListener("change", modeChanged);
    const iosTimer = isIosSafari(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
      ? window.setTimeout(() => {
        setAvailable("ios");
        // An explicit sign-in-first choice resumes the guide, not a new unsolicited offer.
        try {
          if (sessionStorage.getItem(RESUME_KEY) === "1") { setInstructions(true); setVisible(true); }
        } catch { /* The normal once-only offer still works without session storage. */ }
      }, 0) : undefined;
    return () => {
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", stopOffering);
      window.removeEventListener("watchlog:install-engagement", engagement);
      standalone.removeEventListener("change", modeChanged);
      clearTimeout(iosTimer);
    };
  }, []);

  useEffect(() => {
    if (!available || !discoveryPage) return;
    let history;
    try { history = readInstallHistory(localStorage.getItem(INSTALL_OFFER_KEY)); } catch { return; }
    if (!canOfferInstall(history, ratingCount, interacted)) return;
    // Let the rating celebration/toast settle; a returning visit also gets breathing room.
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || document.querySelector('[role="dialog"], dialog[open]')) return;
      try {
        const current = readInstallHistory(localStorage.getItem(INSTALL_OFFER_KEY));
        if (current.offered) return;
        localStorage.setItem(INSTALL_OFFER_KEY, JSON.stringify({ ...current, offered: true }));
        setVisible(true);
      } catch { /* No persistence, no offer. */ }
    }, 12000);
    return () => clearTimeout(timer);
  }, [available, ratingCount, interacted, discoveryPage]);

  function dismiss() {
    setVisible(false);
    try { sessionStorage.removeItem(RESUME_KEY); } catch { /* In-memory dismissal is enough. */ }
  }

  function signInFirst() {
    setInstructions(true);
    try { sessionStorage.setItem(RESUME_KEY, "1"); } catch { /* Client navigation still preserves the guide. */ }
  }

  async function install() {
    if (available === "ios") { setInstructions(true); return; }
    const prompt = deferred.current;
    if (!prompt) return;
    setBusy(true);
    setError("");
    try {
      await prompt.prompt();
      await prompt.userChoice;
      deferred.current = null;
      setVisible(false);
    } catch {
      setError("Use your browser’s menu to install Watchlog instead.");
    } finally { setBusy(false); }
  }

  if (!visible || !discoveryPage) return null;
  return <aside className="install-offer" aria-labelledby="install-heading">
    <button className="install-close" aria-label="Dismiss install offer" onClick={dismiss}><X size={18}/></button>
    <div className="install-heading-row">
      {/* Static, same-origin brand asset; no network movie artwork is required. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/watchlog-192.png" alt="" width={48} height={48}/>
      <div><span className="install-eyebrow">A LITTLE CLOSER TO MOVIE NIGHT</span><h2 id="install-heading">Your next pick, one tap away.</h2></div>
    </div>
    {instructions ? <ol className="install-steps"><li>Open Safari’s <strong>Share <Share2 size={14} aria-label="Share icon"/></strong> menu (it may be inside <strong>More ···</strong>).</li><li>Choose <strong>Add to Home Screen</strong>, keep <strong>Open as Web App</strong> on if shown, then tap <strong>Add</strong>.</li></ol>
      : <p>Keep your daily three and watchlist on your home screen. Opens like an app. No notifications.</p>}
    {available === "ios" && <p className="install-storage-note">{signedIn ? "Sign in with the same account in the home-screen app to restore your synced choices." : <>Safari’s guest taste and watchlist may not carry into the home-screen app. {authEnabled ? <><Link href="/sign-in" onClick={signInFirst}>Sign in first</Link> to keep your choices across both.</> : "Your browser choices stay here; the app may start fresh."}</>}</p>}
    {error && <p role="status">{error}</p>}
    <div className="install-actions">
      <button className="install-primary" disabled={busy} onClick={() => { if (instructions) dismiss(); else void install(); }}>{instructions ? "Got it" : <><Download size={16}/>{busy ? "Opening…" : "Add Watchlog"}</>}</button>
      {!instructions && <button className="install-later" onClick={dismiss}>Not now</button>}
    </div>
  </aside>;
}

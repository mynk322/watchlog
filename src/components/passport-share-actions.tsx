"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { PASSPORT_PATH } from "@/lib/cinema-passport";

export function PassportShareActions({ token }: { token: string }) {
  const [status, setStatus] = useState("");
  const [manualLink, setManualLink] = useState("");
  const manual = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (manualLink) {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [manualLink]);

  function shareUrl() {
    const url = new URL(PASSPORT_PATH, window.location.origin);
    url.searchParams.set("d", token);
    return url.href;
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setManualLink("");
      setStatus("Passport link copied.");
    } catch {
      setManualLink(url);
      setStatus("Select and copy the passport link below.");
    }
  }

  async function share() {
    const url = shareUrl();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My Cinema Passport", text: "Compare your taste with mine on Watchlog.", url });
        setStatus("Passport shared.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyLink(url);
  }

  return <div className="passport-sharing">
    <div className="passport-actions">
      <button className="secondary-button" onClick={share}><Share2 size={17} aria-hidden="true"/>Share passport</button>
      <button className="secondary-button" onClick={() => copyLink(shareUrl())}><Copy size={17} aria-hidden="true"/>Copy link</button>
    </div>
    <p role="status">{status}</p>
    {manualLink && <input ref={manual} aria-label="Passport link to copy" readOnly value={manualLink} onFocus={event => event.currentTarget.select()}/>}
  </div>;
}

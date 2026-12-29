"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { OPEN_AD_PREFERENCES_EVENT, setAdConsent, useAdConsent, type AdConsent } from "@/lib/ad-consent";
import "./ad-consent.css";

export function AdConsentBanner({ adsAvailable }: { adsAvailable: boolean }) {
  const consent = useAdConsent();
  const [opened, setOpened] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function open() {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpened(true);
    }
    window.addEventListener(OPEN_AD_PREFERENCES_EVENT, open);
    return () => window.removeEventListener(OPEN_AD_PREFERENCES_EVENT, open);
  }, []);

  useEffect(() => {
    if (opened) heading.current?.focus();
  }, [opened]);

  function close() {
    setOpened(false);
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
  }

  function choose(choice: AdConsent) {
    setAdConsent(choice);
    close();
  }

  if (!opened && !(adsAvailable && consent === null)) return null;
  return (
    <aside className="ad-consent" aria-labelledby="ad-consent-heading"
      onKeyDown={(event) => { if (event.key === "Escape" && opened) close(); }}>
      <div>
        <h2 id="ad-consent-heading" ref={heading} tabIndex={-1} className="text-sm font-semibold">Cookie preferences</h2>
        <p className="mt-1 text-sm text-muted">
          Watchlog uses essential browser storage. If you accept ads, Google may use cookies for advertising.{" "}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground" onClick={() => setOpened(false)}>Privacy policy</Link>
        </p>
      </div>
      <div className="ad-consent-actions">
        <button type="button" onClick={() => choose("denied")}>Essential only</button>
        <button type="button" onClick={() => choose("granted")}>Accept ads</button>
      </div>
    </aside>
  );
}

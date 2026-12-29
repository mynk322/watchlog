"use client";

import { useEffect, useRef } from "react";
import type { AdSlot } from "@/lib/ad-banners";
import { useAdConsent } from "@/lib/ad-consent";

export function AdSenseUnit({ slot, client, slotId }: { slot: AdSlot; client: string; slotId: string }) {
  const consent = useAdConsent();
  if (consent !== "granted") return null;
  return <AdSensePlacement key={`${client}/${slotId}`} slot={slot} client={client} slotId={slotId} />;
}

function AdSensePlacement({ slot, client, slotId }: { slot: AdSlot; client: string; slotId: string }) {
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const adsWindow = window as Window & { adsbygoogle?: object[] };
    try {
      (adsWindow.adsbygoogle ??= []).push({});
    } catch { /* Unavailable ad inventory must not interrupt the page. */ }
  }, []);

  return (
    <aside className={`title-ad title-ad--${slot} title-ad--network`} aria-label="Advertisement" data-ad-slot={slot}>
      <ins className="adsbygoogle" data-ad-client={client} data-ad-slot={slotId} />
    </aside>
  );
}

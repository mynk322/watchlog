"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";

export function AdSenseUnit({ client, slotId }: { client: string; slotId: string }) {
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
    <>
      <Script src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
        crossOrigin="anonymous" />
      <ins className="adsbygoogle" data-ad-client={client} data-ad-slot={slotId} />
    </>
  );
}

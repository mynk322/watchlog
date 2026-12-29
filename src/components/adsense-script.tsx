"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";
import { readStoredAdConsent, useAdConsent } from "@/lib/ad-consent";

export function AdSenseScript({ client }: { client: string }) {
  const consent = useAdConsent();
  const started = useRef(false);

  useEffect(() => {
    if (consent === "granted") {
      started.current = true;
    } else if (consent !== undefined && started.current && readStoredAdConsent() !== "granted") {
      // Unmounting next/script does not stop code that has already executed.
      window.location.reload();
    }
  }, [consent]);

  if (consent !== "granted") return null;
  return <Script
    src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`}
    strategy="afterInteractive"
    crossOrigin="anonymous"
  />;
}

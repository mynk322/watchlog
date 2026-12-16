"use client";

import { useEffect, useState } from "react";
import { DAY_MS, isDiscoveryDay } from "./discovery-day";

// Never infer a new drop from the device's date or timezone. The home shelf and
// daily drop move together only after the server confirms the UTC day.
export function useDiscoveryDay(initialDay: string) {
  const [day, setDay] = useState(initialDay);
  useEffect(() => {
    let stopped = false;
    let pending = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function refresh() {
      if (pending || stopped || document.visibilityState !== "visible") return;
      pending = true;
      clearTimeout(timer);
      let delay = 60_000;
      try {
        const response = await fetch("/api/discovery/day", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]) });
        const data = response.ok ? await response.json() : null;
        if (!stopped && document.visibilityState === "visible" && isDiscoveryDay(data?.day) && Number.isFinite(data.nextDropIn) && data.nextDropIn > 0 && data.nextDropIn <= DAY_MS) {
          setDay(current => data.day > current ? data.day : current);
          delay = Math.min(60_000, data.nextDropIn + 100);
        }
      } catch { /* Keep the last confirmed drop offline; retry without inventing a visit. */ }
      finally {
        pending = false;
        if (!stopped) timer = setTimeout(refresh, delay);
      }
    }
    const resume = () => { if (document.visibilityState === "visible") void refresh(); };
    void refresh();
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [initialDay]);
  return day;
}

"use client";

import { useEffect, useState } from "react";
import { DAY_MS, isDiscoveryDay } from "./discovery-day";

// Never infer a new drop from the device's date or timezone. The home shelf and
// daily drop move together only after the server confirms the UTC day.
export function useDiscoveryDay(initialDay: string) {
  const [clock, setClock] = useState({ day: initialDay, confirmed: false });
  useEffect(() => {
    let stopped = false;
    let pending = false;
    let visibilityEpoch = 0;
    let timer: ReturnType<typeof setTimeout>;
    let activeRequest: AbortController | undefined;
    async function refresh() {
      if (pending || stopped || document.visibilityState !== "visible") return;
      pending = true;
      const requestEpoch = visibilityEpoch;
      clearTimeout(timer);
      const controller = new AbortController();
      activeRequest = controller;
      const timeout = setTimeout(() => controller.abort(), 10_000);
      let delay = 60_000;
      try {
        const response = await fetch("/api/discovery/day", { cache: "no-store", signal: controller.signal });
        const data = response.ok ? await response.json() : null;
        if (!stopped && requestEpoch === visibilityEpoch && document.visibilityState === "visible" && isDiscoveryDay(data?.day) && Number.isFinite(data.nextDropIn) && data.nextDropIn > 0 && data.nextDropIn <= DAY_MS) {
          setClock(current => ({ day: data.day > current.day ? data.day : current.day, confirmed: true }));
          delay = Math.min(60_000, data.nextDropIn + 100);
        }
      } catch { /* Keep the last confirmed drop offline; retry without inventing a visit. */ }
      finally {
        clearTimeout(timeout);
        pending = false;
        if (!stopped) timer = setTimeout(refresh, requestEpoch !== visibilityEpoch && document.visibilityState === "visible" ? 0 : delay);
      }
    }
    const resume = () => {
      if (document.visibilityState === "visible") void refresh();
      else {
        visibilityEpoch++;
        setClock(current => current.confirmed ? { ...current, confirmed: false } : current);
      }
    };
    void refresh();
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      clearTimeout(timer);
      activeRequest?.abort();
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [initialDay]);
  return clock;
}

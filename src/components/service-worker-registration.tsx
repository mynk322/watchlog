"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";
import { trackGuestOfflineWatchlist } from "@/lib/discovery-store";
import { setActiveOfflineScope } from "@/lib/offline-cache";

function AccountOfflineScope() {
  const { isLoaded, userId } = useAuth();
  useEffect(() => {
    if (isLoaded) setActiveOfflineScope(userId ?? undefined);
  }, [isLoaded, userId]);
  return null;
}

export function ServiceWorkerRegistration({ authEnabled }: { authEnabled: boolean }) {
  useEffect(trackGuestOfflineWatchlist, []);

  useEffect(() => {
    if (!authEnabled) setActiveOfflineScope();
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, [authEnabled]);

  return authEnabled ? <AccountOfflineScope /> : null;
}

// Device-local only: never tied to an account and never sent to the server.
export const INSTALL_OFFER_KEY = "watchlog:install-offer:v1";
export const INSTALL_SWIPE_EVENT = "watchlog:install-swipe";
export const MIN_INSTALL_SWIPES = 5;
export interface InstallHistory { swipeCount: number; offered: boolean }

export function recordInstallSwipe(history: InstallHistory): InstallHistory {
  return { ...history, swipeCount: Math.min(history.swipeCount + 1, MIN_INSTALL_SWIPES) };
}

export function readInstallHistory(raw: string | null): InstallHistory {
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      swipeCount: Number.isSafeInteger(value?.swipeCount) && value.swipeCount > 0 ? Math.min(value.swipeCount, MIN_INSTALL_SWIPES) : 0,
      offered: value?.offered === true,
    };
  } catch { return { swipeCount: 0, offered: false }; }
}

export function canOfferInstall(history: InstallHistory) {
  return !history.offered && history.swipeCount >= MIN_INSTALL_SWIPES;
}

export function isIosSafari(userAgent: string, platform: string, touchPoints: number) {
  return (/iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && touchPoints > 1))
    && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
}

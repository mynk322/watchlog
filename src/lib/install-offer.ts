// Device-local only: never tied to an account and never sent to the server.
export const INSTALL_OFFER_KEY = "watchlog:install-offer:v1";
export interface InstallHistory { lastVisitDay: string; returning: boolean; offered: boolean }
export interface InstallEngagement { ratingCount: number; interacted: boolean }

export function updateInstallEngagement(current: InstallEngagement, ratingCount: number, rated = false): InstallEngagement {
  return { ratingCount, interacted: current.interacted || rated };
}

export function readInstallHistory(raw: string | null): InstallHistory {
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      lastVisitDay: typeof value?.lastVisitDay === "string" ? value.lastVisitDay : "",
      returning: value?.returning === true,
      offered: value?.offered === true,
    };
  } catch { return { lastVisitDay: "", returning: false, offered: false }; }
}

export function visitInstallHistory(history: InstallHistory, day: string): InstallHistory {
  return { ...history, lastVisitDay: day, returning: history.returning || (!!history.lastVisitDay && history.lastVisitDay !== day) };
}

export function canOfferInstall(history: InstallHistory, ratingCount: number, interacted: boolean) {
  return !history.offered && (history.returning || (interacted && ratingCount >= 3));
}

export function isIosSafari(userAgent: string, platform: string, touchPoints: number) {
  return (/iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && touchPoints > 1))
    && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
}

import { useSyncExternalStore } from "react";

export type AdConsent = "granted" | "denied";
export const AD_CONSENT_KEY = "watchlog:ad-consent";
export const OPEN_AD_PREFERENCES_EVENT = "watchlog:open-ad-preferences";
const changedEvent = "watchlog:ad-consent-changed";
let unsavedChoice: AdConsent | null = null;

export function readStoredAdConsent(): AdConsent | null {
  try {
    const value = window.localStorage.getItem(AD_CONSENT_KEY);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function readAdConsent(): AdConsent | null {
  return unsavedChoice ?? readStoredAdConsent();
}

export function setAdConsent(choice: AdConsent) {
  try {
    window.localStorage.setItem(AD_CONSENT_KEY, choice);
    unsavedChoice = null;
  } catch {
    unsavedChoice = choice;
  }
  window.dispatchEvent(new Event(changedEvent));
}

export function openAdPreferences() {
  window.dispatchEvent(new Event(OPEN_AD_PREFERENCES_EVENT));
}

function subscribe(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === AD_CONSENT_KEY || event.key === null) onChange();
  }
  window.addEventListener(changedEvent, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(changedEvent, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAdConsent() {
  return useSyncExternalStore(subscribe, readAdConsent, () => undefined);
}

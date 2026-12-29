import { afterEach, expect, it, vi } from "vitest";
import { AD_CONSENT_KEY, OPEN_AD_PREFERENCES_EVENT, openAdPreferences, readAdConsent, readStoredAdConsent, setAdConsent } from "./ad-consent";

function mockBrowser() {
  const data = new Map<string, string>();
  const localStorage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
  };
  const browser = Object.assign(new EventTarget(), { localStorage });
  vi.stubGlobal("window", browser);
  return browser;
}

afterEach(() => vi.unstubAllGlobals());

it("defaults to no choice and ignores invalid storage values", () => {
  const { localStorage } = mockBrowser();
  expect(readAdConsent()).toBeNull();
  localStorage.setItem(AD_CONSENT_KEY, "invalid");
  expect(readAdConsent()).toBeNull();
});

it("persists choices and dispatches the preferences event", () => {
  const browser = mockBrowser();
  const opened = vi.fn();
  browser.addEventListener(OPEN_AD_PREFERENCES_EVENT, opened);
  openAdPreferences();
  expect(opened).toHaveBeenCalledOnce();
  setAdConsent("granted");
  expect(readStoredAdConsent()).toBe("granted");
  setAdConsent("denied");
  expect(readAdConsent()).toBe("denied");
  expect(readStoredAdConsent()).toBe("denied");
});

it("honors the current tab’s choice with storage blocked", () => {
  const { localStorage } = mockBrowser();
  function blocked(): never { throw new Error("Storage blocked"); }
  localStorage.getItem.mockImplementationOnce(blocked).mockImplementationOnce(blocked);
  localStorage.setItem.mockImplementationOnce(blocked);
  expect(readAdConsent()).toBeNull();
  setAdConsent("denied");
  expect(readAdConsent()).toBe("denied");
  expect(readStoredAdConsent()).toBeNull();
  setAdConsent("denied");
});

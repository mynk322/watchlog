import { afterEach, expect, it, vi } from "vitest";
import { AD_CONSENT_KEY, readAdConsent, setAdConsent } from "@/lib/ad-consent";
import { AdSenseScript } from "./adsense-script";

const started = vi.hoisted(() => ({ current: false }));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useRef: () => started,
  useEffect: (effect: () => void) => effect(),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));

vi.mock("next/script", () => ({ default: () => null }));

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])("reloads after revocation only when denial persists (blocked: %s)", (blocked) => {
  started.current = false;
  const reload = vi.fn();
  const values = new Map<string, string>();
  const browser = Object.assign(new EventTarget(), {
    localStorage: {
      getItem(key: string) {
        if (blocked) throw new Error("Storage blocked");
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        if (blocked) throw new Error("Storage blocked");
        values.set(key, value);
      },
    },
    location: { reload },
  });
  vi.stubGlobal("window", browser);
  const render = () => AdSenseScript({ client: "ca-pub-123456" });

  setAdConsent("granted");
  expect(render()).not.toBeNull();
  expect(reload).not.toHaveBeenCalled();

  setAdConsent("denied");
  expect(render()).toBeNull();
  expect(readAdConsent()).toBe("denied");
  expect(values.get(AD_CONSENT_KEY)).toBe(blocked ? undefined : "denied");
  expect(reload).toHaveBeenCalledTimes(blocked ? 0 : 1);
});

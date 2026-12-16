import { describe, expect, it } from "vitest";
import { canOfferInstall, isIosSafari, readInstallHistory, updateInstallEngagement, visitInstallHistory } from "./install-offer";
import manifest from "@/app/manifest";
import { readFileSync } from "node:fs";

const fresh = () => readInstallHistory(null);
describe("quiet installation eligibility", () => {
  it("does not offer on first load, even with an existing taste profile", () => {
    expect(canOfferInstall(fresh(), 20, false)).toBe(false);
    expect(canOfferInstall(fresh(), 2, true)).toBe(false);
    expect(canOfferInstall(fresh(), 3, true)).toBe(true);
  });
  it("counts distinct UTC visit days, not refreshes or route changes", () => {
    const first = visitInstallHistory(fresh(), "2026-12-16");
    expect(canOfferInstall(visitInstallHistory(first, "2026-12-16"), 0, false)).toBe(false);
    const second = visitInstallHistory(first, "2026-12-17");
    expect(canOfferInstall(second, 0, false)).toBe(true);
    expect(canOfferInstall(visitInstallHistory(second, "2026-12-17"), 0, false)).toBe(true);
  });
  it("never repeats an offer, even after more ratings or later visits", () => {
    const offered = { ...fresh(), offered: true };
    expect(canOfferInstall(visitInstallHistory(offered, "2026-12-17"), 50, true)).toBe(false);
    expect(readInstallHistory(JSON.stringify(offered)).offered).toBe(true);
  });
  it("preserves a real rating across navigation but cancels eligibility after undo", () => {
    const existing = updateInstallEngagement({ ratingCount: 0, interacted: false }, 3);
    expect(canOfferInstall(fresh(), existing.ratingCount, existing.interacted)).toBe(false);
    const rated = updateInstallEngagement(existing, 4, true);
    const navigated = updateInstallEngagement(rated, 4);
    expect(canOfferInstall(fresh(), navigated.ratingCount, navigated.interacted)).toBe(true);
    const undone = updateInstallEngagement(navigated, 2);
    expect(canOfferInstall(fresh(), undone.ratingCount, undone.interacted)).toBe(false);
  });
  it("recovers safely from corrupt or unexpected browser storage", () => {
    expect(readInstallHistory("oops")).toEqual(fresh());
    expect(readInstallHistory('{"offered":"false","returning":1}')).toEqual(fresh());
  });
  it("offers Safari instructions for iPhone and desktop-mode iPad only", () => {
    expect(isIosSafari("iPhone Version/18 Mobile Safari/605", "iPhone", 5)).toBe(true);
    expect(isIosSafari("Macintosh Version/18 Safari/605", "MacIntel", 5)).toBe(true);
    expect(isIosSafari("Macintosh Version/18 Safari/605", "MacIntel", 0)).toBe(false);
    expect(isIosSafari("iPhone CriOS/140 Mobile Safari/605", "iPhone", 5)).toBe(false);
    expect(isIosSafari("iPhone FxiOS/140 Mobile Safari/605", "iPhone", 5)).toBe(false);
  });
});

describe("installable app identity", () => {
  it("ships real correctly sized PNG icons, including a separate maskable icon", () => {
    const app = manifest();
    expect(app).toMatchObject({ name: "Watchlog", short_name: "Watchlog", id: "/", start_url: "/", scope: "/", display: "standalone" });
    expect(app.icons?.map(icon => [icon.sizes, icon.purpose])).toEqual([["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]]);
    for (const icon of app.icons ?? []) {
      const png = readFileSync(`${process.cwd()}/public${icon.src}`);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });
});

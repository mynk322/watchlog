import { describe, expect, it } from "vitest";
import { canOfferInstall, isIosSafari, readInstallHistory, recordInstallSwipe } from "./install-offer";
import manifest from "@/app/manifest";
import { readFileSync } from "node:fs";

const fresh = () => readInstallHistory(null);
describe("quiet installation eligibility", () => {
  it("does not offer on first load or return without swipes", () => {
    expect(canOfferInstall(fresh())).toBe(false);
    expect(canOfferInstall(readInstallHistory('{"returning":true}'))).toBe(false);
  });
  it("offers only after the fifth completed swipe and remembers progress", () => {
    let history = fresh();
    for (let i = 0; i < 4; i++) history = recordInstallSwipe(history);
    expect(canOfferInstall(history)).toBe(false);
    const reopened = readInstallHistory(JSON.stringify(history));
    expect(canOfferInstall(reopened)).toBe(false);
    const fifth = recordInstallSwipe(reopened);
    expect(canOfferInstall(fifth)).toBe(true);
    expect(canOfferInstall(recordInstallSwipe(fifth))).toBe(true);
  });
  it("never repeats a dismissed offer, even after more swipes or later visits", () => {
    const offered = readInstallHistory('{"swipeCount":5,"offered":true}');
    expect(canOfferInstall(recordInstallSwipe(offered))).toBe(false);
    expect(readInstallHistory(JSON.stringify(offered)).offered).toBe(true);
  });
  it("recovers safely from corrupt or unexpected browser storage", () => {
    expect(readInstallHistory("oops")).toEqual(fresh());
    expect(readInstallHistory('{"offered":"false","returning":1}')).toEqual(fresh());
    expect(readInstallHistory('{"swipeCount":"5"}')).toEqual(fresh());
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
    expect(app.categories).toEqual(["entertainment", "lifestyle"]);
    expect(app.shortcuts?.map(shortcut => shortcut.url)).toEqual(["/", "/swipe", "/library"]);
    expect(app.icons?.map(icon => [icon.sizes, icon.purpose])).toEqual([["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]]);
    for (const icon of app.icons ?? []) {
      const png = readFileSync(`${process.cwd()}/public${icon.src}`);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  });
});

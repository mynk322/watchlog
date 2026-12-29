import { afterEach, describe, expect, it, vi } from "vitest";
import { movieKey } from "./discovery-types";
import { STARTER_CATALOG } from "./starter-catalog";
import { getWeekendPlan, getWeekendServerSnapshot, setWeekendSlot, subscribeWeekend, upcomingFriday, weekendPackCalendar, weekendRadar, weekendSlotDate, writeWeekendPlan } from "./weekend-plan";
import type { WatchAvailability } from "./watch-providers";

const [first, second, third] = STARTER_CATALOG;
const emptyOffers: WatchAvailability = { status: "available", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };

afterEach(() => vi.unstubAllGlobals());

describe("weekend slots", () => {
  it("moves or swaps scheduled picks and clears a slot without affecting other picks", () => {
    const original = { fri: movieKey(first), sun: movieKey(second) };
    expect(setWeekendSlot(original, "sat", movieKey(first))).toEqual({ sat: movieKey(first), sun: movieKey(second) });
    expect(setWeekendSlot(original, "fri", movieKey(second))).toEqual({ fri: movieKey(second), sun: movieKey(first) });
    expect(setWeekendSlot(original, "fri")).toEqual({ sun: movieKey(second) });
    expect(setWeekendSlot({}, "fri", movieKey(first))).toEqual({ fri: movieKey(first) });
    expect(original.fri).toBe(movieKey(first));
  });

  it("isolates guest and account picks, keeps snapshots stable and notifies the affected scope", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
    const update = vi.fn();
    const stop = subscribeWeekend(update, "alice");
    const plan = { fri: movieKey(first) };
    writeWeekendPlan(plan, "alice");
    expect(getWeekendPlan("alice")).toEqual(plan);
    expect(getWeekendPlan("alice")).toBe(getWeekendPlan("alice"));
    expect(getWeekendPlan("bob")).toBe(getWeekendServerSnapshot());
    writeWeekendPlan({ sun: movieKey(second) });
    expect(getWeekendPlan()).toEqual({ sun: movieKey(second) });
    expect(update).toHaveBeenCalledTimes(1);
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "watchlog:weekend:v1:account:alice" }));
    expect(update).toHaveBeenCalledTimes(2);
    stop();
    writeWeekendPlan({}, "alice");
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("ignores broken or unsupported saved data without claiming failed writes succeeded", () => {
    vi.stubGlobal("window", new EventTarget());
    const getItem = vi.fn().mockReturnValueOnce("{bad").mockReturnValue('{"fri":"42:MOVIE","sat":"0:MOVIE","sun":"42:TV"}');
    vi.stubGlobal("localStorage", { getItem, setItem: () => { throw new Error("Storage full"); } });
    expect(getWeekendPlan()).toBe(getWeekendServerSnapshot());
    expect(getWeekendPlan()).toEqual({ fri: "42:MOVIE" });
    expect(() => writeWeekendPlan({})).toThrow("Storage full");
    getItem.mockImplementation(() => { throw new Error("Storage blocked"); });
    expect(getWeekendPlan()).toBe(getWeekendServerSnapshot());
  });

  it("uses the next full weekend and local 19:30 dates through a month boundary", () => {
    const friday = upcomingFriday(new Date(2026, 0, 30, 19, 29));
    expect(weekendSlotDate(friday, "fri")).toEqual(new Date(2026, 0, 30, 19, 30));
    expect(weekendSlotDate(friday, "sat")).toEqual(new Date(2026, 0, 31, 19, 30));
    expect(weekendSlotDate(friday, "sun")).toEqual(new Date(2026, 1, 1, 19, 30));
    expect(upcomingFriday(new Date(2026, 0, 30, 19, 30))).toEqual(new Date(2026, 1, 6, 19, 30));
    expect(upcomingFriday(new Date(2026, 1, 1, 10))).toEqual(new Date(2026, 1, 6, 19, 30));
  });
});

describe("streaming radar", () => {
  it("only reports confirmed included offers matching the chosen services, collapsing variants", () => {
    const netflix = { id: 8, name: "Netflix" };
    const variant = { id: 1796, name: "Netflix Standard with Ads" };
    const availability = {
      [movieKey(first)]: { ...emptyOffers, free: [{ id: 20, name: "Other" }], subscription: [netflix], ads: [variant] },
      [movieKey(second)]: { ...emptyOffers, rent: [netflix], buy: [netflix] },
      [movieKey(third)]: { ...emptyOffers, status: "unavailable" as const, subscription: [netflix] },
    };
    expect(weekendRadar([first, second, third], availability, [8], [netflix])).toEqual([{ movie: first, providers: [netflix] }]);
    expect(weekendRadar([first], { [movieKey(first)]: { ...emptyOffers, ads: [variant] } }, [8], [netflix])).toEqual([{ movie: first, providers: [{ ...variant, name: "Netflix" }] }]);
    expect(weekendRadar([first], availability, [], [netflix])).toEqual([]);
    expect(weekendRadar([first], {}, [8], [netflix])).toEqual([]);
    expect(weekendRadar([], availability, [8], [netflix])).toEqual([]);
  });
});

describe("weekend calendar pack", () => {
  const friday = new Date(2026, 2, 6, 19, 30);
  const stamp = new Date("2026-03-05T12:00:00Z");
  const base = "https://watchlog.example/";
  const timestamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

  it("exports three ordered events in a single envelope with distinct stable IDs, reminders, and links", () => {
    const films = { sun: third, sat: { ...second, runtime: null }, fri: { ...first, runtime: 85 } };
    const pack = weekendPackCalendar(films, friday, base, "GB", stamp)!;
    expect(pack.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(pack.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(pack.match(/TRIGGER:-PT30M/g)).toHaveLength(3);
    expect(pack.match(/DTSTAMP:20260305T120000Z/g)).toHaveLength(3);
    const unfolded = pack.replace(/\r\n /g, "");
    const ids = unfolded.match(/^UID:.+$/gm);
    expect(new Set(ids).size).toBe(3);
    expect(weekendPackCalendar(films, friday, base, "GB", new Date())!.replace(/\r\n /g, "").match(/^UID:.+$/gm)).toEqual(ids);
    expect(unfolded.match(/^DTSTART:.+$/gm)).toEqual([6, 7, 8].map(day => `DTSTART:${timestamp(new Date(2026, 2, day, 19, 30))}`));
    expect(unfolded).toContain(`DTEND:${timestamp(new Date(2026, 2, 6, 20, 55))}`);
    expect(unfolded).toContain(`DTEND:${timestamp(new Date(2026, 2, 7, 21, 30))}`);
    expect(unfolded).toContain(`URL:${base}?film=${first.tmdbId}%3AMOVIE`);
    expect(unfolded).toContain("?locale=GB");
    expect(pack.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("folds multibyte text without losing RFC escapes and skips empty slots", () => {
    const movie = { ...first, title: "É🎥".repeat(44) + ",;\\\nNext" };
    const pack = weekendPackCalendar({ sun: movie }, friday, base, "IN", stamp)!;
    expect(pack.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(pack.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(pack.replace(/\r\n /g, "")).toContain("SUMMARY:Movie night: " + "É🎥".repeat(44) + "\\,\\;\\\\\\nNext");
    expect(weekendPackCalendar({}, friday, base, "IN", stamp)).toBeNull();
  });
});

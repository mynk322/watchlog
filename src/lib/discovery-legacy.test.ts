import { beforeEach, expect, it, vi } from "vitest";
vi.mock("./ghost-watchlist", () => ({ getGhostItems: vi.fn(), removeGhostItem: vi.fn() }));
vi.mock("./discovery-store", () => ({ getTasteSnapshot: vi.fn(), recordTaste: vi.fn() }));
import { getGhostItems, removeGhostItem } from "./ghost-watchlist";
import { getTasteSnapshot, recordTaste } from "./discovery-store";
import { importLegacyGuest } from "./discovery-legacy";
const item = { tmdbId: 999999, mediaType: "MOVIE" as const, title: "An off-catalogue film", posterUrl: null, status: "WATCHLIST" as const, addedAt: "2026-12-01" };
beforeEach(() => { vi.clearAllMocks(); vi.mocked(getGhostItems).mockReturnValue([item]); vi.mocked(getTasteSnapshot).mockReturnValue([]); });
it("keeps off-catalogue titles and consumes the old row so removal survives navigation", () => {
  importLegacyGuest([]);
  expect(recordTaste).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: item.tmdbId, title: item.title, genres: [] }), "save");
  expect(removeGhostItem).toHaveBeenCalledWith(item.tmdbId, "MOVIE");
});
it("keeps the original row if the richer store cannot be written", () => {
  vi.mocked(recordTaste).mockImplementationOnce(() => { throw new Error("Storage full"); });
  expect(() => importLegacyGuest([])).toThrow();
  expect(removeGhostItem).not.toHaveBeenCalled();
});

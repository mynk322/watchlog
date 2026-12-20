import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUSTOM_LIST_PRESETS,
  getCustomListsSnapshot,
  MAX_LOCAL_LISTS,
  presetMovies,
  removeCustomList,
  upsertCustomList,
} from "./custom-lists";
import { STARTER_CATALOG } from "./starter-catalog";

function mockBrowserStorage() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<EventListener>>();
  const localStorageMock = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
  const windowMock = {
    addEventListener: (event: string, fn: EventListener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    removeEventListener: (event: string, fn: EventListener) => {
      listeners.get(event)?.delete(fn);
    },
    dispatchEvent: (event: Event) => {
      listeners.get(event.type)?.forEach((fn) => fn(event));
      return true;
    },
  };
  vi.stubGlobal("localStorage", localStorageMock);
  vi.stubGlobal("window", windowMock);
}

describe("custom-lists store", () => {
  beforeEach(() => {
    mockBrowserStorage();
  });

  it("provides themed presets backed by starter catalog films", () => {
    expect(CUSTOM_LIST_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const preset of CUSTOM_LIST_PRESETS) {
      const movies = presetMovies(preset);
      expect(movies.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("creates, updates, and deletes custom lists in localStorage", () => {
    expect(getCustomListsSnapshot()).toEqual([]);

    const created = upsertCustomList({
      name: "Rainy Sunday Thrillers",
      description: "Moody picks",
      movies: STARTER_CATALOG.slice(0, 3),
    });
    expect(created).not.toBeNull();
    expect(getCustomListsSnapshot()).toHaveLength(1);
    expect(getCustomListsSnapshot()[0].name).toBe("Rainy Sunday Thrillers");

    const updated = upsertCustomList({
      id: created!.id,
      name: "Rainy Sunday Thrillers Vol. 2",
      description: "Even moodier",
      movies: STARTER_CATALOG.slice(0, 4),
    });
    expect(updated?.id).toBe(created!.id);
    expect(getCustomListsSnapshot()).toHaveLength(1);
    expect(getCustomListsSnapshot()[0].movies).toHaveLength(4);

    removeCustomList(created!.id);
    expect(getCustomListsSnapshot()).toEqual([]);
  });

  it("rejects empty name or empty movie list", () => {
    expect(upsertCustomList({ name: "  ", movies: STARTER_CATALOG.slice(0, 1) })).toBeNull();
    expect(upsertCustomList({ name: "No Films", movies: [] })).toBeNull();
  });

  it("refuses creating a new list at MAX_LOCAL_LISTS without deleting existing lists, while allowing edits", () => {
    const first = upsertCustomList({ name: "List 1", movies: STARTER_CATALOG.slice(0, 1) });
    expect(first).not.toBeNull();
    for (let i = 2; i <= MAX_LOCAL_LISTS; i++) {
      expect(upsertCustomList({ name: `List ${i}`, movies: STARTER_CATALOG.slice(0, 1) })).not.toBeNull();
    }
    expect(getCustomListsSnapshot()).toHaveLength(MAX_LOCAL_LISTS);

    const overflow = upsertCustomList({ name: "List 31", movies: STARTER_CATALOG.slice(0, 1) });
    expect(overflow).toBeNull();
    expect(getCustomListsSnapshot()).toHaveLength(MAX_LOCAL_LISTS);
    expect(getCustomListsSnapshot().some((l) => l.id === first!.id)).toBe(true);

    const edited = upsertCustomList({ id: first!.id, name: "List 1 Edited", movies: STARTER_CATALOG.slice(0, 2) });
    expect(edited?.name).toBe("List 1 Edited");
    expect(getCustomListsSnapshot()).toHaveLength(MAX_LOCAL_LISTS);
  });
});

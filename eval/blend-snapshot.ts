import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { DiscoveryMovie, TasteEntry } from "@/lib/discovery-types";

export const BLEND_MODES = ["warm", "cold", "temporal", "temporal-cold"] as const;
export const BLEND_DIR = "eval/.data/blend-v1";
export type BlendMode = typeof BLEND_MODES[number];
export type BlendSplit = "tune" | "validation";
export type BlendRow = {
  id: string;
  dominantGenre: string;
  heldOut: number[];
  catalog: DiscoveryMovie[];
  entries: TasteEntry[];
  shipped: number[];
  popular: number[];
};
export type BlendSnapshot = {
  day: string;
  keywords: Record<string, string[]>;
  rows: BlendRow[];
};

export function blendSplit(users: { id: string; genres: string[] }[]) {
  const hash = (id: string) => createHash("sha256").update(`watchlog-blend-v1:${id}`).digest("hex");
  const sorted = users.map((user) => ({ ...user, hash: hash(user.id) }))
    .sort((a, b) => (a.genres[0] ?? "").localeCompare(b.genres[0] ?? "") || a.hash.localeCompare(b.hash));
  return {
    tune: sorted.filter((_, i) => i % 2 === 0).map(({ id }) => id),
    validation: sorted.filter((_, i) => i % 2 === 1).map(({ id }) => id),
  };
}

export async function writeBlendSnapshots(mode: string, splits: ReturnType<typeof blendSplit>, snapshot: BlendSnapshot) {
  if (!(BLEND_MODES as readonly string[]).includes(mode)) throw new Error("Invalid blend replay mode");
  await mkdir(BLEND_DIR, { recursive: true });
  await Promise.all((["tune", "validation"] as const).map(async (split) => {
    const rowsById = new Map(snapshot.rows.map((row) => [row.id, row]));
    const rows = splits[split].map((id) => {
      const row = rowsById.get(id);
      if (!row) throw new Error("Blend cohort differs from the replay cohort");
      return row;
    });
    await writeFile(`${BLEND_DIR}/${split}-${mode}.json`, JSON.stringify({ ...snapshot, rows }));
  }));
}

export async function readBlendSnapshots(split: BlendSplit) {
  const data = await Promise.all(BLEND_MODES.map(async (mode) =>
    JSON.parse(await readFile(`${BLEND_DIR}/${split}-${mode}.json`, "utf8")) as BlendSnapshot));
  const ids = data[0].rows.map(({ id }) => id);
  if (ids.length !== 100 || new Set(ids).size !== 100 || data.some(({ rows, day }) =>
    day !== data[0].day || rows.length !== ids.length || rows.some(({ id }, index) => id !== ids[index]))) {
    throw new Error("Blend snapshots are not aligned to the same 100 accounts");
  }
  return Object.fromEntries(BLEND_MODES.map((mode, i) => [mode, data[i]])) as Record<BlendMode, BlendSnapshot>;
}

import { expect, test } from "@playwright/test";
import { STARTER_CATALOG } from "../src/lib/starter-catalog";

test("guest daily picks are saved independently before runtime lookups finish", async ({ page }) => {
  const day = new Date().toISOString().slice(0, 10);
  const picks = [1, 2].map(n => ({
    ...STARTER_CATALOG[0], tmdbId: 2_100_000_000 + n, title: `Runtime test film ${n}`,
    releaseDate: "2014-11-07", voteCount: 1000, runtime: null, posterUrl: null, backdropUrl: null,
  }));
  await page.addInitScript(drop => localStorage.setItem("watchlog:daily-drop:v1", JSON.stringify(drop)), {
    day, picks, days: [day],
  });
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/discovery/runtime?*", async route => {
    await blocked;
    await route.fulfill({ json: { runtime: 105 } }).catch(() => {});
  });
  try {
    await page.goto("/");
    for (const movie of picks) {
      const started = page.waitForRequest(request => request.url().endsWith(`/api/discovery/runtime?id=${movie.tmdbId}`));
      await page.getByRole("button", { name: `Save daily pick ${movie.title}` }).click();
      await started;
      await expect(page.getByRole("button", { name: `${movie.title}: Saved` })).toBeVisible();
    }
    await page.reload();
    for (const movie of picks) {
      await expect(page.getByRole("button", { name: `${movie.title}: Saved` })).toBeVisible();
    }
  } finally {
    release();
  }
});

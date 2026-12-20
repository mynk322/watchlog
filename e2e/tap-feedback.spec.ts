import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("mobile navigation acknowledges a tap before a slow page response", async ({ page }) => {
  await page.goto("/");
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/library?*", async route => {
    if (route.request().headers()["rsc"] === "1") await blocked;
    await route.continue();
  });
  try {
    const library = page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Library" });
    await library.click();
    await expect(library.getByRole("status")).toHaveText("Loading page…");
    // The old page remains usable while the navigation is waiting.
    await expect(page.getByRole("heading", { name: "Less scrolling. More cinema." })).toBeVisible();
    release();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("heading", { name: "Good films. Kept close." })).toBeVisible();
    await expect(library.getByRole("status")).toHaveCount(0);
  } finally { release(); }
});

test("a guest save confirms immediately and is not duplicated by repeated taps", async ({ page }) => {
  await page.goto("/");
  const save = page.locator(".tile-save").first();
  const label = await save.getAttribute("aria-label");
  const title = label!.replace(/^Save /, "");
  await save.dblclick();
  await expect(page.getByRole("status").filter({ hasText: `Saved ${title}` })).toBeVisible();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Library" }).click();
  await expect(page.locator(".library-grid .tile-title").filter({ hasText: title })).toHaveCount(1);
});

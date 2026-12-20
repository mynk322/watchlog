import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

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

for (const pointer of ["mouse", "touch"] as const) test(`a guest save is not duplicated by repeated ${pointer} taps on a shifting shelf`, async ({ page }) => {
  await page.goto("/");
  const save = page.locator(".tile-save").first();
  const label = await save.getAttribute("aria-label");
  const title = label!.replace(/^Save /, "");
  await save.scrollIntoViewIfNeeded();
  const box = (await save.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (pointer === "mouse") await page.mouse.dblclick(x, y);
  else { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); }
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Library" }).click();
  await expect(page.locator(".library-grid .tile-title").filter({ hasText: title })).toHaveCount(1);
  await expect(page.locator(".library-grid .tile-title")).toHaveCount(1);
});

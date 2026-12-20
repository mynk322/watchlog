import { expect, test } from "@playwright/test";

test("a guest can queue an availability retry during Retry-After", async ({ page }) => {
  const now = new Date();
  await page.clock.setFixedTime(now);
  let cooldown = true;
  let titleRequests = 0;
  await page.route("**/api/discovery/providers?*", async route => {
    const titles = new URL(route.request().url()).searchParams.get("titles");
    if (!titles) {
      await route.fulfill({ json: { status: "available", services: [] } });
      return;
    }
    titleRequests++;
    if (cooldown) {
      await route.fulfill({ status: 429, headers: { "Retry-After": "1" } });
      return;
    }
    const offer = { status: "available", link: null, subscription: [{ id: 8, name: "Netflix" }], free: [], ads: [], rent: [], buy: [] };
    await route.fulfill({ json: { items: Object.fromEntries(titles.split(",").map(title => [title, offer])) } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Meet your next watch" }).click();
  const dialog = page.getByRole("dialog");
  const retry = dialog.getByRole("button", { name: "Retry availability" });
  await expect(retry).toBeEnabled();
  const before = titleRequests;
  await retry.click();
  await expect(dialog.getByRole("status").filter({ hasText: "Waiting to retry availability…" })).toBeVisible();
  await expect(retry).toBeDisabled();
  expect(titleRequests).toBe(before);

  cooldown = false;
  await page.clock.setFixedTime(new Date(now.getTime() + 1000));
  await expect(dialog.getByRole("link", { name: "Netflix" })).toBeVisible();
  await expect(dialog.getByText("Waiting to retry availability…")).toHaveCount(0);
});

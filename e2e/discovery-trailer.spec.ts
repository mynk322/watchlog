import { expect, test } from "@playwright/test";

test("a guest opens a trailer inline only after a tap", async ({ page }) => {
  await page.route("**/api/discovery/details?*", route =>
    route.fulfill({ json: { trailerId: "zSWdZVtXT7E", similar: [] } }));
  await page.route("https://www.youtube-nocookie.com/embed/**", route => route.abort());

  await page.goto("/?film=157336%3AMOVIE&q=Interstellar");
  const dialog = page.getByRole("dialog", { name: "Interstellar" });
  const play = dialog.getByRole("button", { name: "Play trailer" });
  const player = dialog.locator("iframe");
  const fallback = dialog.getByRole("link", { name: "Watch on YouTube" });
  await expect(play).toBeVisible();
  await expect(player).toHaveCount(0);
  await expect(fallback).toHaveCount(0);
  await play.click();
  await expect(player).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/zSWdZVtXT7E?autoplay=1&playsinline=1");
  await expect(fallback).toBeVisible();
  await expect(fallback).toHaveAttribute("href", "https://www.youtube.com/watch?v=zSWdZVtXT7E");
  await expect(fallback).toHaveAttribute("target", "_blank");
  await expect(fallback).toHaveAttribute("rel", /\bnoopener\b/);
  await dialog.getByRole("button", { name: "Close trailer" }).click();
  await expect(player).toHaveCount(0);
  await expect(fallback).toHaveCount(0);
});

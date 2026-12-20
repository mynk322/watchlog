import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { STARTER_CATALOG } from "../../src/lib/starter-catalog";
import { parseTasteBlend } from "../../src/lib/taste-blend";

const mode = process.env.RUN_TASTE_COMPAT_E2E;
const artifacts = process.env.TASTE_COMPAT_ARTIFACT_DIR;
const favourites = STARTER_CATALOG.slice(0, 5);
test.skip(mode !== "db" && mode !== "preview", "Run against a local guest app; select db or preview mode.");

for (const [width, height] of [[320, 720], [390, 844], [1280, 900]]) {
  test(`two signed-out guests compare their taste at ${width}px`, async ({ browser, baseURL }) => {
    expect(new URL(baseURL!).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    const options = { baseURL, viewport: { width, height }, reducedMotion: "reduce" } as const;
    const recordVideo = artifacts && width === 1280 && mode === "db"
      ? { dir: artifacts, size: { width, height } }
      : undefined;
    const host = await browser.newContext({ ...options, permissions: ["clipboard-read", "clipboard-write"], recordVideo });
    const friend = await browser.newContext({ ...options, recordVideo });
    const sharer = await host.newPage();
    const guest = await friend.newPage();
    async function capture(page: Page, frame: string) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (!artifacts) return;
      await page.locator(".blend-page img").evaluateAll(images => Promise.all(images.map(async image => {
        const poster = image as HTMLImageElement;
        poster.loading = "eager";
        await poster.decode().catch(() => {});
      })));
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: join(artifacts, `${mode}-${width}-${frame}.png`), fullPage: frame !== "share", style: "nextjs-portal { visibility: hidden; }" });
    }
    try {
      await sharer.addInitScript(movies => localStorage.setItem("watchlog:taste:v1", JSON.stringify(movies.map(movie => ({
        movie, action: "love", updatedAt: "2026-12-01T00:00:00.000Z",
      })))), favourites);
      await sharer.goto("/taste");
      await expect(sharer.getByText("films loved", { exact: true }).locator("..").locator("strong")).toHaveText("5");
      await sharer.getByRole("button", { name: "Share my taste" }).click();
      await sharer.getByRole("button", { name: "Copy taste link" }).click();
      await expect(sharer.getByText("Taste link copied.")).toBeVisible();
      const copied = await sharer.evaluate(() => navigator.clipboard.readText());
      expect(copied).toMatch(/^https:\/\/watchlog\.mynk322\.in\/taste\/blend#taste=[\w-]+$/);
      const invite = new URL(copied);
      expect(parseTasteBlend(invite.hash)?.map(movie => movie.tmdbId)).toEqual(favourites.slice(0, 4).map(movie => movie.tmdbId));
      if (artifacts) await expect(sharer.getByRole("img", { name: /My taste card/ })).toBeVisible();
      await capture(sharer, "share");

      await guest.goto(invite.pathname + invite.hash);
      await expect(guest.getByRole("heading", { name: "Your friend’s Top 4" })).toBeVisible();
      const start = guest.getByRole("button", { name: "Check our movie compatibility" });
      await expect(start).toBeVisible();
      await capture(guest, "invite");
      await start.click();
      await capture(guest, "swipe");
      for (let i = 1; i <= 5; i++) {
        await expect(guest.getByText(`Film ${i} of 5`, { exact: true })).toBeVisible();
        await guest.getByRole("button", { name: i === 5 ? /Haven’t seen it/ : "Loved it" }).click();
      }
      const resultHeading = guest.getByRole("heading", { name: "Here’s your taste match." });
      await expect(resultHeading).toBeFocused();
      expect(await guest.evaluate(() => window.scrollY)).toBe(0);
      await expect(guest.getByText("100%", { exact: true })).toBeVisible();
      await guest.getByRole("button", { name: "Undo last choice" }).click();
      await expect(guest.getByText("Film 5 of 5", { exact: true })).toBeVisible();
      await guest.getByRole("button", { name: /Haven’t seen it/ }).click();
      await expect(resultHeading).toBeFocused();
      await expect(guest.getByText("100%", { exact: true })).toBeVisible();
      expect(await guest.evaluate(() => localStorage.getItem("watchlog:taste:v1"))).toBeNull();
      const picks = guest.getByRole("button", { name: /^Details for / });
      await expect(picks).toHaveCount(3);
      const titles = await picks.locator("h3").allTextContents();
      await capture(guest, "result");

      if (mode === "preview") {
        await expect(guest.getByText("Shared rooms aren’t available here.")).toBeVisible();
        await expect(guest.getByText("Shared polls aren’t available here.")).toBeVisible();
        return;
      }

      await guest.getByRole("button", { name: "Start Swipe Together" }).click();
      await expect(guest.getByText("3 films with confirmed at-home options.", { exact: false })).toBeVisible();
      const roomLink = await guest.getByRole("textbox", { name: "Room link" }).inputValue();
      const room = await guest.request.get(`/api/swipe-rooms/${new URL(roomLink).pathname.split("/").pop()}`);
      expect((await room.json()).films.map((film: { title: string }) => film.title)).toEqual(titles);
      await sharer.goto(roomLink);
      for (const page of [guest, sharer]) {
        await page.getByRole("button", { name: "Join & start swiping" }).click();
        await expect(page.getByRole("heading", { name: titles[0], exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Like", exact: true }).click();
      }
      await expect(guest.getByRole("heading", { name: "It’s a match!" })).toBeVisible();
      await capture(guest, "room");
      await guest.getByRole("button", { name: "Delete room", exact: true }).click();
      await guest.getByRole("button", { name: "Yes, delete room" }).click();
      await expect(guest.getByRole("heading", { name: "Room deleted" })).toBeVisible();

      await guest.goBack();
      // A history navigation may restore the existing client session or remount it.
      const createPoll = guest.getByRole("button", { name: "Create poll link" });
      await expect(start.or(createPoll)).toBeVisible();
      if (await start.isVisible()) {
        await start.click();
        for (let i = 0; i < 5; i++) await guest.getByRole("button", { name: i === 4 ? /Haven’t seen it/ : "Loved it" }).click();
      }
      await createPoll.click();
      const pollLink = await guest.getByRole("textbox", { name: "Share this poll" }).inputValue();
      await sharer.goto(pollLink);
      const pollTitles = sharer.getByRole("listitem").filter({ has: sharer.getByRole("button", { name: /^Upvote / }) }).getByRole("heading");
      await expect(pollTitles).toHaveText(titles);
      await capture(sharer, "poll");
      await guest.getByRole("button", { name: "Delete poll", exact: true }).click();
      await guest.getByRole("button", { name: "Confirm delete" }).click();
      await expect(guest.getByText("This poll was deleted.")).toBeVisible();
    } finally {
      await Promise.all([host.close(), friend.close()]);
      if (recordVideo && artifacts) {
        await Promise.all([
          sharer.video()?.saveAs(join(artifacts, "desktop-sharer.webm")),
          guest.video()?.saveAs(join(artifacts, "desktop-friend.webm")),
        ]);
      }
    }
  });
}

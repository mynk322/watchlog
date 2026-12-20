import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { STARTER_CATALOG } from "../../src/lib/starter-catalog";
import { tasteBlendUrl } from "../../src/lib/taste-blend";

test.skip(process.env.RUN_POLL_E2E !== "1", "Run against a local app with throwaway Postgres and TMDB configuration.");

const films = STARTER_CATALOG.filter(movie => [157336, 27205, 13, 680, 862].includes(movie.tmdbId));

async function screenshot(page: Page, filename: string) {
  const directory = process.env.POLL_ARTIFACT_DIR;
  if (directory) await page.screenshot({ path: join(directory, filename), fullPage: true });
}

async function createPoll(page: Page, title: string) {
  await page.getByLabel("Poll title (optional)").fill(title);
  await page.getByRole("button", { name: "Create poll link" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const link = await page.getByLabel("Share this poll").inputValue();
  expect(link).toMatch(/\/movie-night-poll\/[a-f0-9]{32}$/);
  const choices = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Upvote / }) });
  await expect(choices).not.toHaveCount(0);
  const count = await choices.count();
  expect(count).toBeGreaterThanOrEqual(3);
  expect(count).toBeLessThanOrEqual(5);
  return { link, choices };
}

async function deletePoll(page: Page) {
  await page.getByRole("button", { name: "Delete poll", exact: true }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByText("This poll was deleted.")).toBeVisible();
}

test("two signed-out profiles share a Tonight poll, vote, see the winner and delete it", async ({ browser, baseURL }) => {
  const host = await browser.newContext({ baseURL, viewport: { width: 320, height: 720 }, reducedMotion: "reduce" });
  const guest = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const creator = await host.newPage();
    await creator.addInitScript(saved => localStorage.setItem("watchlog:taste:v1", JSON.stringify(saved)), films.map(movie => ({
      movie, action: "save", updatedAt: "2026-12-01T00:00:00.000Z",
    })));
    await creator.goto("/library");
    await creator.getByRole("button", { name: "Help me choose" }).click();
    await creator.getByLabel("Time for a film").selectOption("90");
    await expect(creator.getByRole("button", { name: "Create poll link" })).toHaveCount(0);
    await creator.getByRole("button", { name: "Close picker" }).click();
    const { link, choices } = await createPoll(creator, "TEST Tonight poll");
    const winnerTitle = await choices.first().getByRole("heading").innerText();
    const otherTitle = await choices.nth(1).getByRole("heading").innerText();
    const viewer = await guest.newPage();
    await viewer.goto(link);
    await expect(viewer.getByRole("button", { name: "Delete poll" })).toHaveCount(0);
    await expect(viewer.getByText("No votes yet.", { exact: false })).toBeVisible();
    await creator.getByRole("button", { name: `Upvote ${winnerTitle}`, exact: true }).click();
    await expect(creator.getByRole("button", { name: `Upvote ${winnerTitle}`, exact: true })).toHaveAttribute("aria-pressed", "true");
    await viewer.getByRole("button", { name: `Upvote ${winnerTitle}`, exact: true }).click();
    const guestUpvote = viewer.getByRole("button", { name: `Upvote ${winnerTitle}`, exact: true });
    await expect(guestUpvote).toHaveText("Upvote 2");
    await guestUpvote.click();
    await expect(guestUpvote).toHaveText("Upvote 1");
    await guestUpvote.click();
    await expect(guestUpvote).toHaveText("Upvote 2");
    const veto = viewer.getByRole("button", { name: `Veto ${otherTitle}`, exact: true });
    await veto.click();
    await expect(veto).toHaveAttribute("aria-pressed", "true");
    const cookie = (await guest.cookies()).find(cookie => cookie.name === "watchlog-poll-voter");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
    await viewer.reload();
    await expect(veto).toHaveAttribute("aria-pressed", "true");
    await creator.getByRole("button", { name: "Refresh votes" }).click();
    await expect(creator.getByRole("button", { name: `Veto ${otherTitle}`, exact: true })).toHaveText("Veto 1");
    for (const [page, width] of [[creator, 320], [viewer, 390]] as const) {
      const winner = page.getByRole("region", { name: "Current winner" });
      await expect(winner.getByRole("heading", { name: winnerTitle })).toBeVisible();
      await expect(winner.getByRole("link", { name: /Where to watch in India/ })).toHaveAttribute("href", /^https:\/\/www\.themoviedb\.org\//);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await screenshot(page, `movie-night-poll-${width}.png`);
    }
    const endpoint = `/api/movie-night-polls/${new URL(link).pathname.split("/").pop()}`;
    const publicResponse = await viewer.request.get(endpoint);
    const payload = await publicResponse.json();
    expect(payload).not.toHaveProperty("deleteToken");
    expect(payload).not.toHaveProperty("deleteTokenHash");
    expect(Date.parse(payload.expiresAt) - Date.now()).toBeGreaterThan(7 * 86_400_000 - 120_000);
    expect((await viewer.request.delete(endpoint, { headers: { Authorization: `Bearer ${"0".repeat(64)}` } })).status()).toBe(404);
    await deletePoll(creator);
    await viewer.reload();
    await expect(viewer.getByText("This poll has expired, was deleted, or doesn’t exist.")).toBeVisible();
  } finally {
    await Promise.all([host.close(), guest.close()]);
  }
});

test("creates a poll from the friend taste match shortlist", async ({ page, baseURL }) => {
  await page.goto(tasteBlendUrl(films.slice(0, 2), baseURL));
  await page.getByRole("button", { name: "Find our taste match" }).click();
  for (let index = 0; index < 3; index++) await page.getByRole("button", { name: "Loved it" }).click();
  await page.getByRole("button", { name: "See our match" }).click();
  await expect(page.getByRole("heading", { name: "Here’s your taste match." })).toBeVisible();
  await createPoll(page, "TEST Taste match poll");
  await deletePoll(page);
});

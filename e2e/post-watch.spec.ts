import { expect, test } from "@playwright/test";
import { STARTER_CATALOG } from "../src/lib/starter-catalog";

const movie = STARTER_CATALOG[0];

test("guests can log a daily pick, save a next-up film, and edit the note in their diary", async ({ page }) => {
  const day = new Date().toISOString().slice(0, 10);
  await page.addInitScript(drop => localStorage.setItem("watchlog:daily-drop:v1", JSON.stringify(drop)), {
    day, days: [day], picks: [{ ...movie, releaseDate: "2014-11-07", voteCount: 1000 }],
  });
  await page.goto("/");
  await page.getByRole("button", { name: `Watched: ${movie.title}` }).click();
  const sheet = page.getByRole("dialog", { name: movie.title, exact: true });
  const note = sheet.getByRole("textbox", { name: /One line to remember/ });
  await note.fill("What a soundtrack.");
  await sheet.getByRole("button", { name: "Loved", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Loved", exact: true })).toHaveAttribute("aria-pressed", "true");
  const next = sheet.getByRole("region", { name: `Because you just loved ${movie.title}` });
  await expect(next.getByRole("listitem")).toHaveCount(3);
  const save = next.getByRole("button", { name: /^Save / }).first();
  const saveLabel = await save.getAttribute("aria-label");
  await save.click();
  await expect(next.getByRole("button", { name: saveLabel!.replace(/^Save /, "Saved ") })).toBeDisabled();
  await expect(next.getByRole("listitem")).toHaveCount(3);

  await sheet.getByRole("link", { name: "View diary" }).click();
  await expect(page).toHaveURL(/\/library\?tab=diary$/);
  await expect(page.getByText("What a soundtrack.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit reaction or note" }).click();
  await expect(note).toHaveValue("What a soundtrack.");
  await note.fill("The soundtrack stayed with me.");
  await sheet.getByRole("button", { name: "Save note" }).click();
  await expect(sheet.getByText("Saved to your diary.", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(page.getByText("The soundtrack stayed with me.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: `View details for ${movie.title}` }).click();
  await expect(sheet.getByRole("heading", { name: "Watched it?" })).toBeVisible();
});

test("a watchlist log can be retried after the browser rejects the write", async ({ page }) => {
  await page.addInitScript(movie => {
    localStorage.setItem("watchlog:taste:v1", JSON.stringify([{ movie, action: "save", updatedAt: "2024-01-01" }]));
    const setItem = Storage.prototype.setItem;
    let rejectNext = true;
    Storage.prototype.setItem = function(key, value) {
      if (key === "watchlog:taste:v1" && rejectNext) {
        rejectNext = false;
        throw new DOMException("Storage full", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    };
  }, movie);
  await page.goto("/library");
  await page.getByRole("button", { name: "Seen it? Rate it" }).click();
  const sheet = page.getByRole("dialog", { name: movie.title, exact: true });
  const meh = sheet.getByRole("button", { name: "Meh", exact: true });
  await meh.click();
  await expect(sheet.getByRole("status")).toHaveText("Couldn’t save your watch log. Try again.");
  await expect(meh).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.getByRole("region", { name: /Something different after/ })).toHaveCount(0);
  await meh.click();
  await expect(meh).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("region", { name: /Something different after/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByRole("tab", { name: /^Watched/ }).click();
  await page.getByRole("button", { name: `Edit log for ${movie.title}` }).click();
  await expect(meh).toHaveAttribute("aria-pressed", "true");
});

for (const exit of ["Done", "View diary"] as const) {
  test(`${exit} saves a note typed after the reaction, and waits for a successful write`, async ({ page }) => {
    const noteText = "The ending stayed with me.";
    await page.addInitScript(({ movie, noteText }) => {
      localStorage.setItem("watchlog:taste:v1", JSON.stringify([{ movie, action: "save", updatedAt: "2024-01-01" }]));
      const setItem = Storage.prototype.setItem;
      let rejectNote = true;
      Storage.prototype.setItem = function(key, value) {
        if (key === "watchlog:taste:v1" && rejectNote && value.includes(noteText)) {
          rejectNote = false;
          throw new DOMException("Storage full", "QuotaExceededError");
        }
        setItem.call(this, key, value);
      };
    }, { movie, noteText });
    await page.goto("/library");
    await page.getByRole("button", { name: "Seen it? Rate it" }).click();
    const sheet = page.getByRole("dialog", { name: movie.title, exact: true });
    await sheet.getByRole("button", { name: "Loved", exact: true }).click();
    const note = sheet.getByRole("textbox", { name: /One line to remember/ });
    await note.fill(noteText);

    const leave = sheet.getByRole(exit === "Done" ? "button" : "link", { name: exit });
    await leave.click();
    await expect(sheet.getByText("Couldn’t save your watch log. Try again.", { exact: true })).toBeVisible();
    await expect(note).toHaveValue(noteText);
    await expect(page).toHaveURL(/\/library$/);

    await leave.click();
    await expect(sheet).toHaveCount(0);
    if (exit === "Done") await page.getByRole("tab", { name: /^Diary/ }).click();
    await expect(page).toHaveURL(/\/library\?tab=diary$/);
    await expect(page.getByText(noteText, { exact: true })).toBeVisible();
  });
}

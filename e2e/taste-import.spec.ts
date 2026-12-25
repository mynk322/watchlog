import { test, expect } from "@playwright/test";

test("switches between sample and personal CSVs without mixing their ratings", async ({ page }) => {
  await page.goto("/import");
  await page.getByRole("tab", { name: "Import CSV" }).click();
  const sample = page.getByRole("button", { name: "Try Sample Cinephile CSV" });
  const chooser = page.getByLabel("Choose CSV files");
  const personal = {
    name: "personal.csv", mimeType: "text/csv",
    buffer: Buffer.from("Date,Name,Year,Rating\n2024-01-05,Interstellar,2014,1"),
  };
  const personalFile = page.getByRole("button", { name: "Remove personal.csv" });
  const sampleFile = page.getByRole("button", { name: "Remove sample-cinephile-ratings.csv" });

  await chooser.setInputFiles(personal);
  await expect(personalFile).toBeVisible();
  await sample.click();
  await expect(sampleFile).toBeVisible();
  await expect(personalFile).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "8 films matched" })).toBeVisible();

  await chooser.setInputFiles({ name: "empty.csv", mimeType: "text/csv", buffer: Buffer.from("") });
  await expect(page.getByText("The CSV is empty.")).toBeVisible();
  await expect(sampleFile).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Import \d/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Remove empty.csv" }).click();

  await sample.click();
  await expect(sampleFile).toBeVisible();
  await chooser.setInputFiles(personal);
  await expect(personalFile).toBeVisible();
  await expect(sampleFile).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "1 film matched" })).toBeVisible();
  await expect(page.locator(".taste-import-counts dd")).toHaveText(["0", "0", "1", "0"]);
  await page.getByRole("button", { name: "Import 1 film" }).click();
  await expect(page.getByRole("heading", { name: "1 film added to your taste." })).toBeVisible();
});

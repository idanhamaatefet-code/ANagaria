// Catalog comparison (task 11): pick 2-3 models, compare in a table, differences highlighted; WCAG 2.2 AA with the table open.
const { test, expect, axeViolations } = require("./fixtures");

test.beforeEach(async ({ page }) => {
  await page.goto("/catalog.html");
  await page.locator("#results article").first().waitFor();
});

test("בחירה של שני דגמים ופתיחת טבלת השוואה", async ({ page }) => {
  const picks = page.locator("[data-pick]");
  await picks.nth(0).check();
  await expect(page.locator("[data-compare]")).toBeDisabled();  // one model is not a comparison
  await picks.nth(1).check();
  await page.locator("[data-compare]").click();

  await expect(page.getByRole("heading", { name: "השוואת דגמים" })).toBeFocused();
  await expect(page.locator("table.cmp thead th")).toHaveCount(2);
  for (const label of ["מידות", "חומר", "דלתות", "מחיר"]) {
    await expect(page.locator("table.cmp tbody th", { hasText: label })).toHaveCount(1);
  }
  // Every highlighted row also says "שונה" in text, so the difference does not depend on colour.
  const diffRows = page.locator("table.cmp tr.diff");
  expect(await diffRows.count()).toBeGreaterThan(0);
  await expect(diffRows.first().locator(".badge")).toHaveText("שונה");
  expect(await axeViolations(page)).toEqual([]);
});

test("לא ניתן לבחור יותר משלושה דגמים", async ({ page }) => {
  const picks = page.locator("[data-pick]");
  expect(await picks.count()).toBeGreaterThanOrEqual(4);
  for (const i of [0, 1, 2]) await picks.nth(i).check();
  await expect(picks.nth(3)).toBeDisabled();
  await picks.nth(0).uncheck();
  await expect(picks.nth(3)).toBeEnabled();
});

test("הסרת דגם מההשוואה, סגירה וניקוי", async ({ page }) => {
  const picks = page.locator("[data-pick]");
  await picks.nth(0).check();
  await picks.nth(1).check();
  await picks.nth(2).check();
  await page.locator("[data-compare]").click();
  await page.locator("[data-unpick]").first().click();
  await expect(page.locator("table.cmp thead th")).toHaveCount(2);
  await page.locator("[data-compare-close]").click();
  await expect(page.locator("#compare")).toBeHidden();
  await expect(page.locator("[data-compare]")).toBeFocused();
  await page.locator("[data-pick-clear]").click();
  await expect(page.locator("#compare-bar")).toBeHidden();
  await expect(page.locator("[data-pick]:checked")).toHaveCount(0);
});

test("צעידה במקלדת: תיבת הסימון שומרת פוקוס אחרי בחירה", async ({ page }) => {
  const first = page.locator("[data-pick]").first();
  await first.focus();
  await page.keyboard.press("Space");
  await expect(first).toBeChecked();
  await expect(first).toBeFocused();
});

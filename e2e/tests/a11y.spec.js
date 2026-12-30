// WCAG 2.2 AA scan (axe-core) of every customer page, then the admin pages (decision Q10: customer journey first).
const { test, expect, axeViolations, loginAsAdmin } = require("./fixtures");

const CUSTOMER_PAGES = [
  ["דף הבית", "/index.html", "h1"],
  ["איך מתחילים", "/start.html", "h1"],
  ["קטלוג", "/catalog.html", "#results article, #results .card, #results p"],
  ["הצהרת נגישות", "/accessibility.html", "#a11y-form"],
  ["אזור אישי (לא מחובר)", "/account.html", "main :is(button, p, h1)"],
];

for (const [name, url, ready] of CUSTOMER_PAGES) {
  test(`axe: ${name}`, async ({ page }) => {
    await page.goto(url);
    await page.locator(ready).first().waitFor();
    expect(await axeViolations(page)).toEqual([]);
  });
}

test("axe: המעצב, בכל ארבעת השלבים", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  for (const [step, title] of [[1, "מידות"], [2, "פנים"], [3, "חוץ"], [4, "סיכום"]]) {
    if (step > 1) await page.locator('[data-act="next"]').click();  // later steps unlock as you go
    await expect(page.locator("#panel h1")).toHaveText(title);
    // The WebGL canvas is aria-hidden; its text alternative (#describe) is scanned.
    expect(await axeViolations(page, { exclude: ["canvas"] }), `step ${step}`).toEqual([]);
  }
});

test("axe: תפריט הנגישות ומצב ניגודיות גבוהה", async ({ page }) => {
  await page.goto("/index.html");
  await page.getByRole("button", { name: "נגישות" }).click();
  await expect(page.getByRole("dialog", { name: "הגדרות נגישות" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByLabel("ניגודיות גבוהה").check();
  expect(await axeViolations(page)).toEqual([]);
});

test.describe("ניהול", () => {
  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });
  for (const tab of ["orders", "customers", "catalog", "materials", "pricing", "constraints", "accessibility"]) {
    test(`axe: ניהול · ${tab}`, async ({ page }) => {
      await page.goto(`/admin.html?tab=${tab}`);
      await page.locator("#view :is(table, p, form, .chips)").first().waitFor();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
});

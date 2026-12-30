// Admin orders board (task 15): a column per status with a count, and an inclusive date filter.
const { test, expect, axeViolations, loginAsAdmin } = require("./fixtures");

const order = (id, status, created_at) => ({ id, status, created_at, customer: { name: "<b>דנה</b>" }, current: { quote: { total: 9800, currency: "ILS" } } });

test("עמודות לפי סטטוס, ספירה וסינון לפי תאריך", async ({ page }) => {
  await loginAsAdmin(page);
  await page.route("**/api/v1/admin/orders", (route) => route.fulfill({ json: [
    order(1, "SUBMITTED", "2026-01-10T10:00:00"), order(2, "SUBMITTED", "2026-01-20T10:00:00"), order(3, "PAID", "2026-01-20T10:00:00")] }));
  await page.goto("/admin.html?tab=orders");
  await expect(page.locator("#view h3")).toHaveCount(4);
  await expect(page.locator("#view h3").first()).toContainText("(2)");
  await expect(page.locator("#view")).toContainText("<b>דנה</b>");
  expect(await axeViolations(page)).toEqual([]);
  await page.getByLabel("מתאריך").fill("2026-01-15");
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page.locator("#view h3").first()).toContainText("(1)");
  await expect(page.getByRole("link", { name: /הזמנה 1/ })).toHaveCount(0);
});

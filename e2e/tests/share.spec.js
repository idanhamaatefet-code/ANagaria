// Sharing a design: the read-only link (task 10) and the saved image (task 5).
const { test, expect, axeViolations } = require("./fixtures");

test("קישור שיתוף: נפתח לצפייה בלבד, נגיש, ובלי הטוקן של האורח", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.getByRole("button", { name: "שיתוף", exact: true }).click();
  const url = await page.getByLabel("קישור שיתוף").inputValue();
  expect(await axeViolations(page)).toEqual([]);

  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await expect(page.locator("#share-status")).toContainText("גרסה 1");
  await expect(page.locator("#share-spec")).toContainText("ס״מ");
  await expect(page.locator("#share-stage canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "נגישות" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("קישור שיתוף לא תקף מציג הודעה ולא עיצוב", async ({ page }) => {
  await page.goto("/share.html#share1.x.1.9999999999.bad");
  await expect(page.locator("#share-status")).toContainText("אינו תקף");
  await expect(page.locator("#share-content")).toBeHidden();
});

test("שמירת תמונה: PNG יורד, בהיר גם במצב לילה, והתצוגה חוזרת למצבה", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.getByRole("button", { name: "תאורה" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "שמירת תמונה" }).click()]);
  const bytes = require("fs").readFileSync(await download.path()).toString("base64");
  const corner = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    return [img.width, ...g.getImageData(20, 200, 1, 1).data];  // inside the 3D render, away from the wardrobe
  }, bytes);
  expect(corner[0]).toBe(1600);
  expect(Math.min(...corner.slice(1, 4))).toBeGreaterThan(230);
  await expect(page.locator(".stage")).toHaveClass(/night/);
});

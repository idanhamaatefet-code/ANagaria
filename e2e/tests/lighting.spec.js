// Night lighting in the designer. Reduced motion makes every change instant, so frames can be compared.
const { test, expect, axeViolations } = require("./fixtures");

/** Mean brightness (0-255) of the middle of the 3D canvas, as seen on screen. */
async function brightness(page) {
  const png = (await page.locator(".stage canvas").screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const px = g.getImageData(img.width * 0.4, img.height * 0.4, img.width * 0.2, img.height * 0.2).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (px[i] + px[i + 1] + px[i + 2]) / 3;
    return sum / (px.length / 4);
  }, png);
}

test("תאורת לילה: החדר מתעמעם, והאור בארון נדלק רק כשהדלתות פתוחות", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  const light = page.getByRole("button", { name: "תאורה" });
  await expect(light).toHaveAttribute("aria-pressed", "false");
  const day = await brightness(page);

  await light.focus();
  await page.keyboard.press("Enter");
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await expect(light).toBeFocused();
  const open = await brightness(page);
  expect(open).toBeLessThan(day);
  expect(await axeViolations(page)).toEqual([]);

  await page.getByRole("button", { name: "סגירת דלתות" }).click();
  expect(await brightness(page)).toBeLessThan(open);

  await page.getByRole("button", { name: "קווים ומידות" }).click();
  await expect(light).toBeDisabled();
  await expect(page.locator(".stage")).not.toHaveClass(/night/);
});

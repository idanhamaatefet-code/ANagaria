// Landing page: scroll-driven wardrobe, still mode, and the links that moved to start.html.
const { test, expect, axeViolations } = require("./fixtures");

const THREE_URL = /three@0\.170\.0/;
const PARTS = ["door_1", "door_2", "door_3", "drawer_1", "shelf_1", "rail_1", "divider_1", "side_l", "side_r", "top", "bottom", "back"];
const state = (page, value) => expect(page.locator("#stage")).toHaveAttribute("data-state", value, { timeout: 20_000 });
const beat = (page, n) => expect(page.locator("#stage")).toHaveAttribute("data-beat", String(n));
const scrollTo = (page, p) => page.evaluate((f) => {
  const track = document.querySelector("#track"), stage = document.querySelector("#stage");
  const a = track.getBoundingClientRect(), b = stage.getBoundingClientRect();
  window.scrollTo(0, window.scrollY + a.top + (a.height - b.height) * f);
}, p);
const shown = (page) => page.locator("#stage").evaluate((s) => Number(s.dataset.progress));

test("התפריט מוביל לדף 'איך מתחילים'", async ({ page }) => {
  await page.goto("/index.html");
  const nav = page.getByRole("navigation", { name: "ראשי" });
  await expect(nav.getByRole("link", { name: "איך זה עובד" })).toHaveAttribute("href", "start.html#how");
  await nav.getByRole("link", { name: "איך מתחילים" }).click();
  await expect(page.getByRole("heading", { name: "שלוש דרכים להתחיל" })).toBeVisible();
  await expect(page.locator("#how")).toBeAttached();
});

test("ציר הזמן: כל חלק חוזר בדיוק למקומו, ולפי הסדר", async ({ page }) => {
  await page.goto("/start.html");
  const r = await page.evaluate(async (parts) => {
    const { partOffset, beatAt } = await import("/js/landing-timeline.js");
    const moved = (p) => parts.filter((n) => partOffset(n, p).some((v) => Math.abs(v) > 1e-9));
    return { start: moved(0), end: moved(1), doors: moved(0.3), inside: moved(0.45), all: moved(0.6), unknown: partOffset("wheel", 0.5),
             beats: [0, 0.119, 0.12, 0.3, 0.45, 0.62, 0.92, 1].map(beatAt) };
  }, PARTS);
  expect(r.start).toEqual([]);
  expect(r.end).toEqual([]);
  expect(r.doors).toEqual(["door_1", "door_2", "door_3"]);
  expect(r.inside).toEqual(["door_1", "door_2", "door_3", "drawer_1", "shelf_1", "rail_1"]);
  expect(r.all).toEqual(expect.arrayContaining(["side_l", "side_r", "top", "back"]));
  expect(r.unknown).toBeNull();
  expect(r.beats).toEqual([0, 0, 1, 2, 3, 4, 5, 5]);
});

test("גלילה למטה וחזרה מפרקת ומחברת", async ({ page }) => {
  await page.goto("/index.html");
  await state(page, "live");
  await beat(page, 0);
  await scrollTo(page, 0.55);
  await beat(page, 3);
  await expect(page.getByRole("heading", { name: "הגוף" })).toHaveCSS("opacity", "1");
  await expect.poll(() => shown(page)).toBeCloseTo(0.55, 2);
  await scrollTo(page, 1);
  await beat(page, 5);
  await scrollTo(page, 0);
  await beat(page, 0);
  await expect.poll(() => shown(page)).toBe(0);
});

test("הכפתור גלוי במסך הראשון ומוביל למעצב, ואין סכומים בדף", async ({ page }) => {
  await page.goto("/index.html");
  const cta = page.getByRole("link", { name: "מתחילים לעצב" });
  await expect(cta).toHaveCount(1);
  await expect(cta).toBeInViewport({ ratio: 1 });
  expect(await page.locator("main").innerText()).not.toMatch(/₪|\d/);
  await cta.click();
  await expect(page).toHaveURL(/designer\.html\?category=wardrobe/);
});

for (const size of ["1.15", "1.3"]) {
  test(`טקסט מוגדל ${size}: הבמה נשארת בגובה המסך`, async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem("a11y", JSON.stringify({ size: s })), size);
    await page.goto("/index.html");
    await state(page, "live");
    await scrollTo(page, 0.5);
    const box = await page.locator("#stage").boundingBox();
    expect(Math.abs(box.height - page.viewportSize().height)).toBeLessThan(3);
    await expect(page.getByRole("link", { name: "מתחילים לעצב" })).toBeInViewport({ ratio: 1 });
  });
}

test("טעינה איטית אחרי גלילה: קודם תמונה, ואז המודל מגיע למקום", async ({ page }) => {
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(THREE_URL, async (route) => { await gate; await route.continue(); });
  await page.goto("/index.html");
  await scrollTo(page, 0.5);
  await state(page, "poster");
  await expect(page.locator("#poster")).toBeVisible();
  // The closed image must be gone before the model starts to open.
  await page.evaluate(() => {
    const stage = document.querySelector("#stage"), poster = document.querySelector("#poster");
    window.ghosts = 0;
    const look = () => {
      if (Number(stage.dataset.progress) > 0.001 && getComputedStyle(poster).opacity !== "0") window.ghosts++;
      requestAnimationFrame(look);
    };
    look();
  });
  release();
  await state(page, "live");
  await expect.poll(() => shown(page)).toBeCloseTo(0.5, 2);
  expect(await page.evaluate(() => window.ghosts)).toBe(0);
});

test("שינוי גובה החלון מעדכן את השלב בלי לגלול", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/index.html");
  await state(page, "live");
  await scrollTo(page, 0.5);
  await beat(page, 3);
  await page.setViewportSize({ width: 1280, height: 700 });
  await beat(page, 4);
});

test("אם הסקריפט של הדף לא נטען, כל הטקסטים מוצגים", async ({ page }) => {
  await page.route("**/js/landing.js", (route) => route.abort());
  await page.goto("/index.html");
  await expect(page.getByRole("heading", { name: "המחיר", exact: true })).toHaveCSS("opacity", "1");
  await expect(page.getByRole("link", { name: "מתחילים לעצב" })).toBeVisible();
});

test("Three.js חסום: עוברים לתמונות, והכפתור עובד", async ({ page }) => {
  await page.route(THREE_URL, (route) => route.abort());
  await page.goto("/index.html");
  await state(page, "still");
  await expect(page.locator("#open-img")).toBeVisible();
  await expect(page.getByRole("link", { name: "מתחילים לעצב" })).toBeVisible();
});

test.describe("מצב סטטי", () => {
  const cases = [["מסך צר", { viewport: { width: 390, height: 800 } }], ["צמצום תנועה", { contextOptions: { reducedMotion: "reduce" } }]];
  for (const [name, use] of cases) {
    test.describe(name, () => {
      test.use(use);
      test("תמונות וכל הטקסטים, בלי להוריד Three.js", async ({ page }) => {
        const three = [];
        page.on("request", (r) => { if (THREE_URL.test(r.url())) three.push(r.url()); });
        await page.goto("/index.html");
        await state(page, "still");
        for (const h of ["הדלתות", "הפנים", "הגוף", "המחיר", "הארון שלכם מתחיל כאן"]) {
          await expect(page.getByRole("heading", { name: h, exact: true })).toHaveCSS("opacity", "1");
        }
        await page.waitForLoadState("networkidle");
        expect(three).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        expect(await axeViolations(page)).toEqual([]);
      });
    });
  }

  test("'עצירת אנימציות' באמצע הגלילה מחליפה מצב מיד, ובחזרה", async ({ page }) => {
    await page.goto("/index.html");
    await state(page, "live");
    await scrollTo(page, 0.5);
    await page.evaluate(() => document.querySelector("[data-a11y]").click());
    await page.getByLabel("עצירת אנימציות").check();
    await state(page, "still");
    await page.getByLabel("עצירת אנימציות").uncheck();
    await state(page, "live");
  });
});

test("מכשיר בהיר עם ניגודיות גבוהה: הדף נשאר שחור", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("a11y", JSON.stringify({ contrast: true })));
  await page.goto("/index.html");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  expect(await axeViolations(page)).toEqual([]);
});

test("axe: דף הפתיחה לאורך הגלילה", async ({ page }) => {
  await page.goto("/index.html");
  await state(page, "live");
  for (const p of [0, 0.5, 1]) {
    await scrollTo(page, p);
    await page.waitForTimeout(400);
    expect(await axeViolations(page), `at ${p}`).toEqual([]);
  }
});

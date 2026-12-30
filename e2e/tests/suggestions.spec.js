// Noa's suggestion chips follow the step, the selected cell and the state of the design (task 7).
const { test, expect, axeViolations } = require("./fixtures");

const PRICE = "כמה זה עולה ולמה?";
const chips = (page) => page.getByRole("group", { name: "הצעות לנועה" }).getByRole("button");
const cell = (page, n) => page.locator(`[data-act="cell"][data-wall="0"][data-cell="${n - 1}"]`);

async function openDesigner(page, category = "wardrobe") {
  await page.goto(`/designer.html?category=${category}`);
  await page.locator("#panel h1").waitFor();
}
async function next(page, title) {
  await page.locator('[data-act="next"]').click();
  await expect(page.locator("#panel h1")).toHaveText(title);
}

test("בכל שלב מופיעות הצעות אחרות", async ({ page }) => {
  await openDesigner(page);
  await expect(chips(page)).toHaveText(["באילו מידות אפשר לבחור?", "תהפכי את הארון לחדר ארונות", PRICE]);
  await next(page, "פנים");
  await expect(chips(page)).toHaveText(["איך כדאי לחלק את התאים?", "איפה כדאי להוסיף מקום לתלייה?", PRICE]);
  await next(page, "חוץ");
  await expect(chips(page)).toHaveText([/^תחליפי את החומר ל/, "תחליפי לדלתות הזזה", "תוסיפי דלת מראה", PRICE]);
  await next(page, "סיכום");
  await expect(chips(page)).toHaveText(["תסכמי לי את העיצוב", "מה קורה אחרי השליחה לנגר?", PRICE]);
});

test("ההצעות נוקבות במספר התא שנבחר, ומתחלפות כשבוחרים תא אחר", async ({ page }) => {
  await openDesigner(page);
  await next(page, "פנים");
  await cell(page, 1).click();
  await expect(chips(page).first()).toHaveText("תוסיפי 2 מגירות לתא 1");
  await cell(page, 2).click();
  await expect(chips(page).first()).toHaveText("תוסיפי 2 מגירות לתא 2");
});

test("בחדר ארונות ההצעה כוללת גם את מספר הקיר", async ({ page }) => {
  await openDesigner(page, "walkin");
  await expect(chips(page)).toHaveText(["באילו מידות אפשר לבחור?", "תוסיפי עוד קיר", PRICE]);
  await next(page, "פנים");
  await page.locator('[data-act="cell"][data-wall="1"][data-cell="0"]').click();
  await expect(chips(page).first()).toHaveText("תוסיפי 2 מגירות לתא 1 בקיר 2");
});

test("מציעים להוסיף מגירות רק כל עוד השרת מאשר, ובבעיה מציעים קודם תיקון", async ({ page }) => {
  await openDesigner(page);
  await next(page, "פנים");
  await cell(page, 1).click();
  const more = page.getByRole("button", { name: "עוד מגירות" });
  const count = page.locator(".counter", { has: more }).locator("output");
  const add = chips(page).filter({ hasText: "תוסיפי 2 מגירות" });
  // Follow the chip for as long as it is offered: the server must accept every step.
  let drawers = 0;
  while (await add.count()) {
    for (let i = 0; i < 2; i++) { await more.click(); await expect(count).toHaveText(String(++drawers)); }
    await expect(page.locator(".issue-card")).toHaveCount(0);
  }
  expect(drawers).toBeGreaterThan(0);
  await expect(chips(page).first()).toHaveText("תורידי מגירה אחת מתא 1");
  // Two more drawers, which the chips stopped offering, really are too many.
  for (let i = 0; i < 2; i++) { await more.click(); await expect(count).toHaveText(String(++drawers)); }
  await expect(page.locator(".issue-card")).toHaveCount(1);
  await expect(chips(page)).toHaveText(["תתקני את הבעיה", "למה אי אפשר לייצר את זה כך?", PRICE]);
});

test("לחיצה במקלדת שולחת לנועה את הטקסט ואת התא שנבחר", async ({ page }) => {
  let sent;
  await page.route("**/agent/chat", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: { message: "נועה לא זמינה כרגע." } }) });
  });
  await openDesigner(page);
  await next(page, "פנים");
  await cell(page, 2).click();
  await chips(page).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".msg.me")).toHaveText("תוסיפי 2 מגירות לתא 2");
  expect(sent).toMatchObject({ message: "תוסיפי 2 מגירות לתא 2", selected: { wall: 0, cell: 1 } });
});

test("עיצוב שנשלח לנגר: לא מציעים שינויים", async ({ page }) => {
  await page.route("**/api/v1/configurations", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), locked: true } });
  });
  await openDesigner(page);
  await expect(chips(page)).toHaveText(["מה קורה עכשיו עם ההזמנה שלי?", "תסכמי לי את העיצוב", PRICE]);
});

test("מקרי קצה: בלי מחיר, בעיה בלי תיקון, חומר בלי מחיר, תא שנעלם ומצב נגר", async ({ page }) => {
  await openDesigner(page);
  const { options, view } = await page.evaluate(async () => {
    const { api } = await import("/js/api.js");
    return { options: await api("/catalog/options"), view: await api("/configurations", { method: "POST", body: { category: "wardrobe" } }) };
  });
  const run = (patch) => page.evaluate(async (ctx) => (await import("/js/suggestions.js")).suggestionsFor(ctx),
    { view, step: 1, selected: null, orderMode: null, c: options.constraints, materials: options.materials, ...patch });

  expect(await run({ view: { ...view, quote: { ...view.quote, available: false, total: null } } })).not.toContain(PRICE);
  expect(await run({ view: { ...view, issues: [{ code: "cell_narrow", message: "", fix: null }] } })).toEqual(["למה אי אפשר לייצר את זה כך?", PRICE]);
  const onlyCurrent = options.materials.map((m) => (m.code === view.data.material ? m : { ...m, price_pct: null }));
  expect((await run({ step: 3, materials: onlyCurrent })).join()).not.toContain("תחליפי את החומר");
  expect(await run({ step: 2, selected: { wall: 0, cell: 40 } })).toEqual(await run({ step: 2 }));
  expect(await run({ step: 2, orderMode: 7, view: { ...view, locked: true } })).toEqual(["תסכמי לי את העיצוב", PRICE]);
  const shallow = { ...view, data: { ...view.data, depth: options.constraints.rail_min_depth - 10 } };
  expect((await run({ step: 2, view: shallow })).join()).not.toContain("תלייה");
});

test("axe: ההצעות לתא שנבחר, במצב רגיל ובמצב כהה", async ({ page }) => {
  await openDesigner(page);
  await next(page, "פנים");
  await cell(page, 2).click();
  await expect(chips(page).first()).toHaveText("תוסיפי 2 מגירות לתא 2");
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    expect(await axeViolations(page, { exclude: ["canvas"] }), colorScheme).toEqual([]);
  }
});

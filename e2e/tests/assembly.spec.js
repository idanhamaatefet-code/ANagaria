// "איך זה נבנה": the assembly animation in the designer.
const { test, expect, axeViolations } = require("./fixtures");

async function openDesigner(page, category = "wardrobe") {
  await page.goto(`/designer.html?category=${category}`);
  await page.locator("#panel h1").waitFor();
}
const button = (page) => page.locator("#build-btn");
const caption = (page) => page.locator("#build-stage");

test("הרכבה: כל השלבים לפי הסדר, ומסתיימת תוך 4 שניות", async ({ page }) => {
  await openDesigner(page);
  const run = await page.evaluate(() => new Promise((resolve) => {
    const btn = document.querySelector("#build-btn"), cap = document.querySelector("#build-stage"), stages = [];
    new MutationObserver(() => { if (cap.textContent) stages.push(cap.textContent); }).observe(cap, { childList: true });
    const t0 = performance.now();
    new MutationObserver(() => { if (btn.textContent === "איך זה נבנה") resolve({ stages, ms: performance.now() - t0 }); })
      .observe(btn, { childList: true });
    btn.click();
  }));
  expect(run.stages).toEqual(["גוף", "מחיצות", "מדפים", "מגירות", "דלתות"]);
  expect(run.ms).toBeGreaterThan(2000);
  expect(run.ms).toBeLessThan(4300);  // 4 seconds at most, plus slack for a slow CI machine
  await expect(caption(page)).toBeHidden();
  await expect(page.locator("#sr-live")).toHaveText("ההרכבה הסתיימה");
});

test("הרכבה: דילוג במקלדת, הפוקוס נשאר על הכפתור", async ({ page }) => {
  await openDesigner(page);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(button(page)).toHaveText("דילוג");
  await expect(page.locator("#sr-live")).toHaveText(/ההרכבה התחילה/);
  await page.keyboard.press("Enter");
  await expect(button(page)).toHaveText("איך זה נבנה");
  await expect(button(page)).toBeFocused();
  await expect(caption(page)).toBeHidden();
});

test("הרכבה: שינוי בעיצוב באמצע עוצר אותה ומוצג העיצוב המעודכן", async ({ page }) => {
  await openDesigner(page);
  await button(page).click();
  await expect(button(page)).toHaveText("דילוג");
  await page.locator('[data-dim="height"]').fill("220");
  await page.locator('[data-dim="height"]').press("Tab");
  await expect(button(page)).toHaveText("איך זה נבנה", { timeout: 2000 });  // well before the 4 seconds are over
  await expect(page.locator("#describe-body")).toContainText("220");
});

test("הרכבה: מעבר לשלב הבא באמצע עוצר אותה", async ({ page }) => {
  await openDesigner(page);
  await button(page).click();
  await expect(button(page)).toHaveText("דילוג");
  await page.locator('[data-act="next"]').click();
  await expect(button(page)).toHaveText("איך זה נבנה", { timeout: 2000 });
  await expect(page.locator("#panel h1")).toHaveText("פנים");
});

test("הרכבה: כשהאנימציות כבויות השלבים עדיין מוצגים", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDesigner(page);
  await button(page).click();
  await expect(caption(page)).toHaveText("גוף");
  await expect(caption(page)).toHaveText("דלתות", { timeout: 5000 });
  await expect(button(page)).toHaveText("איך זה נבנה", { timeout: 5000 });
});

test("axe: המעצב בזמן ההרכבה", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDesigner(page);
  await button(page).click();
  await expect(caption(page)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("הרכבה: בסיום, בדילוג ובעדכון כל חלק חוזר בדיוק למקומו ולחומר שלו", async ({ page }) => {
  test.setTimeout(90_000);
  await openDesigner(page);
  const problems = await page.evaluate(async () => {
    const { Viewer } = await import("/js/viewer3d.js");
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:400px;height:300px";
    document.body.append(box);
    const viewer = new Viewer(box, { onCellClick() {} });
    viewer.setMaterials([{ code: "oak", color: "#c89b6d", edge: "#8a6238" }]);
    const c = { panel: 18, drawer_height: 200, hang_height: 1000, sliding_panel_max: 1000 };
    const wall = (width) => ({ width, cells: [{ kind: "hang", shelves: 1, drawers: 0 }, { kind: "shelves", shelves: 4, drawers: 2 }] });
    const base = { height: 2400, depth: 600, material: "oak", handle: "bar", mirror: true };
    const designs = {
      hinged: { ...base, category: "wardrobe", doors: "hinged", walls: [wall(1800)] },
      sliding: { ...base, category: "wardrobe", doors: "sliding", walls: [wall(1800)] },
      open: { ...base, category: "wardrobe", doors: "none", walls: [wall(1800)] },
      walkin: { ...base, category: "walkin", doors: "none", walls: [wall(1800), wall(1800), wall(1800)] },
    };
    const state = () => {
      const out = [];
      viewer.root.traverse((o) => {
        if (o.isMesh || o.isGroup) out.push([...o.position.toArray(), o.rotation.y, o.visible, o.material?.uuid, o.material?.opacity].join());
      });
      return out.join("|");
    };
    const out = [];
    for (const [name, data] of Object.entries(designs)) {
      viewer.doorT = 1;
      viewer.update(data, c, { doorsOpen: true, selected: { wall: 0, cell: 0 } });
      const before = state(), reasons = [];
      const start = () => new Promise((resolve) => {
        viewer.assemble({ onStage() {}, onEnd: (r) => { reasons.push(r); resolve(); } });
        if (state() === before) out.push(`${name}: nothing moved`);
        if (reasons.length === 1) setTimeout(() => viewer.skipAssembly(), 1500);
      });
      await start();
      if (state() !== before) out.push(`${name}: wrong after finish`);
      await start();
      if (state() !== before) out.push(`${name}: wrong after skip`);
      viewer.assemble({ onStage() {}, onEnd: (r) => reasons.push(r) });
      viewer.update(data, c, { doorsOpen: true });
      if (viewer.assembling) out.push(`${name}: still running after update`);
      if (reasons.join() !== "done,skip,update") out.push(`${name}: ${reasons.join()}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});

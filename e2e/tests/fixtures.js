// Shared fixtures: point the static frontend at the test backend, axe scans, admin login.
const base = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const API = process.env.E2E_API;
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const test = base.test.extend({
  // The guided tour opens by itself on a first visit; every test starts as a returning visitor unless it sets freshTour.
  freshTour: [false, { option: true }],
  page: async ({ page, freshTour }, use) => {
    if (!freshTour) await page.addInitScript(() => { try { localStorage.setItem("tour", "seen"); } catch { /* ignore */ } });
    // frontend/js/env.js is rewritten at deploy time; here it points at the test backend.
    await page.route("**/js/env.js", (route) => route.fulfill({
      contentType: "application/javascript", body: `window.APP_CONFIG = { apiUrl: "${API}" };` }));
    await use(page);
  },
});

/** WCAG 2.2 AA violations on the current page, as short readable lines (empty when the page passes). */
async function axeViolations(page, { exclude = [] } = {}) {
  // Judge the settled colours, not a frame in the middle of a transition.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  for (const sel of exclude) builder = builder.exclude(sel);
  const { violations } = await builder.analyze();
  return violations.map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

async function loginAsAdmin(page) {
  const res = await page.request.post(`${API}/api/v1/auth/login`, {
    data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD } });
  base.expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  await page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [token, JSON.stringify(user)]);
}

module.exports = { test, expect: base.expect, axeViolations, loginAsAdmin, API };

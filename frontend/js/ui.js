// Shared UI: escaping, formatting, header/footer, modal, auth modal, front-elevation drawing and spec rows.
import { api, auth } from "./api.js";

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Keeps "W × H × D" in reading order inside RTL text.
export const ltr = (text) => `\u2066${text}\u2069`;
export const cm = (mm) => `${+(mm / 10).toFixed(1)}`;
export const money = (n, cur = "ILS") => (n == null ? "—" : `${cur === "ILS" ? "₪" : cur + " "}${Number(n).toLocaleString("he-IL")}`);

export const LABELS = {
  category: { wardrobe: "ארון", walkin: "חדר ארונות" },
  doors: { hinged: "דלתות ציר", sliding: "דלתות הזזה", none: "בלי דלתות" },
  handle: { bar: "מוט שחור", knob: "כפתור פליז", push: "לחיצה" },
  kind: { hang: "תלייה", shelves: "מדפים", drawers: "מגירות", combo: "תלייה + מגירות" },
  template: { mixed: "משולב", hang: "בעיקר תלייה", shelves: "מדפים", drawers: "מגירות" },
  status: {
    SUBMITTED: "בבדיקת הנגר", REVISION_PENDING_CUSTOMER: "ממתין לאישורכם", PAYMENT_PENDING: "ממתין לתשלום", PAID: "שולם · בייצור",
  },
};

export const LOGO = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <rect x="4" y="3" width="20" height="22" rx="1.5"/><line x1="14" y1="3" x2="14" y2="25"/>
  <line x1="11" y1="12" x2="11" y2="16" stroke="var(--oak)"/><line x1="17" y1="12" x2="17" y2="16" stroke="var(--oak)"/></svg>`;

/** Says a message to screen readers through one live region that exists from page load (new regions are often not read). */
export function announce(message) {
  let el = document.getElementById("sr-live");
  if (!el) {
    el = document.createElement("div");
    el.id = "sr-live";
    el.className = "sr-only";
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = "";
  setTimeout(() => { el.textContent = message; }, 50);  // a change, not the same text, is what gets read
}

export function toast(message, ms = 3500) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.append(el);
  announce(message);
  setTimeout(() => el.remove(), ms);
}

const A11Y_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
  <circle cx="12" cy="4" r="2"/><path d="M4 8h16M12 8v6M8 21l4-7 4 7"/></svg>`;

/** Skip link to <main>, and wiring for every [data-a11y] button. Pages without header() (the designer) call this. */
export function mountA11y() {
  const main = document.querySelector("main");
  if (main && !main.id) main.id = "main";
  if (main) main.tabIndex = -1;
  if (!document.querySelector(".skip")) {
    const skip = document.createElement("a");
    skip.className = "skip";
    skip.href = "#main";
    skip.textContent = "דילוג לתוכן הראשי";
    skip.addEventListener("click", (e) => { e.preventDefault(); main?.focus(); });
    document.body.prepend(skip);
  }
  document.querySelectorAll("[data-a11y]").forEach((b) => { b.onclick = () => a11yMenu(); });
}

export const a11yButton = (cls = "btn sm") => `<button class="${cls} a11y-btn" type="button" data-a11y>${A11Y_ICON}<span>נגישות</span></button>`;

function readPrefs() { try { return JSON.parse(localStorage.getItem("a11y") || "{}"); } catch { return {}; } }

/** Text size, high contrast and calm motion. Applied at once, saved per browser, read on load by js/prefs.js. */
export function a11yMenu() {
  const p = readPrefs();
  const size = p.size || "1";
  const sizes = [["1", "רגיל"], ["1.15", "גדול"], ["1.3", "גדול מאוד"]];
  return modal(`<div class="a11y-menu"><h2>הגדרות נגישות</h2>
    <fieldset><legend>גודל טקסט</legend><div class="seg" role="group">
      ${sizes.map(([v, l]) => `<button type="button" data-size="${v}" aria-pressed="${v === size}">${l}</button>`).join("")}</div></fieldset>
    <fieldset><legend>תצוגה</legend>
      <label class="switch"><input type="checkbox" data-pref="contrast" ${p.contrast ? "checked" : ""}> ניגודיות גבוהה</label>
      <label class="switch"><input type="checkbox" data-pref="calm" ${p.calm ? "checked" : ""}> עצירת אנימציות</label></fieldset>
    <p class="small">ההגדרות נשמרות בדפדפן הזה. <a href="accessibility.html">הצהרת הנגישות ופנייה בנושא נגישות</a></p>
    <button class="btn primary" type="button" data-close>סגירה</button></div>`, (el, close) => {
    const save = (patch) => {
      const next = { ...readPrefs(), ...patch };
      try { localStorage.setItem("a11y", JSON.stringify(next)); } catch { /* still applied for this page */ }
      const h = document.documentElement;
      if (next.size === "1") delete h.dataset.size; else h.dataset.size = next.size;
      h.classList.toggle("a11y-contrast", !!next.contrast);
      h.classList.toggle("a11y-calm", !!next.calm);
      window.dispatchEvent(new CustomEvent("a11y-change", { detail: next }));
    };
    el.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => {
      el.querySelectorAll("[data-size]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      save({ size: b.dataset.size });
      announce(`גודל טקסט: ${b.textContent}`);
    }));
    el.querySelectorAll("[data-pref]").forEach((c) => c.addEventListener("change", () => save({ [c.dataset.pref]: c.checked })));
    el.querySelector("[data-close]").addEventListener("click", () => close(null));
  });
}

export function header(active) {
  const user = auth.user;
  const link = (href, key, text) => `<a href="${href}" ${active === key ? 'aria-current="page"' : ""}>${text}</a>`;
  const el = document.createElement("header");
  el.className = "site-head";
  el.innerHTML = `<div class="wrap">
    <a class="logo" href="index.html">${LOGO}<span>הנגריה</span></a>
    <nav aria-label="ראשי">${link("catalog.html", "catalog", "קטלוג")}${link("designer.html?category=wardrobe", "design", "עיצוב ארון")}
      ${link("start.html", "start", "איך מתחילים")}${link("start.html#how", "how", "איך זה עובד")}${link("account.html", "account", "האזור האישי")}
      ${user?.role === "admin" ? link("admin.html", "admin", "ניהול") : ""}</nav>
    ${a11yButton()}
    ${user ? `<span class="small">${esc(user.name)}</span><button class="btn sm" data-logout>יציאה</button>`
           : `<button class="btn sm" data-login>כניסה</button>`}</div>`;
  el.querySelector("[data-logout]")?.addEventListener("click", () => { auth.clear(); location.reload(); });
  el.querySelector("[data-login]")?.addEventListener("click", async () => { if (await authModal("login")) location.reload(); });
  document.body.prepend(el);
  mountA11y();
}

export function footer() {
  const el = document.createElement("footer");
  el.className = "site-foot";
  el.innerHTML = `<div class="wrap">הנגריה · [שם העסק, טלפון וכתובת ייקבעו בהמשך] · המחירים באתר לדוגמה בלבד · <a href="accessibility.html">הצהרת נגישות</a></div>`;
  document.body.append(el);
}

/** Opens a dialog. build(el, close) wires it; resolves with the value passed to close(). */
export function modal(html, build) {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    const box = back.querySelector(".modal"), title = box.querySelector("h1, h2");
    if (title) { title.id ||= `dlg-${Date.now()}`; box.setAttribute("aria-labelledby", title.id); }
    const opener = document.activeElement;
    const close = (value) => { back.remove(); opener?.focus?.(); resolve(value); };
    back.addEventListener("click", (e) => { if (e.target === back) close(null); });
    back.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return close(null);
      if (e.key !== "Tab") return;
      // Keep Tab inside the dialog.
      const items = [...box.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")]
        .filter((n) => !n.disabled && n.tabIndex >= 0 && n.offsetParent !== null);
      if (!items.length) return;
      const [first, last] = [items[0], items.at(-1)];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    document.body.append(back);
    build?.(back.querySelector(".modal"), close);
    back.querySelector("input, textarea, button")?.focus();
  });
}

/** Registration or login. reason: "save" | "submit" | "login". Resolves with the user or null. */
export function authModal(reason) {
  const title = { save: "הרשמה ושמירה", submit: "הרשמה ושליחה", login: "כניסה" }[reason];
  return modal(`<h2 id="auth-title">${title}</h2>
    <p class="small">${reason === "login" ? "התחברו כדי לראות עיצובים והזמנות." : "כדי לשמור או לשלוח צריך חשבון. העיצוב שלכם נשמר."}</p>
    <div class="seg" style="margin-bottom:16px"><button type="button" data-mode="register" aria-pressed="${reason !== "login"}">הרשמה</button>
      <button type="button" data-mode="login" aria-pressed="${reason === "login"}">יש לי חשבון</button></div>
    <form novalidate>
      <div class="field" data-reg><label for="a-name">שם</label><input id="a-name" name="name" autocomplete="name" required minlength="2"></div>
      <div class="field"><label for="a-email">אימייל</label><input id="a-email" name="email" type="email" dir="ltr" autocomplete="email" required></div>
      <div class="field" data-reg><label for="a-phone">טלפון</label><input id="a-phone" name="phone" type="tel" dir="ltr" autocomplete="tel" required></div>
      <div class="field"><label for="a-pass">סיסמה</label><input id="a-pass" name="password" type="password" dir="ltr" autocomplete="current-password" required minlength="8">
        <span class="help" data-reg>לפחות 8 תווים</span></div>
      <p class="alert" role="alert" hidden></p>
      <div style="display:flex;gap:10px"><button class="btn primary" type="submit">${title}</button><button class="btn" type="button" data-cancel>ביטול</button></div>
    </form>`, (el, close) => {
    let mode = reason === "login" ? "login" : "register";
    const sync = () => {
      el.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      el.querySelectorAll("[data-reg]").forEach((n) => { n.hidden = mode === "login"; });
    };
    el.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; sync(); }));
    el.querySelector("[data-cancel]").addEventListener("click", () => close(null));
    el.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const errBox = el.querySelector(".alert");
      try {
        const body = mode === "login" ? { email: f.email, password: f.password } : f;
        const res = await api(`/auth/${mode}`, { method: "POST", body });
        auth.set(res.token, res.user);
        close(res.user);
      } catch (err) {
        errBox.hidden = false;
        errBox.textContent = err.body?.fields?.length ? "בדקו את השדות: שם, אימייל תקין, טלפון וסיסמה של 8 תווים לפחות." : err.message;
      }
    });
    sync();
  });
}

/** Front elevation of a configuration as SVG. Walk-in walls are drawn unfolded side by side. */
export function elevationSVG(data, { width = 260, mark = [] } = {}) {
  const gap = 120, H = data.height;
  const total = data.walls.reduce((s, w) => s + w.width, 0) + gap * (data.walls.length - 1);
  const pad = 40;
  let x = 0, body = "";
  data.walls.forEach((w, wi) => {
    const cw = w.width / w.cells.length;
    body += `<rect x="${x}" y="0" width="${w.width}" height="${H}" fill="var(--sf)" stroke="var(--ink)" stroke-width="18"/>`;
    w.cells.forEach((c, ci) => {
      const cx = x + ci * cw, changed = mark.some((m) => m[0] === wi && m[1] === ci);
      if (changed) body += `<rect x="${cx + 18}" y="18" width="${cw - 36}" height="${H - 36}" fill="var(--grs)"/>`;
      if (ci) body += `<line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="var(--ink)" stroke-width="14"/>`;
      let y = H - 18;
      for (let d = 0; d < c.drawers; d++) {
        y -= 200;
        body += `<rect x="${cx + 30}" y="${y + 12}" width="${cw - 60}" height="176" fill="none" stroke="var(--mut)" stroke-width="10"/>`;
      }
      const rail = c.kind === "hang" || c.kind === "combo";
      const top = rail ? 1000 : 18;
      if (rail) body += `<line x1="${cx + 40}" y1="90" x2="${cx + cw - 40}" y2="90" stroke="var(--oak)" stroke-width="22"/>`;
      for (let s = 1; s <= c.shelves; s++) {
        const sy = top + ((y - top) * s) / (c.shelves + 1);
        body += `<line x1="${cx}" y1="${sy}" x2="${cx + cw}" y2="${sy}" stroke="var(--ink)" stroke-width="12"/>`;
      }
      if (changed) body += `<text x="${cx + cw / 2}" y="${H / 2}" font-size="120" text-anchor="middle" fill="var(--grt)">שונה</text>`;
    });
    x += w.width + gap;
  });
  const vb = `${-pad} ${-pad} ${total + 2 * pad} ${H + 2 * pad}`;
  const label = `${LABELS.category[data.category]} ${data.walls.map((w) => cm(w.width)).join("+")}×${cm(H)} ס״מ`;
  return `<svg viewBox="${vb}" width="${width}" role="img" aria-label="${esc(label)}">${body}</svg>`;
}

/** Specification rows [label, value] for tables and diffs. materials: code → name. */
export function specRows(data, materials = {}) {
  const rows = [
    ["סוג", LABELS.category[data.category]],
    ["מידות (רוחב × גובה × עומק)", `${ltr(`${data.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(data.height)} × ${cm(data.depth)}`)} ס״מ`],
    ["חומר", materials[data.material] || data.material],
    ["דלתות", LABELS.doors[data.doors] + (data.mirror && data.doors !== "none" ? " + דלת מראה" : "")],
  ];
  if (data.doors !== "none") rows.push(["ידיות", LABELS.handle[data.handle]]);
  data.walls.forEach((w, wi) => w.cells.forEach((c, ci) => {
    const where = data.walls.length > 1 ? `קיר ${wi + 1}, תא ${ci + 1}` : `תא ${ci + 1}`;
    rows.push([where, `${LABELS.kind[c.kind]} · ${c.shelves} מדפים · ${c.drawers} מגירות`]);
  }));
  return rows;
}

export function specTable(rows, changed = new Set()) {
  return `<table class="spec">${rows.map(([k, v]) => `<tr class="${changed.has(k) ? "changed" : ""}"><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
}

export function priceLines(quote) {
  if (!quote) return "";
  return `<table class="spec">${quote.lines.map((l) => `<tr><th scope="row">${esc(l.label)}</th><td class="price">${money(l.amount, quote.currency)}</td></tr>`).join("")}
    <tr><th scope="row">סה״כ</th><td class="price"><strong>${money(quote.total, quote.currency)}</strong></td></tr></table>`;
}

export async function materialNames() {
  try {
    const opts = await api("/catalog/options");
    return Object.fromEntries(opts.materials.map((m) => [m.code, m.name]));
  } catch { return {}; }
}

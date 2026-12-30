// Catalog list with side filters (U07).
import { api } from "./api.js";
import { compareRows, MAX_PICK, MIN_PICK, togglePick } from "./compare.js";
import { announce, cm, ltr, elevationSVG, esc, footer, header, LABELS, money } from "./ui.js";

header("catalog");
footer();

const customize = new URLSearchParams(location.search).has("customize");
let models = [], materials = [];
let picked = [], comparing = false;
let F = { type: "all", doors: "all", maxWidth: 0, material: "all", sort: "rec" };
const set = (patch) => { F = { ...F, ...patch }; render(); };
const width = (m) => m.template.walls.reduce((s, w) => s + w.width, 0);

function filters() {
  const group = (title, key, opts) => `<div class="section" style="margin-bottom:20px"><h2 style="font-size:16px">${title}</h2><div class="chips">
    ${opts.map(([v, l, sw]) => `<button type="button" class="chip soft" data-k="${key}" data-v="${esc(v)}" aria-pressed="${String(F[key]) === String(v)}">
      ${sw ? `<span aria-hidden="true" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${esc(sw)};border:1px solid var(--ln);margin-inline-end:6px;vertical-align:-2px"></span>` : ""}${esc(l)}</button>`).join("")}</div></div>`;
  return group("סוג", "type", [["all", "הכול"], ["wardrobe", "ארונות"], ["walkin", "חדרי ארונות"]])
    + group("דלתות", "doors", [["all", "הכול"], ["hinged", "ציר"], ["sliding", "הזזה"], ["none", "פתוח"]])
    + group("רוחב מקסימלי", "maxWidth", [[0, "הכול"], [1500, "עד 150"], [2000, "עד 200"], [3000, "עד 300"]])
    + group("חומר", "material", [["all", "הכול"], ...materials.map((m) => [m.code, m.name, m.color])])
    + `<button class="btn ghost" data-clear>ניקוי סינון</button>`;
}

const dims = (d) => ltr(`${d.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(d.height)} × ${cm(d.depth)}`);
const priceText = (m) => (m.price.available ? money(m.price.total, m.price.currency) : "אין מחיר");

function row(m) {
  const d = m.template, mat = materials.find((x) => x.code === d.material);
  return `<article class="card" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
    <div class="thumb" style="width:180px">${elevationSVG(d, { width: 160 })}</div>
    <div style="flex:1;min-width:200px"><span class="small">${LABELS.category[d.category]}</span><h2 style="margin:2px 0 6px">${esc(m.title)}</h2>
      <p class="small" style="margin:0">${ltr(`${d.walls.map((w) => cm(w.width)).join(" + ")} × ${cm(d.height)} × ${cm(d.depth)}`)} ס״מ · ${esc(mat?.name || d.material)} · ${LABELS.doors[d.doors]}</p>
      ${m.description ? `<p class="small" style="margin:4px 0 0">${esc(m.description)}</p>` : ""}</div>
    <div style="text-align:end;min-width:180px"><span class="small">${m.price.mode === "fixed" ? "מחיר קבוע" : "מחיר מחושב"}</span>
      <div class="price" style="font-size:24px;font-weight:700">${m.price.available ? money(m.price.total, m.price.currency) : "אין מחיר"}</div>
      <label class="switch" style="justify-content:flex-end"><input type="checkbox" data-pick="${m.id}" ${picked.includes(m.id) ? "checked" : ""}
        ${!picked.includes(m.id) && picked.length >= MAX_PICK ? "disabled" : ""}> להשוואה</label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;flex-wrap:wrap">
        <a class="btn primary sm" href="designer.html?model=${m.id}">התאמה אישית</a>
        ${customize ? "" : `<a class="btn sm" href="designer.html?model=${m.id}&step=4">פרטים ותלת-ממד</a>`}</div></div></article>`;
}

function render() {
  let list = models.filter((m) => (F.type === "all" || m.category === F.type) && (F.doors === "all" || m.template.doors === F.doors)
    && (!F.maxWidth || width(m) <= F.maxWidth) && (F.material === "all" || m.template.material === F.material));
  const price = (m) => m.price.total ?? Infinity;
  if (F.sort !== "rec") list = [...list].sort((a, b) => (F.sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
  document.getElementById("filters").innerHTML = filters();
  document.getElementById("count").textContent = `${list.length} דגמים${customize ? " · בחרו דגם להתאמה אישית" : ""}`;
  document.getElementById("results").innerHTML = list.length ? list.map(row).join("")
    : `<div class="card"><p>אין דגמים שמתאימים לסינון.</p><a class="link-arrow" href="designer.html?category=wardrobe">עיצוב מאפס</a></div>`;
  syncCompare();
}

// ---------- comparison (task 11) ----------

const ROW_LABELS = ["מידות (רוחב × גובה × עומק)", "חומר", "דלתות", "מחיר"];

function column(m) {
  const d = m.template, mat = materials.find((x) => x.code === d.material);
  return [dims(d) + " ס״מ", mat?.name || d.material, LABELS.doors[d.doors], priceText(m)];
}

function compareTable() {
  const chosen = picked.map((id) => models.find((m) => m.id === id)).filter(Boolean);
  const rows = compareRows(ROW_LABELS, chosen.map(column));
  const head = chosen.map((m) => `<th scope="col"><div class="thumb">${elevationSVG(m.template, { width: 120 })}</div>
      <span class="small">${LABELS.category[m.template.category]}</span><div>${esc(m.title)}</div>
      <div class="cmp-actions"><a class="btn primary sm" href="designer.html?model=${m.id}" aria-label="התאמה אישית: ${esc(m.title)}">התאמה אישית</a>
        <button type="button" class="btn sm" data-unpick="${m.id}" aria-label="הסרה: ${esc(m.title)} מההשוואה">הסרה</button></div></th>`).join("");
  return `<div class="cmp-scroll" role="region" aria-label="טבלת השוואה" tabindex="0"><table class="cmp">
    <thead><tr><td></td>${head}</tr></thead><tbody>
    ${rows.map((r) => `<tr class="${r.differs ? "diff" : ""}"><th scope="row">${esc(r.label)}${r.differs ? ` <span class="badge on">שונה</span>` : ""}</th>
      ${r.values.map((v) => `<td class="${r.label === "מחיר" ? "price" : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

const pickedText = () => `נבחרו ${picked.length} מתוך ${MAX_PICK} דגמים${picked.length < MIN_PICK ? ". בחרו עוד דגם כדי להשוות" : ""}`;

/** Updates checkboxes, the bottom bar and the table in place, so keyboard focus stays where it is. */
function syncCompare() {
  if (picked.length < MIN_PICK) comparing = false;
  document.querySelectorAll("[data-pick]").forEach((box) => {
    const id = Number(box.dataset.pick), on = picked.includes(id);
    box.checked = on;
    box.disabled = !on && picked.length >= MAX_PICK;
  });
  const bar = document.getElementById("compare-bar");
  bar.hidden = picked.length === 0;
  document.body.classList.toggle("has-compare-bar", picked.length > 0);
  bar.innerHTML = picked.length ? `<span>${pickedText()}</span>
    <button type="button" class="btn primary sm" data-compare ${picked.length < MIN_PICK ? "disabled" : ""}>${comparing ? "עדכון ההשוואה" : "השוואה"}</button>
    <button type="button" class="btn sm" data-pick-clear>ניקוי הבחירה</button>` : "";
  const panel = document.getElementById("compare");
  panel.hidden = !comparing;
  panel.innerHTML = comparing ? `<div class="cmp-head"><h2 id="compare-title" tabindex="-1">השוואת דגמים</h2>
      <button type="button" class="btn sm" data-compare-close>חזרה לקטלוג</button></div>
    <p class="small">שורות עם התווית "שונה" הן שורות שבהן הדגמים נבדלים.</p>${compareTable()}` : "";
}

function pick(id) {
  picked = togglePick(picked, id);
  syncCompare();
  announce(pickedText());
}

document.addEventListener("change", (e) => { if (e.target.matches("[data-pick]")) pick(Number(e.target.dataset.pick)); });
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-compare], [data-compare-close], [data-pick-clear], [data-unpick]");
  if (!t) return;
  if (t.hasAttribute("data-compare")) {
    comparing = true;
    syncCompare();
    const title = document.getElementById("compare-title");
    title.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    title.focus({ preventScroll: true });
  }
  if (t.hasAttribute("data-compare-close")) { comparing = false; syncCompare(); document.querySelector("[data-compare]")?.focus(); }
  if (t.hasAttribute("data-pick-clear")) { picked = []; syncCompare(); announce("הבחירה נוקתה"); }
  if (t.hasAttribute("data-unpick")) {
    picked = picked.filter((id) => id !== Number(t.dataset.unpick));
    syncCompare();
    announce(pickedText());
    (document.getElementById("compare-title") || document.querySelector("#results input"))?.focus();
  }
});

document.getElementById("filters").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-clear")) return set({ type: "all", doors: "all", maxWidth: 0, material: "all" });
  const { k, v } = b.dataset;
  set({ [k]: k === "maxWidth" ? Number(v) : v });
  document.querySelector(`#filters [data-k="${k}"][data-v="${CSS.escape(v)}"]`)?.focus();  // keep keyboard focus
});
document.getElementById("sort").addEventListener("change", (e) => set({ sort: e.target.value }));

Promise.all([api("/catalog/models"), api("/catalog/options")]).then(([m, o]) => {
  models = m;
  materials = o.materials;
  render();
}).catch((err) => { document.getElementById("results").innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`; });

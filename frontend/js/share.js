import { elevationSVG, footer, header, priceLines, specRows, specTable } from "./ui.js";

header("");
footer();

const status = document.querySelector("#share-status");
const base = (window.APP_CONFIG && window.APP_CONFIG.apiUrl) || "";
const token = location.hash.slice(1);

async function load() {
  if (!token) throw new Error("קישור השיתוף חסר או אינו תקף.");
  // Share credentials never enter a query string or an authorization header.
  const response = await fetch(base + "/api/v1/shared-designs/read", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }), referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("קישור השיתוף אינו תקף או שפג תוקפו.");
  const shared = await response.json();
  const stage = document.querySelector("#share-stage");
  stage.innerHTML = elevationSVG(shared.data, { width: 360 });
  document.querySelector("#share-spec").innerHTML = specTable(specRows(shared.data));
  const quote = shared.quote;
  document.querySelector("#share-price").innerHTML = quote.available
    ? priceLines(quote) : "<p>מחיר לא זמין כרגע.</p>";
  status.textContent = "גרסה " + shared.version + " · הקישור תקף עד " +
    new Date(shared.expires * 1000).toLocaleDateString("he-IL");
  document.querySelector("#share-content").hidden = false;
  // The elevation remains available if WebGL or the 3D module is unavailable.
  try {
    const optionsResponse = await fetch(base + "/api/v1/catalog/options", { referrerPolicy: "no-referrer" });
    if (!optionsResponse.ok) return;
    const options = await optionsResponse.json();
    document.querySelector("#share-spec").innerHTML = specTable(specRows(shared.data,
      Object.fromEntries(options.materials.map(m => [m.code, m.name]))));
    const { Viewer } = await import("./viewer3d.js");
    stage.replaceChildren();
    const viewer = new Viewer(stage, { onCellClick: () => {} });
    viewer.setMaterials(options.materials);
    viewer.update(shared.data, options.constraints, { doorsOpen: false });
    if (shared.data.doors !== "none") {
      const doors = document.querySelector("#share-doors");
      let open = false;
      doors.hidden = false;
      doors.onclick = () => {
        open = !open;
        viewer.setDoors(open);
        doors.textContent = open ? "סגירת דלתות בתצוגה" : "פתיחת דלתות בתצוגה";
      };
    }
  } catch {
    stage.innerHTML = elevationSVG(shared.data, { width: 360 });
  }
}

load().catch(error => { status.textContent = error.message || "לא ניתן לטעון את העיצוב."; });

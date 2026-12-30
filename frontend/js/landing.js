// Landing page controller: chooses live or still mode, and turns scroll position into the scene and the text beat.
import { beatAt } from "./landing-timeline.js";
import { footer, header } from "./ui.js";

header("home");
footer();

const root = document.documentElement;
const track = document.querySelector("#track"), stage = document.querySelector("#stage"), canvas = document.querySelector("#canvas");
const beats = [...document.querySelectorAll(".beat")];
const FADE = 400;  // ms, a little longer than the image-to-model fade in landing.css
let scene = null, loading = null, failed = false, shown = 0, last = 0, raf = 0, holdUntil = 0;

const isLive = () => root.classList.contains("live");

// A ratio of two rects, so the "text size" zoom on <body> cancels out.
function progress() {
  const a = track.getBoundingClientRect(), b = stage.getBoundingClientRect();
  return Math.min(1, Math.max(0, -a.top / Math.max(1, a.height - b.height)));
}

function showBeat(index) {
  stage.dataset.beat = index;
  beats.forEach((el, i) => el.classList.toggle("on", i === index));
}

// The model eases towards the scroll position: smooth on a mouse wheel, and no jump when it loads mid-page.
function frame(now) {
  raf = 0;
  if (!isLive()) return;
  const target = progress();
  showBeat(beatAt(target));
  if (!scene) return;
  if (now < holdUntil) { last = now; queue(); return; }
  const step = 1 - Math.exp(-Math.min(0.05, Math.max(0, now - last) / 1000) * 9);
  last = now;
  shown = Math.abs(target - shown) < 0.0008 ? target : shown + (target - shown) * step;
  scene.render(shown);
  stage.dataset.progress = shown;
  if (shown !== target) queue();
}

function queue() {
  if (raf) return;
  if (performance.now() - last > 100) last = performance.now() - 16;
  raf = requestAnimationFrame(frame);
}

// Resizing clears the canvas, so draw again before the browser paints.
function resize() {
  if (scene && isLive()) { scene.resize(); scene.render(shown); }
  queue();
}

// The model always appears closed, exactly over the image, and starts moving only after the image is gone.
function reveal() {
  shown = 0;
  stage.dataset.progress = 0;
  holdUntil = performance.now() + FADE;
  stage.dataset.state = "live";
  resize();
}

async function loadScene() {
  const [{ createScene }, { loadModel }] = await Promise.all([import("./landing-scene.js"), import("./landing-model.js")]);
  scene = createScene(canvas, await loadModel());
}

async function applyMode() {
  root.classList.toggle("live", !failed && !window.landingStill());
  if (!isLive()) { stage.dataset.state = "still"; return; }
  if (stage.dataset.state === "live") return;
  if (scene) { reveal(); return; }
  stage.dataset.state = "poster";
  queue();
  try {
    await (loading ??= loadScene());
    if (isLive() && stage.dataset.state !== "live") reveal();
  } catch (err) {
    console.warn("3D scene unavailable, showing still images:", err);
    failed = true;
    applyMode();
  }
}

addEventListener("scroll", queue, { passive: true });
addEventListener("resize", queue);
addEventListener("a11y-change", applyMode);
matchMedia("(max-width: 899px)").addEventListener("change", applyMode);
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", applyMode);
canvas.addEventListener("webglcontextlost", () => { failed = true; applyMode(); });
new ResizeObserver(resize).observe(canvas);
applyMode();

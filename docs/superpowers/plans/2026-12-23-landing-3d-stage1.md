# Landing page, stage 1 Implementation Plan

> **For agentic workers:** execute with superpowers:executing-plans (native, one session). Stops at the end for the user's approval of motion and text.

**Goal:** The scroll landing page works end to end with a placeholder wardrobe made of boxes.

**Architecture:** A pure timeline module maps scroll progress to part offsets and text beats. A scene module draws a model whose part names follow the spec's contract, inside a fixed 4:3 box so that still image and canvas always share one camera. A controller chooses live or still mode. Only `landing-model.js` changes when the real GLB arrives.

**Tech Stack:** vanilla JS modules, Three.js 0.170.0 from jsDelivr (same as the designer), Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-23-landing-3d-design.md`

## Global Constraints

- Hebrew, RTL, always dark. High contrast always uses the existing black values.
- No amounts of money and no request to the server from the page.
- Still mode: width under 900px, `prefers-reduced-motion`, `a11y-calm`, no WebGL, or a failed load. The first three never download Three.js.
- No new dependency and no build step.

## Review Focus

- Text size 1.15 / 1.3 zooms `body`, so `vh` grows: the stage must still be one screen high.
- Reload or Back restores a mid-page scroll: the model must reach that pose by itself.
- Three.js slow or blocked: text, image and button work; blocked falls back to still mode.
- "Stop animations" turned on mid-scroll: switches at once, without a reload.
- Light device with high contrast: the page stays black.

## Task 1: Move the current home page

Files: `frontend/start.html` (from `index.html`), `frontend/js/ui.js` (nav), `e2e/tests/landing.spec.js`, `e2e/tests/a11y.spec.js`.

- [ ] Test: nav has "איך מתחילים" to `start.html` and "איך זה עובד" to `start.html#how`; `start.html` shows "שלוש דרכים להתחיל"; axe passes on it.
- [ ] Move the page, title "איך מתחילים · הנגריה", `header("start")`.

## Task 2: Timeline

Files: `frontend/js/landing-timeline.js`.
Produces: `beatAt(p: number): 0..5`; `partOffset(name: string, p: number): [x, y, z] | null` in metres, `null` for a name outside the contract.

- [ ] Tests: every part is at exactly 0 at p=0 and p=1; at p=0.3 only doors moved; at p=0.45 doors and interior moved and the body has not; at p=0.6 the body moved; beats change at 0.12, 0.30, 0.45, 0.62, 0.92.
- [ ] Implement.

## Task 3: Page, scene and modes

Files: `frontend/index.html`, `frontend/css/landing.css`, `frontend/js/landing-mode.js` (classic script, before first paint), `frontend/js/landing-model.js` (`loadModel(): Promise<THREE.Group>`), `frontend/js/landing-scene.js` (`createScene(canvas, model): {resize(), render(p)}`), `frontend/js/landing.js`, `frontend/img/landing-closed.webp`, `frontend/img/landing-open.webp`, `design-specs.md`.

- [ ] Tests: scroll down and back; button on the first screen opens the designer; each Review Focus line; still modes do not request Three.js; axe in live and still modes.
- [ ] Implement; render the two placeholder stills from the scene itself.
- [ ] Full `pytest` and Playwright, a look at 1280 and 1440, `security-review`, commit. **Stop for approval.**

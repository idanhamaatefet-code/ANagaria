// Landing page: scroll animation or still images? Runs before the first paint, like prefs.js, so the layout does not jump.
window.landingStill = () => matchMedia("(max-width: 899px), (prefers-reduced-motion: reduce)").matches
  || document.documentElement.classList.contains("a11y-calm");
document.documentElement.classList.toggle("live", !window.landingStill());

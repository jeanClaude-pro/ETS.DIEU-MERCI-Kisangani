// Runs before the first paint so the page never flashes in the wrong theme.
// Kept in step with src/services/theme.ts, which takes over once loaded.
(function () {
  var choice = null;
  try { choice = localStorage.getItem("theme"); } catch (error) { /* storage blocked: follow the system */ }
  var dark = choice === "dark" || (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();

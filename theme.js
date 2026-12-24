// Applies the saved theme before the page is drawn, so it does not flash light first.
// Loaded in <head>. No saved choice means "follow the system setting".
(function () {
  try {
    const theme = localStorage.getItem('pto-planner-theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch {
    // Storage can be blocked (private windows); the system theme is used then.
  }
})();

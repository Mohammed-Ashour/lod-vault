const popupApp = LodVaultPopupApp.createApp({ store: LodVaultStore, chrome });

document.addEventListener("DOMContentLoaded", () => {
  void popupApp.init();

  // The Data pane is toggled from the header gear; the main pane (study
  // strip + search + word list) is the default view.
  const dataToggle = document.getElementById("toggle-data-pane");
  const mainPane = document.getElementById("main-pane");
  const statsPane = document.getElementById("stats-pane");

  // Inactive panes are display:none, which already keeps them out of the tab
  // order. tabindex="-1" lets focus follow a pane switch, so keyboard and
  // screen-reader users land inside the view they just opened (its aria-label
  // is announced) instead of staying on the header toggle.
  for (const pane of [mainPane, statsPane]) {
    pane?.setAttribute("tabindex", "-1");
  }

  const showPane = (name, { focus = true } = {}) => {
    const showData = name === "stats";
    mainPane?.classList.toggle("is-active", !showData);
    statsPane?.classList.toggle("is-active", showData);
    dataToggle?.setAttribute("aria-expanded", String(showData));
    // Reopening the Data pane starts back at the top instead of mid-page.
    // The main pane keeps its own scroll position and query untouched.
    if (showData && statsPane) statsPane.scrollTop = 0;
    if (showData) void popupApp.refreshDataStatus();
    if (focus) (showData ? statsPane : mainPane)?.focus({ preventScroll: true });
  };

  dataToggle?.addEventListener("click", () => {
    const showData = !statsPane?.classList.contains("is-active");
    showPane(showData ? "stats" : "main");
  });

  // Escape is the keyboard return path from the Data pane: it switches back
  // to the main pane and restores focus to the toggle that opened it.
  const escapeToMainPane = (event) => {
    if (event.key !== "Escape" || !statsPane?.classList.contains("is-active")) return;
    event.preventDefault();
    showPane("main", { focus: false });
    dataToggle?.focus({ preventScroll: true });
  };
  statsPane?.addEventListener("keydown", escapeToMainPane);
  dataToggle?.addEventListener("keydown", escapeToMainPane);

  // The empty-state CTA switches to LOD dictionary search and focuses the
  // input so the first-open experience leads straight into a search.
  document.getElementById("empty-search-lod")?.addEventListener("click", () => {
    document.getElementById("search-source-lod")?.click();
    document.getElementById("search-input")?.focus();
  });
}, { once: true });

window.addEventListener("unload", () => popupApp.destroy());

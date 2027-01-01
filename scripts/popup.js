const popupApp = LodVaultPopupApp.createApp({ store: LodVaultStore, chrome });

document.addEventListener("DOMContentLoaded", () => {
  void popupApp.init();

  // The Data pane is toggled from the header gear; the main pane (study
  // strip + search + word list) is the default view.
  const dataToggle = document.getElementById("toggle-data-pane");
  const mainPane = document.getElementById("main-pane");
  const statsPane = document.getElementById("stats-pane");

  const showPane = (name) => {
    const showData = name === "stats";
    mainPane?.classList.toggle("is-active", !showData);
    statsPane?.classList.toggle("is-active", showData);
    dataToggle?.setAttribute("aria-expanded", String(showData));
    if (showData) void popupApp.refreshDataStatus();
  };

  dataToggle?.addEventListener("click", () => {
    const showData = !statsPane?.classList.contains("is-active");
    showPane(showData ? "stats" : "main");
  });

  // The empty-state CTA switches to LOD dictionary search and focuses the
  // input so the first-open experience leads straight into a search.
  document.getElementById("empty-search-lod")?.addEventListener("click", () => {
    document.getElementById("search-source-lod")?.click();
    document.getElementById("search-input")?.focus();
  });
}, { once: true });

window.addEventListener("unload", () => popupApp.destroy());

const popupApp = LodVaultPopupApp.createApp({ store: LodVaultStore, chrome });

document.addEventListener("DOMContentLoaded", () => {
  void popupApp.init();

  const tabs = document.querySelector(".popup-tabs");
  const showPane = (name) => {
    document.querySelectorAll(".popup-tab").forEach((tab) => {
      const active = tab.dataset.pane === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll(".popup-pane").forEach((pane) => {
      pane.classList.toggle("is-active", pane.dataset.pane === name);
    });
    if (name === "stats") void popupApp.refreshDataStatus();
  };

  tabs?.addEventListener("click", (event) => {
    const tab = event.target.closest(".popup-tab");
    if (tab) showPane(tab.dataset.pane);
  });

  tabs?.addEventListener("keydown", (event) => {
    if (!event.target.matches(".popup-tab") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...tabs.querySelectorAll(".popup-tab")];
    const index = items.indexOf(event.target);
    const next = event.key === "Home" ? items[0] : event.key === "End" ? items.at(-1)
      : items[(index + (event.key === "ArrowRight" ? 1 : items.length - 1)) % items.length];
    showPane(next.dataset.pane);
    next.focus();
  });

  // The open word on Today points to its full row in Words.
  document.getElementById("today-current-show")?.addEventListener("click", () => {
    showPane("words");
    // Search LOD hides the vault panel and a vault query can filter the
    // current word out; reset both so the row is actually visible.
    popupApp.lookup.resetToVault();
    document.getElementById("words-tab")?.focus();
    document.getElementById("current-page-card")?.scrollIntoView?.({ block: "nearest" });
  });

  // The popup opens on Today: the day's review comes first. The last tab is
  // not persisted.
  showPane(tabs?.querySelector(".is-active")?.dataset.pane || "today");
}, { once: true });

window.addEventListener("unload", () => popupApp.destroy());

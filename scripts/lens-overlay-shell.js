(() => {
  const ROOT_ID = "lodvault-lens-overlay-root";
  const FOCUSABLE = 'button:not([disabled]):not([hidden]), a[href], textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const TRANSLATION_ORDER = ["en", "fr", "de", "pt", "nl"];

  function getUi() {
    return globalThis.LodVaultInpageUi || null;
  }

  function iconMarkup(name, opts) {
    return getUi()?.iconMarkup(name, opts) || "";
  }

  function escapeText(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Always-visible translation list for single-word mode (EN/FR/DE…). */
  function buildTranslationsMarkup(entry, store) {
    const translations = entry?.translations || {};
    const order = Array.isArray(store?.TRANSLATION_LANGUAGE_ORDER) && store.TRANSLATION_LANGUAGE_ORDER.length
      ? store.TRANSLATION_LANGUAGE_ORDER
      : TRANSLATION_ORDER;
    const rows = order
      .filter((lang) => String(translations[lang] || "").trim())
      .map((lang) => {
        const label = store?.TRANSLATION_LANGUAGE_LABELS?.[lang] || lang.toUpperCase();
        const value = String(translations[lang]).split(" · ").join(", ");
        return `<dt class="lodvault-lens-tr-lang" title="${escapeText(label)}">${escapeText(lang.toUpperCase())}</dt>`
          + `<dd class="lodvault-lens-tr-value">${escapeText(value)}</dd>`;
      });
    return rows.length ? `<dl class="lodvault-lens-translations">${rows.join("")}</dl>` : "";
  }

  /** entry-presenter emits a ▶ glyph in its meaning toggle; swap it for the chevron icon. */
  function upgradeGlyphIcons(container) {
    const ui = getUi();
    if (!ui || !container) return;
    container.querySelectorAll(".meaning-toggle-arrow").forEach((arrow) => {
      if (arrow.querySelector(".lv-i")) return;
      arrow.setAttribute("aria-hidden", "true");
      ui.setIcon(arrow, "chevron-right");
    });
  }

  function createShell(handlers = {}) {
    function getRoot() {
      return document.getElementById(ROOT_ID);
    }

    function getSelectionRect() {
      const selection = window.getSelection?.();
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

      try {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect || (!rect.width && !rect.height)) return null;
        return rect;
      } catch {
        return null;
      }
    }

    function ensureRoot() {
      let root = getRoot();
      if (root) return root;

      root = document.createElement("div");
      root.id = ROOT_ID;
      LodVaultStore.setHtml(root, `
        <div class="lodvault-lens-backdrop"></div>
        <section class="lodvault-lens-panel" role="dialog" aria-modal="true" aria-labelledby="lodvault-lens-title" tabindex="-1">
          <header class="lodvault-lens-header">
            <span class="lodvault-lens-brand" id="lodvault-lens-title"><b>LOD</b> Lens</span>
            <button type="button" class="lodvault-lens-close" aria-label="Close LOD Lens" title="Close (Esc)">${iconMarkup("x")}</button>
          </header>
          <div class="lodvault-lens-status" role="status" aria-live="polite">Loading…</div>
          <div class="lodvault-lens-result is-hidden">
            <div class="lodvault-lens-result-top">
              <div>
                <div class="lodvault-lens-title-row">
                  <h2 class="lodvault-lens-word">—</h2>
                  <button type="button" class="lodvault-lens-audio audio-btn" data-audio-id="" aria-label="Play pronunciation" title="Play pronunciation" hidden>${iconMarkup("audio")}</button>
                  <span class="lodvault-lens-saved is-hidden">${iconMarkup("check")}Saved</span>
                </div>
                <p class="lodvault-lens-meta"></p>
              </div>
              <a class="lodvault-lens-open" href="#" target="_blank" rel="noreferrer">Open on LOD ${iconMarkup("external-link")}</a>
            </div>
            <div class="lodvault-lens-meanings"></div>
            <p class="lodvault-lens-example is-hidden"></p>
            <div class="lodvault-lens-actions">
              <button type="button" class="lodvault-lens-save toggle-pill toggle-fav" data-list="favorite" aria-pressed="false">
                <span class="toggle-pill-icon" aria-hidden="true">${iconMarkup("star")}</span>
                <span class="toggle-pill-label">Favorite</span>
              </button>
              <button type="button" class="lodvault-lens-save toggle-pill toggle-study" data-list="study" aria-pressed="false">
                <span class="toggle-pill-icon" aria-hidden="true">${iconMarkup("plus")}</span>
                <span class="toggle-pill-label">Study</span>
              </button>
            </div>
          </div>
          <div class="lodvault-lens-candidates is-hidden">
            <p class="lodvault-lens-label">Choose a match</p>
            <div class="lodvault-lens-candidate-list"></div>
          </div>
          <div class="lodvault-lens-sentence is-hidden"></div>
        </section>
      `);

      root.addEventListener("click", (event) => {
        const closeButton = event.target.closest(".lodvault-lens-close, .lodvault-lens-backdrop");
        if (closeButton) {
          handlers.onClose?.();
          return;
        }

        const audioButton = event.target.closest(".lodvault-lens-audio");
        if (audioButton) {
          handlers.onAudio?.(audioButton);
          return;
        }

        const suggestionButton = event.target.closest(".lodvault-lens-suggestion[data-query]");
        if (suggestionButton) {
          handlers.onSuggestion?.({
            query: suggestionButton.dataset.query || "",
            entryId: suggestionButton.dataset.entryId || "",
            url: suggestionButton.dataset.url || ""
          });
          return;
        }

        const candidateButton = event.target.closest(".lodvault-lens-candidate[data-entry-id]");
        if (candidateButton?.dataset.entryId) {
          handlers.onCandidate?.(candidateButton.dataset.entryId);
          return;
        }

        const saveButton = event.target.closest(".lodvault-lens-save[data-list]");
        if (saveButton) {
          handlers.onSaveToggle?.(saveButton.dataset.list || "");
          return;
        }

        const meaningToggle = event.target.closest(".meaning-toggle");
        if (meaningToggle) {
          const isOpen = meaningToggle.getAttribute("aria-expanded") === "true";
          meaningToggle.setAttribute("aria-expanded", isOpen ? "false" : "true");
          const panel = meaningToggle.nextElementSibling;
          if (panel?.classList.contains("meaning-expand")) {
            panel.classList.toggle("is-open", !isOpen);
          }
          return;
        }

        const accordionHeader = event.target.closest(".lodvault-lens-accordion-header");
        if (accordionHeader) {
          const item = accordionHeader.closest(".lodvault-lens-accordion-item");
          if (item) {
            const open = item.classList.toggle("lodvault-lens-accordion-open");
            accordionHeader.setAttribute("aria-expanded", open ? "true" : "false");
            renderBulkAccordionToggleState();
          }
          return;
        }

        const sentenceCandidate = event.target.closest(".lodvault-lens-sentence-candidate");
        if (sentenceCandidate?.classList.contains("lodvault-lens-sentence-suggestion")) {
          handlers.onSentenceSuggestion?.({
            query: sentenceCandidate.dataset.query || "",
            entryId: sentenceCandidate.dataset.entryId || "",
            url: sentenceCandidate.dataset.url || ""
          });
          return;
        }

        if (sentenceCandidate?.dataset.entryId) {
          handlers.onSentenceCandidate?.({
            wordIdx: Number.parseInt(sentenceCandidate.dataset.wordIdx, 10),
            entryId: sentenceCandidate.dataset.entryId || ""
          });
          return;
        }

        const sentenceSaveBtn = event.target.closest(".lodvault-lens-sentence-save[data-list]");
        if (sentenceSaveBtn) {
          handlers.onSentenceSaveToggle?.({
            wordIdx: Number.parseInt(sentenceSaveBtn.dataset.wordIdx, 10),
            listName: sentenceSaveBtn.dataset.list || ""
          });
          return;
        }

        const bulkStudyBtn = event.target.closest(".lodvault-lens-bulk-study");
        if (bulkStudyBtn) {
          handlers.onBulkStudy?.();
          return;
        }

        const bulkToggleBtn = event.target.closest(".lodvault-lens-bulk-toggle");
        if (bulkToggleBtn) {
          const isExpanded = bulkToggleBtn.getAttribute("aria-pressed") === "true";
          toggleAllAccordion(!isExpanded);
          return;
        }

        const wordChip = event.target.closest(".lodvault-lens-word-chip[data-word-idx]");
        if (wordChip) {
          const idx = wordChip.dataset.wordIdx;
          const accordionItem = root.querySelector(`.lodvault-lens-accordion-item[data-word-idx="${idx}"]`);
          if (accordionItem) {
            accordionItem.classList.add("lodvault-lens-accordion-open");
            accordionItem.querySelector(".lodvault-lens-accordion-header")?.setAttribute("aria-expanded", "true");
            renderBulkAccordionToggleState();
            accordionItem.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      });

      document.addEventListener("keydown", (event) => {
        if (!getRoot()?.classList.contains("is-visible")) return;
        if (event.key === "Escape") {
          event.stopPropagation();
          handlers.onClose?.();
          return;
        }
        if (event.key === "Tab") {
          trapFocus(event);
        }
      }, true);

      getUi()?.bindTheme(root);
      document.documentElement.appendChild(root);
      return root;
    }

    function setStatus(message) {
      const root = ensureRoot();
      const status = root.querySelector(".lodvault-lens-status");
      status.textContent = message;
    }

    function positionPanel() {
      const root = ensureRoot();
      const panel = root.querySelector(".lodvault-lens-panel");
      const rect = getSelectionRect();

      if (!rect) {
        panel.style.left = "16px";
        panel.style.top = "16px";
        return;
      }

      const padding = 12;
      const gap = 10;
      const panelRect = panel.getBoundingClientRect();
      const width = Math.max(panelRect.width || panel.offsetWidth || 0, 330);
      const height = Math.max(panelRect.height || panel.offsetHeight || 0, 220);
      const minLeft = window.scrollX + padding;
      const maxLeft = window.scrollX + window.innerWidth - width - padding;
      const minTop = window.scrollY + padding;
      const maxTop = window.scrollY + window.innerHeight - height - padding;
      let left = rect.left + window.scrollX;
      let top = rect.bottom + window.scrollY + gap;

      left = Math.min(Math.max(left, minLeft), Math.max(minLeft, maxLeft));
      if (top > maxTop) {
        top = rect.top + window.scrollY - height - gap;
      }
      top = Math.min(Math.max(top, minTop), Math.max(minTop, maxTop));

      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    }

    let returnFocusTarget = null;

    function getFocusable(root) {
      return Array.from(root.querySelectorAll(`.lodvault-lens-panel ${FOCUSABLE.split(", ").join(", .lodvault-lens-panel ")}`))
        .filter((element) => !element.closest(".is-hidden, [hidden]"));
    }

    // aria-modal dialog: keep Tab inside the panel while it is open.
    function trapFocus(event) {
      const root = getRoot();
      const panel = root?.querySelector(".lodvault-lens-panel");
      if (!panel) return;
      const focusable = getFocusable(root);
      if (!focusable.length) {
        event.preventDefault();
        panel.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
      } else if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    }

    function show() {
      const root = ensureRoot();
      const wasVisible = root.classList.contains("is-visible");
      root.classList.add("is-visible");
      positionPanel();
      if (wasVisible) return;

      const active = document.activeElement;
      returnFocusTarget = active && active !== document.body && !root.contains(active) ? active : null;
      const closeButton = root.querySelector(".lodvault-lens-close");
      (closeButton || root.querySelector(".lodvault-lens-panel"))?.focus?.({ preventScroll: true });
    }

    function restoreFocus(root) {
      const target = returnFocusTarget;
      returnFocusTarget = null;
      const focusInside = root.contains(document.activeElement);
      if (target?.isConnected && typeof target.focus === "function" && target.getClientRects?.().length) {
        target.focus({ preventScroll: true });
        return;
      }
      if (focusInside) document.activeElement.blur?.();
    }

    function close() {
      const root = getRoot();
      if (!root) return;
      const wasVisible = root.classList.contains("is-visible");
      root.classList.remove("is-visible");
      if (wasVisible) restoreFocus(root);
      root.classList.remove("lodvault-sentence-mode");
      const sentencePanel = root.querySelector(".lodvault-lens-sentence");
      if (sentencePanel) {
        sentencePanel.classList.add("is-hidden");
        sentencePanel.innerHTML = "";
      }
    }

    function setBusy(isBusy) {
      const root = ensureRoot();
      root.querySelectorAll([
        ".lodvault-lens-save",
        ".lodvault-lens-sentence-save",
        ".lodvault-lens-bulk-study",
        ".lodvault-lens-bulk-toggle",
        ".lodvault-lens-sentence-candidate"
      ].join(", ")).forEach((button) => {
        button.disabled = Boolean(isBusy);
      });
    }

    function renderWordSavedState(savedEntry) {
      const root = ensureRoot();
      const favoriteButton = root.querySelector('.lodvault-lens-save[data-list="favorite"]');
      const studyButton = root.querySelector('.lodvault-lens-save[data-list="study"]');
      const badge = root.querySelector(".lodvault-lens-saved");

      badge.classList.toggle("is-hidden", !savedEntry);
      LodVaultStore.setHtml(favoriteButton.querySelector(".toggle-pill-icon"), iconMarkup("star", { filled: Boolean(savedEntry?.favorite) }));
      LodVaultStore.setHtml(studyButton.querySelector(".toggle-pill-icon"), iconMarkup(savedEntry?.study ? "check" : "plus"));
      favoriteButton.classList.toggle("is-active", Boolean(savedEntry?.favorite));
      studyButton.classList.toggle("is-active", Boolean(savedEntry?.study));
      favoriteButton.setAttribute("aria-pressed", savedEntry?.favorite ? "true" : "false");
      studyButton.setAttribute("aria-pressed", savedEntry?.study ? "true" : "false");
    }

    function renderWordEntry({ entry, savedEntry, store }) {
      const root = ensureRoot();
      const result = root.querySelector(".lodvault-lens-result");
      const candidates = root.querySelector(".lodvault-lens-candidates");
      const sentence = root.querySelector(".lodvault-lens-sentence");
      result.classList.toggle("is-hidden", !entry);
      candidates.classList.add("is-hidden");
      sentence.classList.add("is-hidden");
      root.classList.remove("lodvault-sentence-mode");
      root.querySelector(".lodvault-lens-candidate-list").innerHTML = "";

      if (!entry) {
        renderWordSavedState(savedEntry);
        positionPanel();
        return;
      }

      root.querySelector(".lodvault-lens-word").textContent = entry.word || "";
      const audioButton = root.querySelector(".lodvault-lens-audio");
      if (audioButton) {
        audioButton.dataset.audioId = entry.id || "";
        audioButton.hidden = !entry.id;
        audioButton.classList.remove("is-playing", "is-error");
      }
      root.querySelector(".lodvault-lens-meta").textContent = [entry.pos, entry.inflection].filter(Boolean).join(" · ");
      LodVaultStore.setHtml(root.querySelector(".lodvault-lens-meanings"), buildTranslationsMarkup(entry, store));
      root.querySelector(".lodvault-lens-open").href = entry.url || "https://lod.lu";

      const example = root.querySelector(".lodvault-lens-example");
      if (entry.example) {
        example.textContent = entry.example;
        example.classList.remove("is-hidden");
      } else {
        example.textContent = "";
        example.classList.add("is-hidden");
      }

      renderWordSavedState(savedEntry);
      positionPanel();
    }

    function renderCandidates({ candidates, query, store, renderers }) {
      const root = ensureRoot();
      root.querySelector(".lodvault-lens-result").classList.add("is-hidden");
      root.querySelector(".lodvault-lens-sentence").classList.add("is-hidden");
      root.classList.remove("lodvault-sentence-mode");
      const candidatesSection = root.querySelector(".lodvault-lens-candidates");
      const list = root.querySelector(".lodvault-lens-candidate-list");
      candidatesSection.classList.remove("is-hidden");
      root.querySelector(".lodvault-lens-label").textContent = "Choose a match";
      LodVaultStore.setHtml(list, renderers.renderCandidatesMarkup(candidates, store));
      setStatus(`Found ${candidates.length} matches for "${query}".`);
      positionPanel();
    }

    function renderSuggestions({ suggestions, query, store, renderers }) {
      const root = ensureRoot();
      root.querySelector(".lodvault-lens-result").classList.add("is-hidden");
      root.querySelector(".lodvault-lens-sentence").classList.add("is-hidden");
      root.classList.remove("lodvault-sentence-mode");
      const candidatesSection = root.querySelector(".lodvault-lens-candidates");
      const list = root.querySelector(".lodvault-lens-candidate-list");
      candidatesSection.classList.remove("is-hidden");
      root.querySelector(".lodvault-lens-label").textContent = `Did you mean… (${query})`;
      LodVaultStore.setHtml(list, renderers.renderSuggestionsMarkup(suggestions, store));
      setStatus(`No exact LOD match found for "${query}".`);
      positionPanel();
    }

    function showSentenceMode() {
      const root = ensureRoot();
      root.querySelector(".lodvault-lens-result").classList.add("is-hidden");
      root.querySelector(".lodvault-lens-candidates").classList.add("is-hidden");
      root.querySelector(".lodvault-lens-sentence").classList.remove("is-hidden");
      root.classList.add("lodvault-sentence-mode");
      positionPanel();
    }

    function renderSentenceLoading(wordCount) {
      const root = ensureRoot();
      LodVaultStore.setHtml(root.querySelector(".lodvault-lens-sentence"), `<p class="lodvault-lens-sentence-loading">Looking up ${wordCount} words…</p>`);
      showSentenceMode();
    }

    function renderSentenceError(message) {
      const root = ensureRoot();
      LodVaultStore.setHtml(root.querySelector(".lodvault-lens-sentence"), `<p class="lodvault-lens-accordion-hint">${message}</p>`);
      showSentenceMode();
    }

    function renderSentence(markup) {
      const root = ensureRoot();
      const sentence = root.querySelector(".lodvault-lens-sentence");
      LodVaultStore.setHtml(sentence, markup);
      upgradeGlyphIcons(sentence);
      showSentenceMode();
      renderBulkAccordionToggleState();
    }

    function getSentenceOpenWordIndexes() {
      const root = getRoot();
      if (!root) return [];
      return Array.from(root.querySelectorAll(".lodvault-lens-accordion-item.lodvault-lens-accordion-open"))
        .map((item) => item.dataset.wordIdx)
        .filter((value) => value != null);
    }

    function renderBulkAccordionToggleState() {
      const root = getRoot();
      if (!root) return;
      const button = root.querySelector(".lodvault-lens-bulk-toggle");
      if (!button) return;

      const items = Array.from(root.querySelectorAll(".lodvault-lens-accordion-item"));
      const allExpanded = items.length > 0 && items.every((item) => item.classList.contains("lodvault-lens-accordion-open"));

      button.setAttribute("aria-pressed", allExpanded ? "true" : "false");
      button.classList.toggle("is-active", allExpanded);
      LodVaultStore.setHtml(button.querySelector(".toggle-pill-icon"), iconMarkup("chevron-down", { className: allExpanded ? "is-flipped" : "" }));
      button.querySelector(".toggle-pill-label").textContent = allExpanded ? "Collapse all" : "Expand all";
    }

    function toggleAllAccordion(expand) {
      const root = ensureRoot();
      root.querySelectorAll(".lodvault-lens-accordion-item").forEach((item) => {
        item.classList.toggle("lodvault-lens-accordion-open", expand);
        item.querySelector(".lodvault-lens-accordion-header")?.setAttribute("aria-expanded", expand ? "true" : "false");
      });
      renderBulkAccordionToggleState();
    }

    return {
      ensureRoot,
      show,
      close,
      setStatus,
      setBusy,
      renderWordEntry,
      renderCandidates,
      renderSuggestions,
      renderSentenceLoading,
      renderSentenceError,
      renderSentence,
      getSentenceOpenWordIndexes
    };
  }

  globalThis.LodVaultLensOverlayShell = {
    createShell
  };
})();

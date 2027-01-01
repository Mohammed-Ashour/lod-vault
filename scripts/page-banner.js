(() => {
  function createController(options = {}) {
    const BANNER_ID = options.bannerId || "lodvault-banner";
    const getCurrentEntry = typeof options.getCurrentEntry === "function"
      ? options.getCurrentEntry
      : () => null;
    const getCurrentAutoMode = typeof options.getCurrentAutoMode === "function"
      ? options.getCurrentAutoMode
      : () => false;
    const onPopupStateChange = typeof options.onPopupStateChange === "function"
      ? options.onPopupStateChange
      : () => {};
    const isContextInvalidated = typeof options.isContextInvalidated === "function"
      ? options.isContextInvalidated
      : () => false;
    const onInvalidate = typeof options.onInvalidate === "function"
      ? options.onInvalidate
      : null;
    const store = options.store || globalThis.LodVaultStore || {};
    const articleReader = options.articleReader || globalThis.LodVaultArticleReader || {};

    let lastRenderKey = "";
    const bannerNoteController = store.createNoteAutosaveController({
      isBlocked: () => isContextInvalidated(),
      setStatus: (_textarea, message, tone = "") => setBannerNoteMeta(message, tone),
      saveNote: (noteId, requestValue) => store.saveNote(noteId, requestValue),
      getIdleMessage: () => "Auto-saves",
      getSavingMessage: () => "Saving…",
      getSavedMessage: ({ savedEntry, changedSinceRequest }) => changedSinceRequest ? "Saving…" : savedEntry?.note ? "Saved" : "Cleared",
      getErrorMessage: () => "Could not save",
      onSaved: async ({ textarea, savedEntry }) => {
        const sourceEntry = getCurrentEntry() || { id: textarea.dataset.noteId || savedEntry?.id || "", url: location.href };
        lastRenderKey = "";
        applyState(savedEntry, sourceEntry);
        onPopupStateChange(sourceEntry, savedEntry);
      },
      onError: async ({ error }) => {
        if (String(error || "").includes("Extension context invalidated") || String(error || "").includes("Extension updated — refresh the page")) {
          if (onInvalidate) {
            onInvalidate();
          } else {
            handleInvalidatedContext();
          }
          return true;
        }
        return false;
      },
      shouldKeepScheduling: (textarea) => Boolean(textarea?.isConnected)
    });

    function getBanner() {
      return document.getElementById(BANNER_ID);
    }

    function getBannerNoteInput() {
      return getBanner()?.querySelector(".lodw-note-input") || null;
    }

    function setBannerNoteMeta(message, tone = "") {
      const meta = getBanner()?.querySelector(".lodw-meta");
      if (!meta) return;
      meta.textContent = message;
      meta.dataset.tone = tone;
    }

    function setBannerNoteExpanded(noteToggle, noteBody, expanded) {
      if (noteToggle) {
        noteToggle.classList.toggle("is-hidden", expanded);
        noteToggle.setAttribute("aria-expanded", expanded ? "true" : "false");
      }
      if (noteBody) {
        noteBody.classList.toggle("is-hidden", !expanded);
      }
    }

    function syncBannerNote(savedEntry, sourceEntry = getCurrentEntry()) {
      const textarea = getBannerNoteInput();
      if (!textarea) return;

      const banner = getBanner();
      const noteToggle = banner?.querySelector(".lodw-note-toggle");
      const noteBody = banner?.querySelector(".lodw-note-body");
      const noteId = sourceEntry?.id || savedEntry?.id || "";
      const savedValue = savedEntry?.note || "";
      const isSameEntry = textarea.dataset.noteId === noteId;
      const isDirty = isSameEntry && textarea.dataset.dirty === "true";
      const isFocused = document.activeElement === textarea;

      if (!noteId) {
        bannerNoteController.clear(textarea);
        textarea.value = "";
        textarea.dataset.noteId = "";
        textarea.dataset.savedValue = "";
        textarea.dataset.dirty = "";
        textarea.disabled = true;
        textarea.placeholder = "Open a word to add a note.";
        setBannerNoteExpanded(noteToggle, noteBody, false);
        setBannerNoteMeta("Open a word to add a note.");
        return;
      }

      textarea.dataset.noteId = noteId;
      textarea.dataset.savedValue = savedValue;
      textarea.placeholder = savedEntry
        ? "Add a note…"
        : "Save to enable notes…";
      textarea.disabled = !savedEntry || isContextInvalidated();

      if (noteToggle) noteToggle.disabled = !savedEntry || isContextInvalidated();
      if (savedValue) {
        setBannerNoteExpanded(noteToggle, noteBody, true);
      } else if (!isSameEntry && !isFocused) {
        setBannerNoteExpanded(noteToggle, noteBody, false);
      }

      if (!isDirty && (!isFocused || !isSameEntry)) {
        textarea.value = savedValue;
      }

      if (!savedEntry) {
        bannerNoteController.clear(textarea);
        textarea.dataset.dirty = "";
        textarea.value = "";
        setBannerNoteMeta("Save to enable notes.");
        return;
      }

      if (!isDirty) {
        setBannerNoteMeta(savedValue ? "Saved" : "Auto-saves");
      }
    }

    const LIST_LABELS = { favorite: "Favorite", study: "Study" };
    const TRANSLATION_ORDER = Array.isArray(store.TRANSLATION_LANGUAGE_ORDER) && store.TRANSLATION_LANGUAGE_ORDER.length
      ? store.TRANSLATION_LANGUAGE_ORDER
      : ["en", "fr", "de", "pt", "nl"];
    let bannerAudio = null;

    function getUi() {
      return globalThis.LodVaultInpageUi || null;
    }

    function setButtonIcon(element, name, opts = {}) {
      const ui = getUi();
      if (!element || !ui) return;
      const current = element.querySelector(".lv-i");
      const wantsFilled = Boolean(opts.filled);
      if (current?.classList.contains(`lv-i-${name}`) && current.classList.contains("is-filled") === wantsFilled) return;
      const next = ui.icon(name, opts);
      if (current) current.replaceWith(next);
      else element.prepend(next);
    }

    function renderListButton(button, active) {
      const listName = button.dataset.list;
      const isFavorite = listName === "favorite";
      setButtonIcon(button, isFavorite ? "star" : (active ? "check" : "plus"), { filled: isFavorite && active });
      let label = button.querySelector(".lodw-toggle-label");
      if (!label) {
        label = document.createElement("span");
        label.className = "lodw-toggle-label";
        button.appendChild(label);
      }
      label.textContent = LIST_LABELS[listName] || listName;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }

    function renderTranslations(banner, entry) {
      const row = banner.querySelector(".lodw-translations");
      if (!row) return;
      const translations = entry?.translations || {};
      const pairs = [];
      for (const lang of TRANSLATION_ORDER) {
        const value = String(translations[lang] || "").trim();
        if (!value) continue;
        const pair = document.createElement("span");
        pair.className = "lodw-tr";
        const code = document.createElement("abbr");
        code.className = "lodw-lang";
        code.textContent = lang.toUpperCase();
        code.title = store.TRANSLATION_LANGUAGE_LABELS?.[lang] || lang.toUpperCase();
        const text = document.createElement("span");
        text.className = "lodw-tr-value";
        text.textContent = value.split(" · ").join(", ");
        pair.append(code, text);
        pairs.push(pair);
      }
      row.replaceChildren(...pairs);
      row.classList.toggle("is-hidden", pairs.length === 0);
    }

    function setAudioState(button, state) {
      if (!button) return;
      button.classList.toggle("is-playing", state === "playing");
      button.classList.toggle("is-error", state === "error");
      const label = state === "error" ? "Pronunciation unavailable" : "Play pronunciation";
      button.setAttribute("aria-label", label);
      button.title = label;
    }

    function stopBannerAudio() {
      if (!bannerAudio) return;
      bannerAudio.audio.pause();
      setAudioState(bannerAudio.button, "");
      bannerAudio = null;
    }

    function playBannerAudio(button) {
      const entry = getCurrentEntry();
      const id = String(entry?.id || "").trim().toLowerCase();
      if (!id || typeof Audio !== "function") return;

      const wasPlaying = bannerAudio?.button === button && bannerAudio?.id === id;
      stopBannerAudio();
      if (wasPlaying) return;

      const audio = new Audio(`https://lod.lu/uploads/OGG/${encodeURIComponent(id)}.ogg`);
      const current = { audio, button, id };
      bannerAudio = current;
      setAudioState(button, "");
      const fail = () => {
        if (bannerAudio !== current) return;
        bannerAudio = null;
        setAudioState(button, "error");
      };
      audio.addEventListener("playing", () => {
        if (bannerAudio === current) setAudioState(button, "playing");
      });
      audio.addEventListener("ended", () => {
        if (bannerAudio !== current) return;
        bannerAudio = null;
        setAudioState(button, "");
      });
      audio.addEventListener("error", fail);
      audio.play()?.catch?.(fail);
    }

    function ensureBanner() {
      const heading = articleReader.getHeadingElement?.();
      if (!heading) return null;

      let banner = getBanner();
      if (!banner) {
        banner = document.createElement("section");
        banner.id = BANNER_ID;
        store.setHtml(banner, `
          <div class="lodw-row">
            <span class="lodw-brand"><b>LOD</b>Vault</span>
            <div class="lodw-head">
              <span class="lodw-word"></span>
              <span class="lodw-info"></span>
              <span class="lodw-saved is-hidden"><span class="lodw-saved-label">Saved</span></span>
            </div>
            <div class="lodw-actions">
              <button type="button" class="lodw-audio" aria-label="Play pronunciation" title="Play pronunciation"></button>
              <button type="button" class="lodw-toggle" data-list="favorite" aria-pressed="false"></button>
              <button type="button" class="lodw-toggle" data-list="study" aria-pressed="false"></button>
              <button type="button" class="lodw-note-toggle" aria-expanded="false" aria-controls="lodw-note-input">
                <span class="lodw-note-icon" aria-hidden="true"></span>
                <span class="lodw-note-toggle-label">Add note</span>
              </button>
            </div>
          </div>
          <div class="lodw-translations is-hidden"></div>
          <div class="lodw-note-row">
            <div class="lodw-note-body is-hidden">
              <textarea id="lodw-note-input" class="lodw-note-input" rows="2" aria-label="Note" placeholder="Add a note…" disabled></textarea>
            </div>
          </div>
          <div class="lodw-meta">Save to enable notes.</div>
          <p class="lodw-action-feedback is-hidden" role="status" aria-live="polite"></p>
        `);

        const ui = getUi();
        ui?.bindTheme(banner);
        if (ui) {
          ui.setIcon(banner.querySelector(".lodw-audio"), "audio");
          ui.setIcon(banner.querySelector(".lodw-note-icon"), "pencil");
          banner.querySelector(".lodw-saved")?.prepend(ui.icon("check"));
        }
        for (const button of banner.querySelectorAll("button[data-list]")) {
          renderListButton(button, false);
        }

        banner.addEventListener("input", (event) => {
          const textarea = event.target.closest(".lodw-note-input");
          if (!textarea) return;
          bannerNoteController.markDirty(textarea);
        });

        banner.addEventListener("change", (event) => {
          const textarea = event.target.closest(".lodw-note-input");
          if (!textarea) return;
          bannerNoteController.commit(textarea);
        });

        banner.addEventListener("focusout", (event) => {
          const textarea = event.target.closest(".lodw-note-input");
          if (!textarea) return;
          bannerNoteController.commit(textarea);
        });

        banner.addEventListener("keydown", (event) => {
          const textarea = event.target.closest(".lodw-note-input");
          if (!textarea) return;
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            bannerNoteController.commit(textarea);
          }
        });

        banner.addEventListener("click", (event) => {
          const audioButton = event.target.closest(".lodw-audio");
          if (audioButton) {
            playBannerAudio(audioButton);
            return;
          }
          const toggle = event.target.closest(".lodw-note-toggle");
          if (!toggle || toggle.disabled) return;
          const noteBody = banner.querySelector(".lodw-note-body");
          if (!noteBody) return;
          setBannerNoteExpanded(toggle, noteBody, true);
          noteBody.querySelector(".lodw-note-input")?.focus();
        });
      }

      if (banner.parentElement !== heading.parentElement || banner.previousElementSibling !== heading) {
        heading.insertAdjacentElement("afterend", banner);
      }

      return banner;
    }

    function setActionFeedback(message, tone = "success") {
      const feedback = ensureBanner()?.querySelector(".lodw-action-feedback");
      if (!feedback) return;
      feedback.textContent = message;
      feedback.classList.toggle("is-error", tone === "error");
      feedback.classList.remove("is-hidden");
      setTimeout(() => feedback.classList.add("is-hidden"), 5000);
    }

    function setButtonsBusy(isBusy) {
      const banner = getBanner();
      if (!banner) return;
      for (const button of banner.querySelectorAll("button[data-list]")) {
        button.disabled = isBusy;
      }
    }

    function handleInvalidatedContext() {
      const banner = ensureBanner();
      if (!banner) return;

      banner.classList.add("is-warning");
      banner.querySelector(".lodw-word").textContent = "Extension updated";
      const infoEl = banner.querySelector(".lodw-info");
      infoEl.textContent = "Reload this page to re-enable.";
      infoEl.title = "";
      banner.querySelector(".lodw-saved")?.classList.add("is-hidden");
      banner.querySelector(".lodw-translations")?.classList.add("is-hidden");
      stopBannerAudio();
      const noteInput = getBannerNoteInput();
      if (noteInput) {
        bannerNoteController.clear(noteInput);
        noteInput.disabled = true;
      }
      setBannerNoteMeta("Reload this page to edit notes.", "error");
      setButtonsBusy(true);
    }

    function buildRenderKey(entry, savedEntry) {
      return JSON.stringify({
        entry,
        favorite: Boolean(savedEntry?.favorite),
        study: Boolean(savedEntry?.study),
        history: Boolean(savedEntry?.history),
        visitCount: Number(savedEntry?.visitCount || 0),
        lastVisitedAt: savedEntry?.lastVisitedAt || "",
        note: savedEntry?.note || "",
        autoMode: getCurrentAutoMode()
      });
    }

    function applyState(savedEntry, sourceEntry = getCurrentEntry()) {
      const entry = sourceEntry || savedEntry;
      const banner = ensureBanner();
      if (!banner) return;

      if (!entry) {
        const noteInput = getBannerNoteInput();
        if (noteInput) {
          bannerNoteController.clear(noteInput);
        }
        banner.style.display = "none";
        lastRenderKey = "";
        return;
      }

      const renderKey = buildRenderKey(entry, savedEntry);
      if (renderKey === lastRenderKey) return;
      lastRenderKey = renderKey;

      banner.style.display = "block";
      banner.classList.remove("is-warning");
      banner.querySelector(".lodw-word").textContent = entry.word || "";
      const infoEl = banner.querySelector(".lodw-info");
      const visitCount = Number(savedEntry?.visitCount || 0);
      const infoParts = [entry.pos || ""];
      if (visitCount > 0) infoParts.push(`Visited ${visitCount} ${visitCount === 1 ? "time" : "times"}`);
      infoEl.textContent = infoParts.filter(Boolean).join(" · ");
      infoEl.title = articleReader.infoTextFull?.(entry) || infoEl.textContent;

      banner.querySelector(".lodw-saved")?.classList.toggle("is-hidden", !savedEntry);
      const audioButton = banner.querySelector(".lodw-audio");
      if (audioButton) {
        if (bannerAudio && bannerAudio.id !== String(entry.id || "").toLowerCase()) stopBannerAudio();
        audioButton.hidden = !entry.id;
        if (!bannerAudio) setAudioState(audioButton, "");
      }
      renderTranslations(banner, entry);

      for (const button of banner.querySelectorAll("button[data-list]")) {
        const isFavorite = button.dataset.list === "favorite";
        const active = isFavorite ? Boolean(savedEntry?.favorite) : Boolean(savedEntry?.study);
        renderListButton(button, active);
      }

      syncBannerNote(savedEntry, entry);
    }

    function clearRenderKey() {
      lastRenderKey = "";
    }

    return {
      ensureBanner,
      setActionFeedback,
      setButtonsBusy,
      handleInvalidatedContext,
      applyState,
      clearRenderKey,
      noteAutosave: bannerNoteController
    };
  }

  globalThis.LodVaultPageBanner = {
    createController
  };
})();
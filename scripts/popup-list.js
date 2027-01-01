(() => {
  function createListModule(ctx) {
    const { store, chromeApi, state, elements, icons } = ctx;

    const LIST_LIMIT = 10;
    const openDetails = new Set();

    function renderSummary(entries) {
      const favoriteCount = entries.filter((entry) => entry.favorite).length;
      const studyCount = entries.filter((entry) => entry.study).length;
      const historyCount = entries.filter((entry) => entry.history).length;

      elements.favoriteCount.textContent = String(favoriteCount);
      elements.studyCount.textContent = String(studyCount);
      elements.historyCount.textContent = String(historyCount);
      elements.totalCount.textContent = String(entries.length);
    }

    function formatSearchStatus(filteredCount, totalCount) {
      if (!state.searchQuery) {
        return `${totalCount} word${totalCount === 1 ? "" : "s"}`;
      }
      return `${filteredCount} match${filteredCount === 1 ? "" : "es"} · ${totalCount} total`;
    }

    const shortDate = (() => {
      try {
        return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
      } catch {
        return null;
      }
    })();

    // Right-hand meta on a row: visits for words met on LOD, otherwise the
    // day the word was saved. Only stored values are shown.
    function entryMeta(entry) {
      if (entry.history) {
        const count = entry.visitCount || 1;
        const title = entry.lastVisitedAt ? `Last visited ${store.formatWhen(entry.lastVisitedAt)}` : "";
        return { text: `Visited ${count} time${count === 1 ? "" : "s"}`, title };
      }
      const savedAt = entry.createdAt || entry.updatedAt;
      const time = Date.parse(savedAt || "");
      if (!Number.isFinite(time) || !shortDate) return { text: "", title: "" };
      return { text: shortDate.format(new Date(time)), title: `Saved ${store.formatWhen(savedAt)}` };
    }

    // The word open in the active tab is shown once, as the highlighted first
    // row (#current-page-card), so its saved row is left out of the list.
    function currentId() {
      return state.currentEntry?.id || "";
    }

    function currentMatchesQuery() {
      const query = state.searchQuery.trim().toLowerCase();
      if (!query || !state.currentEntry) return true;
      const saved = findEntry(state.currentEntry.id);
      return store.buildSearchText(saved || state.currentEntry).includes(query);
    }

    let renderedCurrentId = null;

    function applyCurrentFilter() {
      elements.currentPageCard?.classList.toggle("is-filtered", !currentMatchesQuery());
    }

    // Called when the open word changes: re-render so the list drops (or
    // restores) that word's row instead of showing it twice.
    function syncCurrent() {
      if (renderedCurrentId !== null && renderedCurrentId !== currentId()) renderList();
      else applyCurrentFilter();
    }

    function filteredEntries(entries) {
      const query = state.searchQuery.trim().toLowerCase();
      if (!query) return entries;
      return entries.filter((entry) => store.buildSearchText(entry).includes(query));
    }

    function buildSavedItemMarkup(entry) {
      const hasNote = Boolean(entry.note);
      const meta = entryMeta(entry);
      const meanings = store.buildMeaningCollapsibleMarkup(entry);
      const id = store.escapeHtml(entry.id);
      const word = store.escapeHtml(entry.word);

      return `
        <article class="saved-item word-item" data-id="${id}">
          ${typeof store.buildAudioBtnMarkup === "function" ? store.buildAudioBtnMarkup(entry, { label: `Play ${entry.word}` }) : ""}
          <div class="word-item-head">
            <a href="${store.escapeHtml(entry.url)}" target="_blank" rel="noreferrer" class="word-link" lang="lb">${word}</a>${entry.pos ? `<span class="word-pos">${store.escapeHtml(entry.pos)}</span>` : ""}
            <button type="button" class="icon-btn word-delete control-delete" data-action="remove" data-id="${id}" aria-label="Delete ${word}" title="Delete saved word"><span data-icon="trash" data-icon-size="sm"></span></button>
          </div>
          ${meanings ? `<div class="item-meanings">${meanings}</div>` : ""}
          <div class="word-actions item-controls">
            <button type="button" class="toggle-pill toggle-fav ${entry.favorite ? "is-active" : ""}" data-action="toggle-favorite" data-id="${id}" aria-pressed="${entry.favorite ? "true" : "false"}" title="${entry.favorite ? "Remove from favorites" : "Add to favorites"}">${icons.pillMarkup("favorite", entry.favorite)}<span class="toggle-pill-label">Favorite</span></button>
            <button type="button" class="toggle-pill toggle-study ${entry.study ? "is-active" : ""}" data-action="toggle-study" data-id="${id}" aria-pressed="${entry.study ? "true" : "false"}" title="${entry.study ? "Remove from study list" : "Add to study list"}">${icons.pillMarkup("study", entry.study)}<span class="toggle-pill-label">Study</span></button>
            ${meta.text ? `<span class="word-meta"${meta.title ? ` title="${store.escapeHtml(meta.title)}"` : ""}>${store.escapeHtml(meta.text)}</span>` : ""}
          </div>
          <details class="saved-details"><summary><span class="disclosure-chevron" aria-hidden="true"><span data-icon="chevron-right" data-icon-size="sm"></span></span>Example &amp; note</summary>
          ${entry.example ? `<p class="item-example">${store.escapeHtml(entry.example)}</p>` : ""}
          <div class="note-section">
            <button type="button" class="note-toggle${hasNote ? " is-hidden" : ""}" data-action="toggle-note" data-id="${store.escapeHtml(entry.id)}" aria-label="Add a note">+ Note</button>
            <div class="note-body${hasNote ? "" : " is-hidden"}">
              <label class="note-label" for="note-${store.escapeHtml(entry.id)}">Note</label>
              <textarea id="note-${store.escapeHtml(entry.id)}" class="note-input" data-note-id="${store.escapeHtml(entry.id)}" data-saved-value="${store.escapeHtml(entry.note || "")}" placeholder="Add a note for this word...">${store.escapeHtml(entry.note || "")}</textarea>
            </div>
          </div>
          </details>
        </article>
      `;
    }

    async function renderSavedList() {
      const entries = await store.getEntries();
      state.savedEntries = entries;
      renderSummary(entries);
      renderList();
      ctx.lookup?.refreshSavedState();

      ctx.current.renderAutoMode();
      ctx.sync.renderSyncLanguages();
      ctx.sync.renderVerifiedSyncStatus();
      if (state.portableBackupReady) ctx.backup.renderPortableBackupStatus();

      // These sections are useful but must never hold the word list hostage.
      void Promise.allSettled([
        ctx.study?.refreshStudyCard(),
        ctx.current.syncCurrentCardState()
      ]);
    }

    function renderList() {
      const entries = state.savedEntries;
      const visibleEntries = filteredEntries(entries);
      const hasQuery = state.searchQuery.trim().length > 0;
      const openId = currentId();
      renderedCurrentId = openId;
      const displayEntries = (hasQuery ? visibleEntries : entries).filter((entry) => entry.id !== openId);
      const currentShown = Boolean(state.currentEntry) && currentMatchesQuery();
      applyCurrentFilter();

      if (state.searchSource !== "lod") {
        elements.searchStatus.textContent = formatSearchStatus(visibleEntries.length, entries.length);
      }

      if (!entries.length) {
        elements.savedList.innerHTML = "";
        elements.emptyState.classList.toggle("is-hidden", currentShown);
        elements.noResults.classList.add("is-hidden");
        return;
      }

      if (hasQuery && !visibleEntries.length && !currentShown) {
        elements.savedList.innerHTML = "";
        elements.emptyState.classList.add("is-hidden");
        elements.noResults.classList.remove("is-hidden");
        return;
      }

      elements.emptyState.classList.add("is-hidden");
      elements.noResults.classList.add("is-hidden");
      const capped = displayEntries.slice(0, LIST_LIMIT);
      let listMarkup = capped.map(buildSavedItemMarkup).join("");

      if (displayEntries.length > LIST_LIMIT) {
        listMarkup += hasQuery
          ? `<p class="list-overflow">Showing ${LIST_LIMIT} of ${displayEntries.length} matches. Refine your search to narrow down.</p>`
          : `<p class="list-overflow">Showing ${LIST_LIMIT} recent words. Type to search or open Vault to browse everything.</p>`;
      }
      // Reuse live note editors so storage refreshes cannot replace a focused
      // draft or detach the editor an in-flight autosave is updating.
      const notes = new Map();
      const active = document.activeElement;
      const focusedAction = active?.closest(".saved-item") && active.dataset.action
        ? { id: active.closest(".saved-item").dataset.id, action: active.dataset.action } : null;
      for (const row of elements.savedList.querySelectorAll(".saved-item")) {
        notes.set(row.dataset.id, row.querySelector(".note-section"));
        if (row.querySelector(".saved-details").open) openDetails.add(row.dataset.id);
        else openDetails.delete(row.dataset.id);
      }
      LodVaultStore.setHtml(elements.savedList, listMarkup);
      icons.hydrate(elements.savedList);
      for (const row of elements.savedList.querySelectorAll(".saved-item")) {
        row.querySelector(".saved-details").open = openDetails.has(row.dataset.id);
        const section = notes.get(row.dataset.id);
        if (!section) continue;
        const note = section.querySelector("textarea");
        const entry = displayEntries.find((item) => item.id === row.dataset.id);
        if (note !== active && note.dataset.dirty !== "true" && note.dataset.saving !== "true") {
          note.value = entry.note || "";
          note.dataset.savedValue = note.value;
        }
        row.querySelector(".note-section").replaceWith(section);
        if (note === active) note.focus({ preventScroll: true });
      }
      if (focusedAction) {
        [...elements.savedList.querySelectorAll("button[data-action]")]
          .find((button) => button.dataset.id === focusedAction.id && button.dataset.action === focusedAction.action)
          ?.focus({ preventScroll: true });
      }
    }

    function findEntry(id) {
      return state.savedEntries.find((entry) => entry.id === id) || null;
    }

    function onMeaningToggleClick(event) {
      const toggleBtn = event.target.closest(".meaning-toggle");
      if (!toggleBtn) return;
      event.preventDefault();
      event.stopPropagation();
      const isOpen = toggleBtn.getAttribute("aria-expanded") === "true";
      toggleBtn.setAttribute("aria-expanded", isOpen ? "false" : "true");
      const panel = toggleBtn.nextElementSibling;
      if (panel && panel.classList.contains("meaning-expand")) {
        panel.classList.toggle("is-open", !isOpen);
      }
    }

    async function onSavedListClick(event) {
      const toggleBtn = event.target.closest(".meaning-toggle");
      if (toggleBtn) {
        onMeaningToggleClick(event);
        return;
      }

      const audioBtn = event.target.closest(".audio-btn");
      if (audioBtn) {
        event.preventDefault();
        event.stopPropagation();
        const entry = findEntry(audioBtn.closest("[data-id]")?.dataset.id);
        if (entry && typeof store.playLodAudio === "function") {
          store.playLodAudio(entry);
        }
        return;
      }

      const button = event.target.closest("button[data-action]");
      if (!button || button.disabled) return;

      if (button.dataset.action === "toggle-note") {
        const noteBody = button.closest(".note-section")?.querySelector(".note-body");
        if (noteBody) {
          ctx.current.showNoteBody(noteBody);
          noteBody.querySelector(".note-input")?.focus();
        }
        return;
      }

      const entry = findEntry(button.dataset.id);
      if (!entry) return;

      const hadFocus = document.activeElement === button;
      button.disabled = true;

      try {
        if (button.dataset.action === "remove") {
          await ctx.deleteUndo.deleteEntry(entry);
        } else if (button.dataset.action === "toggle-favorite") {
          const savedEntry = await store.toggleList(entry, "favorite");
          ctx.showActionFeedback(typeof store.describeListAction === "function"
            ? store.describeListAction(entry, "favorite", savedEntry)
            : `Updated ${entry.word}.`);
        } else if (button.dataset.action === "toggle-study") {
          const savedEntry = await store.toggleList(entry, "study");
          ctx.showActionFeedback(typeof store.describeListAction === "function"
            ? store.describeListAction(entry, "study", savedEntry)
            : `Updated ${entry.word}.`);
        }

        await renderSavedList();
      } catch {
        ctx.showActionFeedback("Could not update your vault.", "error");
      } finally {
        button.disabled = false;
        if (hadFocus) {
          const next = [...elements.savedList.querySelectorAll("button[data-action]")]
            .find((item) => item.dataset.id === button.dataset.id && item.dataset.action === button.dataset.action);
          (next || (button.dataset.action === "remove" ? elements.deleteUndoButton : null))?.focus({ preventScroll: true });
        }
      }
    }

    function onSavedListInput(event) {
      const textarea = event.target.closest("textarea[data-note-id]");
      if (!textarea) return;
      delete textarea.dataset.discarded;
      ctx.noteAutosave.markDirty(textarea);
    }

    function onSavedListChange(event) {
      const textarea = event.target.closest("textarea[data-note-id]");
      if (!textarea) return;
      ctx.noteAutosave.commit(textarea);
    }

    function onSavedListFocusOut(event) {
      const textarea = event.target.closest("textarea[data-note-id]");
      if (!textarea) return;
      ctx.noteAutosave.commit(textarea);
    }

    function onSearchInput(event) {
      if (state.searchSource === "lod") {
        ctx.lookup.onInput(event);
        return;
      }
      state.searchQuery = event.target.value || "";
      renderList();
    }

    function openFlashcards() {
      chromeApi.tabs.create({ url: chromeApi.runtime.getURL("pages/flashcards.html") });
    }

    function openPreview() {
      chromeApi.tabs.create({ url: chromeApi.runtime.getURL("pages/preview.html") });
    }

    return {
      renderSavedList,
      renderList,
      formatSearchStatus,
      onSavedListClick,
      onSavedListInput,
      onSavedListChange,
      onSavedListFocusOut,
      onSearchInput,
      openFlashcards,
      openPreview,
      onMeaningToggleClick,
      applyCurrentFilter,
      syncCurrent
    };
  }

  globalThis.LodVaultPopupList = {
    create: createListModule
  };
})();

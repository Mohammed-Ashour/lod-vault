(() => {
  let refreshToken = 0;
  let hasQueue = false;
  let settings = null;

  function createStudyModule(ctx) {
    const { store, chromeApi, state, elements } = ctx;

    function renderStudyCard({ dueCount, newCount, reviewedToday, streak }) {
      if (!elements.studySummary) return;

      const hasWork = dueCount > 0 || newCount > 0;
      const parts = [];
      if (dueCount > 0) parts.push(`${dueCount} due`);
      if (newCount > 0) parts.push(`${newCount} new`);
      const summary = hasWork
        ? parts.join(" · ")
        : reviewedToday > 0 ? "All done for today" : "Nothing due right now";

      elements.studySummary.textContent = summary;
      elements.studySummary.classList.toggle("is-empty", !hasWork);

      if (elements.startDueReview) {
        elements.startDueReview.textContent = hasWork ? "Start review" : "Study cards";
      }

      if (elements.studyActivity) {
        const activity = [];
        if (streak > 0) activity.push(`<span class="chip is-warn">${store.escapeHtml(streak)}-day streak</span>`);
        if (reviewedToday > 0) activity.push(`<span class="chip">${store.escapeHtml(reviewedToday)} reviewed today</span>`);
        store.setHtml(elements.studyActivity, activity.join(""));
        elements.studyActivity.classList.toggle("is-hidden", !activity.length);
      }

      // Tab badge: the cards Start review will serve today.
      if (elements.todayTabCount) {
        const total = dueCount + newCount;
        elements.todayTabCount.textContent = "";
        elements.todayTabCount.classList.toggle("is-hidden", total <= 0);
        if (total > 0) {
          const count = document.createElement("span");
          count.className = "num";
          count.setAttribute("aria-hidden", "true");
          count.textContent = String(total);
          const label = document.createElement("span");
          label.className = "sr-only";
          label.textContent = `, ${total} card${total === 1 ? "" : "s"} to review`;
          elements.todayTabCount.append(count, label);
        }
      }
    }

    async function refreshStudyCard() {
      const token = ++refreshToken;
      const entries = state.savedEntries || [];

      let meta = {};
      // A failed read keeps the last known settings rather than reading as no limit.
      try {
        [meta, settings] = await Promise.all([
          store.getFlashcardMeta(),
          store.getFlashcardSettings()
        ]);
      } catch {
        meta = {};
      }
      settings ||= store.normalizeFlashcardSettings({});

      // A newer refresh superseded this one while we were awaiting storage:
      // drop the stale result instead of repainting with old counts.
      if (token !== refreshToken) return;

      // The same numbers as the Flashcards page: one buildTodayQueue call.
      const today = store.buildTodayQueue(entries, meta || {}, {
        newPerDay: settings.newPerDay,
        maxReviewsPerDay: settings.maxReviewsPerDay
      });
      // The streak comes from the synced day totals when they're available, so
      // it matches other devices.
      const activity = globalThis.LodVaultActivity;
      if (activity) {
        try {
          const info = await activity.getStreakInfo({ meta: meta || {} });
          if (token !== refreshToken) return;
          today.streak = info.streak;
        } catch {
          // Keep the streak from this device's log.
        }
      }
      hasQueue = today.queue.length > 0;
      renderStudyCard(today);
    }

    function startDueReview() {
      const url = chromeApi.runtime.getURL(
        `pages/flashcards.html${hasQueue ? "?deck=today" : ""}`
      );
      chromeApi.tabs.create({ url });
    }

    return {
      refreshStudyCard,
      startDueReview
    };
  }

  globalThis.LodVaultPopupStudy = {
    create: createStudyModule
  };
})();

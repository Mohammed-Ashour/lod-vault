// Stats page: activity heatmap, 30-day forecast, retention, words you know and
// breakdowns by part of speech and level. Everything is computed locally from
// the vault, the review log, the synced day totals (activity.js) and, when
// present, the downloaded LOD word details (lodVault.lx.<ID>).
//
// FSRS fields (srs, s) and the lexicon come from later work. Until a card has
// them, memory is estimated from its review interval and labelled as such.
(() => {
  const DAY_MS = 86400000;
  const FSRS_FACTOR = 19 / 81;
  const FSRS_DECAY = -0.5;
  const KNOWN_THRESHOLD = 0.9;
  const MATURE_GAP_DAYS = 21;
  const RETENTION_WINDOW_DAYS = 30;
  const FORECAST_DAYS = 30;
  const HEATMAP_DAYS = 365;
  const LEXICON_PREFIX = "lodVault.lx.";
  const REMINDERS_KEY = "lodVault.reminders";
  const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
  // Heatmap chart geometry: 12px cells with a 2px gap (see stats.css).
  const HEAT_CELL = 12;
  const HEAT_GAP = 2;
  const HEAT_WEEK = HEAT_CELL + HEAT_GAP;

  function activity() {
    return globalThis.LodVaultActivity;
  }

  function toDay(value) {
    return activity().toDayNumber(value);
  }

  function reviewGrade(review) {
    const grade = Number(review?.grade);
    if ([1, 2, 3, 4].includes(grade)) return grade;
    // Legacy 1..3 scale: 1 was Hard, which already acted as Again.
    const rating = Number(review?.rating);
    return rating === 1 ? 1 : rating === 3 ? 4 : 3;
  }

  function hasFsrs(card) {
    return Number(card?.srs) >= 1 && Number(card?.s) > 0;
  }

  // Probability of recall now. FSRS cards use their stability; older cards
  // use the scheduled interval as a stand-in, so it's only an estimate.
  function retrievability(card, now = new Date()) {
    if (!card?.totalReviews) return null;
    const srs = globalThis.LodVaultSrs;
    if (hasFsrs(card) && typeof srs?.retrievability === "function") {
      const value = srs.retrievability({
        ...card, last: card.sr || card.lastReviewedAt, st: card.st ?? 2
      }, now);
      if (value !== null && Number.isFinite(value)) return value;
    }
    const last = Date.parse(card.lastReviewedAt || "");
    if (!Number.isFinite(last)) return null;
    const stability = hasFsrs(card) ? Number(card.s) : Math.max(1, Number(card.interval) || 0);
    const elapsed = Math.max(0, (now.getTime() - last) / DAY_MS);
    return Math.pow(1 + FSRS_FACTOR * elapsed / stability, FSRS_DECAY);
  }

  function isSuspended(card) {
    return Boolean(card?.suspended);
  }

  function computeKnown(entries = [], meta = {}, now = new Date()) {
    let known = 0;
    let studied = 0;
    let estimated = 0;
    for (const entry of entries) {
      const card = meta[entry.id];
      if (!card?.totalReviews) continue;
      studied += 1;
      if (!hasFsrs(card)) estimated += 1;
      const value = retrievability(card, now);
      if (value !== null && value >= KNOWN_THRESHOLD) known += 1;
    }
    return { known, studied, estimated, exact: studied > 0 && estimated === 0 };
  }

  // Due cards per day for the next 30 days. Overdue cards count today.
  function computeForecast(entries = [], meta = {}, now = new Date(), days = FORECAST_DAYS) {
    const today = toDay(now);
    const counts = Array.from({ length: days }, () => 0);
    for (const entry of entries) {
      const card = meta[entry.id];
      if (!card?.totalReviews || isSuspended(card)) continue;
      const due = Date.parse(card.dueAt || "");
      const offset = Number.isFinite(due) ? Math.max(0, toDay(new Date(due)) - today) : 0;
      if (offset < days) counts[offset] += 1;
    }
    return counts.map((count, offset) => ({ day: today + offset, count }));
  }

  // Recall on reviews of the last 30 days that came at least 21 days after the
  // previous review of the same word. This is a estimated long-gap recall, not
  // retention selected by pre-review stability. Practice
  // reviews (kind "p") don't count. Again is a fail; anything else a pass.
  function computeRetention(meta = {}, now = new Date()) {
    const since = now.getTime() - RETENTION_WINDOW_DAYS * DAY_MS;
    const result = { mature: 0, maturePassed: 0, all: 0, allPassed: 0 };
    for (const card of Object.values(meta || {})) {
      const reviews = (Array.isArray(card?.reviews) ? card.reviews : [])
        .map((review) => ({ review, time: Date.parse(review?.date || "") }))
        .filter((item) => Number.isFinite(item.time))
        .sort((left, right) => left.time - right.time);
      for (let index = 0; index < reviews.length; index += 1) {
        const { review, time } = reviews[index];
        if (time < since || review.kind === "p") continue;
        const passed = reviewGrade(review) > 1;
        result.all += 1;
        if (passed) result.allPassed += 1;
        const previous = reviews[index - 1];
        if (previous && (time - previous.time) / DAY_MS >= MATURE_GAP_DAYS) {
          result.mature += 1;
          if (passed) result.maturePassed += 1;
        }
      }
    }
    return {
      ...result,
      matureRate: result.mature ? result.maturePassed / result.mature : null,
      allRate: result.all ? result.allPassed / result.all : null
    };
  }

  function computeAverageTime(meta = {}, now = new Date()) {
    const since = now.getTime() - RETENTION_WINDOW_DAYS * DAY_MS;
    let total = 0;
    let count = 0;
    for (const card of Object.values(meta || {})) {
      for (const review of Array.isArray(card?.reviews) ? card.reviews : []) {
        const ms = Number(review?.ms);
        const time = Date.parse(review?.date || "");
        if (!Number.isFinite(ms) || ms <= 0 || ms > 10 * 60000 || !(time >= since)) continue;
        total += ms;
        count += 1;
      }
    }
    return count ? { seconds: total / count / 1000, count } : null;
  }

  function posGroup(value) {
    const text = String(value || "").trim().toUpperCase();
    if (!text) return "Other";
    if (text.startsWith("SUBST") || text.startsWith("NOUN") || text.startsWith("SUBSTANTIV")) return "Nouns";
    if (text.startsWith("VRB") || text.startsWith("VERB")) return "Verbs";
    if (text.startsWith("ADJ")) return "Adjectives";
    if (text.startsWith("ADV")) return "Adverbs";
    return "Other";
  }

  function levelOf(lexicon) {
    const cats = Array.isArray(lexicon?.cats) ? lexicon.cats : [];
    let best = null;
    for (const cat of cats) {
      const code = typeof cat === "string" ? cat : cat?.code;
      const match = /^GWS\s+(A1|A2|B1|B2|C1|C2)\b/i.exec(String(code || ""));
      if (!match) continue;
      const level = match[1].toUpperCase();
      if (best === null || LEVELS.indexOf(level) < LEVELS.indexOf(best)) best = level;
    }
    return best;
  }

  function computeBreakdown(entries = [], meta = {}, lexicon = {}, now = new Date()) {
    const byPos = {};
    const byLevel = {};
    let withLexicon = 0;
    const bump = (map, key, status) => {
      map[key] = map[key] || { total: 0, known: 0, learning: 0, fresh: 0 };
      map[key].total += 1;
      map[key][status] += 1;
    };
    for (const entry of entries) {
      const card = meta[entry.id];
      const lx = lexicon[entry.id] || null;
      if (lx) withLexicon += 1;
      let status = "fresh";
      if (card?.totalReviews) {
        const value = retrievability(card, now);
        status = value !== null && value >= KNOWN_THRESHOLD ? "known" : "learning";
      }
      bump(byPos, posGroup(lx?.pos || entry.pos), status);
      if (lx) bump(byLevel, levelOf(lx) || "No level", status);
    }
    return { byPos, byLevel, withLexicon, total: entries.length };
  }

  function computeHeatmap(activityRecord, now = new Date(), days = HEATMAP_DAYS) {
    const act = activity();
    const record = act.normalizeActivity(activityRecord);
    const info = act.computeStreak(record, { now, withStatuses: true });
    const today = toDay(now);
    const cells = [];
    for (let day = today - days + 1; day <= today; day += 1) {
      const value = record.d[day] || [0, 0, 0];
      cells.push({
        day,
        key: act.dayToKey(day),
        reviews: value[0],
        fresh: value[1],
        status: info.statuses?.[day] || (value[0] ? "partial" : "none"),
        level: value[0] === 0 ? 0 : value[0] < 10 ? 1 : value[0] < 25 ? 2 : value[0] < 50 ? 3 : 4
      });
    }
    const activeDays = cells.filter((cell) => cell.reviews > 0).length;
    const totalReviews = cells.reduce((sum, cell) => sum + cell.reviews, 0);
    return { cells, info, activeDays, totalReviews };
  }

  async function readLexicon(ids = []) {
    if (!ids.length) return {};
    const keys = ids.map((id) => `${LEXICON_PREFIX}${id}`);
    const data = await chrome.storage.local.get(keys);
    const result = {};
    for (const id of ids) {
      const value = data[`${LEXICON_PREFIX}${id}`];
      if (value && typeof value === "object" && !Array.isArray(value)) result[id] = value;
    }
    return result;
  }

  async function loadData() {
    const store = globalThis.LodVaultStore;
    const settingsKey = store.FLASHCARD_SETTINGS_KEY || "lodVault.flashcardSettings";
    const [entries, meta, activityRecord, settingsData] = await Promise.all([
      store.getEntries(),
      store.getFlashcardMeta(),
      activity().readLocal(),
      chrome.storage.local.get([settingsKey])
    ]);
    const merged = activity().mergeActivity(activityRecord, {
      d: activity().computeDailyFromMeta(meta, { sinceDay: toDay(new Date()) - activity().SYNC_DAYS })
    });
    const lexicon = await readLexicon(entries.map((entry) => entry.id));
    const target = Number(settingsData[settingsKey]?.desiredRetention);
    return {
      entries,
      meta,
      activity: merged,
      lexicon,
      targetRetention: target > 0 && target < 1 ? target : 0.9
    };
  }

  // ── Rendering ───────────────────────────────────────────────
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "text") node.textContent = value;
      else if (key === "className") node.className = value;
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of [].concat(children)) {
      if (child) node.append(child);
    }
    return node;
  }

  function percent(value) {
    return value === null ? "—" : `${Math.round(value * 100)}%`;
  }

  function formatDate(day) {
    return activity().dayToDate(day).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function formatShortDate(day) {
    return activity().dayToDate(day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  // Snowflake icon for frozen streak days; text fallback where icons.js is absent.
  function freezeMark() {
    return globalThis.LodIcons
      ? globalThis.LodIcons.icon("snowflake", { className: "heat-freeze" })
      : document.createTextNode("❄");
  }

  function iconOrNull(name, opts) {
    return globalThis.LodIcons ? globalThis.LodIcons.icon(name, opts) : null;
  }

  // ── Error state ─────────────────────────────────────────────
  function showError(error) {
    console.warn("[LODVault] Could not load stats:", error?.message || error);
    document.documentElement.classList.add("stats-error");
    // Toggle the hidden attribute (not just the CSS class) so role="alert"
    // is announced by screen readers on the DOM change.
    const card = document.getElementById("stats-error");
    if (card) card.hidden = false;
    const status = document.getElementById("stats-status");
    if (status) status.textContent = "Couldn't load progress";
  }

  function hideError() {
    document.documentElement.classList.remove("stats-error");
    const card = document.getElementById("stats-error");
    if (card) card.hidden = true;
  }

  // ── "Saved" confirmation chips ──────────────────────────────
  const savedTimers = {};
  function showSaved(id) {
    const chip = document.getElementById(id);
    if (!chip) return;
    chip.classList.remove("is-hidden");
    clearTimeout(savedTimers[id]);
    savedTimers[id] = setTimeout(() => chip.classList.add("is-hidden"), 3000);
  }

  // ── Summary strip ───────────────────────────────────────────
  function renderSummary(root, data, now) {
    const { info } = data.heatmap;
    const known = data.known;
    const retention = data.retention;
    const avg = data.averageTime;

    const item = (parts) => el("div", { className: "summary-item" }, parts);
    const b = (value) => el("b", { text: String(value) });
    const dim = (text) => el("span", { className: "sum-dim", text });
    const label = (text) => el("span", { text });

    const items = [
      item([
        b(info.streak),
        label("day streak"),
        info.todayDone ? dim("Today counts") : null
      ]),
      item([label("Best"), b(info.best), label(info.best === 1 ? "day" : "days")]),
      item([
        iconOrNull("snowflake"),
        b(info.freezes),
        label(info.freezes === 1 ? "freeze" : "freezes"),
        dim(`${info.towardsFreeze}/7 to next`)
      ]),
      item([
        b(known.known),
        label("words you know"),
        dim(known.studied
          ? known.exact
            ? `of ${known.studied} studied · recall ≥ 90% now`
            : `of ${known.studied} studied · estimated from review intervals`
          : "Study a few words first")
      ]),
      item([
        b(percent(retention.matureRate)),
        label("long-gap recall"),
        dim(retention.mature
          ? `${retention.maturePassed}/${retention.mature} after 21+ day gaps · target ${percent(data.targetRetention)}`
          : retention.all
            ? `All reviews: ${percent(retention.allRate)} · no 21+ day gaps yet`
            : "No reviews in 30 days")
      ]),
      item([
        b(avg ? `${avg.seconds.toFixed(1)}s` : "—"),
        label("per card"),
        dim(avg ? `avg of ${avg.count} reviews` : "Not recorded yet")
      ])
    ];
    root.replaceChildren(...items);
    root.dataset.generated = String(now.getTime());
  }

  // ── Heatmap with month and weekday labels ───────────────────
  function computeMonthLabels(cells, leading) {
    const labels = [];
    let lastMonth = -1;
    cells.forEach((cell, index) => {
      const gridPos = leading + index;
      if (gridPos % 7 !== 0) return; // Only at week boundaries (Sunday row).
      const date = activity().dayToDate(cell.day);
      const month = date.getMonth();
      if (month === lastMonth || date.getDate() > 7) return;
      labels.push({
        week: Math.floor(gridPos / 7),
        label: date.toLocaleDateString(undefined, { month: "short" })
      });
      lastMonth = month;
    });
    return labels;
  }

  function renderHeatmap(root, heatmap) {
    const { cells } = heatmap;
    // Pad the first column so each column is one week, Sunday on top.
    const leading = activity().weekdayOf(cells[0].day);

    const months = el("div", { className: "heatmap-months", "aria-hidden": "true" });
    for (const { week, label } of computeMonthLabels(cells, leading)) {
      months.append(el("span", { text: label, style: `left:${week * HEAT_WEEK}px` }));
    }

    const days = el("div", { className: "heatmap-days", "aria-hidden": "true" });
    // First row aligns with the month labels above the grid.
    days.append(el("span", { text: "" }));
    for (let row = 0; row < 7; row += 1) {
      // Show Mon, Wed, Fri (rows 1, 3, 5); leave the rest blank.
      days.append(el("span", { text: row % 2 === 1 ? WEEKDAYS[row] : "" }));
    }

    const grid = el("div", {
      className: "heatmap-grid",
      role: "img",
      "aria-label": `Study activity over the last year: ${heatmap.activeDays} active days, ${heatmap.totalReviews} reviews. Current streak ${heatmap.info.streak} days.`
    });
    for (let index = 0; index < leading; index += 1) grid.append(el("span", { className: "heat-cell is-pad", "aria-hidden": "true" }));
    for (const cell of cells) {
      const parts = [`${cell.key}: ${cell.reviews} review${cell.reviews === 1 ? "" : "s"}`];
      if (cell.fresh) parts.push(`${cell.fresh} new`);
      if (cell.status === "frozen") parts.push("streak freeze used");
      if (cell.status === "rest") parts.push("rest day");
      grid.append(el("span", {
        className: `heat-cell level-${cell.level} is-${cell.status}`,
        title: parts.join(" · "),
        "data-day": cell.key
      }, cell.status === "frozen" ? [freezeMark()] : []));
    }

    const legend = el("div", { className: "heat-legend" }, [
      el("span", { text: "Less" }),
      ...[0, 1, 2, 3, 4].map((level) => el("span", { className: `heat-cell level-${level}`, "aria-hidden": "true" })),
      el("span", { text: "More" }),
      el("span", { className: "heat-cell is-frozen level-0", "aria-hidden": "true" }, [freezeMark()]),
      el("span", { text: "Freeze" }),
      el("span", { className: "heat-cell is-rest level-0", "aria-hidden": "true" }),
      el("span", { text: "Rest day" })
    ]);

    const aside = document.getElementById("heatmap-aside");
    if (aside) aside.textContent = `${heatmap.activeDays} active days · ${heatmap.totalReviews} reviews`;

    // Weekday labels stay fixed; months and cells scroll together horizontally.
    root.replaceChildren(
      el("div", { className: "heatmap-wrap" }, [
        days,
        el("div", { className: "heatmap-scroll" }, [
          el("div", { className: "heatmap-inner" }, [months, grid])
        ])
      ]),
      legend
    );
  }

  // ── Forecast ────────────────────────────────────────────────
  function renderForecast(root, forecast) {
    const max = Math.max(1, ...forecast.map((item) => item.count));
    const total = forecast.reduce((sum, item) => sum + item.count, 0);
    const week = forecast.slice(0, 7).reduce((sum, item) => sum + item.count, 0);

    const aside = document.getElementById("forecast-aside");
    if (aside) aside.textContent = `${forecast[0].count} due today · ${week} this week · ${total} in 30 days`;

    const list = el("ol", {
      className: "forecast-bars",
      "aria-label": `Reviews due over the next 30 days: ${total} in total.`
    });
    forecast.forEach((item, index) => {
      const label = index === 0 ? "Today" : index === 1 ? "Tomorrow" : formatDate(item.day);
      const bar = el("span", { className: "forecast-bar", "aria-hidden": "true" });
      bar.style.height = `${Math.round((item.count / max) * 100)}%`;
      const classes = ["forecast-day"];
      if (index === 0) classes.push("is-today");
      if (item.count === 0) classes.push("is-zero");
      list.append(el("li", { className: classes.join(" "), title: `${label}: ${item.count} due` }, [
        el("span", { className: "forecast-count", text: item.count ? String(item.count) : "" }),
        bar,
        el("span", { className: "sr-only", text: `${label}: ${item.count} due` })
      ]));
    });

    // Day axis below the bars: "Today" then a short date roughly weekly.
    const axis = el("div", { className: "forecast-axis", "aria-hidden": "true" });
    forecast.forEach((item, index) => {
      let text = "";
      if (index === 0) text = "Today";
      else if (index % 7 === 6) text = formatShortDate(item.day);
      axis.append(el("span", { text }));
    });

    root.replaceChildren(list, axis);
  }

  // ── Breakdown ───────────────────────────────────────────────
  function renderBreakdownTable(caption, map, order) {
    const keys = Object.keys(map).sort((left, right) => {
      const a = order.indexOf(left);
      const b = order.indexOf(right);
      return (a === -1 ? 99 : a) - (b === -1 ? 99 : b) || left.localeCompare(right);
    });
    const table = el("table", { className: "breakdown" }, [
      el("caption", { text: caption }),
      el("thead", {}, el("tr", {}, ["", "Words", "Know", "Learning", "New"].map((text) => el("th", { scope: "col", text })))),
      el("tbody", {}, keys.map((key) => el("tr", {}, [
        el("th", { scope: "row", text: key }),
        el("td", { text: String(map[key].total) }),
        el("td", { text: String(map[key].known) }),
        el("td", { text: String(map[key].learning) }),
        el("td", { text: String(map[key].fresh) })
      ])))
    ]);
    return table;
  }

  function renderBreakdown(root, breakdown) {
    const children = [];
    if (!breakdown.total) {
      root.replaceChildren(el("p", { className: "section-note", text: "Save some words to see them by type and level." }));
      return;
    }
    children.push(renderBreakdownTable("By part of speech", breakdown.byPos, ["Nouns", "Verbs", "Adjectives", "Adverbs", "Other"]));
    if (breakdown.withLexicon) {
      children.push(renderBreakdownTable("By level (Schwätzt Dir Lëtzebuergesch?)", breakdown.byLevel, [...LEVELS, "No level"]));
      if (breakdown.withLexicon < breakdown.total) {
        children.push(el("p", { className: "section-note", text: `Levels known for ${breakdown.withLexicon} of ${breakdown.total} words. The rest appear once their LOD details are downloaded.` }));
      }
    } else {
      children.push(el("p", { className: "section-note", text: "Levels appear once LOD word details are downloaded for your words." }));
    }
    root.replaceChildren(...children);
  }

  // ── Rest days ───────────────────────────────────────────────
  function renderRestDays(root, mask) {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const fieldset = el("fieldset", { className: "rest-days" }, [
      el("legend", { className: "sr-only", text: "Rest days" })
    ]);
    const row = el("div", { className: "rest-day-row" });
    for (const weekday of order) {
      const id = `rest-day-${weekday}`;
      const input = el("input", { type: "checkbox", id, value: String(weekday), checked: Boolean(mask & (1 << weekday)) });
      row.append(el("label", { className: "rest-day", for: id }, [input, document.createTextNode(WEEKDAYS[weekday])]));
    }
    fieldset.append(row);
    root.replaceChildren(fieldset);
  }

  async function onRestDayChange(event) {
    if (!event.target.matches?.("input[type=checkbox]")) return;
    let mask = 0;
    event.currentTarget.querySelectorAll("input[type=checkbox]").forEach((input) => {
      if (input.checked) mask |= 1 << Number(input.value);
    });
    await activity().setRestDays(mask);
    showSaved("rest-days-saved");
  }

  // ── Main render (with error handling) ───────────────────────
  async function render() {
    try {
      const now = new Date();
      const data = await loadData();
      const view = {
        ...data,
        heatmap: computeHeatmap(data.activity, now),
        forecast: computeForecast(data.entries, data.meta, now),
        retention: computeRetention(data.meta, now),
        known: computeKnown(data.entries, data.meta, now),
        averageTime: computeAverageTime(data.meta, now),
        breakdown: computeBreakdown(data.entries, data.meta, data.lexicon, now)
      };
      renderSummary(document.getElementById("stats-summary"), view, now);
      renderHeatmap(document.getElementById("stats-heatmap"), view.heatmap);
      renderForecast(document.getElementById("stats-forecast"), view.forecast);
      renderBreakdown(document.getElementById("stats-breakdown"), view.breakdown);
      const restRoot = document.getElementById("stats-rest-days");
      // Don't redraw the checkboxes under the learner's pointer.
      if (!restRoot.contains(document.activeElement)) renderRestDays(restRoot, view.heatmap.info.restMask);
      hideError();
      const status = document.getElementById("stats-status");
      if (status) status.textContent = `${data.entries.length} saved words`;
      return view;
    } catch (error) {
      showError(error);
      return null;
    }
  }

  let renderTimer = null;
  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      render().catch((error) => console.warn("[LODVault] Could not refresh stats:", error?.message || error));
    }, 150);
  }

  let initPromise = null;
  function init() {
    if (initPromise) return initPromise;
    if (!document.getElementById("stats-summary")) return null;
    initPromise = start();
    return initPromise;
  }

  function start() {
    globalThis.LodVaultReminders?.bindSettingsForm?.(document.getElementById("reminder-settings"));
    document.getElementById("stats-rest-days")?.addEventListener("change", (event) => {
      onRestDayChange(event).catch(() => {});
    });
    document.getElementById("open-flashcards")?.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("pages/flashcards.html") });
    });
    document.getElementById("open-preview")?.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("pages/preview.html") });
    });
    document.getElementById("error-retry")?.addEventListener("click", () => {
      render();
    });
    document.getElementById("error-open-vault")?.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("pages/preview.html") });
    });
    chrome.storage?.onChanged?.addListener?.((changes, areaName) => {
      if (areaName !== "local") return;
      const keys = Object.keys(changes || {});
      if (keys.includes(REMINDERS_KEY)) showSaved("reminder-saved");
      if (keys.some((key) => key === "lodVault.entries" || key === "lodVault.flashcardMeta"
        || key === activity().ACTIVITY_KEY || key.startsWith(LEXICON_PREFIX))) {
        scheduleRender();
      }
    });
    return render();
  }

  globalThis.LodVaultStats = {
    KNOWN_THRESHOLD,
    retrievability,
    computeKnown,
    computeForecast,
    computeRetention,
    computeAverageTime,
    computeBreakdown,
    computeHeatmap,
    posGroup,
    levelOf,
    readLexicon,
    render,
    init
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => { void init(); });
    } else {
      void init();
    }
  }
})();

(() => {
  const store = globalThis.LodVaultStoreCore;
  const {
    TRANSLATION_LANGUAGE_ORDER,
    TRANSLATION_LANGUAGE_LABELS,
    TRANSLATION_LANGUAGE_CHIP_LABELS,
    normalizeEntry,
    normalizeVisitCount
  } = store;

  function getAudioUrl(entry) {
    const id = (entry && (entry.id || entry.lod_id) || "").toLowerCase();
    if (!id) return null;
    return `https://lod.lu/uploads/OGG/${id}.ogg`;
  }

  function createAudioController(doc, options = {}) {
    doc = doc || globalThis.document;
    if (!doc) {
      return { play() {}, stopAll() {} };
    }
    const cache = new Map();
    const trackedButtons = new Set();

    function stopAll() {
      for (const [, audio] of cache) {
        audio.pause();
        audio.currentTime = 0;
      }
      for (const btn of trackedButtons) {
        btn.classList.remove("is-playing");
      }
      trackedButtons.clear();
      cache.clear();
    }

    function play(url, buttonOrId) {
      let btn;
      if (typeof buttonOrId === "string") {
        btn = doc.querySelector(`[data-audio-id="${CSS.escape(buttonOrId)}"]`);
      } else if (buttonOrId instanceof Element) {
        btn = buttonOrId;
      }
      if (btn) {
        trackedButtons.add(btn);
      }

      let audio = cache.get(url);
      if (audio && !audio.paused) {
        audio.pause();
        audio.currentTime = 0;
        cache.delete(url);
        if (btn) btn.classList.remove("is-playing");
        return;
      }

      stopAll();
      if (btn) {
        trackedButtons.add(btn);
      }

      audio = new Audio(url);
      cache.set(url, audio);

      audio.addEventListener("play", () => { if (btn) btn.classList.add("is-playing"); });
      audio.addEventListener("ended", () => {
        if (btn) {
          btn.classList.remove("is-playing");
          trackedButtons.delete(btn);
        }
        cache.delete(url);
      });
      audio.addEventListener("error", () => {
        if (cache.get(url) !== audio) return;
        if (btn) {
          btn.classList.remove("is-playing");
          btn.classList.add("is-error");
          trackedButtons.delete(btn);
        }
        options.onError?.(btn);
        cache.delete(url);
      });

      audio.play().catch(() => {
        // A stopped/replaced request must not report an error on the next card.
        if (cache.get(url) !== audio) return;
        if (btn) btn.classList.remove("is-playing");
        cache.delete(url);
        options.onError?.(btn);
      });
    }

    return { play, stopAll };
  }

  const defaultAudioController = createAudioController();

  function playLodAudio(entry, options = {}) {
    const url = getAudioUrl(entry);
    if (!url) return;
    const ctrl = options.controller || defaultAudioController;
    const target = options.button || entry.id || entry.lod_id || "";
    ctrl.play(url, target);
  }

  // Static SVG markup for the strings this file builds (popup, LOD Lens and
  // the standalone export document, which can't load icons.js). Same Lucide
  // paths and class names as scripts/icons.js; "quote" exists only here. The
  // shapes are constants, so no data ever reaches this markup unescaped.
  const STATIC_ICONS = {
    "chevron-right": ["m9 18 6-6-6-6"],
    audio: [
      "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
      "M16 9a5 5 0 0 1 0 6",
      "M19.364 18.364a9 9 0 0 0 0-12.728"
    ],
    star: ["M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"],
    check: ["M20 6 9 17l-5-5"],
    plus: ["M5 12h14", "M12 5v14"],
    x: ["M18 6 6 18", "m6 6 12 12"],
    trash: ["M3 6h18", "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6", "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"],
    note: [
      "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
      "M14 2v4a2 2 0 0 0 2 2h4", "M10 13H8", "M16 17H8"
    ],
    pencil: ["M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"],
    quote: [
      "M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z",
      "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"
    ],
    search: ["M21 21l-4.3-4.3", "M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z"]
  };
  const ICON_PX = { sm: 14, lg: 20 };

  /**
   * SVG markup string for an icon. Presentation attributes are set as well as
   * the .i classes, so the icon renders in hosts that don't load components.css.
   * @param {string} name key of STATIC_ICONS
   * @param {{size?: "sm"|"lg", filled?: boolean, className?: string}} [opts]
   */
  function iconMarkup(name, opts = {}) {
    const paths = STATIC_ICONS[name];
    if (!paths) return "";
    const px = ICON_PX[opts.size] || 16;
    const classes = ["i", `i-${name}`];
    if (opts.size) classes.push(`i-${opts.size}`);
    if (opts.filled) classes.push("is-filled");
    if (opts.className) classes.push(opts.className);
    return `<svg class="${escapeHtml(classes.join(" "))}" viewBox="0 0 24 24" width="${px}" height="${px}"`
      + ` fill="${opts.filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.75"`
      + ` stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">`
      + paths.map((d) => `<path d="${d}"/>`).join("")
      + `</svg>`;
  }

  function buildAudioBtnMarkup(entry, options = {}) {
    const id = (entry && (entry.id || entry.lod_id) || "").trim();
    if (!id) return "";
    const cssClass = options.cssClass || "audio-btn";
    const label = options.label || "Play pronunciation";
    return `<button type="button" class="${escapeHtml(cssClass)}" data-audio-id="${escapeHtml(id)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${iconMarkup("audio", { size: "sm" })}</button>`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatWhen(value) {
    if (!value) return "";
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(value));
    } catch {
      return value;
    }
  }

  function buildSearchText(entry) {
    const normalized = normalizeEntry(entry);
    return [
      normalized.word,
      normalized.pos,
      normalized.inflection,
      normalized.example,
      normalized.note,
      ...Object.values(normalized.translations || {})
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function getMeaningItems(entry) {
    const normalized = normalizeEntry(entry);
    return TRANSLATION_LANGUAGE_ORDER
      .filter((lang) => normalized?.translations?.[lang])
      .map((lang) => ({
        lang,
        label: TRANSLATION_LANGUAGE_LABELS[lang] || lang.toUpperCase(),
        chipLabel: TRANSLATION_LANGUAGE_CHIP_LABELS[lang] || lang.toUpperCase(),
        value: normalized.translations[lang]
      }));
  }

  function buildMeaningText(entry) {
    return getMeaningItems(entry)
      .map((item) => `${item.label}: ${item.value}`)
      .join(" · ");
  }

  function buildMeaningChipsMarkup(entry, className = "meaning-chip") {
    return getMeaningItems(entry)
      .map((item) => `<span class="${escapeHtml(className)}">${escapeHtml(`${item.label}: ${item.value}`)}</span>`)
      .join("");
  }

  function buildMeaningRowsMarkup(entry, options = {}) {
    const rowClass = options.rowClass || "meaning-row";
    const labelClass = options.labelClass || "meaning-label";
    const valueClass = options.valueClass || "meaning-value";

    return getMeaningItems(entry)
      .map((item) => `
        <div class="${escapeHtml(rowClass)}">
          <span class="${escapeHtml(labelClass)}">${escapeHtml(item.label)}</span>
          <span class="${escapeHtml(valueClass)}">${escapeHtml(item.value)}</span>
        </div>
      `)
      .join("");
  }

  function buildMeaningCollapsibleMarkup(entry, options = {}) {
    const items = getMeaningItems(entry);
    if (!items.length) return "";

    const toggleClass = options.toggleClass || "meaning-toggle";
    const panelClass = options.panelClass || "meaning-expand";
    const rowClass = options.rowClass || "meaning-row";
    const labelClass = options.labelClass || "meaning-label";
    const valueClass = options.valueClass || "meaning-value";

    const count = items.length;
    const countLabel = `${count} translation${count === 1 ? "" : "s"}`;

    const primaryText = items[0] ? `${items[0].chipLabel}: ${items[0].value}` : "";

    const rows = items.map((item) =>
      `<div class="${escapeHtml(rowClass)}">`
      + `<span class="${escapeHtml(labelClass)}" data-lang="${escapeHtml(item.lang)}">${escapeHtml(item.chipLabel)}</span>`
      + `<span class="${escapeHtml(valueClass)}">${escapeHtml(item.value)}</span>`
      + `</div>`
    ).join("");

    return `<button type="button" class="${escapeHtml(toggleClass)}" aria-expanded="false">`
      + `<span class="meaning-toggle-arrow">${iconMarkup("chevron-right", { size: "sm" })}</span>`
      + `<span class="meaning-toggle-text">${escapeHtml(primaryText)}</span>`
      + `<span class="meaning-toggle-count">${escapeHtml(countLabel)}</span>`
      + `</button>`
      + `<div class="${escapeHtml(panelClass)}">${rows}</div>`;
  }

  function getPrimaryMeaning(entry, preferredLanguages = ["en", "fr", "de"]) {
    const normalized = normalizeEntry(entry);
    for (const lang of preferredLanguages) {
      if (normalized?.translations?.[lang]) {
        return {
          lang,
          label: TRANSLATION_LANGUAGE_LABELS[lang] || lang.toUpperCase(),
          value: normalized.translations[lang]
        };
      }
    }

    const [first] = getMeaningItems(normalized);
    return first || null;
  }

  function formatShortDate(value, now = new Date()) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(undefined, date.getFullYear() === now.getFullYear()
        ? { month: "short", day: "numeric" }
        : { month: "short", day: "numeric", year: "numeric" }).format(date);
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  // "Saved Dec 29 · Visited 18 times". Full timestamps stay in the <time>
  // title so the line can stay short.
  function buildEntryMetaMarkup(entry) {
    const normalized = normalizeEntry(entry);
    const parts = [];
    const saved = normalized.createdAt || normalized.updatedAt;
    const savedLabel = formatShortDate(saved);
    if (savedLabel) {
      parts.push(`Saved <time datetime="${escapeHtml(saved)}" title="${escapeHtml(formatWhen(saved))}">${escapeHtml(savedLabel)}</time>`);
    }
    if (normalized.history) {
      const visitCount = normalizeVisitCount(normalized.visitCount) || 1;
      const last = normalized.lastVisitedAt;
      const visits = `Visited ${visitCount} time${visitCount === 1 ? "" : "s"}`;
      parts.push(last
        ? `<span title="${escapeHtml(`Last visited ${formatWhen(last)}`)}">${escapeHtml(visits)}</span>`
        : escapeHtml(visits));
    }
    return parts.join(" · ");
  }

  // LOD part-of-speech codes ("SUBST+N", "VRB", "ADJ") as plain words. Unknown
  // codes are shown as stored.
  function describePos(pos) {
    const raw = String(pos || "").trim();
    if (!raw) return { type: "", gender: "" };
    const text = raw.toUpperCase();
    let type = raw;
    if (/^(SUBST|NOUN)/.test(text) || text === "N") type = "noun";
    else if (/^(VRB|VERB)/.test(text) || text === "V") type = "verb";
    else if (text.startsWith("ADJ")) type = "adjective";
    else if (text.startsWith("ADV")) type = "adverb";
    let gender = "";
    const code = /^SUBST\+([MFN])/.exec(text)?.[1];
    if (code === "M" || /\bMASKULIN/.test(text)) gender = "masculine";
    else if (code === "F" || /\bFEMININ/.test(text)) gender = "feminine";
    else if (code === "N" || /\bNEUTR/.test(text)) gender = "neuter";
    return { type, gender };
  }

  // "house, building · household" → main sense plus muted alternatives.
  function meaningValueMarkup(value) {
    const text = String(value ?? "");
    const at = text.indexOf(" · ");
    if (at === -1) return escapeHtml(text);
    return `${escapeHtml(text.slice(0, at))}<span class="meaning-alt"> · ${escapeHtml(text.slice(at + 3))}</span>`;
  }

  // The first translation is always visible; the toggle opens the rest. The
  // toggle names its panel with aria-controls.
  function buildEntryMeaningsMarkup(normalized) {
    const items = getMeaningItems(normalized);
    if (!items.length) return "";
    const row = (item) => `<span class="meaning-label" data-lang="${escapeHtml(item.lang)}" title="${escapeHtml(item.label)}">${escapeHtml(item.chipLabel)}</span>`
      + `<span class="meaning-value">${meaningValueMarkup(item.value)}</span>`;
    const [first, ...rest] = items;
    if (!rest.length) {
      return `<div class="meanings"><div class="meaning-row meaning-primary">${row(first)}</div></div>`;
    }
    const panelId = `meanings-${normalized.id}`;
    return `<div class="meanings">`
      + `<div class="meaning-row meaning-primary">${row(first)}`
      + `<button type="button" class="meaning-toggle" aria-expanded="false" aria-controls="${escapeHtml(panelId)}">`
      + `<span class="meaning-toggle-arrow">${iconMarkup("chevron-right", { size: "sm" })}</span>`
      + `<span class="meaning-toggle-count">${items.length} translations</span></button></div>`
      + `<div class="meaning-expand" id="${escapeHtml(panelId)}">`
      + rest.map((item) => `<div class="meaning-row">${row(item)}</div>`).join("")
      + `</div></div>`;
  }

  function buildEntryActionsMarkup(normalized, live) {
    if (!live) {
      const chips = [];
      if (normalized.favorite) chips.push(`<span class="chip chip-list chip-list-favorite">${iconMarkup("star", { size: "sm", filled: true })}Favorite</span>`);
      if (normalized.study) chips.push(`<span class="chip chip-list chip-list-study">${iconMarkup("check", { size: "sm" })}Study</span>`);
      return chips.length ? `<div class="entry-actions">${chips.join("")}</div>` : "";
    }
    const word = normalized.word || normalized.id;
    const fav = Boolean(normalized.favorite);
    const study = Boolean(normalized.study);
    return `<div class="entry-actions preview-entry-actions">`
      + `<button type="button" class="preview-toggle-pill toggle-fav${fav ? " is-fav" : ""}" data-action="favorite" aria-pressed="${fav}" title="${fav ? "Remove from Favorites" : "Add to Favorites"}">`
      + `${iconMarkup("star", { size: "sm", filled: fav })}<span class="preview-toggle-pill-label">Favorite</span></button>`
      + `<button type="button" class="preview-toggle-pill toggle-study${study ? " is-study" : ""}" data-action="study" aria-pressed="${study}" title="${study ? "Remove from Study" : "Add to Study"}">`
      + `${iconMarkup(study ? "check" : "plus", { size: "sm" })}<span class="preview-toggle-pill-label">Study</span></button>`
      + `<button type="button" class="preview-delete-btn" data-action="delete" aria-label="${escapeHtml(`Delete ${word}`)}" title="Delete">${iconMarkup("trash")}</button>`
      + `</div>`;
  }

  function buildEntryMarkup(entry, options = {}) {
    const normalized = normalizeEntry(entry);
    const activeLists = [];
    if (normalized.favorite) activeLists.push("favorite");
    if (normalized.study) activeLists.push("study");
    if (normalized.history) activeLists.push("history");

    const { type, gender } = describePos(normalized.pos);
    const chips = [];
    if (type) chips.push(`<span class="chip chip-type" title="${escapeHtml(normalized.pos)}">${escapeHtml(type)}</span>`);
    if (gender) chips.push(`<span class="chip chip-gender">${escapeHtml(gender)}</span>`);

    const translationLanguages = getMeaningItems(normalized).map((item) => item.lang);
    const audioBtn = buildAudioBtnMarkup(normalized, { label: `Play ${normalized.word || "pronunciation"}` });
    const meta = buildEntryMetaMarkup(normalized);

    return `
      <article class="entry" data-id="${escapeHtml(normalized.id)}" data-lists="${escapeHtml(activeLists.join(","))}" data-langs="${escapeHtml(translationLanguages.join(","))}" data-search="${escapeHtml(buildSearchText(normalized))}">
        <div class="entry-head">
          <h2 class="entry-word"><a href="${escapeHtml(normalized.url)}" target="_blank" rel="noreferrer">${escapeHtml(normalized.word)}</a>${audioBtn}</h2>
          ${chips.length ? `<div class="chips">${chips.join("")}</div>` : ""}
          ${meta ? `<p class="entry-meta">${meta}</p>` : ""}
        </div>
        <div class="entry-body">
          ${buildEntryMeaningsMarkup(normalized)}
          ${normalized.inflection ? `<p class="entry-detail"><strong>Inflection</strong> ${escapeHtml(normalized.inflection)}</p>` : ""}
          ${normalized.example ? `<blockquote class="entry-block entry-example">${iconMarkup("quote")}<span>${escapeHtml(normalized.example)}</span></blockquote>` : ""}
          ${normalized.note ? `<div class="entry-block note">${iconMarkup("note")}<p class="note-text"><strong>Note</strong> ${escapeHtml(normalized.note)}</p></div>` : ""}
        </div>
        ${buildEntryActionsMarkup(normalized, Boolean(options.live))}
      </article>
    `;
  }

  function buildExportSearchScriptTag() {
    return `
  <script>
    const input = document.getElementById('search-input');
    const status = document.getElementById('search-status');
    const empty = document.getElementById('search-empty');
    const entries = Array.from(document.querySelectorAll('.entry'));
    function createAudioController(doc) {
      const cache = new Map();
      function stopAll() {
        for (const [, a] of cache) { a.pause(); a.currentTime = 0; }
        doc.querySelectorAll('.audio-btn.is-playing').forEach(b => b.classList.remove('is-playing'));
        cache.clear();
      }
      function play(url, btn) {
        let audio = cache.get(url);
        if (audio && !audio.paused) {
          audio.pause(); audio.currentTime = 0; cache.delete(url);
          btn.classList.remove('is-playing');
          return;
        }
        stopAll();
        audio = new Audio(url);
        cache.set(url, audio);
        audio.addEventListener('play', () => btn.classList.add('is-playing'));
        audio.addEventListener('ended', () => { btn.classList.remove('is-playing'); cache.delete(url); });
        audio.addEventListener('error', () => { btn.classList.remove('is-playing'); btn.classList.add('is-error'); cache.delete(url); });
        audio.play().catch(() => { btn.classList.remove('is-playing'); cache.delete(url); });
      }
      return { play, stopAll };
    }
    const audioController = createAudioController(document);

    function applySearch() {
      const query = (input.value || '').trim().toLowerCase();
      let visibleCount = 0;

      for (const entry of entries) {
        const match = !query || (entry.dataset.search || '').includes(query);
        entry.hidden = !match;
        if (match) visibleCount += 1;
      }

      status.textContent = query
        ? visibleCount + ' matching word' + (visibleCount === 1 ? '' : 's')
        : entries.length + ' saved word' + (entries.length === 1 ? '' : 's');
      empty.hidden = visibleCount !== 0 || !query;
    }

    function handleAudioClick(event) {
      const btn = event.target.closest('.audio-btn');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      const id = btn.dataset.audioId;
      if (!id) return;
      const url = 'https://lod.lu/uploads/OGG/' + id.toLowerCase() + '.ogg';
      audioController.play(url, btn);
    }

    function handleToggleClick(event) {
      const toggle = event.target.closest('.meaning-toggle');
      if (!toggle) return;
      const isOpen = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
      const panelId = toggle.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : toggle.nextElementSibling;
      if (panel && panel.classList.contains('meaning-expand')) {
        panel.classList.toggle('is-open', !isOpen);
      }
    }

    input.addEventListener('input', applySearch);
    document.addEventListener('click', handleAudioClick);
    document.addEventListener('click', handleToggleClick);
    applySearch();
  <\/script>`;
  }

  // ── Export document stylesheet ──────────────────────────
  // The palette is never copied here: it is read from styles/tokens.css as
  // loaded by the calling page (Vault, popup), or passed in as text, and
  // inlined so the downloaded file works offline. The day palette applies
  // with html.light, and also by system preference unless html.dark is set.
  function readTokenCss(doc = globalThis.document) {
    for (const sheet of Array.from(doc?.styleSheets || [])) {
      if (!/\/styles\/tokens\.css(?:[?#]|$)/.test(sheet.href || "")) continue;
      try {
        return Array.from(sheet.cssRules || [], (rule) => rule.cssText).join("\n");
      } catch {
        return "";
      }
    }
    return "";
  }

  function buildThemeTokenCss(tokenCss) {
    const text = String(tokenCss || "").replace(/<\/style/gi, "<\\/style");
    if (!text.trim()) return "";
    const light = /html\.light\s*\{([^}]*)\}/.exec(text);
    return light
      ? `${text}\n@media (prefers-color-scheme: light) { html:not(.dark) {${light[1]}} }`
      : text;
  }

  const EXPORT_CSS = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html.theme-switching, html.theme-switching *,
    html.theme-switching *::before, html.theme-switching *::after { transition: none !important; }
    html { accent-color: var(--accent); scrollbar-color: var(--line-strong) transparent; }
    body {
      background: var(--page); color: var(--text);
      font-family: var(--sans); font-size: var(--fs-md); line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      padding: var(--s-8) var(--s-6) var(--s-10);
    }
    html.embedded body { padding: var(--s-4) var(--s-6) var(--s-10); }
    button, input, textarea { font: inherit; color: inherit; }
    button { cursor: pointer; }
    :focus-visible { outline: 2px solid var(--accent-h); outline-offset: 2px; }
    [hidden] { display: none !important; }
    main { max-width: 1120px; margin: 0 auto; }
    html.embedded main { max-width: none; }
    .i { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; vertical-align: middle; }
    .i-sm { width: 14px; height: 14px; }
    .i.is-filled { fill: currentColor; }

    /* Standalone header */
    .export-header { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3) var(--s-6); margin-bottom: var(--s-3); }
    .export-title { display: flex; align-items: baseline; gap: var(--s-3); flex-wrap: wrap; }
    .export-title h1 { font-size: var(--fs-xl); font-weight: 800; letter-spacing: -0.02em; color: var(--text); }
    .export-title h1 b { color: var(--accent-lt); font-weight: 800; }
    .meta { color: var(--muted); font-size: var(--fs-sm); }
    .search-field { position: relative; flex: 1 1 280px; max-width: 420px; margin-left: auto; color: var(--muted); }
    .search-field .i { position: absolute; left: var(--s-3); top: 50%; transform: translateY(-50%); pointer-events: none; }
    .search-input {
      display: block; width: 100%; height: var(--control);
      padding: 0 var(--s-3) 0 36px; background: var(--surface);
      border: 1px solid var(--line-strong); border-radius: var(--r-sm);
      color: var(--text); font-size: var(--fs-sm);
      transition: border-color var(--dur-fast) var(--ease);
    }
    .search-input::placeholder { color: var(--muted); opacity: 1; }
    .search-input:hover, .search-input:focus { border-color: var(--accent); }
    .search-status { margin-bottom: var(--s-3); color: var(--muted); font-size: var(--fs-sm); }
    .empty { color: var(--muted); font-size: var(--fs-md); padding: var(--s-6) var(--s-5); text-align: center; }

    /* Word list */
    .entry-list { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; }
    .entry-list:not(:has(.entry:not([hidden]):not(.lv-tag-hidden))) { display: none; }
    .entry {
      display: grid; grid-template-columns: 220px minmax(0, 1fr) auto;
      gap: var(--s-2) var(--s-6); padding: var(--s-4) var(--s-5);
      border-top: 1px solid var(--line);
    }
    .entry-list > .entry:first-child { border-top: 0; }
    .entry[hidden], .entry.lv-tag-hidden { display: none !important; }
    .entry-head, .entry-body { display: flex; flex-direction: column; gap: var(--s-2); min-width: 0; }
    .entry-word {
      display: flex; align-items: center; gap: var(--s-2);
      font-family: var(--serif); font-weight: 500; font-size: var(--fs-xl); line-height: 1.15;
      overflow-wrap: anywhere;
    }
    .entry-word a { color: var(--text); text-decoration: none; border-radius: var(--r-xs); }
    .entry-word a:hover { color: var(--accent-lt); text-decoration: underline; text-underline-offset: 3px; }
    .entry-meta { color: var(--muted); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
    .chips { display: flex; flex-wrap: wrap; gap: var(--s-1); }
    .chip {
      display: inline-flex; align-items: center; gap: var(--s-1);
      min-height: 22px; padding: 0 var(--s-2); border-radius: var(--r-full);
      background: var(--tint-strong); color: var(--text-2);
      font-size: var(--fs-xs); font-weight: 600; white-space: nowrap;
    }
    .chip-list-favorite { background: var(--fav-tint); color: var(--fav); }
    .chip-list-study { color: var(--accent-lt); }

    /* Translations */
    .meanings { display: flex; flex-direction: column; gap: 6px; }
    .meaning-row { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--s-2); color: var(--text); }
    .meaning-label {
      flex: none; display: inline-grid; place-items: center;
      min-width: 28px; height: 20px; padding: 0 6px; border-radius: var(--r-xs);
      background: var(--tint-strong); color: var(--accent-lt);
      font-size: var(--fs-xs); font-weight: 700; letter-spacing: 0.02em;
      transform: translateY(-1px);
    }
    .meaning-value { min-width: 0; font-size: var(--fs-md); line-height: 1.4; overflow-wrap: anywhere; }
    .meaning-alt { color: var(--text-2); }
    .meaning-toggle {
      display: inline-flex; align-items: center; gap: 2px;
      min-height: 24px; padding: 0 var(--s-2); margin-left: var(--s-1);
      border: 0; border-radius: var(--r-sm); background: none;
      color: var(--accent-lt); font-size: var(--fs-xs); font-weight: 600;
      transition: background-color var(--dur-fast) var(--ease);
    }
    .meaning-toggle:hover { background: var(--tint); }
    .meaning-toggle-arrow { display: inline-flex; transition: transform var(--dur) var(--ease); }
    .meaning-toggle[aria-expanded="true"] .meaning-toggle-arrow { transform: rotate(90deg); }
    .meaning-expand { display: none; flex-direction: column; gap: 6px; margin-top: 6px; }
    .meaning-expand.is-open { display: flex; }
    .entry-detail { color: var(--text-2); font-size: var(--fs-sm); }
    .entry-detail strong { color: var(--text); font-weight: 600; margin-right: var(--s-1); }

    /* Example and note: tinted blocks */
    .entry-block {
      display: flex; align-items: flex-start; gap: var(--s-3);
      padding: var(--s-2) var(--s-3); border-radius: var(--r-md);
      background: var(--tint); color: var(--text-2); font-size: var(--fs-sm);
    }
    .entry-block > .i { margin-top: 2px; color: var(--muted); }
    .entry-example { font-family: var(--serif); font-style: italic; font-size: var(--fs-md); color: var(--text); }
    .note-text { flex: 1; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
    .note-text strong { color: var(--text); font-weight: 600; margin-right: var(--s-1); }
    .note.is-hidden { display: none; }

    /* Favorite / Study / delete */
    .entry-actions { display: flex; align-items: flex-start; flex-wrap: wrap; gap: var(--s-2); }
    .preview-toggle-pill {
      display: inline-flex; align-items: center; gap: var(--s-1);
      min-height: var(--control-sm); padding: 0 var(--s-3);
      border: 1px solid var(--line-strong); border-radius: var(--r-full);
      background: transparent; color: var(--text-2);
      font-size: var(--fs-xs); font-weight: 700; line-height: 1;
      transition: background-color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
    }
    .preview-toggle-pill:hover:enabled { border-color: var(--accent); color: var(--text); }
    .preview-toggle-pill.is-fav { background: var(--fav-tint); border-color: var(--warn-line); color: var(--fav); }
    .preview-toggle-pill.is-study { background: var(--tint-strong); border-color: var(--accent); color: var(--accent-lt); }
    .preview-toggle-pill:disabled, .preview-delete-btn:disabled { opacity: 0.6; cursor: wait; }
    .preview-delete-btn {
      display: inline-grid; place-items: center;
      width: 36px; height: 36px; margin-top: -4px;
      border: 0; border-radius: var(--r-sm); background: transparent; color: var(--muted);
      transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
    }
    .preview-delete-btn:hover { background: var(--danger-tint); color: var(--danger); }

    /* Note editor */
    .note-toggle {
      display: inline-flex; align-items: center; gap: 6px; flex: none;
      min-height: var(--control-sm); padding: 0 var(--s-2); margin: -4px -4px -4px 0;
      border: 0; border-radius: var(--r-sm); background: none;
      color: var(--accent-lt); font-size: var(--fs-xs); font-weight: 600;
      transition: background-color var(--dur-fast) var(--ease);
    }
    .note-toggle:hover { background: var(--tint-strong); }
    .preview-note-section > .note-toggle { align-self: flex-start; margin: 0 0 0 calc(-1 * var(--s-2)); }
    .preview-note-section { display: flex; flex-direction: column; gap: var(--s-1); }
    .preview-note-section:empty { display: none; }
    .note-body { display: flex; flex-direction: column; gap: var(--s-1); }
    .note-body.is-hidden { display: none; }
    .note-label { font-size: var(--fs-xs); font-weight: 600; color: var(--text-2); }
    .note-input {
      display: block; width: 100%; min-height: 72px; padding: var(--s-2) var(--s-3);
      border: 1px solid var(--line-strong); border-radius: var(--r-sm);
      background: var(--page); color: var(--text); font-size: var(--fs-sm); line-height: 1.45;
      resize: vertical; transition: border-color var(--dur-fast) var(--ease);
    }
    .note-input::placeholder { color: var(--muted); opacity: 1; }
    .note-input:hover, .note-input:focus { border-color: var(--accent); }
    .preview-note-status { font-size: var(--fs-xs); color: var(--muted); }
    .preview-note-status[data-tone="saving"], .preview-note-status[data-tone="success"] { color: var(--accent-lt); }
    .preview-note-status[data-tone="error"] { color: var(--danger); }

    /* Tags (scripts/vault-tags.js) */
    .lv-tags { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1); }
    .lv-tag {
      display: inline-flex; align-items: center; gap: 2px; min-height: 24px; padding: 0 2px 0 var(--s-2);
      border: 1px solid var(--line-strong); border-radius: var(--r-full);
      color: var(--text-2); font-size: var(--fs-xs); font-weight: 600;
    }
    .lv-tag button {
      display: inline-grid; place-items: center; width: 20px; height: 20px;
      border: 0; border-radius: var(--r-full); background: transparent; color: var(--muted);
    }
    .lv-tag button:hover, .lv-tag button:focus-visible { color: var(--text); background: var(--tint-strong); }
    .lv-tag-add {
      display: inline-flex; align-items: center; gap: var(--s-1); min-height: 24px; padding: 0 var(--s-2);
      border: 1px dashed var(--line-strong); border-radius: var(--r-full); background: transparent;
      color: var(--text-2); font-size: var(--fs-xs); font-weight: 600;
    }
    .lv-tag-add:hover, .lv-tag-add:focus-visible { color: var(--text); border-color: var(--accent); }
    .lv-tag-input {
      min-height: 24px; width: 170px; padding: 0 var(--s-2); border-radius: var(--r-full);
      border: 1px solid var(--accent); background: var(--page); color: var(--text); font-size: var(--fs-xs);
    }
    .lv-tag-filter { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1); margin-top: var(--s-2); color: var(--muted); font-size: var(--fs-xs); }
    .lv-tag-filter button {
      display: inline-flex; align-items: center; min-height: var(--control-sm); padding: 0 var(--s-3);
      border: 1px solid var(--line-strong); border-radius: var(--r-full);
      background: transparent; color: var(--text-2); font-size: var(--fs-xs); font-weight: 600;
      transition: background-color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
    }
    .lv-tag-filter button:hover { border-color: var(--accent); color: var(--text); }
    .lv-tag-filter button[aria-pressed="true"] { border-color: var(--accent); color: var(--text); background: var(--tint); }
    .lv-tag-filter .lv-save-deck { border-style: dashed; }

    /* Pronunciation */
    .audio-btn {
      display: inline-grid; place-items: center; flex: none;
      width: 32px; height: 32px; padding: 0;
      border: 0; border-radius: var(--r-full); background: transparent; color: var(--accent-lt);
      transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
    }
    .audio-btn:hover { background: var(--tint-strong); }
    .audio-btn.is-playing { background: var(--tint-strong); color: var(--accent); animation: audio-pulse var(--dur-loop) ease-in-out infinite; }
    .audio-btn.is-error { background: var(--danger-tint); color: var(--danger); }
    @keyframes audio-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }

    @media (max-width: 720px) {
      body, html.embedded body { padding: var(--s-4) var(--s-3) var(--s-8); }
      .entry { grid-template-columns: minmax(0, 1fr); gap: var(--s-3); padding: var(--s-4); }
      .entry-actions { order: 3; }
      .search-field { max-width: none; margin-left: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
    }
  `;

  function buildExportStyles(tokenCss) {
    return `${buildThemeTokenCss(tokenCss)}\n${EXPORT_CSS}`;
  }

  /**
   * The Vault document: a standalone, offline HTML file. The Vault page shows
   * it in an iframe with `live: true` (toggle buttons instead of status chips,
   * no standalone header: the page toolbar filters it).
   * @param {object[]} entries
   * @param {{includeInlineScript?: boolean, live?: boolean, theme?: "light"|"dark", tokenCss?: string}} [options]
   */
  function buildExportHtml(entries, options = {}) {
    const { includeInlineScript = true, live = false, theme = "" } = options;
    const tokenCss = options.tokenCss ?? readTokenCss();
    const exportedAt = formatWhen(new Date().toISOString());
    const count = `${entries.length} saved word${entries.length === 1 ? "" : "s"}`;
    const rootClass = [live ? "embedded" : "", theme === "light" ? "light" : theme === "dark" ? "dark" : ""].filter(Boolean).join(" ");
    const header = live ? "" : `
    <header class="export-header">
      <div class="export-title">
        <h1><b>LOD</b>Vault</h1>
        <p class="meta">Exported ${escapeHtml(exportedAt)} &middot; ${count}</p>
      </div>
      <label class="search-field">${iconMarkup("search")}<span class="sr-only" hidden>Search</span>
        <input id="search-input" class="search-input" type="search" aria-label="Search saved words" placeholder="Search words, type, translation, note&hellip;" autocomplete="off">
      </label>
    </header>
    <p id="search-status" class="search-status" aria-live="polite">${count}</p>`;

    return `<!doctype html>
<html lang="en"${rootClass ? ` class="${rootClass}"` : ""}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark light">
  <title>LODVault Export</title>
  <style>${buildExportStyles(tokenCss)}</style>
</head>
<body>
  <main>${header}
    <p id="search-empty" class="empty" hidden>No words match your ${live ? "filters" : "search"}.</p>
    ${entries.length
      ? `<div class="entry-list">${entries.map((entry) => buildEntryMarkup(entry, { live })).join("")}</div>`
      : '<p class="empty">No saved words yet.</p>'}
  </main>
  ${includeInlineScript ? buildExportSearchScriptTag() : ""}
</body>
</html>`;
  }

  // Tabs and line breaks separate Anki's columns and rows, so they can't appear
  // inside a field. The export declares #html:true, so <br> keeps the break.
  function toAnkiField(value) {
    return String(value ?? "").replace(/\r\n|\r|\n/g, "<br>").replace(/\t/g, " ");
  }

  function buildAnkiExport(entries) {
    const normalized = entries.map(normalizeEntry).filter((e) => e.word);
    const lines = [
      "#separator:Tab",
      "#html:true",
      "#deck:LODVault",
      "#columns:Word\tPOS\tTranslations\tInflection\tExample\tNote\tURL"
    ];

    for (const entry of normalized) {
      const items = getMeaningItems(entry);
      const translationsHtml = items.length
        ? items.map((i) => `<div><b>${escapeHtml(i.label)}</b>: ${escapeHtml(i.value)}</div>`).join("")
        : "";
      const inflection = entry.inflection ? escapeHtml(entry.inflection) : "";
      const example = entry.example ? escapeHtml(entry.example) : "";
      const note = entry.note ? escapeHtml(entry.note) : "";
      const url = entry.url ? escapeHtml(entry.url) : "";

      lines.push([
        escapeHtml(entry.word),
        escapeHtml(entry.pos),
        translationsHtml,
        inflection,
        example,
        note,
        url
      ].map(toAnkiField).join("\t"));
    }

    return lines.join("\n");
  }

  function downloadTextFile(filename, content, mimeType = "text/plain") {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  globalThis.LodVaultEntryPresenter = {
    escapeHtml,
    formatWhen,
    buildSearchText,
    buildMeaningText,
    buildMeaningChipsMarkup,
    buildMeaningRowsMarkup,
    buildMeaningCollapsibleMarkup,
    getPrimaryMeaning,
    getAudioUrl,
    createAudioController,
    playLodAudio,
    buildAudioBtnMarkup,
    iconMarkup,
    describePos,
    readTokenCss,
    buildExportStyles,
    buildExportHtml,
    buildAnkiExport,
    downloadTextFile
  };
})();

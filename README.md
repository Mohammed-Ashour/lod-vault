<div align="center">
  <img src="icons/icon512-preview.png" width="96" alt="LODVault icon" />
  <h1>LODVault</h1>
  <p><strong>Your personal vocabulary vault for lod.lu</strong></p>
  <p>
    Save Luxembourgish words as you browse, study with flashcards,<br/>
    add notes, and export your list from the dictionary.
  </p>
  <p>
    <a href="https://lod.lu">lod.lu</a> ·
    <a href="https://chromewebstore.google.com/detail/gdileleimdnibmieodhnjijmepjdfgil?utm_source=item-share-cb">Chrome Web Store</a> ·
    <a href="#install">Install</a> ·
    <a href="#features">Features</a> ·
    <a href="#credits">Credits</a> ·
    <a href="LICENSE">MIT License</a>
  </p>
</div>

---

## Current version

The source version is **2.5.1**. It merges the popup's Today and Words tabs into one view with today's review queue and streak above saved words, labeled header actions (**Cards**, **Vault**, **Progress**, **Theme**, **Data**) and a header-toggled **Data** pane. All eight Flashcards question modes remain on each word's shared review schedule. See the [v2.5.1 release notes](https://github.com/Mohammed-Ashour/lod-vault/releases/tag/v2.5.1) and [release packages](#github-release-packages).

The Chrome Web Store version may lag behind this repository while an update is under review.

### Popup

<img src="docs/screenshots/popup-blue-night.png" width="380" alt="LODVault popup in dark mode with today's review queue, search and saved words" /> <img src="docs/screenshots/popup-blue-night-light.png" width="380" alt="LODVault popup in light mode with today's review queue, search and saved words" />

The popup keeps today's review queue and streak above your saved words. Choose **My vault** to filter saved words locally or **Search LOD** to query the dictionary. **Data** in the header opens settings, sync and backups; the header also opens **Cards**, **Vault** and **Progress**, and **Theme** switches between light and dark mode.

<img src="docs/screenshots/popup-stats-blue-night.png" width="380" alt="LODVault popup — Data pane" /> <img src="docs/screenshots/popup-stats-blue-night-light.png" width="380" alt="LODVault popup — Data pane, light mode" />

The **Data** pane puts vault counts, Auto mode, JSON backup and restore, sync settings and HTML/Anki export in one scrollable view (dark and light).

<img src="docs/screenshots/popup-search-data.gif" width="380" alt="Animated walkthrough of filtering My vault, searching LOD and opening the Data pane in the popup" />

Filter **My vault**, search LOD in English for “house” and expand a result, then open **Data**.

---

### Article banner

<img src="docs/screenshots/page-banner.png" width="640" alt="LODVault banner injected under a lod.lu article heading" />

A banner appears under the heading on each `lod.lu/artikel/…` page. Toggle **Favorite** or **Study** to save the word to either list, play pronunciation audio, read its translations or open **Add note**. Saved words show a **Saved** badge and visit count.

---

### Vault

Add tags with **+ Tag** on each word. The **Decks** button saves filters for tag, part of speech, gender, level, Favorites/Study, leech status and due date. Flashcards lists saved filters under **My decks**. Level filters require downloaded lexicon details; they do not download category word lists. Tags and saved decks sync together within a 7,000-byte payload budget; overflow stays local. A persistent Vault warning counts omitted tags, decks and deferred deletions. Deferred deletions may still appear on other devices. JSON backups retain all records. Editing requires a browser with Web Locks; unsupported browsers refuse writes rather than risk losing another page's changes.

<img src="docs/screenshots/vault-blue-night.png" width="780" alt="LODVault Vault page in dark mode showing saved words, tags and notes" /> <img src="docs/screenshots/vault-blue-night-light.png" width="780" alt="LODVault Vault page in light mode showing saved words, tags and notes" />

The Vault lists your saved words with translations, inflections, examples and notes. Search, filter by tag or language or change the sort order. Use **Export ▾** to download HTML or Anki files.

<img src="docs/screenshots/vault-tags-decks.png" width="780" alt="Create a saved deck named Food words filtered by the Food tag and Study list in the Vault's Decks dialog" />

---

### Flashcards

<img src="docs/screenshots/flashcards-blue-night.png" width="780" alt="LODVault Flashcards self-graded card revealed in dark mode with grade intervals" /> <img src="docs/screenshots/flashcards-blue-night-light.png" width="780" alt="LODVault Flashcards self-graded card revealed in light mode with grade intervals" />

Open **Session → Mode** to choose how to practise:

| Mode | What you do |
|---|---|
| Self-graded | Reveal the meaning and grade your recall |
| Multiple choice | Pick the answer from the available choices |
| Listening | Listen to the pronunciation, then reveal and grade |
| Write the word | Type the Luxembourgish word from a cached LOD meaning, including its article for nouns |
| Write the plural | Type a noun's plural |
| Hunn/sinn + participle | Choose the auxiliary and type the past participle |
| Fill the gap | Complete a LOD example sentence |
| Choose the gender | Choose deen, déi or dat |

Typed answers get spelling and accent feedback. Accent slips suggest Hard. After checking the answer, choose **Continue** to save the suggested grade or use **Too easy** / **I was right** to override it.

All modes share the word's review schedule, retries and undo. They do not create separate skill schedules. Questions use cached LOD forms and examples. If a word lacks data for the selected exercise, the page explains the fallback to word writing. If dictionary details have not been cached, the page requests a bounded download and suggests Self-graded mode. Switch modes and try again after the download completes.

In Self-graded mode, reveal the answer and choose Again, Good or Easy. Each button shows when the word will return. Turn on **Session → Show a Hard button** for four grades, undo your last grade or resume a session after closing the tab.

<img src="docs/screenshots/flashcards-study.gif" width="780" alt="Animated walkthrough of flashcard study: reveal and grade a self-graded card, then switch Session Mode to Choose the gender and answer a gender question" />

Reveal and grade a self-graded card, then switch to **Choose the gender** and pick a noun's article (**deen**, **déi** or **dat**).

<img src="docs/screenshots/flashcards-fill-gap.png" width="780" alt="Fill the gap exercise with a correct typed answer and Continue feedback in Flashcards" />

<img src="docs/screenshots/flashcards-plural.png" width="380" alt="Write the plural question (en Haus → zwee …) in Flashcards" /> <img src="docs/screenshots/flashcards-gender-feedback.png" width="380" alt="Gender practice showing déi as the correct article for Fra" />

### Progress

Open **Progress** from the popup or Flashcards to see study history, streaks, upcoming reviews and an estimate of the words you know. Set rest days, optional daily reminders and whether the toolbar badge includes new words.

<img src="docs/screenshots/progress-blue-night.png" width="780" alt="Progress page with the last-12-months heatmap, streak and freezes, 30-day review forecast and word breakdowns" />

All screenshots and animations show sample vocabulary and study history captured from the unpacked 2.5.1 extension.

---

## What is LODVault?

[LOD — Lëtzebuerger Online Dictionnaire](https://lod.lu) is the official Luxembourgish dictionary. It is well-designed and comprehensive, but it has no way to save words, track vocabulary, or study what you have looked up.

**LODVault** is a browser extension that adds that layer on top of LOD. It saves words locally as you browse LOD. No account is required. You can also enable browser sync.

---

## Features

| | |
|---|---|
| **Save words** | Favorite or add to Study directly from any LOD article page |
| **Auto mode** | Automatically record every visited LOD article into Study and History |
| **Pronunciation audio** | Play LOD pronunciation audio from the popup and saved-word list |
| **Notes** | Write your own note for each saved word (auto-saved) |
| **LOD Lens** | Select Luxembourgish text on supported pages to translate it in a floating overlay, then save it straight to your vault |
| **Search** | Switch between My vault and Search LOD in the popup. Look up Luxembourgish, English, French, German, Portuguese, or Dutch words and save the Luxembourgish entry to Favorites or Study |
| **Flashcards** | Review due and new words with daily limits, interval previews, retries, undo and resumable sessions |
| **Question modes** | Self-graded, multiple choice, listening, word writing, plurals, participles, gap-fill and gender practice, all on the word's shared schedule |
| **Tags and decks** | Tag saved words and save filtered decks for review |
| **Progress** | Study heatmap, streaks, review forecast, rest days and optional reminders |
| **Due badge** | See how many words are due on the toolbar icon (reviews only, not new words), updated at local midnight |
| **Vault** | Browse your full word list in a clean page — no download needed |
| **Export HTML / Anki** | Download standalone HTML or Anki-ready text export |
| **Backup / Restore JSON** | Back up and restore your vocabulary, flashcard review progress, and supported settings with a portable file |
| **Optional browser history import** | On demand, import missing `lod.lu/artikel/*` words from history (add-only), with selectable date range and import report |
| **Optional browser sync** | Sync a compact copy of your words and review progress through your browser account with configurable language selection, capacity indicator, and manual **Sync now** (helpful, but not an uninstall-safe backup) |
| **Local-first** | `chrome.storage.local` stays authoritative; sync is only a compact replica |

<h2 id="install">Install</h2>

LODVault is available on the Chrome Web Store:

- **Chrome Web Store:** https://chromewebstore.google.com/detail/gdileleimdnibmieodhnjijmepjdfgil?utm_source=item-share-cb

If you prefer, you can still load it directly from source.

### Requirements
- Google Chrome, Microsoft Edge, or any Chromium-based browser
- Firefox (using the packaged Firefox build, not the source folder — see below)

### Install from the Chrome Web Store

1. Open the store listing:
   https://chromewebstore.google.com/detail/gdileleimdnibmieodhnjijmepjdfgil?utm_source=item-share-cb
2. Click **Add to Chrome**
3. Confirm the installation

<h3 id="github-release-packages">GitHub release packages</h3>

The [v2.5.1 GitHub release](https://github.com/Mohammed-Ashour/lod-vault/releases/tag/v2.5.1) provides `lodvault-v2.5.1.zip` for Chromium and `lodvault-firefox-v2.5.1.zip` for Firefox.

To try the Firefox package temporarily:

1. Unzip `lodvault-firefox-v2.5.1.zip`.
2. In Firefox, open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select the unzipped `manifest.json`.

Temporary add-ons are removed when Firefox restarts. For Firefox development, run `npm run package:release` and extract `dist/lodvault-firefox.zip`, then load the extracted `manifest.json` the same way.

### Install from source (Chromium)

1. [Download or clone this repository](https://github.com/Mohammed-Ashour/lod-vault)

   ```bash
   git clone https://github.com/Mohammed-Ashour/lod-vault.git
   ```

2. Open your browser and go to:

   ```
   chrome://extensions
   ```

3. Enable **Developer mode** (toggle in the top-right corner)

4. Click **Load unpacked**

5. Select the `lod-vault` folder

The **LODVault** icon will appear in your browser toolbar.

> If you change background source files locally, rebuild the service worker bundle before reloading the extension:
>
> ```bash
> npm install
> npm run build:background
> ```
>
> `scripts/background-bundle.js` is a generated packaging artifact. Treat `scripts/background-impl.js` and `scripts/build-background.mjs` as the source of truth.

> **Important:** Before uninstalling LODVault or switching between unpacked and published builds, use **Backup JSON**. In Chrome, uninstalling the extension may remove both its local data and its extension sync data, even when the extension ID stays the same.

---

## How to use

### Save a word
1. Open any word page on LOD, for example:  
   `https://lod.lu/artikel/SOZIALIST1`
2. A **LODVault banner** appears directly under the word title
3. Click **Favorite** or **Study** in the banner (click again to remove it from that list)

### Manage your words
- Click the **LODVault icon** in your browser toolbar to open the popup
- Open **Data** in the popup header and turn **Auto mode** on if you want every visited LOD article to be added to **Study** and **History** automatically
- In **Data**, choose up to **3 sync languages** for sync payload size control and use **Sync now** when you want an immediate push
- In **Data**, choose a **History range** (**Last 7 days**, **Last 30 days**, **Last 90 days**, **Last year** or **All time**) and click **Import history** to add missing LOD words, then review the import report below it
- Review the import report and use **Back up now** in **Data → JSON backup** before uninstalling or changing installations if you want a portable backup
- **My vault** filters saved words without sending a dictionary request
- **Search LOD** searches all supported languages by default, or a selected language. Favorite and Study are available on each result and fetch the full entry before saving. Expand **Translations, example & note** on a result to view details and edit notes
- Dictionary searches send only the query text to LOD. Switching back to My vault keeps your local search
- Play pronunciation audio, add notes, toggle lists, or delete saved words from there
- Open **Vault** to add tags with **+ Tag**. Use **Decks** to name and save a filter, then select it under **Session → Deck → My decks** in Flashcards
- Tags and decks have a separate sync budget. If the Vault warns that records were omitted, keep a JSON backup and check other devices before relying on a deletion

### Study with flashcards
- Click **Review** or **Cards** in the popup to open **Today**: learning cards first, then due reviews ordered by recall strength with new Study words interleaved up to your new-word limit (none, 5, 10, 15 or 20 a day, or no limit; default 10). An optional review limit (50, 100 or 200 a day) caps how many due words Today offers. Due reviews never use up new-word slots; when the backlog is more than twice a usual day, Today halves the new words until it is under control
- Today's numbers count words, not button presses: a word you missed and retried is one word
- A word with no saved translation is asked forward in reverse and multiple-choice modes, so the answer never shows on the front
- Change the new-word limit or pick another deck (Due today, Study list, Favorites, All saved) under **Session**
- Click the card or **Reveal** to show the full meaning, then grade yourself: **Again** (1), **Good** (2) or **Easy** (3). Each button shows when the word will come back, e.g. `Again <10m · Good 9d · Easy 23d`. Turn on **Session → Show a Hard button** for Again / Hard / Good / Easy on 1–4
- Scheduling uses FSRS-5 (the open spaced-repetition model also used by Anki) with its default parameters. It tracks how stable each word is in your memory and brings it back when you are about to forget it. **Recall goal** (85%, 90% or 95%) trades fewer reviews against remembering more; **Longest gap** caps intervals at 1 or 10 years
- Learning words return after about three other cards, with later retries spaced further apart. Good advances the learning step; Easy graduates immediately. A forgotten review card gets a relearning step
- Today resumes automatically when reopened on the same day, including retries. All decks end with a summary instead of looping over rated words
- Press U or Ctrl+Z to undo a review. End session or Escape opens an early summary with distinct cards, first-try accuracy, active time, missed words and tomorrow's forecast
- Practising a word that isn't due (Study list, Favorites, All saved) is logged but doesn't move its schedule. Missing it brings it back tomorrow at the latest
- Words reviewed with an older version switch to the new scheduler the next time you review them; their due dates don't change until then
- Choose a question type under **Session → Mode**. [See the mode table](#flashcards) for typed answers, plurals, auxiliary/participle practice, gap-fill and gender questions. These use cached LOD details and share the word's existing schedule
- Choose **Session → Mode → Listening** to hear the pronunciation without seeing the answer. Click **Reveal** (or press Space) to see the Luxembourgish word and translations, then rate it as usual
- **Streak:** a day counts when you clear the Today queue or do at least 10 reviews. Each 7 counted days earn a streak freeze (up to 2), which covers a missed day automatically. Days before you updated to this version count whenever you reviewed anything. Daily totals sync, so the streak is the same on every device
- Listening plays automatically when a card appears. Click the speaker or press **P** to replay. If browser autoplay is blocked or LOD audio is unavailable, try the speaker again, reveal the answer, or skip the card. Listening uses LOD audio and needs a network connection; reverse direction is disabled in this mode

### Track your progress
- Click **Progress** in the popup or the Flashcards header to open the stats page
- A year of study as a heatmap (❄ marks a day a streak freeze covered), your streak, best streak and freezes
- Reviews due over the next 30 days, a long-gap recall proxy (21+ days since the previous review) alongside your target, not retention measured by pre-review stability, and **words you know**: words you'd recall with at least 90% probability now. Until a word has the new scheduler's memory data, this is estimated from its review interval, and the page says so
- Average time per card once reviews record it, and your words by part of speech and, once LOD word details are downloaded, by *Schwätzt Dir Lëtzebuergesch?* level
- Pick optional **rest days** that neither count towards nor break your streak. They apply from the day you choose them
- Turn on a daily **reminder** at a time you choose ("12 due · 3 new · about 3 min"). It asks for notification permission when you turn it on, stays quiet when nothing is due or you've already studied that day, and opens Today when you click it. Reminders are set per device
- Optionally let the toolbar badge count today's new words as well as due ones

### Use LOD Lens on other sites
- Select a Luxembourgish word or short phrase on a supported page
- Click the floating **LODVault** trigger, use the page context menu, or press **Alt+Shift+L**
- Review the LOD translation in the floating overlay and save it to **Favorites** or **Study**
- Privacy note: LOD Lens runs in the browser and does not upload full page contents. Only the text you choose to look up is sent to the LOD dictionary API so the extension can fetch the translation.

### Preview and export
- **Vault** (popup header) — opens your saved words in the Vault tab, with search, tag filters and sorting
- **Export HTML** (Data pane, or **Export ▾** in Vault) — downloads a standalone HTML file you can keep or share
- **Export Anki** (Data pane, or **Export ▾** in Vault) — downloads a tab-separated text file ready for Anki import
- **Back up now** (Data → JSON backup) downloads a portable backup of saved words, notes, tags, decks, flashcard progress and supported settings; use this before uninstalling or switching versions. Tick **Include dictionary details in the backup (bigger file)** to add the locally cached LOD details (genders, plurals, senses, examples) as well; they are otherwise fetched again from LOD after a restore
- **Restore JSON…** (Data → JSON backup) opens a page to preview and merge a previous backup into your vault, including supported settings and flashcard review progress
- **Import history** (Data → Export & import) — optionally requests browser History permission and adds missing `lod.lu/artikel/*` words into your vault (does not delete or overwrite existing words)

---

## Testing

LODVault has automated tests for storage, scheduling, session behavior and UI integration. Browser checks cover layout, keyboard interaction and the extension action popup.

### Run the tests

```bash
npm install
npm test
```

### Check UI layout in Chrome

```bash
npm run test:ui
# Check the actual extension action window in recent Chrome:
npm run test:popup
# Also regenerate the before/after screenshots:
npm run test:ui -- --capture
```

Uses isolated browser/storage fixtures, not your real vault or live LOD requests. Set `CHROME_PATH` if Chrome is not in its default macOS location or Chromium is not on PATH.

### Lint the Firefox package

```bash
npm run lint
```

Builds the release zips and runs `web-ext lint` on the Firefox artifact (`dist/lodvault-firefox.zip`). Expected result: zero errors and zero warnings. Chrome cannot load a manifest that contains `background.scripts` (MV2-only in Chrome), so the Chrome zip (`dist/lodvault.zip`) keeps the plain `service_worker` manifest, and the release build emits a Firefox-only manifest with `background.scripts` for the Firefox zip — both from the same `manifest.json` source.

### What is covered
- shared storage and migration logic
- save / remove / note flows
- JSON import / export behavior
- export HTML generation
- popup rendering, sync language selection, default recent list behavior, and search filtering
- flashcard deck refresh behavior when extension storage changes
- background mutation queue behavior, sync bridging, LOD tab reloads on install, and Lens runtime injection
- content-script extraction from LOD article pages
- injected banner rendering, messaging, and saved-entry enrichment
- Lens trigger heuristics plus stale-session protection for async sentence actions
- compact sync serialization, merge behavior, sharding, and quota fallback logic
- review scheduling, the Today queue, the due badge, and review-progress sync
- daily activity totals, streak rules and freezes, and their sync and backup
- real-page word-writing, plural, participle, gap-fill and gender grading, persisted mode selection and missing-data guidance
- core-first sync retention when review progress exceeds its quota
- tags, saved decks and their sync and backup

---

## Privacy

- LODVault collects no analytics and requires no separate account. It operates no backend server for your vocabulary
- Saved vocabulary, notes, cached dictionary details and study data live in your browser via `chrome.storage.local`
- Dictionary searches and lookups send the requested text or word identifier to lod.lu. Fetching dictionary details and playing pronunciation audio also contact LOD
- If browser sync is enabled, supported data is also stored through your browser provider's `chrome.storage.sync` service. Capacity depends on the data size and browser quotas, not a fixed word limit. Core word schedules take priority over optional skill records when review progress reaches its sync budget
- In Chrome, uninstalling the extension may remove both local data and its extension sync data, so use **Backup JSON** if you want a portable backup before uninstalling
- LOD Lens does not upload full page contents to LOD. Personal notes are not sent to the dictionary service

---

<h2 id="credits">Credits</h2>

LODVault is built on top of [LOD — Lëtzebuerger Online Dictionnaire](https://lod.lu),  
the official Luxembourgish dictionary maintained by the  
[Zenter fir d'Lëtzebuerger Sprooch](https://portal.education.lu/zls/)  
under the Luxembourg Ministry of Culture.

All dictionary content, word definitions, and translations belong to LOD and their respective rights holders.  
LODVault stores the words and dictionary details you save for personal study. Dictionary content belongs to LOD and its respective rights holders.

---

## License

[MIT](LICENSE) © 2025 Mohammed Ashour

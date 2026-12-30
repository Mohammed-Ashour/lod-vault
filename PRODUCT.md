# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Browser extension (Manifest V3; Chromium primary, Firefox build). Surfaces: toolbar popup, extension pages (Flashcards, Vault/Progress, Preview), and content scripts injected into lod.lu article pages (banner) and, with optional permission, other sites (LOD Lens selection overlay).

## Users

A mixed audience of Luxembourgish learners, served study-first:

- **Daily studiers** (primary job): adults learning Luxembourgish, often preparing for the Sproochentest, who open the popup's Today panel and run a Flashcards review every day.
- **Collectors**: people living in Luxembourg who look words up on lod.lu while reading and save them for later, reviewing occasionally.

The daily review loop (Today → Start review → Flashcards) is the core job; saving words while browsing lod.lu feeds it.

## Product Purpose

LOD (lod.lu), the official Luxembourgish dictionary, has no way to save words, track vocabulary or study what was looked up. LODVault adds that layer: save words from LOD as you browse, keep notes and tags, and study them with spaced-repetition flashcards in several question modes. Success is a learner who reviews every day and steadily grows the set of words they know.

## Positioning

Built directly on LOD's own data (translations in de/fr/en/pt/nl, gender, plurals, participles, example sentences, pronunciation audio), so exercises ask about the real dictionary entry rather than user-typed cards. Local-first, no account, no extension-operated server.

## Operating Context

- Popup: quick, glanceable; Today panel (due/new counts, streak, Start review), Words (My vault / Search LOD), Stats & data (sync, backup, restore, exports, Auto mode).
- Flashcards page: focused repeated sessions with keyboard use; modes Self-graded, Multiple choice, Listening, Write the word, Write the plural, Hunn/sinn + participle, Fill the gap, Choose the gender. All share each word's review schedule, retries and undo.
- Vault page: browse/search/filter/sort saved words, tags, saved decks, exports (HTML/Anki).
- Progress: heatmap, streaks, forecast, rest days, reminders, badge settings.
- In-page: banner under lod.lu article headings (Favorites/Study, translations, note); LOD Lens floating overlay on selected text.

## Capabilities and Constraints

- Terminology: Favorites, Study, History, Auto mode, Vault, Decks, Tags, Due, New, Leech, LOD Lens, Sync now.
- MV3 CSP (no inline scripts); scripts load as globals via manifest and pages/*.html; tests in `tests/` assert DOM and selectors.
- Content-script UI runs on third-party pages and must stay isolated from host CSS.
- Sync payload budget (7,000 bytes for tags/decks); `chrome.storage.local` is authoritative.
- Screenshot tooling: `scripts/verify-ui-layout.mjs`, `scripts/screenshot-stub.mjs`, `media/webstore/` renderers.

## Brand Commitments

- Name: LODVault. Voice: plain, factual, precise (README/release-note register).
- The existing icon/logo in `icons/` is kept.
- A whole-product light/dark toggle (☀/☾) is kept.

## Evidence on Hand

- Screenshots with sample vocabulary in `docs/screenshots/` and web-store images in `media/webstore/`; these use synthetic sample data.
- Real Chrome Web Store listing. No user counts, testimonials or ratings are recorded here; do not fabricate them.

## Product Principles

1. The daily review comes first: every surface should make "what's due, start now" obvious.
2. Respect the dictionary: LOD's data is the source of truth, shown faithfully.
3. Local-first and honest about data: say plainly what syncs, what stays local, and what is lost.
4. Stay out of the way on lod.lu: in-page UI helps without hijacking the reading.

## Accessibility & Inclusion

Keyboard-driven study must work fully. Text must stay readable in both light and dark themes. Multilingual content (Luxembourgish with diacritics, five translation languages).

# Folio round 4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eye comfort (Dim, Warmth), a shorter tabbed Text sheet, Contents with Chapters | Bookmarks from the PDF's own contents, no page bounce, Fiction / Non-fiction sides, a one-screen Home with a bottom bar, a Collections page, and a random "Pick" of the next book.

**Architecture:** Everything lives in the single static `index.html` (CSS, markup, one module script). New behaviour is small functions next to the code they extend; prefs gain `dim`, `warm`, `side` (v4). A new fast Playwright check file `test/ui.mjs` drives each task test-first; the existing `npm test` suite is updated last.

**Tech Stack:** Vanilla HTML/CSS/JS, pdf.js 4.10.38 (vendored), IndexedDB, Playwright 1.63 for tests (Chromium Pixel 7 + WebKit iPhone 13).

**Spec:** the Design section below (agreed with the user in chat on 2026-10-28; mockups in the brainstorm session).

## Design (agreed 2026-10-28)

1. **No bounce.** Pulling past the top or bottom of any screen no longer rubber-bands (`overscroll-behavior-y: none` on `html` and `body`). Colours are not changed.
2. **Text sheet, two tabs.** *Text*: Size, Typeface, Line spacing, Margins, Justify. *Page*: Reflow / Page, Dim, Warmth. It opens on the tab used last (this session). Each tab is at most 62% of the screen height (today's sheet is ~66%).
3. **Eye comfort.** *Dim* 0–60% (step 5, default Off) lays a black layer over the reader (page, text, bars, Text sheet) — not over Home. *Warmth* 0–100% (step 10, default Off) blends the page from its normal colours to today's sepia colours (100% = today's "Sepia page"), in Light and Dark. Both are remembered. The Sepia switch is removed; a saved "Sepia page on" becomes Warmth 100%. Value labels read "Off" or "40%".
4. **Contents.** Tabs *Chapters | Bookmarks*, Chapters first. Chapters come from the PDF's built-in contents (top-level entries) when it has 2 or more; otherwise from detected headings; with neither, no tabs — just the bookmarks list as today. Books already in the library read their built-in contents once, the first time Contents opens, and keep it.
5. **Fiction / Non-fiction.** Each collection has a side (`fiction` | `nonfiction`). Existing collections have none and show on both sides until given one from the collection's options ("Fiction" / "Non-fiction"). A new collection goes to the side being viewed (no extra question). Unsorted shows on both sides. The switch remembers its position.
6. **Home, one screen.** Greeting only at the top. Slim resume card: small cover, title, "Author · Ch. N" (or "Not started · N pages"), progress bar, Resume reading / Start reading. No quote, no page count. *Also reading*: thin one-line strips, only when other books are in progress. Then the Fiction | Non-fiction switch, a "Collections" header with an "All" link, and a 2 × 2 grid of the four most recently used collections on this side (Unsorted counts). A tile = up to 4 real small covers on an oak ledge, name, "N books"; tap opens it, hold opens its options. A side with no collections shows a "New collection" tile. A floating glass bar at the bottom of Home only: Search, Pick, Add, Settings (icons with labels, no Home tab).
7. **Collections page.** Back ("Home"), title "Collections", "New" button, the same switch, a 2-column grid of every collection on this side plus Unsorted. Empty side: "No collections on this side yet." A collection opened from here goes Back to "Collections".
8. **Pick.** A random unread book (not started) on the current side — a book's side is its collection's; Unsorted and side-less collections count for both — falling back to any unread book; with none: "Every book has been started." Never the same book twice in a row. A sheet titled "Read next": cover, title, author, "Pick another", "Start reading".

**Parked, not in this plan:** private collections. The 15-minute rule is unchanged.
**Claude's calls (user may overrule):** Dim also darkens the reader's bars and Text sheet but not Home; Chapters is the default Contents tab; new collections take the viewed side without asking; the Also reading heading is screen-reader-only; sheet title "Read next".

## Global Constraints

- Single static `index.html`; no build step, no new dependencies, no external requests. Do not touch `<script id="reflow-core">` or `V`.
- Storage names unchanged: IndexedDB `reflow` (stores `meta`, `files`, `text`, `covers`, `shelves`), localStorage `reflow-settings` (prefs `v` becomes 4) and `folio-last`.
- Never put `text-wrap:pretty` on book text. Tap targets ≥ 44 px. Works in Light and Dark. The existing reduced-motion rule stays global.
- Visual language from the `:root` tokens only (paper `--bg` + grain, oak `.ledge`, oxblood `--accent`/`--accent-ink`, EB Garamond `--display` for titles, system `--ui` for controls). Read `C:/Users/admin/.claude/plugins/cache/impeccable/impeccable/4.4.0/skills/impeccable/reference/craft-floor.md` before the first UI edit.
- Exact labels: Text, Page, Dim, Warmth, Off, Chapters, Bookmarks, Fiction, Non-fiction, Collections, All, New, Search, Pick, Add, Settings, Read next, Pick another, Start reading, Resume reading.
- Git: commit only `index.html` (the repo tracks index.html, sw.js, vendor/, manifest.json, icons, README.md, .gitignore). `test/`, `docs/`, `test-pdfs/`, `test/out/` stay untracked; never commit or publish `test-pdfs/` or `test/out/`. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push until the user says so.
- No `sw.js` CACHE bump (no vendor file changes).

## Review Focus

1. A prefs object saved today with `tint: 'sepia'` must look the same after the update (Warmth 100%). → Task 3 test "old sepia setting becomes warmth".
2. Books added before this change have no stored contents; the first Contents open must read them, save them, and fall back to headings on any failure without an error. → Task 4 test "old books read their contents once".
3. Collections without a side appear on both sides; giving one a side removes it from the other. → Task 5 test "collections page and sides".
4. A relaunch within 15 minutes on a collection opened from the Collections page must still go Back to Collections. → Task 5 test, reload step.
5. With many collections Home still fits one iPhone 13 screen and the bar never covers a tile. → Task 6 test "home is one screen".

---

### Task 1: UI check harness and no bounce

**Files:**
- Create: `test/ui.mjs`
- Modify: `index.html:68-70` (`html`, `body` rules)

**Interfaces:**
- Produces: `node test/ui.mjs [webkit] [chromium]` (default both; `ONLY=<part of a check name>` runs matching checks). Prints `PASS <engine> <name>` / `FAIL <engine> <name>: <message>`; exit code 1 on any FAIL. Inside: `check(name, async ({ page, ctx, engine }) => {...})` registers a check; each check gets a fresh context (`devices['iPhone 13']` / `devices['Pixel 7']`) already at the app with three books added. Helpers: `tap(page, sel)` (`$eval` click), `openTitle(page, title)` (opens a book from Home search results, waits for `#text > *`), `home(page)` (closes the reader if open, waits for `#v-library:not([hidden])`), `idb(page, fn)` (runs `fn` in the page with the open `reflow` database). Book files (Chromium `page.pdf`, 5in × 7.5in, deterministic text — copy `sentence()`/`paragraph()` from `test/run.mjs`): **Harbour Lights** (3 chapters, `<h1>` at 20pt, page break before each — headings detected by size, no outline), **Quiet Ledger** (same, but `<h1>` set at the body size, 11pt normal weight, and printed with `{ tagged: true, outline: true }` — only the built-in outline knows the chapters), **Plain Notes** (3 pages of paragraphs, no headings, no outline). The harness asserts the Quiet Ledger file really has an outline (pdf.js `getOutline()` length 3 via the vendored build in Node) before running checks.

- [ ] **Step 1: Write the harness and the first check**

```js
check('no bounce at the edges', async ({ page }) => {
  const v = await page.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorY, getComputedStyle(document.body).overscrollBehaviorY]);
  assert.deepEqual(v, ['none', 'none']);
});
```

- [ ] **Step 2: Run it, expect FAIL** — `node test/ui.mjs webkit` → `FAIL webkit no bounce at the edges` (`auto`).
- [ ] **Step 3: Add `overscroll-behavior-y:none` to the `html` and `body` rules.**
- [ ] **Step 4: Run `node test/ui.mjs`** → PASS on both engines.
- [ ] **Step 5: Commit** `index.html` — "Folio: no bounce at the page edges".

### Task 2: Text sheet in two tabs

**Files:**
- Modify: `index.html` markup `#rset` (lines 536–568), CSS "Text and page sheet" (339–359), JS sheet section (1096–1111)
- Test: `test/ui.mjs`

**Interfaces:**
- Produces: markup `div.seg.tabs[role=tablist]` holding `button#tabText[role=tab][data-tab=text]` "Text" and `button#tabPage[role=tab][data-tab=page]` "Page"; panels `#rsetText[role=tabpanel]` (Size, Typeface, `.pgrid`, Justify row) and `#rsetPage[role=tabpanel]` (mode `.seg[data-k=mode]`, `.pnote`, and the Sepia row until Task 3). `let rsetTab = 'text'`; `function showRsetTab(name: 'text' | 'page'): void` (sets `aria-selected`, `tabindex`, panel `hidden`, stores `rsetTab`); `showSettings(true)` calls `showRsetTab(rsetTab)`. `.tabs [aria-selected=true]` looks like `.seg [aria-pressed=true]`. Task 4 reuses the `.seg.tabs` classes.

- [ ] **Step 1: Write the failing check** `text sheet has two short tabs`: open Plain Notes, tap `#setBtn`; tab texts equal `['Text', 'Page']`; `#tabText` `aria-selected="true"`; `#s-size` visible and `#rset [data-k=mode]` not visible; `#rset` height ≤ `0.62 * innerHeight`. Tap `#tabPage`: mode seg visible, `#s-size` not visible, height ≤ `0.62 * innerHeight`. Tap `#rsetClose`, tap `#setBtn` again: `#tabPage` still `aria-selected="true"`.
- [ ] **Step 2: Run** `ONLY=tabs node test/ui.mjs` → FAIL (no `[role=tab]`).
- [ ] **Step 3: Implement** the markup split, `.tabs` styling, `showRsetTab`, and a click handler on the two tabs.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: Text sheet in two tabs".

### Task 3: Dim and Warmth

**Files:**
- Modify: `index.html` pre-paint script (17–23), `[data-tint]` rules (61–62), range CSS (128–136), `#rsetPage` markup, prefs JS (1017–1080)
- Test: `test/ui.mjs`

**Interfaces:**
- Consumes: `#rsetPage` (Task 2).
- Produces: prefs `dim` (0–60, step 5, default 0), `warm` (0–100, step 10, default 0), `v: 4`; `tint` removed. `loadPrefs` migrates `tint === 'sepia'` with no `warm` → `warm: 100`, deletes `tint`, clamps and snaps `dim`/`warm`. `const TONE = { light: {...}, dark: {...} }` with `[warm 0, warm 100]` pairs copied from today's CSS — light `--page` `#f8f9f8`→`#f3ead6`, `--page-ink` `#1c1c1e`→`#3a2f22`, `--page-ink-2` `#6a6a6e`→`#6e5f4c`, `--highlight` `#f1dcc2`→`#e6cb9c`; dark `--page` `#121514`→`#1e1a14`, `--page-ink` `#dfe2e0`→`#e6dccb`, `--page-ink-2` `#9ea3a1`→`#a89a86`, `--highlight` `#5c4430`→`#5a4426`. `function mixHex(a: string, b: string, t: number): string` (`'#rrggbb'`). `applyPrefs` sets those four properties inline on `document.documentElement` for the current theme at `t = warm / 100`, and `--dim` to `dim / 100`. `const QUIET = new Set(['dim', 'warm', 'side'])`; `changePrefs` skips the keep-your-place relayout when every patched key is in `QUIET`. Markup in `#rsetPage` replacing the Sepia row: field "Dim" with `#dimVal` and `input#s-dim.range[type=range][min=0][max=60][step=5]`; field "Warmth" with `#warmVal` and `input#s-warm.range[min=0][max=100][step=10]`; value text `'Off'` at 0 else `` `${v}%` ``. Slider look: the `.size-range` styles move to `.range`; `#s-size` gets both classes. CSS `body.reading::after{content:"";position:fixed;inset:0;z-index:40;background:#000;opacity:var(--dim,0);pointer-events:none}`. `#prevVal` = face + `` ` · warmth ${warm}%` `` when warm > 0. The pre-paint script stops setting `data-tint`; the `[data-tint]` rules are deleted.

- [ ] **Step 1: Write the failing checks.**
  - `warmth and dim`: open a book, `#setBtn`, `#tabPage`; set `#s-warm` to 100 (dispatch `input`) → `getComputedStyle(documentElement).getPropertyValue('--page').trim() === '#f3ead6'`; set `#s-dim` to 40 → `getComputedStyle(document.body, '::after').opacity === '0.4'` and `#dimVal` text `'40%'`; reload → `#s-warm` value `'100'` and `--page` still `'#f3ead6'`.
  - `warmth in dark`: Settings theme Dark, Warmth 100 → `--page` `'#1e1a14'`.
  - `old sepia setting becomes warmth`: before load, `localStorage['reflow-settings'] = '{"v":3,"tint":"sepia","theme":"light"}'` (init script, once) → open a book: `--page` `'#f3ead6'`, `#warmVal` `'100%'`.
- [ ] **Step 2: Run** `ONLY=warm node test/ui.mjs` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: Dim and Warmth replace the sepia switch".

### Task 4: Contents with Chapters | Bookmarks and the built-in contents

**Files:**
- Modify: `index.html` `processPdf` (1597–1625), `openGoto` (1914–1955)
- Test: `test/ui.mjs`

**Interfaces:**
- Consumes: `.seg.tabs` styles (Task 2), `getDoc(b)`, `b.first`, `b.heads`, `where()`, `jump()`.
- Produces: `async function readToc(doc): Promise<{t: string, p: number}[]>` — top-level outline items only; each dest resolved in its own try/catch (string → `doc.getDestination`; `dest[0]` object → `doc.getPageIndex(dest[0])`; `dest[0]` integer → itself); unresolved items dropped; `[]` when there is no outline. `processPdf` stores `toc: await readToc(doc).catch(() => [])` in the text record. `async function tocFor(b): Promise<{t, p}[]>` — `b.text.toc` when it is an array; otherwise reads it through `getDoc(b)`, saves `b.text.toc` with `put('text', b.id, b.text)`, returns it; on any error returns `[]` and saves nothing. `function chaptersOf(b): {t: string, i: number}[]` — `toc.length >= 2` → `{ t, i: b.first[p] ?? 0 }`; else `b.heads.map(i => ({ t: blocks[i].text, i }))`. `function tabBar(items: [string, string][], cur: string, pick: (key: string) => void): HTMLElement` — `div.seg.tabs[role=tablist]` of `button[role=tab]`. `let gotoTab = 'chapters'`. `openGoto` becomes `async`: with chapters, a tab bar `[['chapters', 'Chapters'], ['bookmarks', 'Bookmarks']]` above the `.scroll` list showing one list; the current chapter (last with `i <= where().pos.i`) gets `aria-current` and is scrolled into view; without chapters, today's bookmarks list with no tab bar. Removing a bookmark re-renders on the Bookmarks tab.

- [ ] **Step 1: Write the failing checks.**
  - `contents uses the built-in list`: open Quiet Ledger, `#gotoBtn` → `#sheet [role=tab]` texts `['Chapters', 'Bookmarks']`, Chapters selected; `#sheet .hit .snip.ui` count 3, texts contain `Chapter One`, `Chapter Two`, `Chapter Three`. Click the second → an element in `#text` containing `Chapter Two` has its top between `.rtop` height − 2 and `innerHeight / 2`. Tap the Bookmarks tab → note `No bookmarks yet` visible.
  - `contents falls back to headings`: Harbour Lights → tabs present, 3 chapters.
  - `no chapters: bookmarks only`: Plain Notes → no `#sheet [role=tab]`; `No bookmarks yet` visible.
  - `old books read their contents once`: after adding, `idb` deletes `toc` from Quiet Ledger's `text` record; reload; open it; Contents shows 3 chapters; the `text` record now has `toc.length === 3`.
- [ ] **Step 2: Run** `ONLY=contents node test/ui.mjs` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: Contents in two tabs, chapters from the PDF's own contents".

### Task 5: Fiction / Non-fiction and the Collections page

**Files:**
- Modify: `index.html` markup (new `section#v-colls` after `#v-library`; `#moreSec`), tile CSS, JS navigation (1113–1146), `addShelf` (1448), `shelfMenu` (1468), `renderShelf` (1359), start-up (2076–2090), prefs (`side`)
- Test: `test/ui.mjs`

**Interfaces:**
- Consumes: the existing `.seg[data-k]` wiring (clicks call `changePrefs`, `applyPrefs` sets `aria-pressed`), `QUIET` (Task 3).
- Produces: prefs `side` (`'fiction'` | `'nonfiction'`, default `'fiction'`); `const SIDES = { fiction: 'Fiction', nonfiction: 'Non-fiction' }`; `const onSide = s => !s.side || s.side === prefs.side`; `function sideShelves(): {id, name, coll?, list, at}[]` — shelves passing `onSide` plus Unsorted (`id: 'unsorted'`, only when it has books), `at` = newest `touched(m)` of its books, else `coll.order`, else 0; sorted by `at`, newest first. `function tileEl(sh): HTMLButtonElement` — `button.tile` with up to 4 `coverEl(m, 'tile')` standing on a `.ledge`, name `.tn` (Garamond 17/20), `.meta` "N books"; `aria-label` "Name, N books"; `pressable`: tap `goShelf(sh.id)`, hold `shelfMenu(sh.coll)` when there is one. `function renderColls(): void` fills `#collGrid` (`.tiles2`, 2 columns) with `sideShelves().map(tileEl)`; `#collNone` "No collections on this side yet." when none. `addShelf(name, side = prefs.side)` stores `side`. `const goColls = () => goPage({ tab: 'library', colls: true }, '#h-colls')`. `goShelf(id)` keeps `colls: true` when called from the Collections page. `show()`: `v = s.shelf ? 'shelf' : s.colls ? 'colls' : tab`, and views include `colls`; `#shelfBack` text is `'Collections'` when `state.colls`, else `'Home'`. Start-up rebuild pushes the Collections step before a shelf step when `s0.colls`. `changePrefs` with `side` calls `renderLibrary()` and `renderColls()`. `shelfMenu` gains a "Side" label and acts `Fiction` / `Non-fiction` (check on the current one) that `put('shelves', s.id, { ...s, side })`. Markup: `#v-colls` = backrow `#collsBack` ("Home"), header `h1#h-colls` "Collections" + `button#newColl.pill.primary` (plus icon, "New", opens `askName('New collection', '', 'Create', name => addShelf(name))`), `.seg[data-k=side]` (`fiction` "Fiction", `nonfiction` "Non-fiction"), `#collGrid`, `#collNone`. Until Task 6, `#moreSec` holds `button#allColls.link` "Collections" (calls `goColls`) in place of the old New collection link.

- [ ] **Step 1: Write the failing check** `collections page and sides`: `idb` puts shelf `{ id: 'old', name: 'Old shelf', order: 1 }` (no side) and sets Plain Notes' `meta.shelf = 'old'`; reload; tap `#allColls`. On Fiction: tile names include `Old shelf`. `#newColl` + name `Romance` → tile `Romance`. Tap Non-fiction → `Romance` absent, `Old shelf` present; create `Money` → present. Tap Fiction → `Money` absent, `Romance` present. Unsorted tile present on both sides. Context-menu on the `Old shelf` tile → sheet acts include `Fiction`, `Non-fiction`; pick `Non-fiction` → on Fiction `Old shelf` absent; on Non-fiction present. Tap the `Money` tile → `#v-shelf` visible, `#shelfName` `Money`, `#shelfBack` text `Collections`; reload → still `#v-shelf` with `#shelfBack` `Collections`; tap `#shelfBack` → `#v-colls` visible.
- [ ] **Step 2: Run** `ONLY=collections node test/ui.mjs` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: Fiction and Non-fiction sides, Collections page".

### Task 6: One-screen Home with a bottom bar

**Files:**
- Modify: `index.html` markup `#v-library` (437–478), Home CSS (152–221), JS `renderLibrary`/`shelfEl`/`miniEl`/`renderNow`/`fillQuote` (1226–1314), `savePos` (1845–1852)
- Test: `test/ui.mjs`

**Interfaces:**
- Consumes: `sideShelves()`, `tileEl()`, `goColls`, `.tiles2`, the side seg markup (Task 5).
- Produces: header with the greeting `h1` only. `#nowCard` slim: a 48px-wide cover, title (`.card-title`, 19px, 2 lines), one meta line "Author · Ch. N" or "Not started · N pages", `bar(m.pct)` when started, `#nowGo` button; `.rhead` stays the long-press target. `#alsoSec` with a screen-reader-only heading; `miniEl` becomes a one-line strip (tiny cover, title, "Ch. N"), ≤ 52px tall. `section#collSec`: `.shead` with `h2` "Collections" and `#allColls.link` "All", the `.seg[data-k=side]`, `#tiles.tiles2` = `sideShelves().slice(0, 4).map(tileEl)`; when the side has no collections, a `button.tile.newt` "New collection" that asks a name and calls `addShelf`. `nav#homeBar.hbar` inside `#app` after `main`: a floating glass bar styled like `.rbot` but on `--surface`, with `.tool` buttons `#libSearch` (search icon, "Search"), `button[data-add]` (plus, "Add"), `#goSettings` (sliders icon, "Settings"); Task 7 inserts Pick second. `show()` sets `#homeBar.hidden` unless the visible view is `library`; `#views` bottom padding clears the bar on Home. Deleted: `shelfEl`, `#shelves`, `#moreSec`, `#collNote`, `.srow`, `.addtile`, `.quote` CSS, `fillQuote`, the page-count line, and the `quote` field written by `savePos` (`quoteFrom` stays: bookmarks use it).

- [ ] **Step 1: Write the failing checks.**
  - `home is one screen`: through `#allColls` create collections `A`–`F` on Fiction and put Harbour Lights in `C` (book options); `home(page)`. `#v-library .vhead button` count 0; `#homeBar` visible with tool labels `['Search', 'Add', 'Settings']`; `#tiles .tile` count 4; `document.documentElement.scrollHeight <= innerHeight + 1`; last tile's `getBoundingClientRect().bottom <= #homeBar top`; `#nowCard .quote` absent and `#nowCard` height ≤ 200; tap `#allColls` → `#v-colls` visible.
  - `home tiles follow recency`: open Harbour Lights (in `C`), close it → first `#tiles .tile .tn` is `C`.
  - `home bar actions`: `#libSearch` opens `#libFind`; `#goSettings` shows `#v-settings` and `#homeBar` hidden there; inside the reader `#homeBar` is not visible.
- [ ] **Step 2: Run** `ONLY=home node test/ui.mjs` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: one-screen Home with a bottom bar".

### Task 7: Pick a book

**Files:**
- Modify: `index.html` `#homeBar` markup, `ICON` (dice), Home JS
- Test: `test/ui.mjs`

**Interfaces:**
- Consumes: `onSide`, `shelves`, `books`, `openSheet`, `coverEl`, `openBook`, `#homeBar` (Task 6).
- Produces: `button#pickBtn.tool` (dice icon, "Pick") second in `#homeBar`. `let lastPick = null`; `function pickPool(): meta[]` — `books.filter(m => !m.pct)` whose collection is missing (Unsorted) or passes `onSide`; if that is empty, every `!m.pct` book. `function pickBook(): void` — pool without `lastPick` when the pool has more than one; `Math.random()` choice; stores `lastPick`; `openSheet('Read next', ...)` with `.rhead` (`coverEl(m, 'hero')`, title, author) and `.btns`: `Pick another` (`.pill`, calls `pickBook`) and `Start reading` (`.pill.primary`, `openBook(m.id)`); empty pool → `p.msg` "Every book has been started."

- [ ] **Step 1: Write the failing checks** (and update `home is one screen` labels to `['Search', 'Pick', 'Add', 'Settings']`).
  - `pick a book`: tap `#pickBtn` → `#sheetTitle` `Read next`, the title is one of the three; tap `Pick another` 6 times → never the same title twice in a row; tap `Start reading` → `#rtitle` equals the shown title.
  - `pick respects the side`: collection `N` (Non-fiction) holds Quiet Ledger, collection `F` (Fiction) holds the other two; on Fiction, 10 picks never show Quiet Ledger. `idb` sets `pct: 10` on the two Fiction books, reload → the pick is Quiet Ledger (fallback). Set `pct: 10` on all → message `Every book has been started.`
- [ ] **Step 2: Run** `ONLY=pick node test/ui.mjs` → FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `node test/ui.mjs` → all PASS.
- [ ] **Step 5: Commit** — "Folio: Pick a random next book".

### Task 8: Full suite, screenshots, design review

**Files:**
- Modify: `test/run.mjs` (library section 265–310), `test/capture.mjs` (lines 112–120 and new shots), `index.html` (review fixes), local `PRODUCT.md` (git-ignored)

- [ ] **Step 1: Update `test/run.mjs`.** After the book goes into the new collection `Favourites` and the page reloads, find it as a `#tiles .tile` (or via `#allColls` → `#collGrid .tile`) whose `.tn` is `Favourites` and whose `.meta` reads `1 book`; tap it → `#grid .book` count 1; `#shelfBack`. Settings is still `#goSettings`, search still `#libSearch`.
- [ ] **Step 2: Update `test/capture.mjs`.** `#shelves .shelf .link` → `#tiles .tile`; `#newColl` is reached through `#allColls`; add shots `-collections` (Collections page), `-pick` (Read next sheet), `-text-sheet-page` (Page tab).
- [ ] **Step 3: Run** `node test/selftest.mjs`, `npm test`, `node test/ui.mjs`, `node test/sizecheck.mjs` → all PASS (size burst under 1 s).
- [ ] **Step 4: Run `node test/capture.mjs`** and review the Home, Collections, Text sheet (both tabs), Contents, Read next and dark shots once, against `craft-floor.md` and the mockups; fix everything found in one batch; re-run Step 3 once.
- [ ] **Step 5: Update `PRODUCT.md`** "Capabilities and Constraints" lines for Home, Collections page, Text sheet, Contents, Pick.
- [ ] **Step 6: Commit** `index.html` — "Folio: round 4 polish". Ask the user before pushing.

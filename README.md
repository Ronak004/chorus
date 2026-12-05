# Chorus

**Your tabs have a group chat now.**  
*Get back to the work your tabs were helping you do.*

Chorus is a Manifest V3 Chrome side-panel extension and public web playground built for **JustBuildLah with Gemini** (5 December 2026). It observes a tiny local log of tab switches after explicit opt-in, uses Gemini structured output to identify one coherent workspace of related open tabs (including recovery before an interruption such as a Google Meet switch), lets 2–3 tabs briefly explain why they belong together, and executes one user-approved browser action: **group the selected tabs and focus the starting tab**.

- **Live Public Playground (Cloud Run):** *(Deploying — updated on first Cloud Run deploy)*
- **Public GitHub Repository:** *(Connecting — updated on GitHub push)*
- **Configured Gemini Model:** `gemini-4-hydrogen` (verified on server via official `@google/genai` Interactions API)
- **License:** [MIT](./LICENSE)

---

## Architecture & Two Interfaces, One Backend

Chorus ships two interfaces backed by the exact same Express + `@google/genai` endpoint (`POST /api/analyze`):

1. **Chrome Side-Panel Extension (`extension/`)** — Inspects permitted open tabs in the current normal Chrome window, records up to 200 local tab-activation/window-focus events (24h retention) in `chrome.storage.local` after explicit enablement, maps tabs to opaque IDs (`s1`, `s2`, …), calls `/api/analyze`, re-verifies live tab state before acting, and groups/focuses approved tabs via `chrome.tabs.group`, `chrome.tabGroups.update`, and `chrome.tabs.update`.
2. **Public Web Playground (`public/`)** — Clearly labelled **`Sample tabs · Real Gemini analysis · Preview actions`**. Lets judges edit sample tabs and interruption history, run real Gemini analysis, and preview workspace grouping safely on the sample list without claiming access to the visitor's real browser tabs.

```
[Chrome Side Panel (extension/)] ──┐
                                   ├──► POST /api/analyze (server.js) ──► Gemini (@google/genai)
[Public Web Playground (public/)] ─┘         │
                                             ├── Request/Response schema & ID validation (lib/validate.js)
                                             └── In-memory processing only (store: false, no DB)
```

---

## Permissions & Privacy Data Flow

### Chrome Extension Permissions (`extension/manifest.json`)
- `tabs`: Read current normal-window tab titles/URLs to extract hostnames and verify URLs haven't navigated before grouping.
- `storage`: Persist opt-in observation status and up to 200 recent switch events (pruned to 24 hours) in `chrome.storage.local`, plus session-scoped tab exclusions in `chrome.storage.session`.
- `tabGroups`: Set the title and color on newly created Chrome tab groups.
- `sidePanel`: Open Chorus in Chrome's side panel when clicking the toolbar icon.
- `host_permissions`: Scoped strictly to the deployed Cloud Run HTTPS backend origin (`https://<service>.run.app/*`).

### What Stays Local vs. What Reaches Gemini
- **Kept strictly local in Chrome:** Full URLs, paths, query strings, URL fragments, Google Docs/Meet identifiers, Chrome numeric tab/window IDs, incognito tabs, pinned tabs, browser-internal/extension pages, and user-excluded tabs (plus their switch history).
- **Sent to `/api/analyze` only on explicit click:** Opaque source IDs (`s1`, `s2`), tab titles, bare hostnames (`docs.google.com`, `youtube.com`), basic tab flags (`active`, `audible`, `loading`, `grouped`), optional user focus hint, and up to 50 permitted switch timestamps/titles/domains.
- **Backend & Gemini:** Requests are validated in memory (`64 KB` body limit, max `30` tabs, max `50` events, `22s` timeout), sent to Gemini with `store: false` in a single coordinator call, and never persisted to a database or application logs.

---

## Honest Limitations & Security Notes

- **Metadata recovery, not page surveillance:** Tab titles and activation timestamps cannot reveal document contents, unsaved edits, reading progress, attention, deadlines, or whether you actually attended/spoke in a meeting. Chorus distinguishes recorded timestamps/counts from inferred relationships.
- **No closed-tab restoration or destructive actions:** Chorus never closes, reloads, navigates, creates, or mutes tabs, and never renames or collapses pre-existing tab groups containing unselected tabs.
- **Public endpoint notice:** The Cloud Run playground/API is intentionally public for judge evaluation and unpacked extension access. Browser CORS headers are not authentication, and the in-memory per-IP rate limiter (`15 req/min`) plus `ANALYZE_ENABLED` kill switch are operational guardrails rather than a hard billing cap.

---

## Local Setup & Development

1. **Install dependencies** (Node.js 20.12+ / 22 LTS):
   ```bash
   npm install
   ```
2. **Configure local environment:**
   Copy `.env.example` to `.env` (ignored by Git and `.gcloudignore`) and set your `GEMINI_API_KEY`.
3. **Run validator & server tests:**
   ```bash
   npm test
   ```
4. **Verify live Gemini structured output:**
   ```bash
   npm run check:gemini
   ```
5. **Start local dev server (`http://localhost:8080`):**
   ```bash
   npm run dev
   ```
   *(Production `npm start` runs `node server.js` directly using injected Cloud Run environment/Secret Manager variables without needing `.env`.)*

---

## Load the Chrome Extension (Unpacked)

1. Open Google Chrome and visit `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the [`extension`](./extension) folder inside this repository.
4. Click the **Chorus** icon in the Chrome toolbar (pin it via the puzzle icon if hidden) to open the side panel.

---

## 2-Minute Demo Sequence

1. Open a normal Chrome window with 4 related research tabs (e.g., a Google Doc brief, two reference articles/datasets, and a related YouTube lecture), plus a Google Meet tab and 1–2 unrelated shopping/errand tabs.
2. Open the **Chorus** side panel and click **Enable local observation**.
3. Switch naturally among the research tabs, then click the Google Meet tab, then click an unrelated tab.
4. Close and reopen the side panel to show recorded switches persisted locally, uncheck any private tab if desired, and click **Resume before Google Meet switch**.
5. Inspect the proposed workspace group, brief tab character bubbles, and expandable **Evidence** drawer—then click **Group and return** to watch Chrome group the research tabs and focus your starting draft.

# Chorus

**Your tabs have a group chat now.**  
*Get back to the work your tabs were helping you do.*

- **Public GitHub Repository:** https://github.com/Ronak004/chorus
- **Gemini Model:** `gemini-4-hydrogen` (via official `@google/genai` SDK, Interactions API)
- **License:** [MIT](./LICENSE)

---

## The Pitch

Everyone has 20–30 browser tabs open. You are deep in research across a document, a data sheet, an article, and a technical YouTube lecture—then a Google Meet call or a quick errand pulls you away. When you return, your tab bar is a wall of noise and you lose minutes trying to remember where you left off.

**Chorus** is a Manifest V3 Chrome side-panel extension (paired with a live web playground) that helps you recover your browser context in seconds:
1. It remembers a tiny local log of your recent tab switches (only after you explicitly opt in).
2. On demand, it sends only permitted tab titles, bare domain names, and switch timestamps to **Gemini**.
3. Relevant tabs hold a brief **2–3 message character conversation** explaining how they connect and which tab you should start on.
4. With one click on **Open my workspace**, Chrome groups those existing tabs into a named tab group and focuses your starting tab—leaving unrelated tabs untouched.

---

## What Chorus Does

- **Recovers interrupted work:** Pinpoints the coherent cluster of tabs you were using *before* an interruption (such as switching to Google Meet or an errand tab).
- **Organizes by task or current snapshot:** Lets you type what you are working on (e.g., *"Work on my biology lab assignment"*)—or leave it blank to organize your current tabs immediately, even with zero recorded history.
- **Explains the "why" briefly:** Shows 2–3 short first-person tab messages with an expandable **Evidence** drawer pointing to the exact open tabs and local switch timestamps used.
- **Executes only user-approved actions:** Never modifies your browser automatically, never closes/reloads/navigates tabs, and never creates duplicate tabs or extra windows.

---

## Key Features

### Chrome Side-Panel Extension (`extension/`)
- **Explicit First-Use Opt-In:** Clearly explains what stays local in Chrome vs. what is sent to Gemini before starting local observation.
- **Live Eligible Tabs List & Pre-Upload Exclusions:** Automatically skips incognito windows, pinned tabs, browser-internal/extension pages, and Chorus itself. Unchecking any tab excludes both that tab and its switch history for the current session before anything is uploaded.
- **Task Prompt + `Wake up my tabs`:** Type a task in *"What are you working on?"* or leave it blank to analyze your current open tabs.
- **Local Activity Log & `Resume before…`:** Records up to 200 `tab_activated` / `window_focus` / `window_blur` events (24-hour retention) in `chrome.storage.local` across panel closes/reopens. Displays a **Resume before Google Meet switch** shortcut when a `meet.google.com` switch is recorded, or lets you choose any recorded switch event as your anchor.
- **Editable Workspace Proposal:** Adjust checkboxes or pick a different **Start** tab before approving.
- **`Open my workspace` with Pre-Action Safeguards:** Re-queries Chrome immediately before grouping to confirm selected tabs still exist in the same normal window, remain unpinned, and haven't navigated to a different URL—blocking stale execution if state changed.
- **Observation Controls:** **Observed since** timestamp, **Pause observation / Resume observation**, and **Clear history** (which also clears any history-derived proposal).

### Public Web Playground (`public/`)
- **Clearly Labelled:** **`Sample tabs · Real Gemini analysis · Preview actions`**.
- **Interactive Evaluation:** Edit sample tab titles/domains, toggle cold-start mode (0 events), test task prompts or the Google Meet interruption scenario, call the exact same `POST /api/analyze` Gemini backend, and preview grouping safely on the sample list without touching real browser tabs.

---

## How It Works (Architecture)

```
[Chrome Side Panel (extension/)] ──┐
                                   ├──► POST /api/analyze (server.js) ──► Gemini (gemini-4-hydrogen)
[Public Web Playground (public/)] ─┘         │
                                             ├── Request/Response schema & ID validation (lib/validate.js)
                                             └── In-memory processing only (store: false, no database)
```

1. **Single-Call Coordinator (`lib/gemini.js`):** Uses `@google/genai` (`interactions.create`) with structured JSON Schema output, `store: false`, and `thinking_level: "low"` so one call produces the workspace label, tab selection, focus tab, character messages, and uncertainties.
2. **Strict Validation (`lib/validate.js`):** Enforces a 64 KB body limit, max 30 tabs, max 50 events, hostname-only domains (rejecting full URLs, paths, or query strings), and verifies both on the server and in the extension that every returned `sourceId`, `focusSourceId`, and `evidenceId` belongs to the submitted snapshot/events.
3. **Operational Safeguards (`server.js`, `lib/rate-limit.js`):** Serves static files strictly from `public/` (never the repository root), exposes `GET /healthz` without secrets, includes an in-memory per-IP rate limiter (`15 req/min`) and `ANALYZE_ENABLED` kill switch, and logs only status, latency, counts, and model usage.

---

## How to Use Chorus

### 1. Local Setup & Start the Backend
1. **Install dependencies** (Node.js 20.12+ / 22 LTS):
   ```bash
   npm install
   ```
2. **Configure your Gemini API key privately:**
   Copy `.env.example` to `.env` (ignored by Git and `.gcloudignore`) and set `GEMINI_API_KEY`.
3. **Run automated tests:**
   ```bash
   npm test
   ```
4. **Verify live Gemini structured output:**
   ```bash
   npm run check:gemini
   ```
5. **Start the server (`http://localhost:8080`):**
   ```bash
   npm run dev
   ```
   *(Production `npm start` runs `node server.js` using injected environment variables without requiring `.env`.)*

### 2. Install the Chrome Extension (Unpacked)
1. Open Google Chrome and navigate to `chrome://extensions`.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the [`extension`](./extension) folder inside this repository.
4. Pin and click the **Chorus** icon in your Chrome toolbar to open the side panel.

### 3. Step-by-Step User Flow
1. **First-time setup:** Click **Enable local observation** in the Chorus side panel.
2. **Exclude private tabs (optional):** Uncheck any tab in **Eligible Open Tabs** that you do not want sent to Gemini.
3. **Analyze your tabs using either mode:**
   - **Task / Current Snapshot:** Type a task in *"What are you working on?"* (e.g., `"Work on my biology lab assignment"`) or leave it blank, then click **Wake up my tabs**.
   - **Interruption Recovery:** Switch naturally among work tabs, visit a meeting or errand tab, then open **Recent Activity** and click **Resume before Google Meet switch** (or select any switch event and click **Resume before selected switch**).
4. **Review & Approve:** Read the suggested group and short tab messages, expand **Evidence** if desired, adjust any checkboxes or **Start** tab, and click **Open my workspace**. Chrome groups the selected tabs and focuses your starting tab while leaving unrelated tabs untouched.

---

## Permissions & Privacy Boundary

### Chrome Permissions (`extension/manifest.json`)
- `tabs`: Read eligible normal-window tab titles/URLs locally to extract hostnames and verify URLs before grouping.
- `storage`: Persist observation state and up to 200 recent switch events (24h max) in `chrome.storage.local`, plus session-scoped exclusions in `chrome.storage.session`.
- `tabGroups`: Name and color newly created Chrome tab groups.
- `sidePanel`: Open the Chorus side panel from the toolbar icon.
- `host_permissions`: Scoped strictly to the configured backend origin (`http://localhost:8080/*` for local development, or your deployed HTTPS Cloud Run origin).

### What Stays Local vs. What Is Sent
- **Stays strictly local in Chrome:** Full URLs, paths, query strings, fragments, document IDs, Chrome numeric tab/window IDs, incognito tabs, pinned tabs, internal `chrome://` pages, and user-excluded tabs + their history.
- **Sent to `/api/analyze` only on explicit click:** Opaque source IDs (`s1`, `s2`), tab titles, bare hostnames (`docs.google.com`, `youtube.com`), basic tab flags (`active`, `audible`, `loading`, `grouped`), optional user task hint, and up to 50 permitted switch events.

---

## Honest Limitations

- **Metadata recovery only:** Tab titles and activation timestamps cannot reveal document contents, unsaved edits, reading progress, attention, deadlines, or whether you actually attended or spoke in a meeting.
- **No closed-tab restoration:** Chorus organizes currently open, eligible tabs in the active normal window.
- **Public endpoint notice:** The web playground and `/api/analyze` endpoint have no user login system; CORS headers are not authentication, and the in-memory rate limiter + `ANALYZE_ENABLED` kill switch are operational guardrails rather than a hard API billing cap.

---

## License

Released under the [MIT License](./LICENSE).

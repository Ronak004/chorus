# Chorus - Your Tabs Have a Group Chat Now!

What if your browser tabs could talk to each other, understand what you're working on, and help you get things done?

Meet Chorus, a Gemini-powered Chrome extension that transforms your browser into a living digital workspace. Every tab becomes a character with its own role, collaborating with other tabs to help you find relevant resources and organise your work.

Simply describe what you want to accomplish, and watch your tabs come together to build your workspace—without manually searching through dozens of open pages.

## The problem

A research assignment rarely lives in one tab. It is scattered across a document, sources, a spreadsheet, and perhaps a relevant YouTube tutorial. Then a meeting or another task interrupts you. The tabs are still open, but returning to the right set of resources takes effort.

**Chorus turns those scattered tabs into a task-focused workspace.** Instead of blindly sorting URLs, it gives relevant pages short character voices to explain their roles, cites the observed basis, and waits for your approval before grouping tabs in Chrome.

### See the idea in one minute

**Imagine:** You have a biology lab report, experiment data, a related enzyme lecture, a meeting tab, and unrelated shopping tabs open.

1. Open the **Chorus** side panel. It discovers eligible tabs automatically—**no manual tab entry**.
2. In **"What are you working on?"**, enter **`Work on my biology lab assignment`** (or leave it blank to organize your current snapshot).
3. Click **Wake up my tabs**. Gemini suggests one workspace from the tabs that appear relevant.
4. Up to three tabs briefly explain how they connect, with expandable **Evidence** showing the exact tabs and recorded timestamps used.
5. Review or adjust the checkboxes and starting tab, then click **Open my workspace**. Chorus creates a named Chrome tab group and **focuses the chosen existing tab**—leaving unrelated tabs untouched.

<p align="center">
  <img src="docs/sidepanel-workspace.png" alt="Chorus Chrome side panel proposing a Biology Lab workspace with short tab character bubbles, expandable evidence, and Open my workspace button" width="390" />
</p>

> **The conversation is the interface. The useful result is an organized, resumable work context.**

---

## What works in this prototype

| Capability | How it works |
| --- | --- |
| **Automatic tab discovery** | Reads eligible, currently open unpinned web tabs in your active normal Chrome window. |
| **Goal-based grouping** | Uses an optional **"What are you working on?"** prompt plus tab metadata to suggest one coherent workspace. |
| **Tabs as characters** | Generates up to three brief, evidence-grounded messages from relevant tabs. |
| **One-click browser action** | Clicking **Open my workspace** groups selected existing tabs in Chrome and focuses your starting tab. |
| **Interruption recovery** | After opt-in, records a capped local history of tab switches and recovers context via **Resume before Google Meet switch** or **Resume before selected switch**. |
| **User controls** | Exclude individual tabs (and their history) before analysis, edit proposed selections, pick the starting tab, pause observation, or clear history. |
| **Sample web playground** | Interactive sample browser window calling the exact same Gemini endpoint to demonstrate reasoning and preview actions safely. |

**Chorus does not:** inspect Google Docs or webpage bodies, infer whether assignments are finished or whether you attended a meeting, automatically close/reload/create tabs, restore closed tabs, or monitor native desktop apps.

### The two experiences

1. **Chrome extension (`extension/`) — the real product:** Runs in Chrome's side panel alongside your tabs, optionally observes recent tab switches locally, and executes approved Chrome tab grouping and focus actions.
2. **Web playground (`public/`) — safe interactive demo:** Clearly labelled **`Sample tabs · Real Gemini analysis · Preview actions`**. Lets anyone edit sample tabs and switch history, run live **Gemini 4 Hydrogen** analysis, and preview grouping on sample data without seeing or touching the visitor's real Chrome tabs.

![Chorus web playground showing editable sample tabs, real Gemini 4 Hydrogen workspace proposal, tab character dialogue, and sample preview highlight](docs/web-playground.png)

---

## Run Chorus locally

### Requirements

- **Desktop Google Chrome** (macOS, Windows, or Linux)
- **Node.js 22 LTS** (`>= 20.12.0`) and npm
- A **Gemini API key** with access to `gemini-4-hydrogen` (or another configured `MODEL_ID`)

> **Billing note:** Gemini requests use the quota/billing of the project that issued your API key. Avoid exposing a public API endpoint without usage controls.

### Step 1 — Clone and install

```bash
git clone https://github.com/Ronak004/chorus.git
cd chorus
npm ci
```

### Step 2 — Configure your key privately

```bash
cp .env.example .env
```

Open `.env` in an editor and set `GEMINI_API_KEY` to your own key. `.env` is ignored by Git and `.gcloudignore`. Keep `MODEL_ID` configurable (defaults to `gemini-4-hydrogen`). **Never commit your key or place it inside `extension/` or `public/`.**

### Step 3 — Start the backend

```bash
npm run dev
```

Open **http://localhost:8080** in your browser to use the local web playground. The server also exposes **http://localhost:8080/healthz** for a secret-free health check.

Optional verification commands:

```bash
npm test               # validator, extension helper, and HTTP safety tests
npm run check:gemini   # runs a live Gemini structured-output check (uses API quota)
```

### Step 4 — Load the Chrome extension

1. Open `chrome://extensions` in **desktop Google Chrome**.
2. Switch on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the **`extension/`** folder inside this repository (the folder containing `manifest.json`).
4. Pin **Chorus** in Chrome's toolbar and click its icon to open the side panel.
5. Click **Enable local observation** on first use.

*(Note: `extension/config.js` points to `http://localhost:8080` for local development—keep `npm run dev` running while using the unpacked local extension.)*

### Step 5 — Try both flows

- **Task / current snapshot flow:** Open 3–4 related pages plus an unrelated tab. Optionally uncheck any private tab under **Eligible Open Tabs**, enter a goal in **"What are you working on?"** (e.g., `Work on my biology lab assignment`), click **Wake up my tabs**, review the proposal and **Evidence**, and click **Open my workspace**.
- **Interruption recovery flow:** With observation enabled, switch among your related work tabs, then click a `meet.google.com` tab and an unrelated tab. In **Recent Activity**, click **Resume before Google Meet switch** (or choose any recorded event and click **Resume before selected switch**), then click **Open my workspace**.

---

## How Chorus is built

```text
Chrome extension (Manifest V3)
    ├─ eligible open tabs + local switch history (chrome.storage.local)
    ├─ filters excluded/internal/pinned tabs locally
    └─ POST /api/analyze ─────┐
                              ├── Express server (server.js) ── Gemini 4 Hydrogen (@google/genai)
Sample web playground ───────┘         │
                                       ├─ strict JSON Schema + ID membership validation (lib/validate.js)
                                       └─ proposed workspace + up to 3 tab messages + uncertainties

User clicks "Open my workspace"
    └─ Re-verifies live Chrome tab URLs/window state → groups & focuses starting tab
```

| Component | Implementation |
| --- | --- |
| AI coordinator | **Gemini 4 Hydrogen** via official **`@google/genai`** SDK (`interactions.create`, `store: false`, `thinking_level: "low"`) |
| Backend API | **Node.js + Express** (`server.js`), `64 KB` body cap, timeout, IP rate limit, `ANALYZE_ENABLED` switch |
| Schema & ID safety | `lib/gemini.js`, `lib/validate.js`, and client-side re-validation in `extension/sidepanel.js` |
| Chrome extension | `extension/` — Manifest V3 service worker + side panel |
| Web playground | `public/` — plain HTML, CSS, and ES modules |
| Automated tests | `test/validate.test.js` (`npm test`) |

**Key engineering safeguard:** Gemini proposes a structured JSON payload—it never executes tools or controls Chrome directly. Both the server and extension verify every `sourceId`, `focusSourceId`, and `evidenceId` against the submitted snapshot, and Chrome re-checks live tab existence, window membership, pin state, and URL equality right before grouping.

---

## Privacy and permissions

### Extension permissions (`extension/manifest.json`)

| Permission | Why Chorus needs it |
| --- | --- |
| `tabs` | Read eligible normal-window tab titles/URLs locally to extract hostnames and verify a tab hasn't navigated before grouping. |
| `storage` | Store opt-in observation status and up to 200 switch events (24h max) in `chrome.storage.local`, plus session exclusions in `chrome.storage.session`. |
| `tabGroups` | Set the title and color on newly created Chrome tab groups without touching pre-existing groups of unselected tabs. |
| `sidePanel` | Open the Chorus UI in Chrome's side panel when clicking the toolbar icon. |
| `host_permissions` | Scoped strictly to the configured backend origin (`http://localhost:8080/*` locally—never `<all_urls>`). |

### Data boundary

- **Stays local in Chrome:** Full URLs, paths, query strings, fragments, document IDs, Chrome numeric tab/window IDs, observation preferences, and excluded tabs + their history.
- **Sent only when you click analyze:** Opaque IDs (`s1`, `s2`), tab titles, bare domains (`docs.google.com`), basic tab flags, optional task text, and up to 50 permitted switch timestamps/titles/domains (up to 30 tabs max).
- **Never collected:** Page bodies, keystrokes, cookies, passwords, incognito tabs, or native desktop app activity.

**Security note:** The backend processes requests in memory (`store: false`, no database) and logs operational metrics only. Its in-memory rate limiter and `ANALYZE_ENABLED` kill switch are operational guardrails—not user authentication or a hard billing cap.

---

## Why Chorus is different from a basic tab manager

Traditional tab managers sort URLs into static folders or domain buckets. Chorus starts from **what you were trying to accomplish** (by task prompt or pre-interruption switch history) and uses concise, evidence-cited tab voices to explain **which tabs belong together, why, and where to resume**—turning scattered open tabs back into an active workspace in one click.

---

## Repository layout

```text
docs/         UI screenshots for the Chrome side panel and web playground
extension/    Manifest V3 side-panel extension, local switch log, and tab actions
lib/          Gemini coordinator, request/response validation, and rate limiting
public/       Sample-data web playground
scripts/      Live Gemini structured-output verification script
test/         Automated unit and HTTP safety tests
server.js     Express entrypoint (/healthz, /api/analyze, static public/)
DESIGN.md     Visual system and layout specification
```

## License

Released under the [MIT License](LICENSE).

# Chorus — Your Tabs Have a Group Chat Now!

What if your browser tabs could talk to each other, understand what you're working on, and help you get things done?

Meet Chorus, a Gemini-powered Chrome extension that transforms your browser into a living digital workspace. Every tab becomes a character with its own role, collaborating with other tabs to help you find relevant resources and organise your work.

Simply describe what you want to accomplish, and watch your tabs come together to build your workspace—without manually searching through dozens of open pages.

---

## The problem

A research assignment rarely lives in one tab. It is scattered across a document, sources, a spreadsheet, and perhaps a relevant YouTube tutorial. Then a meeting or another task interrupts you. The tabs are still open, but returning to the right set of resources takes effort.

**Chorus turns those scattered tabs into a task-focused workspace.** Instead of just sorting URLs, it gives the relevant pages short character voices to explain their roles, then lets you approve a real browser action.

### See the idea in one minute

**Imagine:** You have a biology lab report, experiment results, two related articles, and several unrelated tabs open.

1. Open the **Chorus** side panel. It discovers eligible tabs automatically—**no manual tab entry**.
2. Enter **“Work on my biology lab assignment”**, or leave the prompt blank to analyse the current tabs.
3. Click **Wake up my tabs**. Gemini suggests a group from the tabs that appear relevant.
4. The pages briefly “talk” about what they contribute:
   - **Lab report:** “I look like the place to pick up your assignment.”
   - **Results sheet:** “My title suggests I belong with the report.”
   - **Research article:** “I'm on the same experiment. I could be a useful reference.”
5. Review the selected tabs, then click **Open my workspace**. Chorus creates a named Chrome tab group and **focuses the chosen existing tab**. Unrelated tabs remain untouched.

*The dialogue above illustrates the experience; actual messages are generated from the selected tabs and available evidence.*

> **The conversation is the interface. The useful result is an organized, resumable work context.**

---

## What works in this prototype

| Capability | How it works |
| --- | --- |
| **Automatic tab discovery** | Reads eligible, currently open tabs in your active normal Chrome window. |
| **Goal-based grouping** | Uses an optional task prompt and tab metadata to suggest one coherent workspace. |
| **Tabs as characters** | Generates up to three brief, evidence-grounded messages from relevant tabs. |
| **One-click browser action** | After approval, groups selected existing tabs and focuses a starting tab. |
| **Interruption recovery** | After opt-in, records a small local history of tab switches and can suggest tabs from before a selected switch, including a Google Meet switch. |
| **User controls** | Exclude individual tabs before analysis, adjust the proposed selection, choose the starting tab, pause observation, or clear history. |
| **Judge playground** | A sample-data website uses the same Gemini backend to demonstrate the reasoning and preview the action. |

**Chorus does not:** inspect Google Docs content, infer whether assignments are finished, automatically close/open pages, monitor native desktop applications, or send proactive task reminders. It works with **currently open** eligible tabs; it does not restore closed tabs.

### The two experiences

**1. Chrome extension — the actual product**

A side panel alongside your browser. It automatically discovers eligible tabs, optionally records recent switching activity, and can perform approved tab grouping and focus actions.

**2. Web playground — a safe demo**

The server also includes a page labelled **“Sample tabs · Real Gemini analysis · Preview actions.”** You can edit fictional tabs, ask Gemini for a suggestion, and preview the result. **This page never sees or controls the visitor's real Chrome tabs.**

You can run the playground locally at **http://localhost:8080**.

---

## Run Chorus locally

### Requirements

- **Desktop Google Chrome** (macOS, Windows, or Linux)
- **Node.js 22 LTS** and npm
- A **Gemini API key** with access to the configured model

> **Billing note:** Gemini requests use the quota/billing arrangement of the project that issued your API key. Running the app locally does not make model calls free. Avoid exposing a public API endpoint without appropriate usage controls.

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

Open `.env` in an editor and set `GEMINI_API_KEY` to your own key. The file is ignored by Git. Keep `MODEL_ID` configurable (the project defaults to `gemini-4-hydrogen`). **Do not commit your key or put it into extension files.**

### Step 3 — Start the backend

```bash
npm run dev
```

The local web playground should open at **http://localhost:8080**. The backend exposes **http://localhost:8080/healthz** for a configuration/health check.

Optional commands:

```bash
npm test               # validation and HTTP tests
npm run check:gemini   # makes a real Gemini request; consumes API quota
```

### Step 4 — Load the extension

1. Open `chrome://extensions` in **desktop Chrome**.
2. Switch on **Developer mode**.
3. Click **Load unpacked** and choose the **`extension/`** folder inside this repository (the folder containing `manifest.json`).
4. Pin **Chorus** via Chrome's extensions menu, then click its icon to open the side panel.
5. Enable local observation when prompted. **You do not need to enter your tabs manually.**

The checked-in extension points to `http://localhost:8080` in `extension/config.js`, and its manifest grants access to that local backend. **Leave the local server running while using this development version.**

### Step 5 — Try a useful flow

Open a few related webpages (e.g., a draft and two sources) plus an unrelated page. In the side panel:

1. Optionally exclude any private tabs from the eligible list.
2. Enter **“Return to my research assignment”**.
3. Click **Wake up my tabs**.
4. Inspect the proposed workspace, the short tab conversation, and the evidence.
5. Adjust the selection and starting tab if needed.
6. Click **Open my workspace** to group and focus the **existing** tabs.

For interruption recovery: enable observation, switch among related tabs, then switch to another activity. Reopen Chorus and use **Recent Activity → Resume before…**. The extension cannot know about switches recorded before observation was enabled.

---

## How Chorus is built

```text
Chrome extension (Manifest V3)
    ├─ eligible open tabs + local switch history
    ├─ excludes sensitive/unselected tab data
    └─ POST /api/analyze ─────┐
                              ├── Express server ── Gemini
Sample web playground ───────┘         │
                                       ├─ structured output validation
                                       └─ proposed workspace + short tab messages

User reviews the proposal
    └─ Chrome APIs group selected tabs and focus the starting tab
```

| Piece | Implementation |
| --- | --- |
| AI reasoning and tab voices | **Gemini 4 Hydrogen** through official **`@google/genai`** SDK |
| Web backend | **Node.js + Express**, `server.js` |
| Structured output and ID checks | `lib/gemini.js` and `lib/validate.js` |
| Chrome side panel and browser actions | `extension/` — **Manifest V3**, Tabs, Tab Groups, Storage and Side Panel APIs |
| Interactive sample playground | `public/` |
| Tests | `test/` via `npm test` |
| Source and licence | GitHub, MIT |

**The key engineering step:** Gemini proposes a structured result; it does **not** directly control Chrome. Chorus verifies the proposed IDs against the captured browser state and applies changes only after user approval.

The Gemini coordinator makes a single structured-output request per analysis. The backend includes bounded payloads, a timeout, rate limiting and an `ANALYZE_ENABLED` switch. Those are operational safeguards—not a guaranteed spending cap.

---

## Privacy and permissions

Chorus is deliberately limited to what is needed for the workflow.

- **Local only:** Full URLs, paths, document IDs, Chrome numeric tab IDs, the observation preferences, and a capped activity history.
- **Sent on your click:** Included tab titles, bare domains, opaque IDs, an optional task instruction, and relevant switch timestamps.
- **Not collected:** Page bodies, passwords, keystrokes, cookies, incognito activity, or native desktop application data.
- **Your choice:** Exclude tabs before analysis; pause observation or clear its saved history.
- **User-approved actions:** No automatic closing, reloading, navigation, or new tabs.

The activity history is capped at **200 events / 24 hours**; up to **50 events** and **30 included tabs** can be sent in a bounded analysis request. Server responses use schema/ID validation, and Chrome checks tab state again before grouping. An API key stays on the server, never in the extension.

**Security limitation:** The sample API is designed for local/demo use. Its in-memory rate limiter is not authentication and cannot guarantee a hard limit on Gemini spending.

---

## Why Chorus is different from a basic tab manager

Traditional tab managers organize pages into folders or groups. Chorus starts from **what you want to accomplish** and turns related resources into a proposed work context.

The character messages aren't an autonomous conversation happening all day. They're a concise, evidence-based explanation of a useful action: **which tabs belong together, why, and where to resume**.

This is a hackathon prototype, not a complete replacement for a task manager or browser-history service. Future explorations could include confirmed workspace bookmarks, opt-in reminders, and deeper integrations with applications—but those are **not implemented features**.

---

## Built for JustBuildLah

Created for **JustBuildLah with Gemini 4 for Everyone**, Technical Developers track, December 5, 2026.

- **Gemini and Google technology:** Contextual reasoning over permitted tab metadata, structured model responses, and a real browser action via Chrome APIs.
- **Technical merit:** AI-output validation, user approval, stale-tab safeguards, privacy boundaries and a functioning extension/backend separation.
- **Execution:** A complete local flow from task prompt → proposed workspace → short tab dialogue → approved tab grouping and focus.
- **Memorable moment:** The resources you already have open appear to collaborate, then assemble themselves into the workspace you need.

## Repository layout

```text
extension/    Chrome side-panel extension, local activity and tab actions
lib/          Gemini integration, validation and rate limiting
public/       Sample-data web playground
scripts/      Gemini integration test
test/         Automated tests
server.js     Express entrypoint and /api/analyze endpoint
DESIGN.md     UI and design principles
```

## License

Released under the [MIT License](LICENSE).

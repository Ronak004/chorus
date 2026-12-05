# Chorus — Design Specification (`DESIGN.md`)

**Product:** Chorus  
**Tagline:** *Your tabs have a group chat now.*  
**Promise:** *Get back to the work your tabs were helping you do.*

## 1. Design Principles

1. **Proposed Action First, Brief Dialogue Second:** The suggested workspace card and the single approval CTA (`Group and return`) are the visual anchor. Character dialogue is capped at 2–3 short messages that explain *why* those tabs belong together without turning into a noisy chat stream.
2. **Calm Recovery Over Urgency:** Returning from an interruption (like a video call or errand tab) already carries cognitive load. Chorus uses warm paper-toned surfaces, dark ink typography, generous breathing room, and restrained teal/violet accents.
3. **Radical Honesty About Signals:** UI copy and expandable evidence clearly distinguish local recorded timestamps/switches from model inferences. Chorus never claims to read page bodies, document progress, or meeting attendance.
4. **Local-Only Visuals:** Avatars are crisp deterministic initial badges derived locally from domain/title text—never third-party favicon trackers or remote scripts.

## 2. Color Palette & Tokens

| Token | Value | Purpose |
|---|---|---|
| `--bg-canvas` | `#F8F6F1` | Calm warm stone background |
| `--bg-surface` | `#FFFFFF` | Primary cards (workspace proposal, tab list) |
| `--bg-subtle` | `#F1EEE7` | Secondary panels, evidence drawers, status pills |
| `--border-hairline` | `#E3DDD2` | Card borders and dividers |
| `--ink-primary` | `#1C1B18` | High-contrast readable body & headings |
| `--ink-secondary` | `#57534A` | Domains, timestamps, helper text |
| `--ink-muted` | `#7A756B` | Disabled labels, fine print |
| `--accent-teal` | `#0F766E` | Primary action (`Wake up my tabs`, `Group and return`), live badges |
| `--accent-teal-soft` | `#E6F4F1` | Selected workspace highlight, active anchor pill |
| `--accent-violet` | `#5B4B8A` | Character voice accents, `Resume before…` recovery cues |
| `--accent-violet-soft` | `#F1EFF8` | Character message bubble tint |
| `--warn-bg` / `--warn-ink` | `#FEF3C7` / `#92400E` | Stale tab state or partial-action notices |
| `--err-bg` / `--err-ink` | `#FEE2E2` / `#991B1B` | Validation, timeout, or network errors |

## 3. Typography & Spacing

- **Font stack:** System UI humanist stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif`) for instant zero-network rendering in both the MV3 side panel and web playground.
- **Scale:**
  - App / Hero title: `1.15rem` (side panel) / `1.75rem` (playground), `650` weight, tight tracking.
  - Section headers: `0.78rem` uppercase tracked (`0.04em`), `--ink-secondary`.
  - Body / tab titles / bubbles: `0.875rem` (`14px`) with `1.45` line-height.
  - Metadata / domains / timestamps: `0.75rem` (`12px`), tabular numerals (`font-variant-numeric: tabular-nums`).
- **Spacing:** `4px` base unit (`8px`, `12px`, `16px`, `24px` card padding/gaps).

## 4. Responsive Targets

- **Chrome Side Panel (`extension/`):** Optimized for `360px–440px` width. Single-column vertical flow:
  1. Compact header + `Live tabs` badge + observation status bar (`Observed since`, `Pause`, `Clear history`).
  2. Eligible tabs checklist + optional hint + `Wake up my tabs` CTA.
  3. Recent switches + `Resume before…` / `Meet` shortcut (when recorded).
  4. Suggested workspace card (editable tab checks, starting tab indicator, up to 3 character bubbles, `<details>` evidence, uncertainties, `Group and return` CTA).
- **Public Web Playground (`public/`):** Optimized for laptop screens (`1024px–1440px`) with graceful mobile stacking. Prominent top disclosure banner (`Sample tabs · Real Gemini analysis · Preview actions`), two-column split: editable sample tabs & activity timeline on the left, live Gemini analysis & preview workspace on the right.

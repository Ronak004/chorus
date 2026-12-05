import { BACKEND_ORIGIN, MAX_STORED_EVENTS, RETENTION_MS } from './config.js';

export const STORAGE_KEYS = {
  OBSERVATION: 'chorusObservation',
  EVENTS: 'chorusEvents',
};

export const SESSION_KEYS = {
  BROWSER_SESSION_ID: 'chorusBrowserSessionId',
  EXCLUSIONS: 'chorusSessionExclusions',
};

export function parseEligibleTabUrl(rawUrl, backendOrigin = BACKEND_ORIGIN) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { eligible: false, reason: 'unavailable_url' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { eligible: false, reason: 'invalid_url' };
  }

  // Only standard web pages are eligible; exclude chrome://, chrome-extension://, about:, file://, etc.
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { eligible: false, reason: 'internal_scheme' };
  }

  // Exclude Chorus' own web playground / backend origin so Chorus doesn't analyze itself
  try {
    const backendUrl = new URL(backendOrigin);
    if (parsed.origin === backendUrl.origin) {
      return { eligible: false, reason: 'chorus_own_page' };
    }
  } catch {
    // Ignore malformed backendOrigin fallback
  }

  const domain = parsed.hostname.toLowerCase();
  if (!domain || /[/?#:@\s\\]/.test(domain)) {
    return { eligible: false, reason: 'invalid_hostname' };
  }

  return {
    eligible: true,
    domain,
    // Kept strictly inside Chrome local memory/storage for navigation & pre-action staleness checks; NEVER uploaded.
    comparableUrl: parsed.href,
  };
}

export function formatHonestTabTitle(tab, domain) {
  const rawTitle = typeof tab?.title === 'string' ? tab.title.trim() : '';
  if (rawTitle) {
    return rawTitle.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').slice(0, 200);
  }
  if (tab?.status === 'loading') {
    return `(Loading ${domain})`;
  }
  return `(${domain})`;
}

export function pruneEvents(rawEvents, nowMs = Date.now()) {
  if (!Array.isArray(rawEvents)) return [];
  const cutoff = nowMs - RETENTION_MS;
  const kept = rawEvents.filter(
    (ev) =>
      ev &&
      typeof ev === 'object' &&
      typeof ev.eventId === 'string' &&
      Number.isFinite(ev.epochMs) &&
      ev.epochMs >= cutoff &&
      ev.epochMs <= nowMs + 60_000
  );
  if (kept.length <= MAX_STORED_EVENTS) {
    return kept;
  }
  return kept.slice(kept.length - MAX_STORED_EVENTS);
}

export async function ensureBrowserSessionId() {
  const existing = await chrome.storage.session.get(SESSION_KEYS.BROWSER_SESSION_ID);
  if (typeof existing[SESSION_KEYS.BROWSER_SESSION_ID] === 'string' && existing[SESSION_KEYS.BROWSER_SESSION_ID]) {
    return existing[SESSION_KEYS.BROWSER_SESSION_ID];
  }
  const freshId = `bs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await chrome.storage.session.set({ [SESSION_KEYS.BROWSER_SESSION_ID]: freshId });
  return freshId;
}

export async function getSessionExclusions() {
  const stored = await chrome.storage.session.get(SESSION_KEYS.EXCLUSIONS);
  const raw = stored[SESSION_KEYS.EXCLUSIONS] || {};
  return {
    tabIds: Array.isArray(raw.tabIds) ? raw.tabIds : [],
    urls: Array.isArray(raw.urls) ? raw.urls : [],
  };
}

export async function saveSessionExclusions({ tabIds, urls }) {
  await chrome.storage.session.set({
    [SESSION_KEYS.EXCLUSIONS]: {
      tabIds: Array.from(new Set(tabIds)),
      urls: Array.from(new Set(urls)),
    },
  });
}

export function isExcludedRecord({ tabId, comparableUrl }, exclusions) {
  if (tabId !== null && tabId !== undefined && exclusions.tabIds.includes(tabId)) {
    return true;
  }
  if (comparableUrl && exclusions.urls.includes(comparableUrl)) {
    return true;
  }
  return false;
}

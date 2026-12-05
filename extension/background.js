import {
  STORAGE_KEYS,
  parseEligibleTabUrl,
  formatHonestTabTitle,
  pruneEvents,
  ensureBrowserSessionId,
  getSessionExclusions,
  isExcludedRecord,
} from './shared.js';

// Serialized storage write queue (no durable state lives in globals; every operation reads/writes chrome.storage)
let writeQueue = Promise.resolve();

function enqueueStorageWrite(task) {
  writeQueue = writeQueue.then(task, task).catch((err) => {
    console.warn('Chorus storage write error:', err?.message || String(err));
  });
  return writeQueue;
}

async function configureSidePanelTrigger() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (err) {
    console.warn('Failed to set sidePanel behavior:', err?.message || String(err));
  }
}

async function pruneStoredHistory() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.EVENTS);
  const current = Array.isArray(data[STORAGE_KEYS.EVENTS]) ? data[STORAGE_KEYS.EVENTS] : [];
  const pruned = pruneEvents(current);
  if (pruned.length !== current.length) {
    await chrome.storage.local.set({ [STORAGE_KEYS.EVENTS]: pruned });
  }
}

async function isObservationActive() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.OBSERVATION);
  const obs = data[STORAGE_KEYS.OBSERVATION];
  return Boolean(obs && obs.enabled === true && !obs.paused);
}

async function recordTabEvent(tab, windowId, eventType) {
  if (!tab || tab.incognito || tab.pinned) return;

  const rawUrl = tab.url || tab.pendingUrl || '';
  const urlCheck = parseEligibleTabUrl(rawUrl);
  if (!urlCheck.eligible) return;

  const exclusions = await getSessionExclusions();
  if (isExcludedRecord({ tabId: tab.id, comparableUrl: urlCheck.comparableUrl }, exclusions)) {
    return;
  }

  const browserSessionId = await ensureBrowserSessionId();
  const nowMs = Date.now();
  const data = await chrome.storage.local.get(STORAGE_KEYS.EVENTS);
  const events = pruneEvents(data[STORAGE_KEYS.EVENTS], nowMs);

  const last = events[events.length - 1];
  if (
    last &&
    last.browserSessionId === browserSessionId &&
    last.chromeTabId === tab.id &&
    last.urlAtEvent === urlCheck.comparableUrl &&
    nowMs - last.epochMs < 900
  ) {
    return;
  }

  const newEvent = {
    eventId: `ev_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date(nowMs).toISOString(),
    epochMs: nowMs,
    eventType,
    browserSessionId,
    windowId,
    chromeTabId: tab.id,
    urlAtEvent: urlCheck.comparableUrl,
    titleAtEvent: formatHonestTabTitle(tab, urlCheck.domain),
    domainAtEvent: urlCheck.domain,
  };

  events.push(newEvent);
  await chrome.storage.local.set({
    [STORAGE_KEYS.EVENTS]: pruneEvents(events, nowMs),
  });
}

// Top-level Manifest V3 listeners
configureSidePanelTrigger();

chrome.runtime.onInstalled.addListener(() => {
  configureSidePanelTrigger();
  enqueueStorageWrite(async () => {
    await ensureBrowserSessionId();
    await pruneStoredHistory();
  });
});

chrome.runtime.onStartup.addListener(() => {
  configureSidePanelTrigger();
  enqueueStorageWrite(async () => {
    await ensureBrowserSessionId();
    await pruneStoredHistory();
  });
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  enqueueStorageWrite(async () => {
    if (!(await isObservationActive())) return;

    let win;
    try {
      win = await chrome.windows.get(activeInfo.windowId);
    } catch {
      return;
    }
    if (!win || win.incognito || win.type !== 'normal') return;

    let tab;
    try {
      tab = await chrome.tabs.get(activeInfo.tabId);
    } catch {
      return;
    }
    await recordTabEvent(tab, activeInfo.windowId, 'tab_activated');
  });
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  enqueueStorageWrite(async () => {
    if (!(await isObservationActive())) return;

    const browserSessionId = await ensureBrowserSessionId();
    const nowMs = Date.now();

    if (windowId === chrome.windows.WINDOW_ID_NONE) {
      const data = await chrome.storage.local.get(STORAGE_KEYS.EVENTS);
      const events = pruneEvents(data[STORAGE_KEYS.EVENTS], nowMs);
      const last = events[events.length - 1];
      if (last && last.browserSessionId === browserSessionId && last.eventType === 'window_blur') {
        return;
      }
      events.push({
        eventId: `ev_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date(nowMs).toISOString(),
        epochMs: nowMs,
        eventType: 'window_blur',
        browserSessionId,
        windowId: -1,
        chromeTabId: null,
        urlAtEvent: null,
        titleAtEvent: 'Chrome lost window focus',
        domainAtEvent: 'chrome.window',
      });
      await chrome.storage.local.set({
        [STORAGE_KEYS.EVENTS]: pruneEvents(events, nowMs),
      });
      return;
    }

    let win;
    try {
      win = await chrome.windows.get(windowId, { populate: true });
    } catch {
      return;
    }
    if (!win || win.incognito || win.type !== 'normal' || !Array.isArray(win.tabs)) return;

    const activeTab = win.tabs.find((t) => t.active);
    if (activeTab) {
      await recordTabEvent(activeTab, windowId, 'window_focus');
    }
  });
});

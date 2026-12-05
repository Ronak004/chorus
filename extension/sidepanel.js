import {
  BACKEND_ORIGIN,
  MAX_TABS_ANALYZED,
  MAX_EVENTS_UPLOADED,
} from './config.js';
import {
  STORAGE_KEYS,
  parseEligibleTabUrl,
  formatHonestTabTitle,
  pruneEvents,
  ensureBrowserSessionId,
  getSessionExclusions,
  saveSessionExclusions,
  isExcludedRecord,
} from './shared.js';

const AVATAR_COLORS = ['#0F766E', '#5B4B8A', '#2B6CB0', '#9C4221', '#2F855A', '#744210'];

let uiState = {
  observation: { enabled: false, paused: false, observedSince: null },
  browserSessionId: null,
  exclusions: { tabIds: [], urls: [] },
  currentWindowId: null,
  windowEligible: true,
  windowMessage: '',
  eligibleTabs: [], // [{ tabId, title, domain, comparableUrl, active, audible, loading, grouped, excluded }]
  skippedCount: 0,
  sessionEvents: [], // pruned & non-excluded events for current browser session
  selectedAnchorId: null,
  isAnalyzing: false,
  isApplying: false,
  lastPayload: null,
  capturedSnapshot: null, // { snapshotId, windowId, bySourceId: Map<sourceId, { tabId, capturedUrl, title, domain }> }
  proposal: null,
  proposalUsedHistory: false,
  approvedSourceIds: new Set(),
  chosenFocusId: null,
  staleReason: null,
  applyOutcome: null, // { kind: 'success' | 'partial', text: string }
};

const els = {
  liveTabsBadge: document.getElementById('liveTabsBadge'),
  consentView: document.getElementById('consentView'),
  enableObservationBtn: document.getElementById('enableObservationBtn'),
  mainView: document.getElementById('mainView'),
  observedSinceText: document.getElementById('observedSinceText'),
  pauseToggleBtn: document.getElementById('pauseToggleBtn'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  windowWarning: document.getElementById('windowWarning'),
  proposalCard: document.getElementById('proposalCard'),
  proposalModelMeta: document.getElementById('proposalModelMeta'),
  loadingBox: document.getElementById('loadingBox'),
  errorBox: document.getElementById('errorBox'),
  errorText: document.getElementById('errorText'),
  retryAnalyzeBtn: document.getElementById('retryAnalyzeBtn'),
  proposalContent: document.getElementById('proposalContent'),
  proposalSummary: document.getElementById('proposalSummary'),
  staleBanner: document.getElementById('staleBanner'),
  staleReasonText: document.getElementById('staleReasonText'),
  refreshReanalyzeBtn: document.getElementById('refreshReanalyzeBtn'),
  applyOutcomeBox: document.getElementById('applyOutcomeBox'),
  groupBox: document.getElementById('groupBox'),
  groupLabelText: document.getElementById('groupLabelText'),
  proposedTabsList: document.getElementById('proposedTabsList'),
  groupAndReturnBtn: document.getElementById('groupAndReturnBtn'),
  noGroupBox: document.getElementById('noGroupBox'),
  messagesList: document.getElementById('messagesList'),
  uncertaintiesBox: document.getElementById('uncertaintiesBox'),
  uncertaintiesList: document.getElementById('uncertaintiesList'),
  skippedTabsNote: document.getElementById('skippedTabsNote'),
  tabLimitBanner: document.getElementById('tabLimitBanner'),
  eligibleTabsList: document.getElementById('eligibleTabsList'),
  instructionField: document.getElementById('instructionField'),
  wakeUpBtn: document.getElementById('wakeUpBtn'),
  eventCountMeta: document.getElementById('eventCountMeta'),
  noHistoryNote: document.getElementById('noHistoryNote'),
  meetShortcutWrap: document.getElementById('meetShortcutWrap'),
  meetShortcutBtn: document.getElementById('meetShortcutBtn'),
  activityEventsList: document.getElementById('activityEventsList'),
  resumeBeforeBtn: document.getElementById('resumeBeforeBtn'),
};

function colorFor(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

function initialFor(title, domain) {
  const s = (domain || title || '?').replace(/^www\./i, '').trim();
  return (s[0] || '?').toUpperCase();
}

function formatClock(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatClockSeconds(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Re-validate Gemini output on the client before rendering or allowing any browser action
function validateProposalClientSide(data, sentPayload) {
  if (!data || typeof data !== 'object' || typeof data.summary !== 'string' || !data.summary.trim()) {
    throw new Error('Server returned an invalid workspace summary.');
  }

  const validSourceIds = new Set(sentPayload.tabs.map((t) => t.sourceId));
  const validEvidenceIds = new Set([
    ...sentPayload.tabs.map((t) => t.sourceId),
    ...sentPayload.events.map((e) => e.eventId),
  ]);

  if (data.group !== null) {
    if (typeof data.group !== 'object' || Array.isArray(data.group)) {
      throw new Error('Invalid group structure in response.');
    }
    if (typeof data.group.label !== 'string' || !data.group.label.trim()) {
      throw new Error('Proposed group is missing a label.');
    }
    if (!Array.isArray(data.group.sourceIds) || data.group.sourceIds.length < 2) {
      throw new Error('Proposed group must reference at least 2 current tabs.');
    }
    const seen = new Set();
    for (const id of data.group.sourceIds) {
      if (!validSourceIds.has(id) || seen.has(id)) {
        throw new Error('Proposed group contained an unknown or duplicate tab reference.');
      }
      seen.add(id);
    }
    if (!seen.has(data.group.focusSourceId)) {
      throw new Error('Proposed focus tab does not belong to the proposed group.');
    }
  }

  if (!Array.isArray(data.messages) || data.messages.length > 3) {
    throw new Error('Invalid messages list in response.');
  }
  for (const m of data.messages) {
    if (!m || !validSourceIds.has(m.sourceId) || typeof m.text !== 'string' || !m.text.trim()) {
      throw new Error('Message referenced an invalid tab source.');
    }
    if (!Array.isArray(m.evidenceIds) || m.evidenceIds.some((eid) => !validEvidenceIds.has(eid))) {
      throw new Error('Message referenced unknown evidence.');
    }
  }

  if (!Array.isArray(data.uncertainties)) {
    throw new Error('Invalid uncertainties list in response.');
  }
  return data;
}

async function refreshLocalState() {
  uiState.browserSessionId = await ensureBrowserSessionId();
  uiState.exclusions = await getSessionExclusions();

  const stored = await chrome.storage.local.get([STORAGE_KEYS.OBSERVATION, STORAGE_KEYS.EVENTS]);
  const obs = stored[STORAGE_KEYS.OBSERVATION] || {
    enabled: false,
    paused: false,
    observedSince: null,
  };
  uiState.observation = obs;

  // Prune stored events on every read
  const rawEvents = Array.isArray(stored[STORAGE_KEYS.EVENTS]) ? stored[STORAGE_KEYS.EVENTS] : [];
  const pruned = pruneEvents(rawEvents);
  if (pruned.length !== rawEvents.length) {
    await chrome.storage.local.set({ [STORAGE_KEYS.EVENTS]: pruned });
  }

  // Filter events to current browser session & exclude user-excluded tabs/URLs
  uiState.sessionEvents = pruned.filter(
    (ev) =>
      ev.browserSessionId === uiState.browserSessionId &&
      !isExcludedRecord(
        { tabId: ev.chromeTabId, comparableUrl: ev.urlAtEvent },
        uiState.exclusions
      )
  );

  // Inspect current Chrome window
  let win;
  try {
    win = await chrome.windows.getCurrent({ populate: true });
  } catch {
    uiState.windowEligible = false;
    uiState.windowMessage = 'Could not inspect the current Chrome window.';
    uiState.eligibleTabs = [];
    renderAll();
    return;
  }

  if (!win || win.incognito || win.type !== 'normal') {
    uiState.windowEligible = false;
    uiState.windowMessage =
      'Chorus operates only in normal non-incognito Chrome windows. Switch to a standard window to organize tabs.';
    uiState.eligibleTabs = [];
    renderAll();
    return;
  }

  uiState.windowEligible = true;
  uiState.windowMessage = '';
  uiState.currentWindowId = win.id;

  const eligible = [];
  let skipped = 0;

  for (const tab of win.tabs || []) {
    if (tab.incognito || tab.pinned) {
      skipped += 1;
      continue;
    }
    const rawUrl = tab.url || tab.pendingUrl || '';
    const check = parseEligibleTabUrl(rawUrl);
    if (!check.eligible) {
      skipped += 1;
      continue;
    }
    const excluded = isExcludedRecord(
      { tabId: tab.id, comparableUrl: check.comparableUrl },
      uiState.exclusions
    );
    eligible.push({
      tabId: tab.id,
      title: formatHonestTabTitle(tab, check.domain),
      domain: check.domain,
      comparableUrl: check.comparableUrl,
      active: Boolean(tab.active),
      audible: Boolean(tab.audible),
      loading: tab.status === 'loading',
      grouped: typeof tab.groupId === 'number' && tab.groupId >= 0,
      excluded,
    });
  }

  uiState.eligibleTabs = eligible;
  uiState.skippedCount = skipped;

  await checkLiveStaleness(win);
  renderAll();
}

async function checkLiveStaleness(liveWindowObj = null) {
  if (!uiState.proposal?.group || !uiState.capturedSnapshot || uiState.applyOutcome) {
    uiState.staleReason = null;
    return;
  }

  let win = liveWindowObj;
  if (!win || win.id !== uiState.capturedSnapshot.windowId) {
    try {
      win = await chrome.windows.get(uiState.capturedSnapshot.windowId, { populate: true });
    } catch {
      uiState.staleReason = 'The captured Chrome window was closed. Run a fresh analysis.';
      return;
    }
  }

  if (!win || win.incognito || win.type !== 'normal') {
    uiState.staleReason = 'The captured Chrome window is no longer an eligible normal window.';
    return;
  }

  const liveTabsById = new Map((win.tabs || []).map((t) => [t.id, t]));
  for (const sourceId of uiState.approvedSourceIds) {
    const snapItem = uiState.capturedSnapshot.bySourceId.get(sourceId);
    if (!snapItem) {
      uiState.staleReason = 'Proposal tab mapping is out of date. Run a fresh analysis.';
      return;
    }
    const liveTab = liveTabsById.get(snapItem.tabId);
    if (!liveTab) {
      uiState.staleReason = `"${snapItem.title}" was closed or moved to another window. Run a fresh analysis.`;
      return;
    }
    if (liveTab.pinned) {
      uiState.staleReason = `"${snapItem.title}" was pinned after analysis. Run a fresh analysis.`;
      return;
    }
    const check = parseEligibleTabUrl(liveTab.url || '');
    if (!check.eligible || check.comparableUrl !== snapItem.capturedUrl) {
      uiState.staleReason = `"${snapItem.title}" navigated to a different URL since analysis. Run a fresh analysis.`;
      return;
    }
  }

  uiState.staleReason = null;
}

async function toggleTabExclusion(tabEntry, shouldInclude) {
  const nextTabIds = new Set(uiState.exclusions.tabIds);
  const nextUrls = new Set(uiState.exclusions.urls);

  if (shouldInclude) {
    nextTabIds.delete(tabEntry.tabId);
    nextUrls.delete(tabEntry.comparableUrl);
  } else {
    nextTabIds.add(tabEntry.tabId);
    nextUrls.add(tabEntry.comparableUrl);
  }

  await saveSessionExclusions({
    tabIds: Array.from(nextTabIds),
    urls: Array.from(nextUrls),
  });
  await refreshLocalState();
}

function buildAnalysisContext(mode, anchorEventId = null) {
  const includedAll = uiState.eligibleTabs.filter((t) => !t.excluded);
  const cappedTabs = includedAll.slice(0, MAX_TABS_ANALYZED);

  const snapshotId = `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const bySourceId = new Map();
  const chromeTabUrlToSourceId = new Map();

  const requestTabs = cappedTabs.map((t, idx) => {
    const sourceId = `s${idx + 1}`;
    bySourceId.set(sourceId, {
      tabId: t.tabId,
      capturedUrl: t.comparableUrl,
      title: t.title,
      domain: t.domain,
    });
    chromeTabUrlToSourceId.set(`${t.tabId}::${t.comparableUrl}`, sourceId);
    return {
      sourceId,
      title: t.title,
      domain: t.domain,
      status: {
        active: t.active,
        audible: t.audible,
        loading: t.loading,
        grouped: t.grouped,
      },
    };
  });

  let relevantEvents = uiState.sessionEvents;
  if (mode === 'resume' && anchorEventId) {
    const anchorIdx = relevantEvents.findIndex((e) => e.eventId === anchorEventId);
    if (anchorIdx >= 0) {
      relevantEvents = relevantEvents.slice(0, anchorIdx + 1);
    }
  }
  if (relevantEvents.length > MAX_EVENTS_UPLOADED) {
    relevantEvents = relevantEvents.slice(relevantEvents.length - MAX_EVENTS_UPLOADED);
  }

  const historicalMap = new Map();
  let nextHistNum = 1;

  const requestEvents = relevantEvents.map((ev) => {
    let sourceIdentity = 'window';
    if (ev.eventType !== 'window_blur' && ev.chromeTabId !== null && ev.urlAtEvent) {
      const exactCurrentMatch = chromeTabUrlToSourceId.get(`${ev.chromeTabId}::${ev.urlAtEvent}`);
      if (exactCurrentMatch) {
        // Same Chrome tab AND same URL as current snapshot
        sourceIdentity = exactCurrentMatch;
      } else {
        // Tab navigated later or was closed: assign distinct historical opaque ID
        const histKey = `${ev.chromeTabId}::${ev.urlAtEvent}`;
        if (!historicalMap.has(histKey)) {
          historicalMap.set(histKey, `h${nextHistNum}`);
          nextHistNum += 1;
        }
        sourceIdentity = historicalMap.get(histKey);
      }
    }
    return {
      eventId: ev.eventId,
      timestamp: ev.timestamp,
      eventType: ev.eventType,
      sourceIdentity,
      titleAtEvent: ev.titleAtEvent,
      domainAtEvent: ev.domainAtEvent,
    };
  });

  return {
    snapshot: {
      snapshotId,
      windowId: uiState.currentWindowId,
      bySourceId,
    },
    payload: {
      mode,
      snapshotId,
      capturedAt: new Date().toISOString(),
      instruction: els.instructionField.value.trim(),
      anchorEventId: mode === 'resume' ? anchorEventId : null,
      tabs: requestTabs,
      events: requestEvents,
    },
  };
}

async function runAnalyze(mode, anchorEventId = null) {
  if (uiState.isAnalyzing) return;
  const context = buildAnalysisContext(mode, anchorEventId);
  if (context.payload.tabs.length === 0) return;

  uiState.isAnalyzing = true;
  uiState.applyOutcome = null;
  uiState.staleReason = null;
  uiState.lastPayload = context.payload;
  uiState.capturedSnapshot = context.snapshot;
  els.errorBox.hidden = true;
  renderAll();

  try {
    const res = await fetch(`${BACKEND_ORIGIN}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(context.payload),
    });
    const rawData = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(rawData.error || `Server error (${res.status}).`);
    }

    const validated = validateProposalClientSide(rawData, context.payload);
    uiState.proposal = validated;
    uiState.proposalUsedHistory = context.payload.events.length > 0;

    if (validated.group) {
      uiState.approvedSourceIds = new Set(validated.group.sourceIds);
      uiState.chosenFocusId = validated.group.focusSourceId;
    } else {
      uiState.approvedSourceIds = new Set();
      uiState.chosenFocusId = null;
    }

    await checkLiveStaleness();
  } catch (err) {
    uiState.proposal = null;
    els.errorBox.hidden = false;
    els.errorText.textContent =
      err?.message || 'Could not reach Chorus backend. Your selection is preserved—retry when ready.';
  } finally {
    uiState.isAnalyzing = false;
    renderAll();
  }
}

async function applyApprovedProposal() {
  if (
    uiState.isApplying ||
    uiState.applyOutcome ||
    !uiState.proposal?.group ||
    !uiState.capturedSnapshot
  ) {
    return;
  }

  const approvedIds = Array.from(uiState.approvedSourceIds);
  const focusSourceId = uiState.chosenFocusId;
  if (approvedIds.length === 0 || !focusSourceId || !uiState.approvedSourceIds.has(focusSourceId)) {
    return;
  }

  uiState.isApplying = true;
  renderAll();

  try {
    // Re-query all selected Chrome tabs immediately before mutation
    let win;
    try {
      win = await chrome.windows.get(uiState.capturedSnapshot.windowId, { populate: true });
    } catch {
      uiState.staleReason = 'The captured Chrome window is no longer open. Please re-analyze.';
      return;
    }

    if (!win || win.incognito || win.type !== 'normal') {
      uiState.staleReason = 'The target window is no longer an eligible normal Chrome window.';
      return;
    }

    const liveById = new Map((win.tabs || []).map((t) => [t.id, t]));
    const chromeTabIdsToGroup = [];

    for (const srcId of approvedIds) {
      const snap = uiState.capturedSnapshot.bySourceId.get(srcId);
      if (!snap) {
        uiState.staleReason = 'Snapshot reference expired. Please run a fresh analysis.';
        return;
      }
      const liveTab = liveById.get(snap.tabId);
      if (!liveTab || liveTab.windowId !== uiState.capturedSnapshot.windowId) {
        uiState.staleReason = `"${snap.title}" was closed or moved to another window. Please re-analyze.`;
        return;
      }
      if (liveTab.pinned || liveTab.incognito) {
        uiState.staleReason = `"${snap.title}" is now pinned or ineligible. Please re-analyze.`;
        return;
      }
      const urlCheck = parseEligibleTabUrl(liveTab.url || '');
      if (!urlCheck.eligible || urlCheck.comparableUrl !== snap.capturedUrl) {
        uiState.staleReason = `"${snap.title}" navigated to a different page since analysis. Please re-analyze.`;
        return;
      }
      chromeTabIdsToGroup.push(liveTab.id);
    }

    const focusSnap = uiState.capturedSnapshot.bySourceId.get(focusSourceId);
    if (!focusSnap || !chromeTabIdsToGroup.includes(focusSnap.tabId)) {
      uiState.staleReason = 'The starting tab is no longer among the approved tabs.';
      return;
    }

    // Create a brand-new tab group in the captured window (never renames/collapses pre-existing groups of unselected tabs)
    const newGroupId = await chrome.tabs.group({
      tabIds: chromeTabIdsToGroup,
      createProperties: { windowId: uiState.capturedSnapshot.windowId },
    });

    await chrome.tabGroups.update(newGroupId, {
      title: uiState.proposal.group.label,
      color: 'cyan',
      collapsed: false,
    });

    // Focus the starting tab and report partial outcome honestly if focusing fails
    try {
      const updatedTab = await chrome.tabs.update(focusSnap.tabId, { active: true });
      if (!updatedTab || !updatedTab.active) {
        uiState.applyOutcome = {
          kind: 'partial',
          text: `Grouped ${chromeTabIdsToGroup.length} tabs into "${uiState.proposal.group.label}", but Chrome did not confirm focusing "${focusSnap.title}".`,
        };
      } else {
        uiState.applyOutcome = {
          kind: 'success',
          text: `Grouped ${chromeTabIdsToGroup.length} tabs into "${uiState.proposal.group.label}" and focused "${focusSnap.title}".`,
        };
      }
    } catch {
      uiState.applyOutcome = {
        kind: 'partial',
        text: `Grouped ${chromeTabIdsToGroup.length} tabs into "${uiState.proposal.group.label}", but focusing "${focusSnap.title}" failed.`,
      };
    }
  } catch (err) {
    els.errorBox.hidden = false;
    els.errorText.textContent = `Could not group tabs: ${err?.message || 'Chrome tab error'}.`;
  } finally {
    uiState.isApplying = false;
    await refreshLocalState();
  }
}

function resolveLocalEvidenceText(evId) {
  const tabItem = uiState.lastPayload?.tabs.find((t) => t.sourceId === evId);
  if (tabItem) {
    return `Open tab: "${tabItem.title}" (${tabItem.domain})`;
  }
  const evItem = uiState.lastPayload?.events.find((e) => e.eventId === evId);
  if (evItem) {
    return `Recorded ${formatClockSeconds(evItem.timestamp)}: "${evItem.titleAtEvent}" (${evItem.domainAtEvent})`;
  }
  return evId;
}

function renderEligibleTabs() {
  els.eligibleTabsList.replaceChildren();
  const includedTabs = uiState.eligibleTabs.filter((t) => !t.excluded);
  els.liveTabsBadge.textContent = `Live tabs · ${includedTabs.length}`;

  if (uiState.skippedCount > 0) {
    els.skippedTabsNote.textContent = `${uiState.skippedCount} pinned/internal skipped`;
  } else {
    els.skippedTabsNote.textContent = '';
  }

  if (includedTabs.length > MAX_TABS_ANALYZED) {
    els.tabLimitBanner.hidden = false;
    els.tabLimitBanner.textContent = `Showing all ${uiState.eligibleTabs.length} eligible tabs; Chorus sends the first ${MAX_TABS_ANALYZED} included tabs per analysis.`;
  } else {
    els.tabLimitBanner.hidden = true;
  }

  if (uiState.eligibleTabs.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'small-copy muted';
    empty.textContent = 'No eligible unpinned web tabs in this window yet.';
    els.eligibleTabsList.appendChild(empty);
  } else {
    for (const tab of uiState.eligibleTabs) {
      const row = document.createElement('label');
      row.className = 'tab-row';
      row.setAttribute('role', 'listitem');
      if (tab.excluded) row.classList.add('is-excluded');

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = !tab.excluded;
      check.addEventListener('change', () => {
        toggleTabExclusion(tab, check.checked);
      });

      const dot = document.createElement('div');
      dot.className = 'avatar-dot';
      dot.style.backgroundColor = colorFor(tab.domain);
      dot.textContent = initialFor(tab.title, tab.domain);

      const meta = document.createElement('div');
      meta.className = 'tab-meta';

      const tSpan = document.createElement('span');
      tSpan.className = 'tab-title';
      tSpan.textContent = tab.title;

      const dSpan = document.createElement('span');
      dSpan.className = 'tab-domain';
      dSpan.textContent = tab.active ? `${tab.domain} · current tab` : tab.domain;

      meta.append(tSpan, dSpan);
      row.append(check, dot, meta);
      els.eligibleTabsList.appendChild(row);
    }
  }

  els.wakeUpBtn.disabled =
    uiState.isAnalyzing || !uiState.windowEligible || includedTabs.length === 0;
}

function renderRecentActivity() {
  const events = uiState.sessionEvents;
  els.eventCountMeta.textContent = `${events.length} recorded`;

  if (events.length === 0) {
    els.noHistoryNote.hidden = false;
    els.meetShortcutWrap.hidden = true;
    els.activityEventsList.hidden = true;
    els.resumeBeforeBtn.hidden = true;
    return;
  }

  els.noHistoryNote.hidden = true;
  els.activityEventsList.hidden = false;
  els.activityEventsList.replaceChildren();

  if (!events.some((e) => e.eventId === uiState.selectedAnchorId)) {
    uiState.selectedAnchorId = events[events.length - 1].eventId;
  }

  // Meet shortcut ONLY when an actual meet.google.com activation was recorded with >=1 preceding event
  const latestMeetIdx = (() => {
    for (let i = events.length - 1; i >= 1; i -= 1) {
      if (events[i].domainAtEvent === 'meet.google.com') return i;
    }
    return -1;
  })();

  if (latestMeetIdx >= 1) {
    const meetEv = events[latestMeetIdx];
    els.meetShortcutWrap.hidden = false;
    els.meetShortcutBtn.disabled =
      uiState.isAnalyzing ||
      !uiState.windowEligible ||
      uiState.eligibleTabs.filter((t) => !t.excluded).length === 0;
    els.meetShortcutBtn.textContent = `Resume before Google Meet switch (${formatClock(meetEv.timestamp)})`;
    els.meetShortcutBtn.onclick = () => {
      uiState.selectedAnchorId = meetEv.eventId;
      renderRecentActivity();
      runAnalyze('resume', meetEv.eventId);
    };
  } else {
    els.meetShortcutWrap.hidden = true;
  }

  events.forEach((ev, idx) => {
    const row = document.createElement('label');
    row.className = 'event-item';
    if (ev.eventId === uiState.selectedAnchorId) row.classList.add('is-selected');

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'anchorEventRadio';
    radio.value = ev.eventId;
    radio.checked = ev.eventId === uiState.selectedAnchorId;
    radio.disabled = idx === 0;
    radio.addEventListener('change', () => {
      uiState.selectedAnchorId = ev.eventId;
      renderRecentActivity();
    });

    const timeEl = document.createElement('span');
    timeEl.className = 'ev-time';
    timeEl.textContent = formatClockSeconds(ev.timestamp);

    const titleEl = document.createElement('span');
    titleEl.className = 'ev-title';
    titleEl.textContent = `${ev.titleAtEvent} · ${ev.domainAtEvent}`;

    row.append(radio, timeEl, titleEl);
    els.activityEventsList.appendChild(row);
  });

  const selectedIdx = events.findIndex((e) => e.eventId === uiState.selectedAnchorId);
  els.resumeBeforeBtn.hidden = events.length < 2;
  els.resumeBeforeBtn.disabled =
    uiState.isAnalyzing ||
    !uiState.windowEligible ||
    selectedIdx <= 0 ||
    uiState.eligibleTabs.filter((t) => !t.excluded).length === 0;
}

function renderProposalCard() {
  const shouldShowCard =
    uiState.isAnalyzing || !els.errorBox.hidden || Boolean(uiState.proposal);
  els.proposalCard.hidden = !shouldShowCard;
  if (!shouldShowCard) return;

  els.loadingBox.hidden = !uiState.isAnalyzing;
  els.proposalContent.hidden = uiState.isAnalyzing || !uiState.proposal;

  if (!uiState.proposal || uiState.isAnalyzing) return;

  const { proposal, capturedSnapshot } = uiState;
  els.proposalSummary.textContent = proposal.summary;
  els.proposalModelMeta.textContent = proposal.meta?.model ? proposal.meta.model : '';

  if (uiState.staleReason && !uiState.applyOutcome) {
    els.staleBanner.hidden = false;
    els.staleReasonText.textContent = uiState.staleReason;
  } else {
    els.staleBanner.hidden = true;
  }

  if (uiState.applyOutcome) {
    els.applyOutcomeBox.hidden = false;
    els.applyOutcomeBox.className =
      uiState.applyOutcome.kind === 'partial' ? 'notice-box warn-box' : 'notice-box ok-box';
    els.applyOutcomeBox.textContent = uiState.applyOutcome.text;
  } else {
    els.applyOutcomeBox.hidden = true;
  }

  if (proposal.group && capturedSnapshot) {
    els.groupBox.hidden = false;
    els.noGroupBox.hidden = true;
    els.groupLabelText.textContent = proposal.group.label;

    els.proposedTabsList.replaceChildren();
    for (const srcId of proposal.group.sourceIds) {
      const snap = capturedSnapshot.bySourceId.get(srcId);
      if (!snap) continue;

      const row = document.createElement('div');
      row.className = 'proposed-row';

      const left = document.createElement('label');
      left.className = 'proposed-left';

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = uiState.approvedSourceIds.has(srcId);
      check.disabled = Boolean(uiState.applyOutcome) || uiState.isApplying;
      check.addEventListener('change', async () => {
        if (check.checked) {
          uiState.approvedSourceIds.add(srcId);
          if (!uiState.chosenFocusId) uiState.chosenFocusId = srcId;
        } else {
          uiState.approvedSourceIds.delete(srcId);
          if (uiState.chosenFocusId === srcId) {
            uiState.chosenFocusId = Array.from(uiState.approvedSourceIds)[0] || null;
          }
        }
        await checkLiveStaleness();
        renderProposalCard();
      });

      const meta = document.createElement('div');
      meta.className = 'tab-meta';
      const tSpan = document.createElement('span');
      tSpan.className = 'tab-title';
      tSpan.textContent = snap.title;
      const dSpan = document.createElement('span');
      dSpan.className = 'tab-domain';
      dSpan.textContent = snap.domain;
      meta.append(tSpan, dSpan);

      left.append(check, meta);

      const startLabel = document.createElement('label');
      startLabel.className = 'start-radio';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'focusStartRadio';
      radio.checked = uiState.chosenFocusId === srcId;
      radio.disabled =
        !uiState.approvedSourceIds.has(srcId) ||
        Boolean(uiState.applyOutcome) ||
        uiState.isApplying;
      radio.addEventListener('change', () => {
        uiState.chosenFocusId = srcId;
        renderProposalCard();
      });
      const startTxt = document.createElement('span');
      startTxt.textContent = 'Start';
      startLabel.append(radio, startTxt);

      row.append(left, startLabel);
      els.proposedTabsList.appendChild(row);
    }

    const validSelection =
      uiState.approvedSourceIds.size >= 1 &&
      uiState.chosenFocusId &&
      uiState.approvedSourceIds.has(uiState.chosenFocusId);

    els.groupAndReturnBtn.disabled =
      uiState.isApplying ||
      Boolean(uiState.applyOutcome) ||
      Boolean(uiState.staleReason) ||
      !validSelection;

    if (uiState.isApplying) {
      els.groupAndReturnBtn.textContent = 'Opening workspace…';
    } else if (uiState.applyOutcome) {
      els.groupAndReturnBtn.textContent = 'Workspace opened ✓';
    } else {
      els.groupAndReturnBtn.textContent = 'Open my workspace';
    }
  } else {
    els.groupBox.hidden = true;
    els.noGroupBox.hidden = false;
  }

  // Character bubbles
  els.messagesList.replaceChildren();
  for (const msg of proposal.messages || []) {
    const snap = capturedSnapshot?.bySourceId.get(msg.sourceId);
    const wrap = document.createElement('div');
    wrap.className = 'bubble-item';

    const dot = document.createElement('div');
    dot.className = 'avatar-dot';
    dot.style.backgroundColor = colorFor(snap?.domain || msg.sourceId);
    dot.textContent = initialFor(snap?.title, snap?.domain);

    const content = document.createElement('div');
    content.className = 'bubble-content';

    const speaker = document.createElement('div');
    speaker.className = 'bubble-speaker';
    speaker.textContent = snap ? `${snap.title} · ${snap.domain}` : msg.sourceId;

    const p = document.createElement('p');
    p.className = 'bubble-msg';
    p.textContent = msg.text;

    content.append(speaker, p);

    if (Array.isArray(msg.evidenceIds) && msg.evidenceIds.length > 0) {
      const det = document.createElement('details');
      det.className = 'evidence-details';
      const sum = document.createElement('summary');
      sum.textContent = `Evidence (${msg.evidenceIds.length})`;
      const ul = document.createElement('ul');
      for (const evId of msg.evidenceIds) {
        const li = document.createElement('li');
        li.textContent = resolveLocalEvidenceText(evId);
        ul.appendChild(li);
      }
      det.append(sum, ul);
      content.appendChild(det);
    }

    wrap.append(dot, content);
    els.messagesList.appendChild(wrap);
  }

  if (Array.isArray(proposal.uncertainties) && proposal.uncertainties.length > 0) {
    els.uncertaintiesBox.hidden = false;
    els.uncertaintiesList.replaceChildren();
    for (const u of proposal.uncertainties) {
      const li = document.createElement('li');
      li.textContent = u;
      els.uncertaintiesList.appendChild(li);
    }
  } else {
    els.uncertaintiesBox.hidden = true;
  }
}

function renderAll() {
  if (!uiState.observation.enabled) {
    els.consentView.hidden = false;
    els.mainView.hidden = true;
    els.liveTabsBadge.textContent = 'Setup';
    return;
  }

  els.consentView.hidden = true;
  els.mainView.hidden = false;

  const sinceLabel = formatClock(uiState.observation.observedSince);
  if (uiState.observation.paused) {
    els.observedSinceText.textContent = `Paused · observed since ${sinceLabel}`;
    els.pauseToggleBtn.textContent = 'Resume observation';
  } else {
    els.observedSinceText.textContent = `Observed since ${sinceLabel}`;
    els.pauseToggleBtn.textContent = 'Pause observation';
  }

  if (!uiState.windowEligible) {
    els.windowWarning.hidden = false;
    els.windowWarning.textContent = uiState.windowMessage;
  } else {
    els.windowWarning.hidden = true;
  }

  renderProposalCard();
  renderEligibleTabs();
  renderRecentActivity();
}

// Control handlers
els.enableObservationBtn.addEventListener('click', async () => {
  await ensureBrowserSessionId();
  await chrome.storage.local.set({
    [STORAGE_KEYS.OBSERVATION]: {
      enabled: true,
      paused: false,
      observedSince: new Date().toISOString(),
    },
  });
  await refreshLocalState();
});

els.pauseToggleBtn.addEventListener('click', async () => {
  const nextPaused = !uiState.observation.paused;
  await chrome.storage.local.set({
    [STORAGE_KEYS.OBSERVATION]: {
      ...uiState.observation,
      paused: nextPaused,
    },
  });
  await refreshLocalState();
});

els.clearHistoryBtn.addEventListener('click', async () => {
  const nowIso = new Date().toISOString();
  await chrome.storage.local.set({
    [STORAGE_KEYS.EVENTS]: [],
    [STORAGE_KEYS.OBSERVATION]: {
      ...uiState.observation,
      observedSince: nowIso,
    },
  });

  // Delete any history-derived current proposal when history is cleared
  if (uiState.proposalUsedHistory) {
    uiState.proposal = null;
    uiState.capturedSnapshot = null;
    uiState.applyOutcome = null;
    uiState.staleReason = null;
  }
  await refreshLocalState();
});

els.wakeUpBtn.addEventListener('click', () => runAnalyze('current', null));

els.resumeBeforeBtn.addEventListener('click', () => {
  if (uiState.selectedAnchorId) {
    runAnalyze('resume', uiState.selectedAnchorId);
  }
});

els.retryAnalyzeBtn.addEventListener('click', () => {
  if (uiState.lastPayload) {
    runAnalyze(uiState.lastPayload.mode, uiState.lastPayload.anchorEventId);
  }
});

els.refreshReanalyzeBtn.addEventListener('click', () => {
  const prevMode = uiState.lastPayload?.mode || 'current';
  const prevAnchor = prevMode === 'resume' ? uiState.lastPayload?.anchorEventId : null;
  runAnalyze(prevMode, prevAnchor);
});

els.groupAndReturnBtn.addEventListener('click', () => {
  applyApprovedProposal();
});

// Keep side panel live when tabs or storage change
let refreshTimer = null;
function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshLocalState();
  }, 120);
}

chrome.storage.onChanged.addListener(() => scheduleRefresh());
chrome.tabs.onActivated.addListener(() => scheduleRefresh());
chrome.tabs.onUpdated.addListener((_id, changeInfo) => {
  if (changeInfo.status || changeInfo.title || changeInfo.url || changeInfo.pinned !== undefined) {
    scheduleRefresh();
  }
});
chrome.tabs.onRemoved.addListener(() => scheduleRefresh());
chrome.tabs.onCreated.addListener(() => scheduleRefresh());
chrome.tabs.onAttached.addListener(() => scheduleRefresh());
chrome.tabs.onDetached.addListener(() => scheduleRefresh());

refreshLocalState();

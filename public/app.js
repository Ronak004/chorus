const AVATAR_PALETTE = ['#0F766E', '#5B4B8A', '#2B6CB0', '#9C4221', '#2F855A', '#744210'];

function buildInitialSample() {
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60_000).toISOString();

  return {
    tabs: [
      {
        id: 's1',
        included: true,
        title: 'Urban Heat Island Mitigation — Policy Brief Draft',
        domain: 'docs.google.com',
        active: false,
      },
      {
        id: 's2',
        included: true,
        title: 'Cool Roof Albedo & Canyon Geometry Meta-Analysis (2025)',
        domain: 'nature.com',
        active: false,
      },
      {
        id: 's3',
        included: true,
        title: 'Singapore Urban Microclimate Sensor Dataset',
        domain: 'data.gov.sg',
        active: false,
      },
      {
        id: 's4',
        included: true,
        title: 'Lecture 7: Radiative Cooling & Urban Canopy Modeling',
        domain: 'youtube.com',
        active: false,
      },
      {
        id: 's5',
        included: true,
        title: 'Weekly Sprint Sync',
        domain: 'meet.google.com',
        active: false,
      },
      {
        id: 's6',
        included: true,
        title: 'Order #4821 Delivery Status — Running Shoes',
        domain: 'lazada.sg',
        active: false,
      },
      {
        id: 's7',
        included: true,
        title: 'Weekend Bouldering Gym Day Passes',
        domain: 'climbcentral.sg',
        active: true,
      },
    ],
    events: [
      {
        eventId: 'ev_1',
        timestamp: minsAgo(34),
        eventType: 'tab_activated',
        tabRef: 's1',
        titleAtEvent: 'Urban Heat Island Mitigation — Policy Brief Draft',
        domainAtEvent: 'docs.google.com',
      },
      {
        eventId: 'ev_2',
        timestamp: minsAgo(29),
        eventType: 'tab_activated',
        tabRef: 's2',
        titleAtEvent: 'Cool Roof Albedo & Canyon Geometry Meta-Analysis (2025)',
        domainAtEvent: 'nature.com',
      },
      {
        eventId: 'ev_3',
        timestamp: minsAgo(24),
        eventType: 'tab_activated',
        tabRef: 's4',
        titleAtEvent: 'Lecture 7: Radiative Cooling & Urban Canopy Modeling',
        domainAtEvent: 'youtube.com',
      },
      {
        eventId: 'ev_4',
        timestamp: minsAgo(19),
        eventType: 'tab_activated',
        tabRef: 's3',
        titleAtEvent: 'Singapore Urban Microclimate Sensor Dataset',
        domainAtEvent: 'data.gov.sg',
      },
      {
        eventId: 'ev_5',
        timestamp: minsAgo(16),
        eventType: 'tab_activated',
        tabRef: 's1',
        titleAtEvent: 'Urban Heat Island Mitigation — Policy Brief Draft',
        domainAtEvent: 'docs.google.com',
      },
      {
        eventId: 'ev_6',
        timestamp: minsAgo(12),
        eventType: 'tab_activated',
        tabRef: 's5',
        titleAtEvent: 'Weekly Sprint Sync',
        domainAtEvent: 'meet.google.com',
      },
      {
        eventId: 'ev_7',
        timestamp: minsAgo(4),
        eventType: 'tab_activated',
        tabRef: 's6',
        titleAtEvent: 'Order #4821 Delivery Status — Running Shoes',
        domainAtEvent: 'lazada.sg',
      },
      {
        eventId: 'ev_8',
        timestamp: minsAgo(1),
        eventType: 'tab_activated',
        tabRef: 's7',
        titleAtEvent: 'Weekend Bouldering Gym Day Passes',
        domainAtEvent: 'climbcentral.sg',
      },
    ],
  };
}

let state = {
  ...buildInitialSample(),
  coldStart: false,
  selectedAnchorId: 'ev_6',
  lastRequestPayload: null,
  proposal: null,
  approvedSourceIds: new Set(),
  chosenFocusId: null,
  previewApplied: null, // { label, sourceIds: Set, focusId }
  isLoading: false,
  nextTabNum: 8,
};

const els = {
  healthBadge: document.getElementById('healthBadge'),
  includedCountBadge: document.getElementById('includedCountBadge'),
  addTabBtn: document.getElementById('addTabBtn'),
  resetSampleBtn: document.getElementById('resetSampleBtn'),
  previewGroupingNotice: document.getElementById('previewGroupingNotice'),
  sampleTabsList: document.getElementById('sampleTabsList'),
  instructionInput: document.getElementById('instructionInput'),
  wakeTabsBtn: document.getElementById('wakeTabsBtn'),
  coldStartToggle: document.getElementById('coldStartToggle'),
  meetShortcutRow: document.getElementById('meetShortcutRow'),
  meetShortcutBtn: document.getElementById('meetShortcutBtn'),
  sampleEventsList: document.getElementById('sampleEventsList'),
  resumeBeforeBtn: document.getElementById('resumeBeforeBtn'),
  modelMetaBadge: document.getElementById('modelMetaBadge'),
  loadingState: document.getElementById('loadingState'),
  errorState: document.getElementById('errorState'),
  errorMessage: document.getElementById('errorMessage'),
  retryBtn: document.getElementById('retryBtn'),
  emptyProposalState: document.getElementById('emptyProposalState'),
  proposalResult: document.getElementById('proposalResult'),
  proposalSummary: document.getElementById('proposalSummary'),
  groupSection: document.getElementById('groupSection'),
  groupLabel: document.getElementById('groupLabel'),
  proposedTabsChecklist: document.getElementById('proposedTabsChecklist'),
  previewApplyBtn: document.getElementById('previewApplyBtn'),
  clearPreviewBtn: document.getElementById('clearPreviewBtn'),
  noGroupSection: document.getElementById('noGroupSection'),
  messagesSection: document.getElementById('messagesSection'),
  uncertaintiesSection: document.getElementById('uncertaintiesSection'),
  uncertaintiesList: document.getElementById('uncertaintiesList'),
};

function avatarColorFor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function initialFor(title, domain) {
  const clean = (domain || title || '?').replace(/^www\./i, '').trim();
  return (clean[0] || '?').toUpperCase();
}

function formatTimeShort(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function normalizeHostnameInput(raw) {
  let s = String(raw || '').trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '');
  s = s.split(/[/?#:@\s]/)[0];
  return s || 'example.com';
}

function getPermittedEvents() {
  if (state.coldStart) return [];
  const excludedIds = new Set(state.tabs.filter((t) => !t.included).map((t) => t.id));
  return state.events.filter((ev) => !excludedIds.has(ev.tabRef));
}

function renderSampleTabs() {
  els.sampleTabsList.replaceChildren();
  const includedCount = state.tabs.filter((t) => t.included).length;
  els.includedCountBadge.textContent = `Sample tabs · ${includedCount} of ${state.tabs.length} included`;

  if (state.previewApplied) {
    els.previewGroupingNotice.hidden = false;
    els.previewGroupingNotice.textContent = `Sample preview applied: grouped ${state.previewApplied.sourceIds.size} tabs under "${state.previewApplied.label}" and focused starting tab (sample layout only).`;
  } else {
    els.previewGroupingNotice.hidden = true;
  }

  for (const tab of state.tabs) {
    const row = document.createElement('div');
    row.className = 'sample-tab-row';
    row.setAttribute('role', 'listitem');
    if (!tab.included) row.classList.add('is-excluded');
    if (state.previewApplied?.sourceIds.has(tab.id)) row.classList.add('is-preview-grouped');
    if (state.previewApplied?.focusId === tab.id) row.classList.add('is-preview-focused');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = tab.included;
    checkbox.setAttribute('aria-label', `Include ${tab.title}`);
    checkbox.addEventListener('change', () => {
      tab.included = checkbox.checked;
      state.previewApplied = null;
      renderAll();
    });

    const avatar = document.createElement('div');
    avatar.className = 'avatar-circle';
    avatar.style.backgroundColor = avatarColorFor(tab.domain);
    avatar.textContent = initialFor(tab.title, tab.domain);

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'inline-edit-input';
    titleInput.value = tab.title;
    titleInput.maxLength = 180;
    titleInput.setAttribute('aria-label', 'Sample tab title');
    titleInput.addEventListener('input', () => {
      tab.title = titleInput.value;
      state.previewApplied = null;
    });

    const domainInput = document.createElement('input');
    domainInput.type = 'text';
    domainInput.className = 'inline-edit-input sample-domain-input';
    domainInput.value = tab.domain;
    domainInput.maxLength = 120;
    domainInput.setAttribute('aria-label', 'Sample tab domain');
    domainInput.addEventListener('change', () => {
      tab.domain = normalizeHostnameInput(domainInput.value);
      domainInput.value = tab.domain;
      avatar.style.backgroundColor = avatarColorFor(tab.domain);
      avatar.textContent = initialFor(tab.title, tab.domain);
      state.previewApplied = null;
    });

    const badgeWrap = document.createElement('div');
    if (state.previewApplied?.focusId === tab.id) {
      const pill = document.createElement('span');
      pill.className = 'focus-pill';
      pill.textContent = 'Focused start';
      badgeWrap.appendChild(pill);
    }

    row.append(checkbox, avatar, titleInput, domainInput, badgeWrap);
    els.sampleTabsList.appendChild(row);
  }

  els.wakeTabsBtn.disabled = state.isLoading || includedCount === 0;
  els.addTabBtn.disabled = state.tabs.length >= 15;
}

function renderSampleEvents() {
  els.sampleEventsList.replaceChildren();
  const permittedEvents = getPermittedEvents();

  if (permittedEvents.length === 0) {
    els.meetShortcutRow.hidden = true;
    els.resumeBeforeBtn.disabled = true;
    const empty = document.createElement('p');
    empty.className = 'helper-text';
    empty.textContent = state.coldStart
      ? 'Cold start active: 0 earlier activity events will be sent. Chorus will organize the current snapshot and disclose that no earlier history was recorded.'
      : 'No recorded events remain after excluding tabs.';
    els.sampleEventsList.appendChild(empty);
    return;
  }

  if (!permittedEvents.some((e) => e.eventId === state.selectedAnchorId)) {
    state.selectedAnchorId = permittedEvents[permittedEvents.length - 1].eventId;
  }

  // Meet shortcut appears ONLY when an actual meet.google.com activation was recorded with >=1 preceding event
  const meetIndex = permittedEvents.findIndex(
    (e, idx) => idx > 0 && e.domainAtEvent === 'meet.google.com'
  );
  if (meetIndex > 0) {
    const meetEv = permittedEvents[meetIndex];
    els.meetShortcutRow.hidden = false;
    els.meetShortcutBtn.textContent = `Resume before Google Meet switch (${formatTimeShort(meetEv.timestamp)})`;
    els.meetShortcutBtn.disabled = state.isLoading;
    els.meetShortcutBtn.onclick = () => {
      state.selectedAnchorId = meetEv.eventId;
      renderSampleEvents();
      runAnalysis('resume', meetEv.eventId);
    };
  } else {
    els.meetShortcutRow.hidden = true;
  }

  permittedEvents.forEach((ev, idx) => {
    const label = document.createElement('label');
    label.className = 'event-row';
    if (ev.eventId === state.selectedAnchorId) label.classList.add('is-selected');

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'sampleAnchorEvent';
    radio.value = ev.eventId;
    radio.checked = ev.eventId === state.selectedAnchorId;
    radio.disabled = idx === 0; // Need at least 1 event before an anchor to resume before it
    radio.addEventListener('change', () => {
      state.selectedAnchorId = ev.eventId;
      renderSampleEvents();
    });

    const timeSpan = document.createElement('span');
    timeSpan.className = 'event-time';
    timeSpan.textContent = formatTimeShort(ev.timestamp);

    const titleSpan = document.createElement('span');
    titleSpan.className = 'event-title';
    titleSpan.textContent = idx === 0 ? `${ev.titleAtEvent} (first recorded)` : ev.titleAtEvent;

    const domainSpan = document.createElement('span');
    domainSpan.className = 'event-domain';
    domainSpan.textContent = ev.domainAtEvent;

    label.append(radio, timeSpan, titleSpan, domainSpan);
    els.sampleEventsList.appendChild(label);
  });

  const anchorIdx = permittedEvents.findIndex((e) => e.eventId === state.selectedAnchorId);
  els.resumeBeforeBtn.disabled = state.isLoading || anchorIdx <= 0;
}

function resolveEvidenceLabel(evId, sentPayload) {
  const tab = sentPayload?.tabs.find((t) => t.sourceId === evId);
  if (tab) return `Open tab (${tab.sourceId}): "${tab.title}" — ${tab.domain}`;
  const ev = sentPayload?.events.find((e) => e.eventId === evId);
  if (ev) {
    return `Recorded switch (${formatTimeShort(ev.timestamp)}): "${ev.titleAtEvent}" — ${ev.domainAtEvent}`;
  }
  return evId;
}

function renderProposal() {
  els.loadingState.hidden = !state.isLoading;
  if (state.isLoading) {
    els.errorState.hidden = true;
  }

  if (!state.proposal) {
    els.emptyProposalState.hidden = state.isLoading;
    els.proposalResult.hidden = true;
    return;
  }

  els.emptyProposalState.hidden = true;
  els.proposalResult.hidden = false;

  const { proposal, lastRequestPayload } = state;
  els.proposalSummary.textContent = proposal.summary;

  if (proposal.meta?.model) {
    els.modelMetaBadge.hidden = false;
    els.modelMetaBadge.textContent = `${proposal.meta.model} · ${(proposal.meta.latencyMs / 1000).toFixed(1)}s`;
  }

  if (proposal.group) {
    els.groupSection.hidden = false;
    els.noGroupSection.hidden = true;
    els.groupLabel.textContent = proposal.group.label;

    els.proposedTabsChecklist.replaceChildren();
    for (const srcId of proposal.group.sourceIds) {
      const tabObj = state.tabs.find((t) => t.id === srcId);
      if (!tabObj) continue;

      const item = document.createElement('div');
      item.className = 'proposed-tab-item';

      const left = document.createElement('label');
      left.className = 'proposed-tab-left';

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = state.approvedSourceIds.has(srcId);
      check.addEventListener('change', () => {
        if (check.checked) {
          state.approvedSourceIds.add(srcId);
          if (!state.chosenFocusId) state.chosenFocusId = srcId;
        } else {
          state.approvedSourceIds.delete(srcId);
          if (state.chosenFocusId === srcId) {
            state.chosenFocusId = Array.from(state.approvedSourceIds)[0] || null;
          }
        }
        state.previewApplied = null;
        renderProposal();
        renderSampleTabs();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'proposed-tab-title';
      titleSpan.textContent = `${tabObj.title} (${tabObj.domain})`;

      left.append(check, titleSpan);

      const focusLabel = document.createElement('label');
      focusLabel.className = 'focus-radio-label';
      const focusRadio = document.createElement('input');
      focusRadio.type = 'radio';
      focusRadio.name = 'proposedFocusTab';
      focusRadio.checked = state.chosenFocusId === srcId;
      focusRadio.disabled = !state.approvedSourceIds.has(srcId);
      focusRadio.addEventListener('change', () => {
        state.chosenFocusId = srcId;
        state.previewApplied = null;
        renderProposal();
        renderSampleTabs();
      });
      const focusText = document.createElement('span');
      focusText.textContent = 'Start here';
      focusLabel.append(focusRadio, focusText);

      item.append(left, focusLabel);
      els.proposedTabsChecklist.appendChild(item);
    }

    const canApply =
      state.approvedSourceIds.size >= 1 &&
      state.chosenFocusId &&
      state.approvedSourceIds.has(state.chosenFocusId);
    els.previewApplyBtn.disabled = !canApply || Boolean(state.previewApplied);
    els.previewApplyBtn.textContent = state.previewApplied
      ? 'Workspace preview opened ✓'
      : 'Open my workspace (Preview on sample)';
    els.clearPreviewBtn.hidden = !state.previewApplied;
  } else {
    els.groupSection.hidden = true;
    els.noGroupSection.hidden = false;
  }

  // Character messages
  els.messagesSection.replaceChildren();
  for (const msg of proposal.messages || []) {
    const speakerTab = state.tabs.find((t) => t.id === msg.sourceId);
    const card = document.createElement('div');
    card.className = 'bubble-card';

    const avatar = document.createElement('div');
    avatar.className = 'avatar-circle';
    avatar.style.backgroundColor = avatarColorFor(speakerTab?.domain || msg.sourceId);
    avatar.textContent = initialFor(speakerTab?.title, speakerTab?.domain);

    const body = document.createElement('div');
    body.className = 'bubble-body';

    const speaker = document.createElement('div');
    speaker.className = 'bubble-speaker';
    speaker.textContent = speakerTab
      ? `${speakerTab.title} · ${speakerTab.domain}`
      : msg.sourceId;

    const p = document.createElement('p');
    p.className = 'bubble-text';
    p.textContent = msg.text;

    body.append(speaker, p);

    if (Array.isArray(msg.evidenceIds) && msg.evidenceIds.length > 0) {
      const details = document.createElement('details');
      details.className = 'evidence-drawer';
      const summaryEl = document.createElement('summary');
      summaryEl.textContent = `Observed basis (${msg.evidenceIds.length})`;
      const ul = document.createElement('ul');
      ul.className = 'evidence-list';
      for (const evId of msg.evidenceIds) {
        const li = document.createElement('li');
        li.textContent = resolveEvidenceLabel(evId, lastRequestPayload);
        ul.appendChild(li);
      }
      details.append(summaryEl, ul);
      body.appendChild(details);
    }

    card.append(avatar, body);
    els.messagesSection.appendChild(card);
  }

  // Uncertainties
  if (Array.isArray(proposal.uncertainties) && proposal.uncertainties.length > 0) {
    els.uncertaintiesSection.hidden = false;
    els.uncertaintiesList.replaceChildren();
    for (const itemText of proposal.uncertainties) {
      const li = document.createElement('li');
      li.textContent = itemText;
      els.uncertaintiesList.appendChild(li);
    }
  } else {
    els.uncertaintiesSection.hidden = true;
  }
}

function buildRequestPayload(mode, anchorEventId = null) {
  const includedTabs = state.tabs.filter((t) => t.included);
  const includedSet = new Set(includedTabs.map((t) => t.id));
  const permittedEvents = getPermittedEvents();

  let eventsSlice = permittedEvents;
  if (mode === 'resume' && anchorEventId) {
    const idx = permittedEvents.findIndex((e) => e.eventId === anchorEventId);
    if (idx >= 0) {
      eventsSlice = permittedEvents.slice(0, idx + 1);
    }
  }

  return {
    mode,
    snapshotId: `snap_web_${Date.now().toString(36)}`,
    capturedAt: new Date().toISOString(),
    instruction: els.instructionInput.value.trim(),
    anchorEventId: mode === 'resume' ? anchorEventId : null,
    tabs: includedTabs.map((t) => ({
      sourceId: t.id,
      title: t.title.trim() || `(${t.domain})`,
      domain: normalizeHostnameInput(t.domain),
      status: { active: Boolean(t.active), audible: false, loading: false, grouped: false },
    })),
    events: eventsSlice.map((e) => ({
      eventId: e.eventId,
      timestamp: e.timestamp,
      eventType: e.eventType,
      sourceIdentity: includedSet.has(e.tabRef) ? e.tabRef : `h_${e.tabRef}`,
      titleAtEvent: e.titleAtEvent,
      domainAtEvent: normalizeHostnameInput(e.domainAtEvent),
    })),
  };
}

async function executePayload(payload) {
  state.isLoading = true;
  state.lastRequestPayload = payload;
  state.previewApplied = null;
  els.errorState.hidden = true;
  renderAll();

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed with status ${res.status}.`);
    }

    state.proposal = data;
    if (data.group) {
      state.approvedSourceIds = new Set(data.group.sourceIds);
      state.chosenFocusId = data.group.focusSourceId;
    } else {
      state.approvedSourceIds = new Set();
      state.chosenFocusId = null;
    }
  } catch (err) {
    els.errorState.hidden = false;
    els.errorMessage.textContent = err.message || 'Network error while reaching /api/analyze.';
  } finally {
    state.isLoading = false;
    renderAll();
  }
}

function runAnalysis(mode, anchorEventId = null) {
  const payload = buildRequestPayload(mode, anchorEventId);
  executePayload(payload);
}

function renderAll() {
  renderSampleTabs();
  renderSampleEvents();
  renderProposal();
}

async function checkServerHealth() {
  try {
    const res = await fetch('/healthz');
    const data = await res.json();
    if (data.ok && data.analyzeEnabled && data.apiKeyConfigured) {
      els.healthBadge.textContent = `Live Gemini ready · ${data.modelId}`;
    } else if (data.ok && !data.apiKeyConfigured) {
      els.healthBadge.textContent = 'Server up · Add GEMINI_API_KEY in .env';
    } else {
      els.healthBadge.textContent = 'Analysis paused';
    }
  } catch {
    els.healthBadge.textContent = 'Server unreachable';
  }
}

// Event bindings
els.wakeTabsBtn.addEventListener('click', () => runAnalysis('current', null));

els.resumeBeforeBtn.addEventListener('click', () => {
  if (state.selectedAnchorId) {
    runAnalysis('resume', state.selectedAnchorId);
  }
});

els.retryBtn.addEventListener('click', () => {
  if (state.lastRequestPayload) {
    executePayload(state.lastRequestPayload);
  }
});

els.coldStartToggle.addEventListener('change', () => {
  state.coldStart = els.coldStartToggle.checked;
  if (state.coldStart && state.proposal?.meta?.mode === 'resume') {
    state.proposal = null;
  }
  renderAll();
});

els.addTabBtn.addEventListener('click', () => {
  const newId = `s${state.nextTabNum}`;
  state.nextTabNum += 1;
  state.tabs.push({
    id: newId,
    included: true,
    title: 'New Reference Article',
    domain: 'arxiv.org',
    active: false,
  });
  state.previewApplied = null;
  renderAll();
});

els.resetSampleBtn.addEventListener('click', () => {
  const fresh = buildInitialSample();
  state.tabs = fresh.tabs;
  state.events = fresh.events;
  state.coldStart = false;
  els.coldStartToggle.checked = false;
  els.instructionInput.value = '';
  state.selectedAnchorId = 'ev_6';
  state.proposal = null;
  state.previewApplied = null;
  els.errorState.hidden = true;
  renderAll();
});

els.previewApplyBtn.addEventListener('click', () => {
  if (!state.proposal?.group || state.approvedSourceIds.size === 0 || !state.chosenFocusId) return;
  state.previewApplied = {
    label: state.proposal.group.label,
    sourceIds: new Set(state.approvedSourceIds),
    focusId: state.chosenFocusId,
  };
  renderAll();
});

els.clearPreviewBtn.addEventListener('click', () => {
  state.previewApplied = null;
  renderAll();
});

renderAll();
checkServerHealth();

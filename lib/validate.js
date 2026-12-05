const MAX_TABS = 30;
const MAX_EVENTS = 50;
const MAX_INSTRUCTION_LEN = 240;
const MAX_TITLE_LEN = 200;
const MAX_DOMAIN_LEN = 160;
const MAX_ID_LEN = 64;
const MAX_MESSAGES = 3;
const MAX_EVIDENCE_PER_MESSAGE = 8;
const MAX_UNCERTAINTIES = 4;

const SAFE_ID_RE = /^[a-zA-Z0-9_.:-]+$/;
const VALID_MODES = new Set(['current', 'resume']);
const VALID_EVENT_TYPES = new Set(['tab_activated', 'window_focus', 'window_blur']);

export class ValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  // Strip ASCII control characters while preserving normal Unicode text
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function validateSafeId(value, fieldName, maxLen = MAX_ID_LEN) {
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || !SAFE_ID_RE.test(trimmed)) {
    throw new ValidationError(`${fieldName} must be 1–${maxLen} safe identifier characters.`);
  }
  return trimmed;
}

function validateIsoTimestamp(value, fieldName) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationError(`${fieldName} must be an ISO-8601 timestamp string.`);
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    throw new ValidationError(`${fieldName} is not a valid timestamp.`);
  }
  return new Date(parsed).toISOString();
}

export function validateDomainOnly(value, fieldName) {
  if (typeof value !== 'string') {
    throw new ValidationError(`${fieldName} must be a domain string.`);
  }
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > MAX_DOMAIN_LEN) {
    throw new ValidationError(`${fieldName} must be 1–${MAX_DOMAIN_LEN} characters.`);
  }
  // Reject full URLs, paths, query strings, fragments, userinfo, ports, or whitespace
  if (/[/?#:@\s\\]/.test(trimmed)) {
    throw new ValidationError(
      `${fieldName} must contain only a hostname (no scheme, path, query string, port, or fragment).`
    );
  }
  if (!/^[a-z0-9.-]+$/.test(trimmed) || trimmed.startsWith('.') || trimmed.endsWith('.')) {
    throw new ValidationError(`${fieldName} contains invalid hostname characters.`);
  }
  return trimmed;
}

function normalizeTabStatus(rawStatus) {
  if (typeof rawStatus === 'string') {
    const clean = cleanText(rawStatus, 32).toLowerCase();
    return {
      active: clean === 'active',
      audible: clean === 'audible',
      loading: clean === 'loading',
      grouped: clean === 'grouped',
    };
  }
  if (rawStatus && typeof rawStatus === 'object' && !Array.isArray(rawStatus)) {
    return {
      active: Boolean(rawStatus.active),
      audible: Boolean(rawStatus.audible),
      loading: Boolean(rawStatus.loading),
      grouped: Boolean(rawStatus.grouped),
    };
  }
  return { active: false, audible: false, loading: false, grouped: false };
}

export function validateAnalyzeRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }

  const mode = typeof body.mode === 'string' ? body.mode.trim() : '';
  if (!VALID_MODES.has(mode)) {
    throw new ValidationError('mode must be "current" or "resume".');
  }

  const snapshotId = validateSafeId(body.snapshotId, 'snapshotId', 64);
  const capturedAt = validateIsoTimestamp(body.capturedAt, 'capturedAt');

  let instruction = '';
  if (body.instruction !== undefined && body.instruction !== null) {
    if (typeof body.instruction !== 'string') {
      throw new ValidationError('instruction must be a string when provided.');
    }
    if (body.instruction.trim().length > MAX_INSTRUCTION_LEN) {
      throw new ValidationError(`instruction must be at most ${MAX_INSTRUCTION_LEN} characters.`);
    }
    instruction = cleanText(body.instruction, MAX_INSTRUCTION_LEN);
  }

  if (!Array.isArray(body.tabs)) {
    throw new ValidationError('tabs must be an array.');
  }
  if (body.tabs.length === 0) {
    throw new ValidationError('At least one included tab is required for analysis.');
  }
  if (body.tabs.length > MAX_TABS) {
    throw new ValidationError(`At most ${MAX_TABS} tabs may be analyzed per request.`);
  }

  const seenSourceIds = new Set();
  const tabs = body.tabs.map((tab, idx) => {
    if (!tab || typeof tab !== 'object' || Array.isArray(tab)) {
      throw new ValidationError(`tabs[${idx}] must be an object.`);
    }
    const sourceId = validateSafeId(tab.sourceId, `tabs[${idx}].sourceId`, 32);
    if (seenSourceIds.has(sourceId)) {
      throw new ValidationError(`Duplicate tab sourceId "${sourceId}".`);
    }
    seenSourceIds.add(sourceId);

    if (typeof tab.title !== 'string') {
      throw new ValidationError(`tabs[${idx}].title must be a string.`);
    }
    const domain = validateDomainOnly(tab.domain, `tabs[${idx}].domain`);
    const title = cleanText(tab.title, MAX_TITLE_LEN) || `(${domain})`;
    const status = normalizeTabStatus(tab.status);

    return { sourceId, title, domain, status };
  });

  const rawEvents = body.events === undefined ? [] : body.events;
  if (!Array.isArray(rawEvents)) {
    throw new ValidationError('events must be an array when provided.');
  }
  if (rawEvents.length > MAX_EVENTS) {
    throw new ValidationError(`At most ${MAX_EVENTS} events may be sent per request.`);
  }

  const seenEventIds = new Set();
  const events = rawEvents.map((ev, idx) => {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      throw new ValidationError(`events[${idx}] must be an object.`);
    }
    const eventId = validateSafeId(ev.eventId, `events[${idx}].eventId`, 48);
    if (seenEventIds.has(eventId)) {
      throw new ValidationError(`Duplicate eventId "${eventId}".`);
    }
    if (seenSourceIds.has(eventId)) {
      throw new ValidationError(`eventId "${eventId}" must not collide with a tab sourceId.`);
    }
    seenEventIds.add(eventId);

    const timestamp = validateIsoTimestamp(ev.timestamp, `events[${idx}].timestamp`);
    const eventType = typeof ev.eventType === 'string' ? ev.eventType.trim() : '';
    if (!VALID_EVENT_TYPES.has(eventType)) {
      throw new ValidationError(
        `events[${idx}].eventType must be tab_activated, window_focus, or window_blur.`
      );
    }

    const rawSourceIdentity = ev.sourceIdentity ?? ev.sourceId ?? 'window';
    const sourceIdentity = validateSafeId(
      String(rawSourceIdentity),
      `events[${idx}].sourceIdentity`,
      48
    );

    const domainAtEvent = validateDomainOnly(ev.domainAtEvent, `events[${idx}].domainAtEvent`);
    if (typeof ev.titleAtEvent !== 'string') {
      throw new ValidationError(`events[${idx}].titleAtEvent must be a string.`);
    }
    const titleAtEvent = cleanText(ev.titleAtEvent, MAX_TITLE_LEN) || `(${domainAtEvent})`;

    return {
      eventId,
      timestamp,
      eventType,
      sourceIdentity,
      titleAtEvent,
      domainAtEvent,
    };
  });

  let anchorEventId = null;
  if (body.anchorEventId !== undefined && body.anchorEventId !== null && body.anchorEventId !== '') {
    anchorEventId = validateSafeId(body.anchorEventId, 'anchorEventId', 48);
    if (!seenEventIds.has(anchorEventId)) {
      throw new ValidationError('anchorEventId must match an eventId in events.');
    }
  }
  if (mode === 'resume' && !anchorEventId) {
    throw new ValidationError('anchorEventId is required when mode is "resume".');
  }

  return {
    mode,
    snapshotId,
    capturedAt,
    instruction,
    anchorEventId,
    tabs,
    events,
  };
}

export function validateAnalyzeResponse(rawOutput, validatedRequest) {
  let parsed = rawOutput;
  if (typeof rawOutput === 'string') {
    let cleaned = rawOutput.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    }
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new ValidationError('Model returned malformed JSON.', 502);
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ValidationError('Model output must be a JSON object.', 502);
  }

  const validSourceIds = new Set(validatedRequest.tabs.map((t) => t.sourceId));
  const validEvidenceIds = new Set([
    ...validatedRequest.tabs.map((t) => t.sourceId),
    ...validatedRequest.events.map((e) => e.eventId),
  ]);

  const summary = cleanText(parsed.summary, 360);
  if (!summary) {
    throw new ValidationError('Model output is missing a valid summary.', 502);
  }

  let group = null;
  const shouldHaveGroup =
    parsed.has_group !== false && parsed.group !== null && parsed.group !== undefined;

  if (shouldHaveGroup) {
    if (typeof parsed.group !== 'object' || Array.isArray(parsed.group)) {
      throw new ValidationError('Model group must be null or an object.', 502);
    }
    const label = cleanText(parsed.group.label, 60);
    if (!label) {
      throw new ValidationError('Model group is missing a valid label.', 502);
    }
    if (!Array.isArray(parsed.group.sourceIds)) {
      throw new ValidationError('Model group.sourceIds must be an array.', 502);
    }
    if (parsed.group.sourceIds.length < 2 || parsed.group.sourceIds.length > MAX_TABS) {
      throw new ValidationError('Model group.sourceIds must include between 2 and 30 tabs.', 502);
    }

    const groupSourceSet = new Set();
    const sourceIds = [];
    for (const id of parsed.group.sourceIds) {
      if (typeof id !== 'string' || !validSourceIds.has(id)) {
        throw new ValidationError(
          `Model group referenced unknown or unsubmitted sourceId "${String(id)}".`,
          502
        );
      }
      if (groupSourceSet.has(id)) {
        throw new ValidationError(`Model group contained duplicate sourceId "${id}".`, 502);
      }
      groupSourceSet.add(id);
      sourceIds.push(id);
    }

    const focusSourceId =
      typeof parsed.group.focusSourceId === 'string' ? parsed.group.focusSourceId.trim() : '';
    if (!groupSourceSet.has(focusSourceId)) {
      throw new ValidationError(
        'Model group.focusSourceId must belong to group.sourceIds.',
        502
      );
    }

    group = {
      label,
      sourceIds,
      focusSourceId,
    };
  }

  if (!Array.isArray(parsed.messages)) {
    throw new ValidationError('Model messages must be an array.', 502);
  }
  if (parsed.messages.length > MAX_MESSAGES) {
    throw new ValidationError(`Model may return at most ${MAX_MESSAGES} messages.`, 502);
  }

  const messages = parsed.messages.map((msg, idx) => {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      throw new ValidationError(`Model messages[${idx}] must be an object.`, 502);
    }
    const sourceId = typeof msg.sourceId === 'string' ? msg.sourceId.trim() : '';
    if (!validSourceIds.has(sourceId)) {
      throw new ValidationError(
        `Model messages[${idx}].sourceId "${sourceId}" does not belong to current snapshot.`,
        502
      );
    }
    const text = cleanText(msg.text, 240);
    if (!text) {
      throw new ValidationError(`Model messages[${idx}].text must not be empty.`, 502);
    }
    if (!Array.isArray(msg.evidenceIds)) {
      throw new ValidationError(`Model messages[${idx}].evidenceIds must be an array.`, 502);
    }
    if (msg.evidenceIds.length > MAX_EVIDENCE_PER_MESSAGE) {
      throw new ValidationError(
        `Model messages[${idx}].evidenceIds exceeds max length ${MAX_EVIDENCE_PER_MESSAGE}.`,
        502
      );
    }
    const seenEvidence = new Set();
    const evidenceIds = [];
    for (const evId of msg.evidenceIds) {
      if (typeof evId !== 'string' || !validEvidenceIds.has(evId)) {
        throw new ValidationError(
          `Model messages[${idx}] referenced unknown evidenceId "${String(evId)}".`,
          502
        );
      }
      if (!seenEvidence.has(evId)) {
        seenEvidence.add(evId);
        evidenceIds.push(evId);
      }
    }
    return { sourceId, text, evidenceIds };
  });

  if (!Array.isArray(parsed.uncertainties)) {
    throw new ValidationError('Model uncertainties must be an array.', 502);
  }
  const uncertainties = parsed.uncertainties
    .slice(0, MAX_UNCERTAINTIES)
    .map((u) => {
      if (typeof u !== 'string') {
        throw new ValidationError('Each uncertainty item must be a string.', 502);
      }
      return cleanText(u, 200);
    })
    .filter(Boolean);

  return {
    summary,
    group,
    messages,
    uncertainties,
  };
}

export const LIMITS = {
  MAX_TABS,
  MAX_EVENTS,
  MAX_INSTRUCTION_LEN,
  MAX_MESSAGES,
};

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import {
  validateAnalyzeRequest,
  validateAnalyzeResponse,
  ValidationError,
} from '../lib/validate.js';
import {
  parseEligibleTabUrl,
  pruneEvents,
  isExcludedRecord,
} from '../extension/shared.js';
import { createApp } from '../server.js';

function makeBaseRequest(overrides = {}) {
  return {
    mode: 'current',
    snapshotId: 'snap_test_1',
    capturedAt: '2026-12-05T05:00:00.000Z',
    tabs: [
      {
        sourceId: 's1',
        title: 'Policy Brief Draft',
        domain: 'docs.google.com',
        status: { active: true },
      },
      {
        sourceId: 's2',
        title: 'Urban Albedo Paper',
        domain: 'nature.com',
        status: { active: false },
      },
      {
        sourceId: 's3',
        title: 'Radiative Cooling Lecture',
        domain: 'youtube.com',
        status: { active: false },
      },
    ],
    events: [],
    ...overrides,
  };
}

test('validateAnalyzeRequest accepts clean cold-start snapshot', () => {
  const req = validateAnalyzeRequest(makeBaseRequest());
  assert.equal(req.mode, 'current');
  assert.equal(req.tabs.length, 3);
  assert.equal(req.events.length, 0);
  assert.equal(req.anchorEventId, null);
});

test('validateAnalyzeRequest rejects query strings, paths, or URLs in domain', () => {
  assert.throws(
    () =>
      validateAnalyzeRequest(
        makeBaseRequest({
          tabs: [
            {
              sourceId: 's1',
              title: 'Secret Doc',
              domain: 'https://docs.google.com/document/d/123?usp=sharing',
            },
          ],
        })
      ),
    ValidationError
  );

  assert.throws(
    () =>
      validateAnalyzeRequest(
        makeBaseRequest({
          tabs: [{ sourceId: 's1', title: 'Search', domain: 'google.com?q=private' }],
        })
      ),
    ValidationError
  );
});

test('validateAnalyzeRequest rejects duplicate sourceIds and oversized tab counts', () => {
  assert.throws(
    () =>
      validateAnalyzeRequest(
        makeBaseRequest({
          tabs: [
            { sourceId: 's1', title: 'One', domain: 'example.com' },
            { sourceId: 's1', title: 'Two', domain: 'example.org' },
          ],
        })
      ),
    /Duplicate tab sourceId/
  );

  const tooManyTabs = Array.from({ length: 31 }, (_, i) => ({
    sourceId: `s${i + 1}`,
    title: `Tab ${i + 1}`,
    domain: 'example.com',
  }));
  assert.throws(() => validateAnalyzeRequest(makeBaseRequest({ tabs: tooManyTabs })), /At most 30/);
});

test('validateAnalyzeRequest enforces anchorEventId in resume mode', () => {
  assert.throws(
    () => validateAnalyzeRequest(makeBaseRequest({ mode: 'resume', events: [] })),
    /anchorEventId/
  );

  const validResume = validateAnalyzeRequest(
    makeBaseRequest({
      mode: 'resume',
      anchorEventId: 'ev_meet',
      events: [
        {
          eventId: 'ev_1',
          timestamp: '2026-12-05T04:50:00.000Z',
          eventType: 'tab_activated',
          sourceIdentity: 's1',
          titleAtEvent: 'Policy Brief Draft',
          domainAtEvent: 'docs.google.com',
        },
        {
          eventId: 'ev_meet',
          timestamp: '2026-12-05T04:55:00.000Z',
          eventType: 'tab_activated',
          sourceIdentity: 'h_meet',
          titleAtEvent: 'Team Standup',
          domainAtEvent: 'meet.google.com',
        },
      ],
    })
  );
  assert.equal(validResume.anchorEventId, 'ev_meet');
  assert.equal(validResume.events.length, 2);
});

test('validateAnalyzeResponse accepts valid structured output and normalizes null group', () => {
  const req = validateAnalyzeRequest(makeBaseRequest());

  const validGroup = validateAnalyzeResponse(
    JSON.stringify({
      summary: 'Your urban climate research tabs form one workspace.',
      has_group: true,
      group: {
        label: 'Climate Brief',
        sourceIds: ['s1', 's2', 's3'],
        focusSourceId: 's1',
      },
      messages: [
        {
          sourceId: 's1',
          text: 'Start back in the policy brief draft while the Nature paper and lecture stay right beside me.',
          evidenceIds: ['s1', 's2', 's3'],
        },
        {
          sourceId: 's3',
          text: 'My radiative cooling lecture covers the canopy modeling topic in your brief.',
          evidenceIds: ['s3', 's1'],
        },
      ],
      uncertainties: ['Earlier tab switches were not recorded before observation started.'],
    }),
    req
  );
  assert.equal(validGroup.group.label, 'Climate Brief');
  assert.deepEqual(validGroup.group.sourceIds, ['s1', 's2', 's3']);
  assert.equal(validGroup.messages.length, 2);

  const noGroup = validateAnalyzeResponse(
    {
      summary: 'Open tabs appear unrelated right now.',
      has_group: false,
      messages: [],
      uncertainties: ['Insufficient shared context across titles.'],
    },
    req
  );
  assert.equal(noGroup.group, null);
});

test('validateAnalyzeResponse rejects hallucinated sourceIds, invalid focus, and unknown evidence', () => {
  const req = validateAnalyzeRequest(
    makeBaseRequest({
      events: [
        {
          eventId: 'ev_1',
          timestamp: '2026-12-05T04:50:00.000Z',
          eventType: 'tab_activated',
          sourceIdentity: 'h_closed',
          titleAtEvent: 'Old Closed Tab',
          domainAtEvent: 'arxiv.org',
        },
      ],
    })
  );

  assert.throws(
    () =>
      validateAnalyzeResponse(
        {
          summary: 'Invalid historical action.',
          has_group: true,
          group: { label: 'Research', sourceIds: ['s1', 'h_closed'], focusSourceId: 's1' },
          messages: [],
          uncertainties: [],
        },
        req
      ),
    /unknown or unsubmitted sourceId/
  );

  assert.throws(
    () =>
      validateAnalyzeResponse(
        {
          summary: 'Invalid focus tab.',
          has_group: true,
          group: { label: 'Research', sourceIds: ['s1', 's2'], focusSourceId: 's3' },
          messages: [],
          uncertainties: [],
        },
        req
      ),
    /focusSourceId must belong/
  );

  assert.throws(
    () =>
      validateAnalyzeResponse(
        {
          summary: 'Invalid evidence ref.',
          has_group: true,
          group: { label: 'Research', sourceIds: ['s1', 's2'], focusSourceId: 's1' },
          messages: [{ sourceId: 's1', text: 'Hello', evidenceIds: ['ev_nonexistent'] }],
          uncertainties: [],
        },
        req
      ),
    /unknown evidenceId/
  );
});

test('Extension helpers filter internal/Chorus URLs, prune history, and enforce exclusions', () => {
  assert.equal(parseEligibleTabUrl('chrome://extensions').eligible, false);
  assert.equal(parseEligibleTabUrl('chrome-extension://abc/sidepanel.html').eligible, false);
  assert.equal(
    parseEligibleTabUrl('https://chorus-demo.run.app/', 'https://chorus-demo.run.app').eligible,
    false
  );

  const okDoc = parseEligibleTabUrl(
    'https://docs.google.com/document/d/secret123/edit?usp=sharing#heading=h.1',
    'https://chorus-demo.run.app'
  );
  assert.equal(okDoc.eligible, true);
  assert.equal(okDoc.domain, 'docs.google.com');

  const now = 1_700_000_000_000;
  const oldEvent = { eventId: 'ev_old', epochMs: now - 25 * 3600 * 1000 };
  const manyEvents = Array.from({ length: 205 }, (_, i) => ({
    eventId: `ev_${i}`,
    epochMs: now - (205 - i) * 1000,
  }));
  const pruned = pruneEvents([oldEvent, ...manyEvents], now);
  assert.equal(pruned.length, 200);
  assert.equal(pruned[0].eventId, 'ev_5');

  assert.equal(
    isExcludedRecord(
      { tabId: 42, comparableUrl: 'https://mail.google.com/mail/u/0/' },
      { tabIds: [42], urls: [] }
    ),
    true
  );
});

import { Duplex } from 'node:stream';

function invokeApp(app, { method = 'GET', url = '/', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payloadBuf = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    let pushed = false;

    const fakeSocket = new Duplex({
      read() {
        if (!pushed) {
          pushed = true;
          if (payloadBuf) this.push(payloadBuf);
          this.push(null);
        }
      },
      write(_chunk, _enc, cb) {
        cb();
      },
    });
    fakeSocket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(fakeSocket);
    req.method = method;
    req.url = url;
    req.headers = payloadBuf
      ? {
          host: 'localhost:8080',
          'content-type': 'application/json',
          'content-length': String(payloadBuf.length),
        }
      : { host: 'localhost:8080' };

    if (payloadBuf) {
      req.push(payloadBuf);
    }
    req.push(null);

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      origEnd(chunk, encoding, cb);
      const raw = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = JSON.parse(raw);
      } catch {
        // Non-JSON body (e.g. HTML)
      }
      resolve({ status: res.statusCode, headers: res.getHeaders(), json, raw });
    };

    try {
      app(req, res);
    } catch (err) {
      reject(err);
    }
  });
}

test('HTTP server enforces /healthz, ANALYZE_ENABLED kill switch, and non-root static serving', async () => {
  const prevEnabled = process.env.ANALYZE_ENABLED;
  process.env.ANALYZE_ENABLED = 'false';

  const app = createApp({
    analyzeFn: async () => {
      throw new Error('Should not be called when ANALYZE_ENABLED=false');
    },
  });

  try {
    const healthRes = await invokeApp(app, { method: 'GET', url: '/healthz' });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.ok, true);
    assert.equal(healthRes.json.analyzeEnabled, false);

    // Public playground index.html is served
    const indexRes = await invokeApp(app, { method: 'GET', url: '/' });
    assert.equal(indexRes.status, 200);
    assert.match(indexRes.raw, /Sample tabs · Real Gemini analysis · Preview actions/);

    // Must never serve repo root files such as package.json or .env
    const rootLeakRes = await invokeApp(app, { method: 'GET', url: '/package.json' });
    assert.equal(rootLeakRes.status, 404);

    const blockedRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/analyze',
      body: makeBaseRequest(),
    });
    assert.equal(blockedRes.status, 503);
  } finally {
    if (prevEnabled === undefined) delete process.env.ANALYZE_ENABLED;
    else process.env.ANALYZE_ENABLED = prevEnabled;
  }
});

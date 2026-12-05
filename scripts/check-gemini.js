import { validateAnalyzeRequest } from '../lib/validate.js';
import { analyzeWithGemini, getConfiguredModelId } from '../lib/gemini.js';

const samplePayload = {
  mode: 'resume',
  snapshotId: 'snap_verify_01',
  capturedAt: new Date().toISOString(),
  anchorEventId: 'ev_4',
  tabs: [
    {
      sourceId: 's1',
      title: 'Urban Heat Island Mitigation — Policy Brief Draft',
      domain: 'docs.google.com',
      status: { active: false, audible: false, loading: false, grouped: false },
    },
    {
      sourceId: 's2',
      title: 'Cool Roof Albedo & Canyon Geometry Meta-Analysis (2025)',
      domain: 'nature.com',
      status: { active: false, audible: false, loading: false, grouped: false },
    },
    {
      sourceId: 's3',
      title: 'Lecture 7: Radiative Cooling & Urban Canopy Modeling',
      domain: 'youtube.com',
      status: { active: false, audible: false, loading: false, grouped: false },
    },
    {
      sourceId: 's4',
      title: 'Weekly Sprint Sync',
      domain: 'meet.google.com',
      status: { active: false, audible: false, loading: false, grouped: false },
    },
    {
      sourceId: 's5',
      title: 'Order #4821 Tracking — Running Shoes',
      domain: 'lazada.sg',
      status: { active: true, audible: false, loading: false, grouped: false },
    },
  ],
  events: [
    {
      eventId: 'ev_1',
      timestamp: new Date(Date.now() - 25 * 60_000).toISOString(),
      eventType: 'tab_activated',
      sourceIdentity: 's1',
      titleAtEvent: 'Urban Heat Island Mitigation — Policy Brief Draft',
      domainAtEvent: 'docs.google.com',
    },
    {
      eventId: 'ev_2',
      timestamp: new Date(Date.now() - 21 * 60_000).toISOString(),
      eventType: 'tab_activated',
      sourceIdentity: 's2',
      titleAtEvent: 'Cool Roof Albedo & Canyon Geometry Meta-Analysis (2025)',
      domainAtEvent: 'nature.com',
    },
    {
      eventId: 'ev_3',
      timestamp: new Date(Date.now() - 17 * 60_000).toISOString(),
      eventType: 'tab_activated',
      sourceIdentity: 's3',
      titleAtEvent: 'Lecture 7: Radiative Cooling & Urban Canopy Modeling',
      domainAtEvent: 'youtube.com',
    },
    {
      eventId: 'ev_4',
      timestamp: new Date(Date.now() - 12 * 60_000).toISOString(),
      eventType: 'tab_activated',
      sourceIdentity: 's4',
      titleAtEvent: 'Weekly Sprint Sync',
      domainAtEvent: 'meet.google.com',
    },
  ],
};

async function main() {
  const modelId = getConfiguredModelId();
  const startedAt = Date.now();
  console.log(`Checking Gemini connectivity with model="${modelId}" ...`);

  const validated = validateAnalyzeRequest(samplePayload);
  const { result, usage } = await analyzeWithGemini(validated);
  const latencyMs = Date.now() - startedAt;

  console.log(
    JSON.stringify(
      {
        ok: true,
        configuredModel: usage.model,
        latencyMs,
        totalTokens: usage.totalTokens,
        summary: result.summary,
        group: result.group,
        messageCount: result.messages.length,
        uncertaintiesCount: result.uncertainties.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        configuredModel: getConfiguredModelId(),
        statusCode: err?.statusCode || 500,
        error: err?.message || String(err),
      },
      null,
      2
    )
  );
  process.exitCode = 1;
});

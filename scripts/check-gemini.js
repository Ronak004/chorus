import { validateAnalyzeRequest } from '../lib/validate.js';
import { analyzeWithGemini, getConfiguredModelId } from '../lib/gemini.js';

// Realistic 30-tab + 12-event payload matching a busy real browser window
const tabs = [
  { sourceId: 's1', title: 'Entry-Level Quantitative Researcher — Singapore', domain: 'www.linkedin.com', status: { active: false } },
  { sourceId: 's2', title: 'LV is hiring a Part Time Client Advisor', domain: 'jobs.louisvuitton.com', status: { active: false } },
  { sourceId: 's3', title: 'Chanel Part Time Jobs in Singapore', domain: 'sg.jobstreet.com', status: { active: false } },
  { sourceId: 's4', title: 'Gemini Prompt Maxxing: Show Us What You Build', domain: 'dev.to', status: { active: true } },
  { sourceId: 's5', title: 'Urban Heat Island Mitigation — Policy Brief Draft', domain: 'docs.google.com', status: { active: false } },
  { sourceId: 's6', title: 'Cool Roof Albedo & Canyon Geometry Meta-Analysis (2025)', domain: 'nature.com', status: { active: false } },
  { sourceId: 's7', title: 'Lecture 7: Radiative Cooling & Urban Canopy Modeling', domain: 'youtube.com', status: { active: false } },
  { sourceId: 's8', title: 'Weekly Sprint Sync', domain: 'meet.google.com', status: { active: false } },
  ...Array.from({ length: 22 }, (_, i) => ({
    sourceId: `s${i + 9}`,
    title: `Reference Tab #${i + 9} — Documentation & Notes Overview`,
    domain: `docs${(i % 5) + 1}.example.org`,
    status: { active: false },
  })),
];

const events = Array.from({ length: 12 }, (_, i) => ({
  eventId: `ev_${i + 1}`,
  timestamp: new Date(Date.now() - (15 - i) * 60_000).toISOString(),
  eventType: i % 4 === 3 ? 'window_blur' : 'tab_activated',
  sourceIdentity: i % 4 === 3 ? 'window' : `s${(i % 7) + 1}`,
  titleAtEvent: i % 4 === 3 ? 'Chrome lost window focus' : tabs[i % 7].title,
  domainAtEvent: i % 4 === 3 ? 'chrome.window' : tabs[i % 7].domain,
}));

const samplePayload = {
  mode: 'current',
  snapshotId: 'snap_verify_30tabs',
  capturedAt: new Date().toISOString(),
  tabs,
  events,
};

async function main() {
  const modelId = getConfiguredModelId();
  const startedAt = Date.now();
  console.log(`Checking 30-tab + 12-event Gemini request with model="${modelId}" ...`);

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

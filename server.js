import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAnalyzeRequest, ValidationError } from './lib/validate.js';
import { analyzeWithGemini, getConfiguredModelId } from './lib/gemini.js';
import { createRateLimiter } from './lib/rate-limit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isAnalyzeEnabled() {
  const val = String(process.env.ANALYZE_ENABLED ?? 'true').trim().toLowerCase();
  return val !== 'false' && val !== '0' && val !== 'off';
}

function hasConfiguredApiKey() {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(
    key &&
      key !== 'PASTE_YOUR_GEMINI_API_KEY_HERE' &&
      key !== 'replace_with_your_gemini_api_key'
  );
}

export function createApp({ analyzeFn = analyzeWithGemini, rateLimitMax = 15 } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security & CORS headers (public API callable from the public playground and unpacked MV3 extension)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"
    );

    if (req.path === '/api/analyze' || req.path === '/healthz') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    return next();
  });

  // Serve static files ONLY from public/ (never repository root)
  const publicDir = path.join(__dirname, 'public');
  app.use(
    express.static(publicDir, {
      index: 'index.html',
      dotfiles: 'deny',
      fallthrough: true,
    })
  );

  app.use(express.json({ limit: '64kb', strict: true }));

  app.get('/healthz', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'chorus',
      analyzeEnabled: isAnalyzeEnabled(),
      apiKeyConfigured: hasConfiguredApiKey(),
      modelId: getConfiguredModelId(),
      timestamp: new Date().toISOString(),
    });
  });

  const analyzeLimiter = createRateLimiter({ windowMs: 60_000, max: rateLimitMax });

  app.post('/api/analyze', analyzeLimiter, async (req, res) => {
    const startedAt = Date.now();
    const modelId = getConfiguredModelId();

    if (!isAnalyzeEnabled()) {
      console.info(
        JSON.stringify({
          event: 'analyze_blocked',
          reason: 'kill_switch',
          status: 503,
          latencyMs: Date.now() - startedAt,
        })
      );
      return res.status(503).json({
        error: 'Live Gemini analysis is temporarily paused by server configuration (ANALYZE_ENABLED=false).',
      });
    }

    try {
      const validatedReq = validateAnalyzeRequest(req.body);
      const { result, usage } = await analyzeFn(validatedReq);
      const latencyMs = Date.now() - startedAt;

      // Privacy-preserving operational log: status, latency, counts, and model usage ONLY
      console.info(
        JSON.stringify({
          event: 'analyze_ok',
          status: 200,
          latencyMs,
          mode: validatedReq.mode,
          tabCount: validatedReq.tabs.length,
          eventCount: validatedReq.events.length,
          hasGroup: Boolean(result.group),
          messageCount: result.messages.length,
          model: usage?.model || modelId,
          totalTokens: usage?.totalTokens ?? null,
        })
      );

      return res.status(200).json({
        ...result,
        meta: {
          model: usage?.model || modelId,
          mode: validatedReq.mode,
          analyzedAt: new Date().toISOString(),
          latencyMs,
        },
      });
    } catch (err) {
      const status = err instanceof ValidationError ? err.statusCode : 500;
      const latencyMs = Date.now() - startedAt;
      console.warn(
        JSON.stringify({
          event: 'analyze_error',
          status,
          latencyMs,
          model: modelId,
          errorType: err?.name || 'Error',
        })
      );
      return res.status(status).json({
        error:
          err instanceof ValidationError
            ? err.message
            : 'Unexpected server error while analyzing tabs.',
      });
    }
  });

  // Handle JSON body parser errors (malformed JSON or >64 KB payload)
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'Request payload exceeds the 64 KB safety limit. Exclude some tabs or clear history and retry.',
      });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Request body contains invalid JSON.' });
    }
    return res.status(500).json({ error: 'Unexpected server error.' });
  });

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT) || 8080;
  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.info(
      JSON.stringify({
        event: 'server_listening',
        host: '0.0.0.0',
        port,
        modelId: getConfiguredModelId(),
        analyzeEnabled: isAnalyzeEnabled(),
        apiKeyConfigured: hasConfiguredApiKey(),
      })
    );
  });
}

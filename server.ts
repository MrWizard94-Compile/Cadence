import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  AI_MODEL_ID,
  AI_RHYTHM_RESPONSE_SCHEMA,
  AI_RHYTHM_SYSTEM_INSTRUCTION,
  AiGenerateRequest,
  AiRhythmResponsePayload,
  VALID_KITS,
  VALID_KEYS,
  VALID_SCALES,
  VALID_TIME_SIGNATURES,
  VALID_TRACK_IDS,
  buildAiRhythmPrompt,
} from './src/engine/aiRhythm';
import { DEFAULT_GENERATOR_CONFIG } from './src/engine/rhythmEngine';
import {
  DrumKitId,
  MusicalKeyRoot,
  MusicalScaleId,
  TimeSignatureId,
  TrackId,
} from './src/engine/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRetryableStatus(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || (typeof status === 'number' && status >= 500) || /503|500|UNAVAILABLE/i.test(msg);
}

async function generateWithRetry(
  ai: GoogleGenAI,
  prompt: string,
  maxAttempts = 2
): Promise<AiRhythmResponsePayload> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL_ID,
        input: prompt,
        system_instruction: AI_RHYTHM_SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AI_RHYTHM_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        throw new Error('AI model returned an empty rhythm payload.');
      }
      return JSON.parse(raw) as AiRhythmResponsePayload;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableStatus(err)) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function sanitizeAiRequest(body: unknown): AiGenerateRequest {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const mode = b.mode === 'surprise' ? 'surprise' : 'generate';
  const timeSignature: TimeSignatureId = VALID_TIME_SIGNATURES.includes(
    b.timeSignature as TimeSignatureId
  )
    ? (b.timeSignature as TimeSignatureId)
    : '4/4';
  const kit: DrumKitId = VALID_KITS.includes(b.kit as DrumKitId)
    ? (b.kit as DrumKitId)
    : 'analog';
  const musicalKey: MusicalKeyRoot = VALID_KEYS.includes(b.musicalKey as MusicalKeyRoot)
    ? (b.musicalKey as MusicalKeyRoot)
    : 'C';
  const scale: MusicalScaleId = VALID_SCALES.includes(b.scale as MusicalScaleId)
    ? (b.scale as MusicalScaleId)
    : 'minor';
  const bpm =
    typeof b.bpm === 'number' && Number.isFinite(b.bpm)
      ? Math.max(50, Math.min(200, Math.round(b.bpm)))
      : 124;
  const swing =
    typeof b.swing === 'number' && Number.isFinite(b.swing)
      ? Math.max(0, Math.min(65, Math.round(b.swing)))
      : 14;
  const lockedTrackIds: TrackId[] = Array.isArray(b.lockedTrackIds)
    ? (b.lockedTrackIds.filter((id) =>
        VALID_TRACK_IDS.includes(id as TrackId)
      ) as TrackId[])
    : [];
  const rawCfg = (b.config && typeof b.config === 'object'
    ? b.config
    : {}) as Record<string, unknown>;
  const config = {
    algorithm:
      typeof rawCfg.algorithm === 'string'
        ? (rawCfg.algorithm as AiGenerateRequest['config']['algorithm'])
        : DEFAULT_GENERATOR_CONFIG.algorithm,
    style:
      typeof rawCfg.style === 'string'
        ? (rawCfg.style as AiGenerateRequest['config']['style'])
        : DEFAULT_GENERATOR_CONFIG.style,
    density:
      typeof rawCfg.density === 'number' && Number.isFinite(rawCfg.density)
        ? Math.max(15, Math.min(95, Math.round(rawCfg.density)))
        : DEFAULT_GENERATOR_CONFIG.density,
    syncopation:
      typeof rawCfg.syncopation === 'number' && Number.isFinite(rawCfg.syncopation)
        ? Math.max(0, Math.min(100, Math.round(rawCfg.syncopation)))
        : DEFAULT_GENERATOR_CONFIG.syncopation,
    complexity:
      typeof rawCfg.complexity === 'number' && Number.isFinite(rawCfg.complexity)
        ? Math.max(0, Math.min(100, Math.round(rawCfg.complexity)))
        : DEFAULT_GENERATOR_CONFIG.complexity,
    humanize:
      typeof rawCfg.humanize === 'number' && Number.isFinite(rawCfg.humanize)
        ? Math.max(0, Math.min(100, Math.round(rawCfg.humanize)))
        : DEFAULT_GENERATOR_CONFIG.humanize,
  };
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim().slice(0, 260) : undefined;

  return {
    mode,
    prompt,
    timeSignature,
    bpm,
    swing,
    kit,
    musicalKey,
    scale,
    config,
    lockedTrackIds,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/ai/health', (_req, res) => {
    res.json({
      ok: true,
      model: AI_MODEL_ID,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/ai/generate-rhythm', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add your API key in Settings > Secrets, or switch AI off to use local generation.',
      });
      return;
    }

    try {
      const request = sanitizeAiRequest(req.body);
      const prompt = buildAiRhythmPrompt(request);
      const payload = await generateWithRetry(ai, prompt);
      res.json({
        model: AI_MODEL_ID,
        payload,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : String(err);

      if (status === 401 || status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
        res.status(403).json({
          error:
            'AI request was rejected due to an invalid or unauthorized API key. Please check your key in Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
        res.status(429).json({
          error:
            'AI rate limit reached right now. Wait a moment and try again, or check your quota in Settings > Secrets.',
        });
        return;
      }

      console.error('[Cadence AI] generation error:', msg);
      res.status(502).json({
        error: `AI rhythm generation failed: ${msg.slice(0, 180)}`,
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Cadence] Server listening on http://0.0.0.0:${PORT} (AI: ${AI_MODEL_ID})`);
  });
}

void startServer();

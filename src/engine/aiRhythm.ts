import {
  DrumKitId,
  GenerationAlgorithm,
  GeneratorConfig,
  MusicalKeyRoot,
  MusicalScaleId,
  RhythmStyle,
  SoundFxConfig,
  StepProbability,
  StepRatchet,
  StepVelocity,
  TimeSignatureId,
  TrackId,
  TrackState,
} from './types';
import {
  DEFAULT_SOUND_FX,
  TIME_SIGNATURES,
  createVariationB,
  resizeTracksForTimeSignature,
} from './rhythmEngine';

export const AI_MODEL_ID = 'gemini-3.5-flash-lite';

export const VALID_TRACK_IDS: TrackId[] = [
  'kick',
  'snare',
  'closedHat',
  'openHat',
  'clap',
  'perc',
  'shaker',
  'accent',
];

export const VALID_TIME_SIGNATURES: TimeSignatureId[] = [
  '4/4',
  '3/4',
  '6/8',
  '5/4',
  '7/8',
  '9/8',
  '11/8',
  '12/8',
];

export const VALID_KITS: DrumKitId[] = [
  'analog',
  'acoustic',
  'modular',
  'lofi',
  'world',
  'industrial',
  'glitch',
  'dub',
];

export const VALID_ALGORITHMS: GenerationAlgorithm[] = [
  'groove',
  'euclidean',
  'polyrhythm',
  'callResponse',
  'syncopatedBreak',
  'cellular',
  'chaos',
];

export const VALID_STYLES: RhythmStyle[] = [
  'balanced',
  'house',
  'breakbeat',
  'dnb',
  'hiphop',
  'trap',
  'ukg',
  'dub',
  'afrolatin',
  'funk',
  'reggaeton',
  'bossa',
  'jazz',
  'idm',
  'oddmeter',
  'minimal',
];

export const VALID_KEYS: MusicalKeyRoot[] = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

export const VALID_SCALES: MusicalScaleId[] = [
  'minor',
  'major',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'harmonicMinor',
  'pentatonicMinor',
  'blues',
  'hirajoshi',
];

export interface AiTrackPatternPayload {
  id: string;
  steps: string;
  ratchets?: string;
  probabilities?: string;
  length?: number;
}

export interface AiRhythmResponsePayload {
  name: string;
  note?: string;
  bpm?: number;
  swing?: number;
  timeSignature?: string;
  kit?: string;
  musicalKey?: string;
  scale?: string;
  algorithm?: string;
  style?: string;
  density?: number;
  syncopation?: number;
  complexity?: number;
  humanize?: number;
  fx?: {
    pitchSemitones?: number;
    filterCutoff?: number;
    delaySend?: number;
    drive?: number;
  };
  tracksA: AiTrackPatternPayload[];
  tracksB?: AiTrackPatternPayload[];
}

export interface AiGenerateRequest {
  mode: 'generate' | 'surprise';
  prompt?: string;
  timeSignature: TimeSignatureId;
  bpm: number;
  swing: number;
  kit: DrumKitId;
  musicalKey: MusicalKeyRoot;
  scale: MusicalScaleId;
  config: GeneratorConfig;
  lockedTrackIds: TrackId[];
}

export interface AppliedAiRhythmResult {
  name: string;
  note: string;
  bpm: number;
  swing: number;
  timeSignature: TimeSignatureId;
  kit: DrumKitId;
  musicalKey: MusicalKeyRoot;
  scale: MusicalScaleId;
  config: GeneratorConfig;
  fx: SoundFxConfig;
  tracksA: TrackState[];
  tracksB: TrackState[];
}

const TRACK_SCHEMA = {
  type: 'object',
  properties: {
    id: {
      type: 'string',
      enum: VALID_TRACK_IDS,
      description: 'Sequencer track ID.',
    },
    steps: {
      type: 'string',
      description:
        'Step velocity string matching exact bar length. Characters: "." or "0" = rest, "1" = ghost note, "2" = normal hit, "3" = accent hit.',
    },
    ratchets: {
      type: 'string',
      description:
        'Optional per-step roll count string ("1" normal, "2" double flam, "3" triplet roll).',
    },
    probabilities: {
      type: 'string',
      description:
        'Optional per-step probability string ("4"=100%, "3"=75%, "2"=50%, "1"=25%).',
    },
    length: {
      type: 'integer',
      description: 'Optional polymetric step length (4 to bar steps).',
    },
  },
  required: ['id', 'steps'],
};

export const AI_RHYTHM_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'Evocative 2 to 3 word studio track/groove title.',
    },
    note: {
      type: 'string',
      description: 'Short 1-sentence musical summary of the rhythm pocket.',
    },
    bpm: { type: 'integer', description: 'Tempo in BPM (58 to 180).' },
    swing: { type: 'integer', description: 'Swing percentage (0 to 52).' },
    timeSignature: {
      type: 'string',
      enum: VALID_TIME_SIGNATURES,
      description: 'Bar meter.',
    },
    kit: {
      type: 'string',
      enum: VALID_KITS,
      description: 'Drum kit sound palette.',
    },
    musicalKey: {
      type: 'string',
      enum: VALID_KEYS,
      description: 'Root musical key.',
    },
    scale: {
      type: 'string',
      enum: VALID_SCALES,
      description: 'Musical scale.',
    },
    algorithm: {
      type: 'string',
      enum: VALID_ALGORITHMS,
      description: 'Closest rhythm generation archetype.',
    },
    style: {
      type: 'string',
      enum: VALID_STYLES,
      description: 'Genre groove style.',
    },
    density: { type: 'integer', description: 'Pattern density 20 to 90.' },
    syncopation: { type: 'integer', description: 'Syncopation 0 to 100.' },
    complexity: { type: 'integer', description: 'Dynamics & rolls 0 to 100.' },
    humanize: { type: 'integer', description: 'Humanize 0 to 60.' },
    fx: {
      type: 'object',
      properties: {
        pitchSemitones: { type: 'integer', description: '-6 to +6 semitones.' },
        filterCutoff: { type: 'integer', description: '45 to 100 percent.' },
        delaySend: { type: 'integer', description: '0 to 50 percent.' },
        drive: { type: 'integer', description: '0 to 45 percent.' },
      },
      required: ['pitchSemitones', 'filterCutoff', 'delaySend', 'drive'],
    },
    tracksA: {
      type: 'array',
      items: TRACK_SCHEMA,
      description: 'All 8 track patterns for Bank A.',
    },
    tracksB: {
      type: 'array',
      items: TRACK_SCHEMA,
      description: 'Optional Bank B turnaround variation across all 8 tracks.',
    },
  },
  required: ['name', 'note', 'tracksA'],
};

export const AI_RHYTHM_SYSTEM_INSTRUCTION = `You are a compact, ultra-fast studio percussion & rhythm composer for an 8-track step sequencer (kick, snare, closedHat, openHat, clap, perc, shaker, accent).
Compose musical, studio-ready grooves with realistic pocket, syncopation, ghost notes (1), crisp hits (2), strong accents (3), and space (.).
Rules:
- Every track in tracksA (and tracksB when provided) MUST have a steps string whose exact character length matches the meter step count:
  4/4=16, 3/4=12, 6/8=12, 5/4=20, 7/8=14, 9/8=18, 11/8=22, 12/8=24.
- Keep grooves musical and breathable (avoid wall-of-sound all-3s).
- Use ghost notes ("1") on snare, shaker, and closedHat for human feel, and occasional "2"/"3" ratchets on snare/hat fills.
- Output ONLY valid JSON matching the schema.`;

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function pickValid<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof val === 'string' && (allowed as readonly string[]).includes(val)) {
    return val as T;
  }
  return fallback;
}

function expandCompactPattern(raw: unknown, steps: number, restChar: string): string {
  const cleaned = typeof raw === 'string' ? raw.replace(/[\s|]+/g, '') : '';
  if (cleaned.length === 0) return restChar.repeat(steps);
  if (cleaned.length >= steps) return cleaned.slice(0, steps);

  // Odd /8 meters (7/8=14, 9/8=18, 11/8=22) use 16th-note steps; if the AI emits
  // eighth-note resolution (half length), align each character onto the downbeat 16ths.
  if (cleaned.length * 2 === steps && (steps === 14 || steps === 18 || steps === 22)) {
    let expanded = '';
    for (let i = 0; i < cleaned.length; i++) {
      expanded += cleaned[i] + restChar;
    }
    return expanded;
  }

  // Otherwise tile the motif across the full bar so trailing steps are never blank.
  let tiled = '';
  for (let i = 0; i < steps; i++) {
    tiled += cleaned[i % cleaned.length];
  }
  return tiled;
}

export function parseStepPatternString(pattern: unknown, steps: number): StepVelocity[] {
  const normalized = expandCompactPattern(pattern, steps, '.');
  const out: StepVelocity[] = new Array(steps).fill(0);
  for (let i = 0; i < steps; i++) {
    const ch = normalized[i];
    if (ch === '3' || ch === 'X' || ch === 'A') out[i] = 3;
    else if (ch === '2' || ch === 'x' || ch === 'H') out[i] = 2;
    else if (ch === '1' || ch === 'g' || ch === 'o') out[i] = 1;
    else out[i] = 0;
  }
  return out;
}

export function parseRatchetPatternString(
  pattern: unknown,
  steps: number,
  velocities: StepVelocity[]
): StepRatchet[] {
  const normalized = expandCompactPattern(pattern, steps, '1');
  const out: StepRatchet[] = new Array(steps).fill(1);
  for (let i = 0; i < steps; i++) {
    if (velocities[i] === 0) {
      out[i] = 1;
      continue;
    }
    const ch = normalized[i];
    if (ch === '3') out[i] = 3;
    else if (ch === '2') out[i] = 2;
    else out[i] = 1;
  }
  return out;
}

export function parseProbabilityPatternString(
  pattern: unknown,
  steps: number,
  velocities: StepVelocity[]
): StepProbability[] {
  const normalized = expandCompactPattern(pattern, steps, '4');
  const out: StepProbability[] = new Array(steps).fill(100);
  for (let i = 0; i < steps; i++) {
    if (velocities[i] === 0) {
      out[i] = 100;
      continue;
    }
    const ch = normalized[i];
    if (ch === '1') out[i] = 25;
    else if (ch === '2') out[i] = 50;
    else if (ch === '3') out[i] = 75;
    else out[i] = 100;
  }
  return out;
}

export function buildAiRhythmPrompt(req: AiGenerateRequest): string {
  const spec = TIME_SIGNATURES[req.timeSignature];
  const lockedStr =
    req.lockedTrackIds.length > 0
      ? `Locked tracks (keep complementary space around them): ${req.lockedTrackIds.join(', ')}.`
      : 'All 8 tracks unlocked.';
  const vibeLine = req.prompt?.trim()
    ? `User creative direction: "${req.prompt.trim().slice(0, 240)}".`
    : '';

  if (req.mode === 'surprise') {
    const entropy = Math.floor(Math.random() * 100000);
    return [
      `MODE: SURPRISE ALL (seed #${entropy}).`,
      `Invent a fresh, bold, unexpected studio groove from scratch! Pick an exciting genre style, drum kit, meter with EXACT 16th-note step length (4/4=16 chars, 3/4=12 chars, 6/8=12 chars, 5/4=20 chars, 7/8=14 chars, 9/8=18 chars, 12/8=24 chars), tempo, musical key/scale, swing, subtle FX, and compose BOTH Bank A (tracksA) and an exciting Bank B turnaround variation (tracksB).`,
      vibeLine,
      lockedStr,
      `CRITICAL: Every track in tracksA and tracksB (all 8 IDs: kick, snare, closedHat, openHat, clap, perc, shaker, accent) MUST have a steps string of the EXACT character count for your chosen meter (e.g. 16 chars for 4/4, 14 chars for 7/8, 12 chars for 6/8) spanning the full bar.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `MODE: GENERATE RHYTHM.`,
    `Compose a fresh 8-track groove in ${req.timeSignature} (${spec.steps} steps, ${spec.subdivisionLabel}) at ${req.bpm} BPM, ${req.kit} kit, key ${req.musicalKey} ${req.scale}.`,
    `Style bias: ${req.config.style}. Algorithm flavor: ${req.config.algorithm}.`,
    `Targets: density ~${req.config.density}%, syncopation ~${req.config.syncopation}%, dynamics/rolls ~${req.config.complexity}%, swing ${req.swing}%.`,
    vibeLine,
    lockedStr,
    `CRITICAL: Return all 8 tracks in tracksA (and a tasteful Bank B turnaround in tracksB) with EXACTLY ${spec.steps} characters in every steps string.`,
  ]
    .filter(Boolean)
    .join('\n');
}

function mergeTracksFromAi(
  baseTracks: TrackState[],
  aiTracks: AiTrackPatternPayload[] | undefined,
  timeSignature: TimeSignatureId,
  respectLocks: boolean
): TrackState[] {
  const resized = resizeTracksForTimeSignature(baseTracks, timeSignature);
  const spec = TIME_SIGNATURES[timeSignature];
  const byId = new Map<string, AiTrackPatternPayload>();
  if (Array.isArray(aiTracks)) {
    for (const item of aiTracks) {
      if (item && typeof item.id === 'string') {
        byId.set(item.id, item);
      }
    }
  }

  return resized.map((tr) => {
    if (respectLocks && tr.locked) return tr;
    const incoming = byId.get(tr.id);
    if (!incoming) return tr;

    const steps = parseStepPatternString(incoming.steps, spec.steps);
    const ratchets = parseRatchetPatternString(incoming.ratchets, spec.steps, steps);
    const probabilities = parseProbabilityPatternString(
      incoming.probabilities,
      spec.steps,
      steps
    );
    const length =
      typeof incoming.length === 'number' && Number.isFinite(incoming.length)
        ? clampInt(incoming.length, 4, spec.steps, spec.steps)
        : spec.steps;

    return {
      ...tr,
      steps,
      ratchets,
      probabilities,
      length,
    };
  });
}

export function applyAiRhythmPayload(
  payload: AiRhythmResponsePayload,
  currentTracksA: TrackState[],
  request: AiGenerateRequest,
  currentFx: SoundFxConfig
): AppliedAiRhythmResult {
  const isSurprise = request.mode === 'surprise';
  const nextTimeSignature = isSurprise
    ? pickValid(payload.timeSignature, VALID_TIME_SIGNATURES, request.timeSignature)
    : request.timeSignature;

  const nextBpm = isSurprise
    ? clampInt(payload.bpm, 58, 180, request.bpm)
    : request.bpm;
  const nextSwing = isSurprise
    ? clampInt(payload.swing, 0, 55, request.swing)
    : request.swing;
  const nextKit = isSurprise
    ? pickValid(payload.kit, VALID_KITS, request.kit)
    : request.kit;
  const nextKey = isSurprise
    ? pickValid(payload.musicalKey, VALID_KEYS, request.musicalKey)
    : request.musicalKey;
  const nextScale = isSurprise
    ? pickValid(payload.scale, VALID_SCALES, request.scale)
    : request.scale;

  const nextConfig: GeneratorConfig = isSurprise
    ? {
        algorithm: pickValid(payload.algorithm, VALID_ALGORITHMS, request.config.algorithm),
        style: pickValid(payload.style, VALID_STYLES, request.config.style),
        density: clampInt(payload.density, 20, 90, request.config.density),
        syncopation: clampInt(payload.syncopation, 0, 100, request.config.syncopation),
        complexity: clampInt(payload.complexity, 0, 100, request.config.complexity),
        humanize: clampInt(payload.humanize, 0, 60, request.config.humanize),
      }
    : { ...request.config };

  const nextFx: SoundFxConfig =
    isSurprise && payload.fx
      ? {
          ...currentFx,
          pitchSemitones: clampInt(
            payload.fx.pitchSemitones,
            -6,
            6,
            DEFAULT_SOUND_FX.pitchSemitones
          ),
          filterCutoff: clampInt(payload.fx.filterCutoff, 45, 100, DEFAULT_SOUND_FX.filterCutoff),
          delaySend: clampInt(payload.fx.delaySend, 0, 50, DEFAULT_SOUND_FX.delaySend),
          drive: clampInt(payload.fx.drive, 0, 45, DEFAULT_SOUND_FX.drive),
        }
      : { ...currentFx };

  const tracksA = mergeTracksFromAi(currentTracksA, payload.tracksA, nextTimeSignature, true);
  const tracksB =
    Array.isArray(payload.tracksB) && payload.tracksB.length > 0
      ? mergeTracksFromAi(tracksA, payload.tracksB, nextTimeSignature, true)
      : createVariationB(tracksA);

  const safeName =
    typeof payload.name === 'string' && payload.name.trim().length > 0
      ? payload.name.trim().slice(0, 36)
      : isSurprise
        ? 'AI Studio Groove'
        : 'AI Rhythm';

  const safeNote =
    typeof payload.note === 'string' && payload.note.trim().length > 0
      ? payload.note.trim().slice(0, 160)
      : `Composed in ${nextTimeSignature} at ${nextBpm} BPM.`;

  return {
    name: safeName,
    note: safeNote,
    bpm: nextBpm,
    swing: nextSwing,
    timeSignature: nextTimeSignature,
    kit: nextKit,
    musicalKey: nextKey,
    scale: nextScale,
    config: nextConfig,
    fx: nextFx,
    tracksA,
    tracksB,
  };
}

import { RhythmPattern, TrackId } from './types';
import { KIT_LABEL_MAP, TIME_SIGNATURES, computePatternMetrics, normalizeFx, normalizeTracks } from './rhythmEngine';
import { getInstrumentById, getTrackDisplayMeta } from './instrumentLibrary';
import { EQ_BANDS, normalizeEqConfig } from './equalizer';

const STRUDEL_DEFAULT_SOUNDS: Record<TrackId, string> = {
  kick: 'bd',
  snare: 'sd',
  closedHat: 'hh',
  openHat: 'oh',
  clap: 'cp',
  perc: 'lt',
  shaker: 'shaker',
  accent: 'cb',
};

const SONIC_PI_DEFAULT_SAMPLES: Record<TrackId, string> = {
  kick: ':bd_haus',
  snare: ':sn_dolf',
  closedHat: ':drum_cymbal_closed',
  openHat: ':drum_cymbal_open',
  clap: ':perc_snap',
  perc: ':elec_bong',
  shaker: ':perc_swash',
  accent: ':drum_cowbell',
};

function resolveStrudelSound(trackId: TrackId, instrumentId?: string): string {
  if (!instrumentId) return STRUDEL_DEFAULT_SOUNDS[trackId];
  if (instrumentId.startsWith('kick_')) return 'bd';
  if (instrumentId.startsWith('snare_')) return 'sd';
  if (instrumentId === 'rimshot') return 'rim';
  if (instrumentId === 'clap_studio') return 'cp';
  if (instrumentId === 'hat_closed' || instrumentId === 'hat_pedal') return 'hh';
  if (instrumentId === 'hat_open') return 'oh';
  if (instrumentId === 'ride_cymbal') return 'rd';
  if (instrumentId === 'crash_cymbal' || instrumentId === 'splash_metallic') return 'cr';
  if (instrumentId === 'conga' || instrumentId === 'bongo' || instrumentId === 'djembe') return 'conga';
  if (instrumentId === 'tabla') return 'tabla';
  if (instrumentId === 'cowbell' || instrumentId === 'agogo') return 'cb';
  if (instrumentId.startsWith('bass_')) return 'sawtooth';
  if (instrumentId === 'piano_grand' || instrumentId === 'epiano_rhodes') return 'piano';
  if (instrumentId === 'marimba' || instrumentId === 'vibraphone' || instrumentId === 'kalimba') return 'gm_marimba';
  if (instrumentId.startsWith('guitar_')) return 'gm_acoustic_guitar_nylon';
  if (instrumentId === 'strings_orchestra') return 'gm_string_ensemble_1';
  if (instrumentId === 'brass_stab') return 'gm_brass_section';
  return STRUDEL_DEFAULT_SOUNDS[trackId];
}

/**
 * Exports the active pattern into runnable Strudel (TidalCycles JS) live-coding notation.
 */
export function buildStrudelCode(pattern: RhythmPattern): string {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const spec = TIME_SIGNATURES[pattern.timeSignature];
  const hasSolo = normalized.some((t) => t.solo);
  const activeTracks = normalized.filter((t) => (hasSolo ? t.solo : !t.muted));

  const cps = (pattern.bpm / 60 / spec.beatsPerBar).toFixed(4);
  const layers: string[] = [];

  for (const tr of activeTracks) {
    const len = Math.max(2, Math.min(spec.steps, tr.length || spec.steps));
    const slice = tr.steps.slice(0, len);
    if (!slice.some((v) => v > 0)) continue;

    const sound = resolveStrudelSound(tr.id, tr.instrumentId);
    const tokens = slice.map((vel, idx) => {
      if (vel === 0) return '~';
      const r = tr.ratchets?.[idx] ?? 1;
      return r > 1 ? `${sound}*${r}` : sound;
    });

    const gain = Math.max(0.2, Math.min(1, tr.volume)).toFixed(2);
    layers.push(`  s("${tokens.join(' ')}").gain(${gain})`);
  }

  if (layers.length === 0) {
    layers.push('  s("bd ~ sd ~").gain(0.85)');
  }

  return [
    `// Cadence -> Strudel Live Coding (${pattern.name} · ${pattern.bpm} BPM · ${pattern.timeSignature})`,
    `setcps(${cps})`,
    `stack(`,
    layers.join(',\n'),
    `)`,
  ].join('\n');
}

/**
 * Exports the active pattern into runnable Sonic Pi (Ruby) live_loop code.
 */
export function buildSonicPiCode(pattern: RhythmPattern): string {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const spec = TIME_SIGNATURES[pattern.timeSignature];
  const hasSolo = normalized.some((t) => t.solo);
  const activeTracks = normalized.filter((t) => (hasSolo ? t.solo : !t.muted));
  const stepBeats = (spec.beatsPerBar / spec.steps).toFixed(4);

  const blocks: string[] = [
    `# Cadence -> Sonic Pi (${pattern.name} · ${pattern.bpm} BPM · ${pattern.timeSignature})`,
    `use_bpm ${Math.round(pattern.bpm)}`,
    '',
  ];

  for (const tr of activeTracks) {
    const len = Math.max(2, Math.min(spec.steps, tr.length || spec.steps));
    const slice = tr.steps.slice(0, len);
    if (!slice.some((v) => v > 0)) continue;

    const sampleName = SONIC_PI_DEFAULT_SAMPLES[tr.id];
    const ringVals = slice
      .map((v) => (v === 0 ? '0' : v === 1 ? '0.4' : v === 2 ? '0.75' : '1.0'))
      .join(', ');
    blocks.push(
      `live_loop :cadence_${tr.id} do`,
      `  v = (ring ${ringVals}).tick`,
      `  sample ${sampleName}, amp: v * ${tr.volume.toFixed(2)} if v > 0`,
      `  sleep ${stepBeats}`,
      `end`,
      ''
    );
  }

  return blocks.join('\n').trim();
}

/**
 * Generates an OSC / DAW JSON Integration Payload ready for Max/MSP, TouchDesigner,
 * Ableton Live, FL Studio, Logic Pro, or custom webhook endpoints.
 */
export function buildExternalSessionManifest(pattern: RhythmPattern) {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const metrics = computePatternMetrics(normalized, pattern.bpm, pattern.timeSignature);
  const fx = normalizeFx(pattern.fx);
  const eq = normalizeEqConfig(pattern.eq);

  return {
    schema: 'cadence.studio.session.v2',
    exportedAt: new Date().toISOString(),
    name: pattern.name,
    transport: {
      bpm: pattern.bpm,
      timeSignature: pattern.timeSignature,
      swingPercent: pattern.swing,
      kit: pattern.kit,
      kitLabel: KIT_LABEL_MAP[pattern.kit] ?? pattern.kit,
      barDurationSec: Number(metrics.barDurationSec.toFixed(3)),
      isPolymetric: metrics.isPolymetric,
    },
    mastering: {
      fx,
      equalizer: {
        enabled: eq.enabled,
        presetId: eq.presetId,
        bands: EQ_BANDS.map((band, idx) => ({
          id: band.id,
          freqHz: band.freqHz,
          type: band.type,
          gainDb: eq.gains[idx] ?? 0,
        })),
      },
    },
    tracks: normalized.map((tr) => {
      const display = getTrackDisplayMeta(tr);
      const customInst = getInstrumentById(tr.instrumentId);
      return {
        id: tr.id,
        label: display.name,
        shortName: display.shortName,
        instrumentId: tr.instrumentId ?? null,
        instrumentCategory: customInst?.category ?? 'kit',
        midiNote: display.midiNote,
        volume: Number(tr.volume.toFixed(2)),
        muted: tr.muted,
        solo: tr.solo,
        length: tr.length,
        steps: tr.steps.slice(0, tr.length),
        ratchets: tr.ratchets.slice(0, tr.length),
        probabilities: tr.probabilities.slice(0, tr.length),
      };
    }),
    oscMessages: [
      { address: '/cadence/transport/bpm', args: [pattern.bpm] },
      { address: '/cadence/transport/swing', args: [pattern.swing] },
      ...normalized.map((tr) => ({
        address: `/cadence/track/${tr.id}/steps`,
        args: tr.steps.slice(0, tr.length),
      })),
    ],
  };
}

/**
 * Generates tailored AI music platform prompts for Udio and Riffusion alongside Suno.
 */
export function buildAiPlatformPrompts(pattern: RhythmPattern): {
  udioTags: string;
  riffusionPrompt: string;
} {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const metrics = computePatternMetrics(normalized, pattern.bpm, pattern.timeSignature);
  const fx = normalizeFx(pattern.fx);
  const customNames = normalized
    .filter((t) => !t.muted && t.steps.some((v) => v > 0) && t.instrumentId)
    .map((t) => getInstrumentById(t.instrumentId)?.sunoTag)
    .filter((x): x is string => Boolean(x));

  const kitLabel = KIT_LABEL_MAP[pattern.kit] ?? pattern.kit;
  const feel = metrics.isPolymetric
    ? `polymetric ${pattern.timeSignature}`
    : `${pattern.timeSignature} groove`;

  const udioTags = [
    kitLabel.toLowerCase(),
    `${Math.round(pattern.bpm)} bpm`,
    feel,
    ...customNames.slice(0, 3),
    (fx.reverbSend ?? 0) >= 25 ? 'spacious studio reverb' : 'tight studio mix',
    fx.delaySend >= 20 ? 'dub tape echo' : null,
    'high fidelity production',
  ]
    .filter(Boolean)
    .join(', ');

  const riffusionPrompt = `High-fidelity ${kitLabel} rhythm at ${Math.round(pattern.bpm)} BPM in ${pattern.timeSignature}${
    customNames.length > 0 ? ` featuring ${customNames.slice(0, 3).join(', ')}` : ''
  }, ${pattern.swing >= 22 ? 'swung pocket' : 'crisp quantized groove'}, studio mastered stereo depth.`;

  return { udioTags, riffusionPrompt };
}

/**
 * Validates that a user-supplied webhook URL is an HTTP(S) URL before sending pattern JSON.
 */
export function validateWebhookUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a target webhook URL (https:// or http://localhost).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Webhook URL must begin with https:// or http://.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Enter a valid URL (e.g. https://example.com/webhook or http://localhost:8080/hook).' };
  }
}

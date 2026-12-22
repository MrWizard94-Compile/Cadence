import { EqBandSpec, EqConfig, EqPresetId } from './types';

export const EQ_BANDS: EqBandSpec[] = [
  { id: 'sub', freqHz: 60, label: '60', type: 'lowshelf', q: 0.7 },
  { id: 'bass', freqHz: 150, label: '150', type: 'peaking', q: 1.1 },
  { id: 'lowmid', freqHz: 400, label: '400', type: 'peaking', q: 1.15 },
  { id: 'mid', freqHz: 1000, label: '1k', type: 'peaking', q: 1.2 },
  { id: 'uppermid', freqHz: 2500, label: '2.5k', type: 'peaking', q: 1.2 },
  { id: 'presence', freqHz: 5000, label: '5k', type: 'peaking', q: 1.15 },
  { id: 'brilliance', freqHz: 10000, label: '10k', type: 'peaking', q: 1.05 },
  { id: 'air', freqHz: 16000, label: '16k', type: 'highshelf', q: 0.7 },
];

export interface EqPreset {
  id: Exclude<EqPresetId, 'custom'>;
  label: string;
  description: string;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    label: 'Flat',
    description: 'Neutral unity response across all 8 bands',
    gains: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'club_sub',
    label: 'Club Sub',
    description: 'Deep sub-bass weight with crisp hi-hat air',
    gains: [5.5, 3.0, -1.5, -0.5, 1.0, 2.5, 3.5, 2.5],
  },
  {
    id: 'studio_clarity',
    label: 'Studio Clarity',
    description: 'Clean low-mid carve with silky high-end sheen',
    gains: [1.5, 0.5, -2.5, 0.5, 2.0, 3.0, 2.5, 3.5],
  },
  {
    id: 'warm_vinyl',
    label: 'Warm Vinyl',
    description: 'Analog low warmth with rolled-off digital sizzle',
    gains: [2.5, 3.5, 1.5, 0.5, -1.0, -2.5, -4.5, -6.0],
  },
  {
    id: 'neon_scoop',
    label: 'Neon Scoop',
    description: 'Wide V-curve punch for synthwave and electronic drums',
    gains: [4.5, 2.0, -3.5, -3.0, 0.5, 3.5, 4.5, 4.0],
  },
  {
    id: 'punchy_drums',
    label: 'Punchy Drums',
    description: 'Snare body crack, tight kick thump, clear transients',
    gains: [3.0, 4.0, -2.0, 1.5, 3.5, 2.0, 1.5, 1.0],
  },
];

export const DEFAULT_EQ_CONFIG: EqConfig = {
  enabled: true,
  presetId: 'studio_clarity',
  gains: [1.5, 0.5, -2.5, 0.5, 2.0, 3.0, 2.5, 3.5],
};

export function clampEqGainDb(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
}

export function normalizeEqConfig(eq?: Partial<EqConfig>): EqConfig {
  const rawGains = Array.isArray(eq?.gains) ? eq.gains : DEFAULT_EQ_CONFIG.gains;
  const gains = EQ_BANDS.map((_, i) => clampEqGainDb(rawGains[i] ?? 0));
  const enabled = typeof eq?.enabled === 'boolean' ? eq.enabled : true;
  const presetId: EqPresetId = eq?.presetId ?? 'custom';
  return { enabled, presetId, gains };
}

export function applyEqPreset(presetId: Exclude<EqPresetId, 'custom'>): EqConfig {
  const found = EQ_PRESETS.find((p) => p.id === presetId) ?? EQ_PRESETS[0];
  return {
    enabled: true,
    presetId: found.id,
    gains: [...found.gains],
  };
}

/**
 * Evaluates a smooth perceptual composite dB response curve at any frequency (Hz)
 * across the 8 mastering EQ bands for accurate SVG visualization.
 */
export function evaluateEqResponseDb(eq: EqConfig, freqHz: number): number {
  if (!eq.enabled) return 0;
  const logF = Math.log2(Math.max(20, Math.min(22000, freqHz)));
  let total = 0;

  for (let i = 0; i < EQ_BANDS.length; i++) {
    const band = EQ_BANDS[i];
    const gain = eq.gains[i] ?? 0;
    if (Math.abs(gain) < 0.01) continue;

    const logCenter = Math.log2(band.freqHz);
    const deltaOct = logF - logCenter;

    if (band.type === 'lowshelf') {
      // Sigmoid low-shelf transition centered around band.freqHz
      const weight = 1 / (1 + Math.exp(deltaOct * 2.4));
      total += gain * weight;
    } else if (band.type === 'highshelf') {
      // Sigmoid high-shelf transition centered around band.freqHz
      const weight = 1 / (1 + Math.exp(-deltaOct * 2.4));
      total += gain * weight;
    } else {
      // Bell / peaking response in log-frequency space governed by Q
      const sigma = 0.85 / Math.max(0.5, band.q);
      const weight = Math.exp(-0.5 * Math.pow(deltaOct / sigma, 2));
      total += gain * weight;
    }
  }

  return Math.max(-16, Math.min(16, total));
}

/**
 * Samples log-spaced frequency response coordinates for rendering the EQ curve.
 */
export function sampleEqCurve(
  eq: EqConfig,
  pointCount = 64
): Array<{ freqHz: number; normX: number; db: number }> {
  const minLog = Math.log2(30);
  const maxLog = Math.log2(20000);
  const count = Math.max(8, pointCount);
  const pts: Array<{ freqHz: number; normX: number; db: number }> = [];

  for (let i = 0; i < count; i++) {
    const normX = i / (count - 1);
    const freqHz = Math.pow(2, minLog + normX * (maxLog - minLog));
    pts.push({
      freqHz,
      normX,
      db: evaluateEqResponseDb(eq, freqHz),
    });
  }
  return pts;
}

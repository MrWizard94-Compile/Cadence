import {
  MusicalKeyRoot,
  MusicalScaleId,
  StepVelocity,
  TimeSignatureId,
  TrackState,
} from './types';
import { TIME_SIGNATURES, createEmptyTracks } from './rhythmEngine';

export interface FrequencyBandEnergy {
  id: 'sub' | 'bass' | 'lowMid' | 'highMid' | 'air';
  label: string;
  rangeLabel: string;
  percent: number; // 0..100 normalized relative energy
  db: number; // approximate relative dB
}

export interface ChromaBin {
  note: MusicalKeyRoot;
  energy: number; // 0..1 normalized
}

export interface WaveformPeakBin {
  min: number; // -1..1
  max: number; // -1..1
  rms: number; // 0..1
}

export interface AudioAnalysisResult {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peakLinear: number;
  peakDb: number;
  rmsLinear: number;
  rmsDb: number;
  crestFactorDb: number;
  stereoCorrelation: number; // -1..+1
  stereoWidthPercent: number; // 0..100
  zeroCrossingRate: number; // crossings per second
  spectralCentroidHz: number;
  estimatedBpm: number;
  bpmConfidence: number; // 0..100
  detectedKey: MusicalKeyRoot;
  detectedScale: 'major' | 'minor';
  keyConfidence: number; // 0..100
  chromaProfile: ChromaBin[];
  bandEnergies: FrequencyBandEnergy[];
  waveformPeaks: WaveformPeakBin[];
}

export type SliceDominantBand = 'low' | 'mid' | 'high';

export interface AudioSlice {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  peakLinear: number;
  rmsLinear: number;
  dominantBand: SliceDominantBand;
}

export type SplitStemId = 'bass' | 'drumsVocals' | 'melodics' | 'hatsAir';

export interface SplitStemMetadata {
  id: SplitStemId;
  name: string;
  subtitle: string;
  bandSpec: string;
  accentHex: string;
  rmsDb: number;
  peakDb: number;
  peaks: WaveformPeakBin[];
}

export interface SplitStemItem extends SplitStemMetadata {
  buffer: AudioBuffer;
}

export interface StemSplitOptions {
  lowCrossHz?: number; // 120..400 Hz (default 240)
  highCrossHz?: number; // 2500..8000 Hz (default 4200)
}

export const CHROMA_NOTES: MusicalKeyRoot[] = [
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

// Krumhansl-Schmuckler perceptual key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function linearToDb(val: number): number {
  if (val <= 1e-6) return -96;
  return Math.max(-96, 20 * Math.log10(val));
}

export function mixToMono(left: Float32Array, right?: Float32Array): Float32Array {
  if (!right || right.length !== left.length) {
    return left;
  }
  const mono = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) {
    mono[i] = (left[i] + right[i]) * 0.5;
  }
  return mono;
}

export function computeWaveformPeaks(
  samples: Float32Array,
  binCount = 240
): WaveformPeakBin[] {
  const safeBins = Math.max(16, Math.min(2000, Math.floor(binCount)));
  const len = samples.length;
  if (len === 0) {
    return Array.from({ length: safeBins }, () => ({ min: 0, max: 0, rms: 0 }));
  }

  const out: WaveformPeakBin[] = new Array(safeBins);
  const blockSize = len / safeBins;

  for (let b = 0; b < safeBins; b++) {
    const start = Math.floor(b * blockSize);
    const end = Math.max(start + 1, Math.min(len, Math.floor((b + 1) * blockSize)));
    const step = Math.max(1, Math.floor((end - start) / 256));
    let min = 1;
    let max = -1;
    let sqSum = 0;
    let count = 0;

    for (let i = start; i < end; i += step) {
      const s = samples[i];
      if (s < min) min = s;
      if (s > max) max = s;
      sqSum += s * s;
      count++;
    }

    if (count === 0) {
      out[b] = { min: 0, max: 0, rms: 0 };
    } else {
      out[b] = {
        min: Math.max(-1, Math.min(1, min)),
        max: Math.max(-1, Math.min(1, max)),
        rms: Math.min(1, Math.sqrt(sqSum / count)),
      };
    }
  }

  return out;
}

/**
 * Goertzel power evaluation at target frequency on a windowed mono slice.
 */
function goertzelPower(
  samples: Float32Array,
  start: number,
  length: number,
  sampleRate: number,
  targetHz: number
): number {
  if (targetHz <= 0 || targetHz >= sampleRate * 0.49 || length < 8) return 0;
  const omega = (2 * Math.PI * targetHz) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  const invN = 1 / length;

  for (let i = 0; i < length; i++) {
    // Hann window reduces spectral leakage
    const win = 0.5 - 0.5 * Math.cos(2 * Math.PI * i * invN);
    s0 = samples[start + i] * win + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }

  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return Math.max(0, power) * invN * invN;
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = a.length;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  if (denA <= 1e-12 || denB <= 1e-12) return 0;
  return num / Math.sqrt(denA * denB);
}

/**
 * Detects musical key & major/minor mode using multi-octave Goertzel pitch-class energy
 * correlated against Krumhansl-Schmuckler perceptual key profiles.
 */
export function detectMusicalKey(
  mono: Float32Array,
  sampleRate: number
): {
  key: MusicalKeyRoot;
  scale: 'major' | 'minor';
  confidence: number;
  chromaProfile: ChromaBin[];
} {
  const chroma = new Array<number>(12).fill(0);
  const maxSeconds = Math.min(mono.length / sampleRate, 20);
  const usableSamples = Math.floor(maxSeconds * sampleRate);

  if (usableSamples < 1024) {
    return {
      key: 'C',
      scale: 'minor',
      confidence: 0,
      chromaProfile: CHROMA_NOTES.map((note) => ({ note, energy: 0 })),
    };
  }

  // Sample up to 8 evenly spaced analysis windows of 4096 samples for fast, accurate chroma
  const winLen = Math.min(4096, usableSamples);
  const numWindows = Math.max(1, Math.min(8, Math.floor(usableSamples / winLen)));
  const stride = numWindows > 1 ? Math.floor((usableSamples - winLen) / (numWindows - 1)) : 0;

  // Octaves 2..5 (C2 ~65.4Hz to B5 ~987.8Hz)
  const octaves = [2, 3, 4, 5];

  for (let w = 0; w < numWindows; w++) {
    const start = w * stride;
    for (let pc = 0; pc < 12; pc++) {
      let pcEnergy = 0;
      for (const oct of octaves) {
        const midi = (oct + 1) * 12 + pc;
        const hz = 440 * Math.pow(2, (midi - 69) / 12);
        const weight = oct === 3 || oct === 4 ? 1.15 : 0.8;
        pcEnergy += Math.sqrt(goertzelPower(mono, start, winLen, sampleRate, hz)) * weight;
      }
      chroma[pc] += pcEnergy;
    }
  }

  const maxChroma = Math.max(...chroma, 1e-9);
  const normChroma = chroma.map((v) => v / maxChroma);

  let bestScore = -Infinity;
  let secondScore = -Infinity;
  let bestKey: MusicalKeyRoot = 'C';
  let bestScale: 'major' | 'minor' = 'minor';

  for (let root = 0; root < 12; root++) {
    const rotated = normChroma.map((_, idx) => normChroma[(idx + root) % 12]);
    const majCorr = pearsonCorrelation(rotated, MAJOR_PROFILE);
    const minCorr = pearsonCorrelation(rotated, MINOR_PROFILE);

    for (const candidate of [
      { score: majCorr, scale: 'major' as const },
      { score: minCorr, scale: 'minor' as const },
    ]) {
      if (candidate.score > bestScore) {
        secondScore = bestScore;
        bestScore = candidate.score;
        bestKey = CHROMA_NOTES[root];
        bestScale = candidate.scale;
      } else if (candidate.score > secondScore) {
        secondScore = candidate.score;
      }
    }
  }

  const margin = Math.max(0, bestScore - Math.max(-1, secondScore));
  const confidence = Math.round(
    Math.max(12, Math.min(99, bestScore * 72 + margin * 120))
  );

  return {
    key: bestKey,
    scale: bestScale,
    confidence,
    chromaProfile: CHROMA_NOTES.map((note, idx) => ({
      note,
      energy: Number(normChroma[idx].toFixed(3)),
    })),
  };
}

/**
 * Computes a half-wave rectified onset flux envelope at ~100 Hz frame rate.
 */
export function computeOnsetEnvelope(
  mono: Float32Array,
  sampleRate: number
): { envelope: Float32Array; frameRate: number } {
  const hopSize = Math.max(128, Math.round(sampleRate / 100)); // ~10ms hop
  const winSize = hopSize * 2;
  const maxSamples = Math.min(mono.length, sampleRate * 45);
  const frameCount = Math.max(0, Math.floor((maxSamples - winSize) / hopSize));

  if (frameCount < 4) {
    return { envelope: new Float32Array(0), frameRate: sampleRate / hopSize };
  }

  const env = new Float32Array(frameCount);
  let prevLow = 0;
  let prevHigh = 0;
  let lpState = 0;
  const lpAlpha = Math.min(0.95, (2 * Math.PI * 220) / (sampleRate + 2 * Math.PI * 220));

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSize;
    let lowEnergy = 0;
    let highEnergy = 0;

    for (let i = 0; i < winSize; i++) {
      const x = mono[start + i];
      lpState += lpAlpha * (x - lpState);
      const hi = x - lpState;
      lowEnergy += lpState * lpState;
      highEnergy += hi * hi;
    }

    const lowRms = Math.sqrt(lowEnergy / winSize);
    const highRms = Math.sqrt(highEnergy / winSize);
    const flux =
      Math.max(0, lowRms - prevLow) * 1.45 + Math.max(0, highRms - prevHigh) * 1.05;
    env[f] = flux;
    prevLow = lowRms * 0.72 + prevLow * 0.28;
    prevHigh = highRms * 0.72 + prevHigh * 0.28;
  }

  return { envelope: env, frameRate: sampleRate / hopSize };
}

/**
 * Estimates tempo (BPM) from an onset envelope via lag autocorrelation with perceptual weighting.
 */
export function estimateBpmFromOnsets(
  envelope: Float32Array,
  frameRate: number
): { bpm: number; confidence: number } {
  if (envelope.length < 40 || frameRate <= 0) {
    return { bpm: 120, confidence: 0 };
  }

  // Normalize envelope & remove DC offset
  let mean = 0;
  for (let i = 0; i < envelope.length; i++) mean += envelope[i];
  mean /= envelope.length;
  const centered = new Float32Array(envelope.length);
  let energy = 0;
  for (let i = 0; i < envelope.length; i++) {
    const v = Math.max(0, envelope[i] - mean * 0.65);
    centered[i] = v;
    energy += v * v;
  }
  if (energy <= 1e-10) {
    return { bpm: 120, confidence: 0 };
  }

  const minBpm = 62;
  const maxBpm = 184;
  const minLag = Math.max(4, Math.floor((60 * frameRate) / maxBpm));
  const maxLag = Math.min(
    Math.floor(envelope.length * 0.45),
    Math.ceil((60 * frameRate) / minBpm)
  );

  if (maxLag <= minLag) {
    return { bpm: 120, confidence: 0 };
  }

  let bestLag = minLag;
  let bestWeighted = -Infinity;
  let bestRaw = 0;
  let sumCorr = 0;
  let lagCount = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = centered.length - lag;
    for (let i = 0; i < limit; i++) {
      corr += centered[i] * centered[i + lag];
    }
    corr /= Math.max(1, limit);

    // Reinforce harmonic multiples (2x bar lag) if available
    const doubleLag = lag * 2;
    let harmonicBonus = 0;
    if (doubleLag < centered.length - 8) {
      const lim2 = centered.length - doubleLag;
      let c2 = 0;
      for (let i = 0; i < lim2; i++) {
        c2 += centered[i] * centered[i + doubleLag];
      }
      harmonicBonus = (c2 / Math.max(1, lim2)) * 0.35;
    }

    const candBpm = (60 * frameRate) / lag;
    // Gentle Gaussian prior around modern music tempo sweet spot (118 BPM)
    const tempoPrior = 0.82 + 0.18 * Math.exp(-0.5 * Math.pow((candBpm - 118) / 42, 2));
    const score = (corr + harmonicBonus) * tempoPrior;

    sumCorr += corr;
    lagCount++;

    if (score > bestWeighted) {
      bestWeighted = score;
      bestRaw = corr;
      bestLag = lag;
    }
  }

  let bpm = Math.round((60 * frameRate) / bestLag);
  while (bpm < 65) bpm *= 2;
  while (bpm > 185) bpm = Math.round(bpm / 2);

  const avgCorr = sumCorr / Math.max(1, lagCount);
  const ratio = avgCorr > 1e-10 ? bestRaw / avgCorr : 1;
  const confidence = Math.round(Math.max(15, Math.min(98, (ratio - 0.8) * 32)));

  return { bpm, confidence };
}

/**
 * Computes 5-band frequency balance & spectral centroid via representative probe frequencies.
 */
function computeSpectralProfile(
  mono: Float32Array,
  sampleRate: number
): { bandEnergies: FrequencyBandEnergy[]; spectralCentroidHz: number } {
  const bands: Array<{
    id: FrequencyBandEnergy['id'];
    label: string;
    rangeLabel: string;
    probes: number[];
  }> = [
    { id: 'sub', label: 'Sub', rangeLabel: '20–80 Hz', probes: [35, 55, 72] },
    { id: 'bass', label: 'Bass', rangeLabel: '80–250 Hz', probes: [105, 155, 220] },
    { id: 'lowMid', label: 'Low-Mid', rangeLabel: '250–1k Hz', probes: [340, 560, 860] },
    { id: 'highMid', label: 'High-Mid', rangeLabel: '1k–5k Hz', probes: [1350, 2400, 3900] },
    { id: 'air', label: 'Air', rangeLabel: '5k–16k Hz', probes: [6200, 9500, 13500] },
  ];

  const usable = Math.min(mono.length, sampleRate * 16);
  const winLen = Math.min(2048, usable);
  const numWindows = Math.max(1, Math.min(6, Math.floor(usable / winLen)));
  const stride = numWindows > 1 ? Math.floor((usable - winLen) / (numWindows - 1)) : 0;

  const rawValues: number[] = [];
  let weightedFreqSum = 0;
  let magSum = 0;

  for (const band of bands) {
    let bandMag = 0;
    for (let w = 0; w < numWindows; w++) {
      const start = w * stride;
      for (const hz of band.probes) {
        const mag = Math.sqrt(goertzelPower(mono, start, winLen, sampleRate, hz));
        bandMag += mag;
        weightedFreqSum += hz * mag;
        magSum += mag;
      }
    }
    rawValues.push(bandMag / (numWindows * band.probes.length));
  }

  const maxBand = Math.max(...rawValues, 1e-9);
  const bandEnergies: FrequencyBandEnergy[] = bands.map((b, idx) => {
    const rel = rawValues[idx] / maxBand;
    return {
      id: b.id,
      label: b.label,
      rangeLabel: b.rangeLabel,
      percent: Math.round(Math.max(4, Math.min(100, Math.pow(rel, 0.72) * 100))),
      db: Number(linearToDb(rel).toFixed(1)),
    };
  });

  const spectralCentroidHz = magSum > 1e-9 ? Math.round(weightedFreqSum / magSum) : 1000;
  return { bandEnergies, spectralCentroidHz };
}

/**
 * Full pure-DSP audio analyzer for stereo or mono PCM channels.
 */
export function analyzeAudioChannels(
  left: Float32Array,
  right: Float32Array | undefined,
  sampleRate: number,
  waveformBins = 260
): AudioAnalysisResult {
  const isStereo = Boolean(right && right.length === left.length);
  const mono = mixToMono(left, right);
  const len = mono.length;
  const durationSec = sampleRate > 0 ? len / sampleRate : 0;

  let peak = 0;
  let sqSum = 0;
  let zeroCrossings = 0;
  let lrSum = 0;
  let lSq = 0;
  let rSq = 0;
  let midSq = 0;
  let sideSq = 0;

  const stride = len > 480000 ? 2 : 1;
  let prevSample = len > 0 ? mono[0] : 0;
  let count = 0;

  for (let i = 0; i < len; i += stride) {
    const l = left[i];
    const r = isStereo && right ? right[i] : l;
    const m = (l + r) * 0.5;
    const s = (l - r) * 0.5;

    const absL = Math.abs(l);
    const absR = Math.abs(r);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;

    sqSum += m * m;
    if ((m >= 0 && prevSample < 0) || (m < 0 && prevSample >= 0)) {
      zeroCrossings++;
    }
    prevSample = m;

    lrSum += l * r;
    lSq += l * l;
    rSq += r * r;
    midSq += m * m;
    sideSq += s * s;
    count++;
  }

  const rms = count > 0 ? Math.sqrt(sqSum / count) : 0;
  const peakDb = Number(linearToDb(peak).toFixed(1));
  const rmsDb = Number(linearToDb(rms).toFixed(1));
  const crestFactorDb = Number(Math.max(0, peakDb - rmsDb).toFixed(1));

  const corrDen = Math.sqrt(lSq * rSq);
  const stereoCorrelation =
    !isStereo || corrDen <= 1e-12
      ? 1
      : Number(Math.max(-1, Math.min(1, lrSum / corrDen)).toFixed(2));

  const stereoWidthPercent =
    !isStereo || midSq + sideSq <= 1e-12
      ? 0
      : Math.round(Math.min(100, (Math.sqrt(sideSq) / (Math.sqrt(midSq) + Math.sqrt(sideSq))) * 200));

  const zeroCrossingRate =
    durationSec > 0 ? Math.round((zeroCrossings * stride) / durationSec) : 0;

  const { envelope, frameRate } = computeOnsetEnvelope(mono, sampleRate);
  const { bpm, confidence: bpmConfidence } = estimateBpmFromOnsets(envelope, frameRate);
  const { key, scale, confidence: keyConfidence, chromaProfile } = detectMusicalKey(
    mono,
    sampleRate
  );
  const { bandEnergies, spectralCentroidHz } = computeSpectralProfile(mono, sampleRate);
  const waveformPeaks = computeWaveformPeaks(mono, waveformBins);

  return {
    durationSec,
    sampleRate,
    channels: isStereo ? 2 : 1,
    peakLinear: peak,
    peakDb,
    rmsLinear: rms,
    rmsDb,
    crestFactorDb,
    stereoCorrelation,
    stereoWidthPercent,
    zeroCrossingRate,
    spectralCentroidHz,
    estimatedBpm: bpm,
    bpmConfidence,
    detectedKey: key,
    detectedScale: scale,
    keyConfidence,
    chromaProfile,
    bandEnergies,
    waveformPeaks,
  };
}

function classifySliceBand(
  mono: Float32Array,
  sampleRate: number,
  startIdx: number,
  endIdx: number
): { peak: number; rms: number; dominantBand: SliceDominantBand } {
  const len = Math.max(1, endIdx - startIdx);
  const step = Math.max(1, Math.floor(len / 4096));
  let peak = 0;
  let sq = 0;
  let lowSq = 0;
  let midSq = 0;
  let highSq = 0;
  let lpLow = 0;
  let lpMid = 0;
  const effSr = sampleRate / step;
  const aLow = Math.min(0.95, (2 * Math.PI * 240) / (effSr + 2 * Math.PI * 240));
  const aMid = Math.min(0.95, (2 * Math.PI * 2600) / (effSr + 2 * Math.PI * 2600));
  let count = 0;

  for (let i = startIdx; i < endIdx; i += step) {
    const x = mono[i];
    const ax = Math.abs(x);
    if (ax > peak) peak = ax;
    sq += x * x;

    lpLow += aLow * (x - lpLow);
    lpMid += aMid * (x - lpMid);
    const low = lpLow;
    const mid = lpMid - lpLow;
    const high = x - lpMid;

    lowSq += low * low;
    midSq += mid * mid;
    highSq += high * high;
    count++;
  }

  const rms = count > 0 ? Math.sqrt(sq / count) : 0;
  // Slightly weight high frequencies since hi-hats carry less raw RMS than sub kicks
  const lowScore = lowSq;
  const midScore = midSq * 1.15;
  const highScore = highSq * 1.9;

  const dominantBand: SliceDominantBand =
    lowScore >= midScore && lowScore >= highScore
      ? 'low'
      : highScore >= midScore
        ? 'high'
        : 'mid';

  return { peak, rms, dominantBand };
}

/**
 * Builds slices from a sorted array of split boundary timestamps (in seconds).
 */
export function buildSlicesFromSplitPoints(
  mono: Float32Array,
  sampleRate: number,
  splitPointsSec: number[]
): AudioSlice[] {
  const durationSec = sampleRate > 0 ? mono.length / sampleRate : 0;
  if (durationSec <= 0.01) return [];

  const cleaned = Array.from(
    new Set(
      splitPointsSec
        .filter((t) => Number.isFinite(t) && t > 0.03 && t < durationSec - 0.03)
        .map((t) => Number(t.toFixed(4)))
    )
  ).sort((a, b) => a - b);

  const boundaries = [0, ...cleaned, durationSec];
  const slices: AudioSlice[] = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const startSec = boundaries[i];
    const endSec = boundaries[i + 1];
    if (endSec - startSec < 0.02) continue;

    const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
    const endIdx = Math.min(mono.length, Math.floor(endSec * sampleRate));
    const stats = classifySliceBand(mono, sampleRate, startIdx, endIdx);

    slices.push({
      id: `slice-${i + 1}-${Math.round(startSec * 1000)}`,
      index: slices.length + 1,
      startSec,
      endSec,
      durationSec: endSec - startSec,
      peakLinear: stats.peak,
      rmsLinear: stats.rms,
      dominantBand: stats.dominantBand,
    });
  }

  return slices;
}

/**
 * Adaptive transient detector returning split timestamps and analyzed slices.
 */
export function detectTransientSlices(
  mono: Float32Array,
  sampleRate: number,
  sensitivity = 55, // 10..95 (higher = more slices)
  minGapMs = 140
): { splitPoints: number[]; slices: AudioSlice[] } {
  const { envelope, frameRate } = computeOnsetEnvelope(mono, sampleRate);
  const durationSec = sampleRate > 0 ? mono.length / sampleRate : 0;

  if (envelope.length < 4 || durationSec <= 0.05) {
    return {
      splitPoints: [],
      slices: buildSlicesFromSplitPoints(mono, sampleRate, []),
    };
  }

  const clampedSens = Math.max(5, Math.min(98, sensitivity));
  const multiplier = 2.85 - (clampedSens / 100) * 1.95; // ~2.65 (low sens) down to ~0.95 (high sens)
  const minGapFrames = Math.max(2, Math.round((minGapMs / 1000) * frameRate));

  let maxEnv = 0;
  for (let i = 0; i < envelope.length; i++) {
    if (envelope[i] > maxEnv) maxEnv = envelope[i];
  }
  const absFloor = maxEnv * (0.14 - (clampedSens / 100) * 0.1);

  const splitPoints: number[] = [];
  let lastFrame = -minGapFrames;
  const localRadius = 10;

  for (let i = 1; i < envelope.length - 1; i++) {
    if (i - lastFrame < minGapFrames) continue;
    const val = envelope[i];
    if (val < absFloor || val < envelope[i - 1] || val < envelope[i + 1]) continue;

    let localSum = 0;
    let localCount = 0;
    const lo = Math.max(0, i - localRadius);
    const hi = Math.min(envelope.length - 1, i + localRadius);
    for (let j = lo; j <= hi; j++) {
      localSum += envelope[j];
      localCount++;
    }
    const localAvg = localSum / Math.max(1, localCount);

    if (val >= localAvg * multiplier) {
      const timeSec = i / frameRate;
      if (timeSec > 0.08 && timeSec < durationSec - 0.08) {
        splitPoints.push(Number(timeSec.toFixed(4)));
        lastFrame = i;
        if (splitPoints.length >= 63) break;
      }
    }
  }

  return {
    splitPoints,
    slices: buildSlicesFromSplitPoints(mono, sampleRate, splitPoints),
  };
}

/**
 * Equal-interval bar/beat grid slicer.
 */
export function buildEqualGridSlices(
  mono: Float32Array,
  sampleRate: number,
  sliceCount: number
): { splitPoints: number[]; slices: AudioSlice[] } {
  const count = Math.max(2, Math.min(32, Math.floor(sliceCount)));
  const durationSec = sampleRate > 0 ? mono.length / sampleRate : 0;
  const splitPoints: number[] = [];
  for (let i = 1; i < count; i++) {
    splitPoints.push(Number(((durationSec * i) / count).toFixed(4)));
  }
  return {
    splitPoints,
    slices: buildSlicesFromSplitPoints(mono, sampleRate, splitPoints),
  };
}

/**
 * Extracts a zero-crossing / micro-faded stereo slice from source PCM channels.
 */
export function extractAudioSliceChannels(
  left: Float32Array,
  right: Float32Array | undefined,
  sampleRate: number,
  startSec: number,
  endSec: number
): { left: Float32Array; right: Float32Array } {
  const srcRight = right && right.length === left.length ? right : left;
  const startIdx = Math.max(0, Math.min(left.length - 1, Math.floor(startSec * sampleRate)));
  const endIdx = Math.max(startIdx + 1, Math.min(left.length, Math.floor(endSec * sampleRate)));
  const length = endIdx - startIdx;

  const outL = new Float32Array(length);
  const outR = new Float32Array(length);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.004), Math.floor(length / 4));

  for (let i = 0; i < length; i++) {
    let gain = 1;
    if (fadeSamples > 0 && i < fadeSamples) {
      gain = i / fadeSamples;
    } else if (fadeSamples > 0 && i >= length - fadeSamples) {
      gain = (length - 1 - i) / fadeSamples;
    }
    outL[i] = gain === 0 ? 0 : left[startIdx + i] * gain;
    outR[i] = gain === 0 ? 0 : srcRight[startIdx + i] * gain;
  }

  return { left: outL, right: outR };
}

/**
 * Normalizes stereo PCM channels to a target peak level in dBFS (default -0.5 dBFS)
 * while preserving stereo balance.
 */
export function normalizeAudioChannels(
  left: Float32Array,
  right: Float32Array | undefined,
  targetDb = -0.5
): { left: Float32Array; right: Float32Array; gainAppliedDb: number } {
  const srcR = right && right.length === left.length ? right : left;
  const outL = new Float32Array(left.length);
  const outR = new Float32Array(srcR.length);

  let peak = 0;
  for (let i = 0; i < left.length; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(srcR[i]);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }

  if (peak <= 1e-6) {
    outL.set(left);
    outR.set(srcR);
    return { left: outL, right: outR, gainAppliedDb: 0 };
  }

  const targetLinear = Math.pow(10, Math.min(0, targetDb) / 20);
  const scale = targetLinear / peak;

  for (let i = 0; i < left.length; i++) {
    outL[i] = Math.max(-1, Math.min(1, left[i] * scale));
    outR[i] = Math.max(-1, Math.min(1, srcR[i] * scale));
  }

  return {
    left: outL,
    right: outR,
    gainAppliedDb: Number((20 * Math.log10(scale)).toFixed(1)),
  };
}

/**
 * Reverses stereo PCM channels in time for reverse risers, cymbals, and chops.
 */
export function reverseAudioChannels(
  left: Float32Array,
  right: Float32Array | undefined
): { left: Float32Array; right: Float32Array } {
  const srcR = right && right.length === left.length ? right : left;
  const len = left.length;
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const revIdx = len - 1 - i;
    outL[i] = left[revIdx];
    outR[i] = srcR[revIdx];
  }
  return { left: outL, right: outR };
}

/**
 * Applies smooth half-cosine fade-in and fade-out envelopes to stereo PCM channels.
 */
export function applyEdgeFades(
  left: Float32Array,
  right: Float32Array | undefined,
  sampleRate: number,
  fadeInSec = 0.03,
  fadeOutSec = 0.05
): { left: Float32Array; right: Float32Array } {
  const srcR = right && right.length === left.length ? right : left;
  const len = left.length;
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  const fadeInSamples = Math.min(Math.floor(len / 2), Math.max(0, Math.floor(fadeInSec * sampleRate)));
  const fadeOutSamples = Math.min(Math.floor(len / 2), Math.max(0, Math.floor(fadeOutSec * sampleRate)));

  for (let i = 0; i < len; i++) {
    let gain = 1;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      gain *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeInSamples);
    }
    if (fadeOutSamples > 0 && i >= len - fadeOutSamples) {
      const rem = len - 1 - i;
      gain *= 0.5 - 0.5 * Math.cos((Math.PI * rem) / fadeOutSamples);
    }
    outL[i] = gain === 0 ? 0 : left[i] * gain;
    outR[i] = gain === 0 ? 0 : srcR[i] * gain;
  }

  return { left: outL, right: outR };
}

/**
 * Builds a clean JSON studio analysis report for DAW notes, archiving, or external tools.
 */
export function buildAnalysisReportJson(
  sourceName: string,
  analysis: AudioAnalysisResult,
  sliceCount: number,
  stemCount: number
): string {
  return JSON.stringify(
    {
      source: sourceName,
      generatedAt: new Date().toISOString(),
      format: {
        durationSec: Number(analysis.durationSec.toFixed(3)),
        sampleRateHz: analysis.sampleRate,
        channels: analysis.channels,
      },
      musical: {
        estimatedBpm: analysis.estimatedBpm,
        bpmConfidencePercent: analysis.bpmConfidence,
        key: `${analysis.detectedKey} ${analysis.detectedScale === 'major' ? 'Major' : 'Minor'}`,
        keyConfidencePercent: analysis.keyConfidence,
      },
      dynamics: {
        peakDbFS: analysis.peakDb,
        rmsDbFS: analysis.rmsDb,
        crestFactorDb: analysis.crestFactorDb,
        stereoWidthPercent: analysis.stereoWidthPercent,
        stereoCorrelation: analysis.stereoCorrelation,
        spectralCentroidHz: analysis.spectralCentroidHz,
        zeroCrossingRatePerSec: analysis.zeroCrossingRate,
      },
      spectralBalance: analysis.bandEnergies.map((b) => ({
        band: b.label,
        range: b.rangeLabel,
        relativeDb: b.db,
        levelPercent: b.percent,
      })),
      chromaProfile: analysis.chromaProfile,
      splitter: {
        sliceCount,
        stemsGenerated: stemCount,
      },
    },
    null,
    2
  );
}

/**
 * Extracts a playable multi-track Cadence step pattern from analyzed audio by measuring
 * 4-band transient energy across a detected bar at the estimated BPM.
 */
export function extractRhythmFromAudio(
  mono: Float32Array,
  sampleRate: number,
  bpm: number,
  timeSignature: TimeSignatureId = '4/4'
): TrackState[] {
  const spec = TIME_SIGNATURES[timeSignature];
  const steps = spec.steps;
  const tracks = createEmptyTracks(steps);
  const safeBpm = Math.max(60, Math.min(200, bpm || 120));
  const stepSec = 60 / safeBpm / spec.stepsPerBeat;
  const barSec = stepSec * steps;

  if (mono.length < Math.floor(sampleRate * 0.25)) {
    return tracks;
  }

  // Average energy across up to 4 bars for steady groove extraction
  const barsAvailable = Math.max(1, Math.min(4, Math.floor(mono.length / sampleRate / barSec) || 1));

  const lowBins = new Float32Array(steps);
  const lowMidBins = new Float32Array(steps);
  const midBins = new Float32Array(steps);
  const highBins = new Float32Array(steps);

  const aLow = Math.min(0.95, (2 * Math.PI * 150) / (sampleRate + 2 * Math.PI * 150));
  const aLowMid = Math.min(0.95, (2 * Math.PI * 950) / (sampleRate + 2 * Math.PI * 950));
  const aMid = Math.min(0.95, (2 * Math.PI * 3600) / (sampleRate + 2 * Math.PI * 3600));

  for (let b = 0; b < barsAvailable; b++) {
    for (let s = 0; s < steps; s++) {
      const startSec = b * barSec + s * stepSec;
      const startIdx = Math.floor(startSec * sampleRate);
      // Focus on the transient attack window (first 45% of the step)
      const attackLen = Math.max(
        64,
        Math.min(Math.floor(stepSec * 0.48 * sampleRate), mono.length - startIdx)
      );
      if (startIdx >= mono.length || attackLen < 32) continue;

      let lp1 = 0;
      let lp2 = 0;
      let lp3 = 0;
      let eLow = 0;
      let eLowMid = 0;
      let eMid = 0;
      let eHigh = 0;

      for (let i = 0; i < attackLen; i++) {
        const x = mono[startIdx + i];
        lp1 += aLow * (x - lp1);
        lp2 += aLowMid * (x - lp2);
        lp3 += aMid * (x - lp3);
        const bLow = lp1;
        const bLowMid = lp2 - lp1;
        const bMid = lp3 - lp2;
        const bHigh = x - lp3;
        eLow += bLow * bLow;
        eLowMid += bLowMid * bLowMid;
        eMid += bMid * bMid;
        eHigh += bHigh * bHigh;
      }

      lowBins[s] += Math.sqrt(eLow / attackLen) / barsAvailable;
      lowMidBins[s] += Math.sqrt(eLowMid / attackLen) / barsAvailable;
      midBins[s] += Math.sqrt(eMid / attackLen) / barsAvailable;
      highBins[s] += Math.sqrt(eHigh / attackLen) / barsAvailable;
    }
  }

  const quantizeBand = (
    bins: Float32Array,
    ghostRatio: number,
    hitRatio: number,
    accentRatio: number
  ): StepVelocity[] => {
    const maxVal = Math.max(...bins, 1e-6);
    const out: StepVelocity[] = new Array(steps).fill(0);
    for (let s = 0; s < steps; s++) {
      const norm = bins[s] / maxVal;
      const prev = s > 0 ? bins[s - 1] / maxVal : 0;
      // Emphasize actual attacks over decaying sustain tails
      const attackBoost = norm > prev * 1.12 ? 1.08 : 0.86;
      const eff = norm * attackBoost;
      if (eff >= accentRatio) out[s] = 3;
      else if (eff >= hitRatio) out[s] = 2;
      else if (eff >= ghostRatio) out[s] = 1;
      else out[s] = 0;
    }
    return out;
  };

  const kickSteps = quantizeBand(lowBins, 0.42, 0.58, 0.84);
  const snareSteps = quantizeBand(lowMidBins, 0.48, 0.65, 0.88);
  const hatSteps = quantizeBand(highBins, 0.28, 0.48, 0.82);
  const percSteps = quantizeBand(midBins, 0.56, 0.74, 0.92);

  // Assign extracted rhythms cleanly across the 8 Cadence tracks
  for (const track of tracks) {
    if (track.id === 'kick') {
      track.steps = kickSteps;
    } else if (track.id === 'snare') {
      track.steps = snareSteps.map((v, i) => (kickSteps[i] === 3 && v < 3 ? 0 : v)) as StepVelocity[];
    } else if (track.id === 'closedHat') {
      track.steps = hatSteps;
    } else if (track.id === 'openHat') {
      track.steps = hatSteps.map((v, i) => (v === 3 && i % 4 === 2 ? 2 : 0)) as StepVelocity[];
    } else if (track.id === 'clap') {
      track.steps = snareSteps.map((v) => (v === 3 ? 2 : 0)) as StepVelocity[];
    } else if (track.id === 'perc') {
      track.steps = percSteps;
    } else if (track.id === 'shaker') {
      const maxH = Math.max(...highBins, 1e-6);
      track.steps = Array.from(highBins, (val, i): StepVelocity =>
        i % 2 === 1 && val / maxH > 0.35 ? 1 : 0
      );
    } else if (track.id === 'accent') {
      const maxM = Math.max(...midBins, 1e-6);
      track.steps = Array.from(midBins, (val, i): StepVelocity =>
        i === 0 || val / maxM > 0.86 ? 2 : 0
      );
    }
  }

  return tracks;
}

/**
 * Splits a stereo AudioBuffer into 4 isolated production stems using cascaded
 * 24dB/oct Linkwitz-Riley style Biquad crossovers + Mid/Side spatial separation
 * inside OfflineAudioContext:
 *  1. Sub & Bass (20 - 240 Hz)
 *  2. Center Drums & Vocals (Mid channel 240 Hz - 4.2 kHz)
 *  3. Stereo Synths & Melodics (Side channel + wide harmonic band 220 Hz - 6.8 kHz)
 *  4. Hats, Transients & Air (4.2 kHz - 20 kHz)
 */
export async function splitAudioIntoStemsWebAudio(
  source: AudioBuffer,
  options: StemSplitOptions = {}
): Promise<SplitStemItem[]> {
  const lowCrossHz = Math.max(100, Math.min(450, Math.round(options.lowCrossHz ?? 240)));
  const highCrossHz = Math.max(2200, Math.min(9000, Math.round(options.highCrossHz ?? 4200)));
  const sampleRate = source.sampleRate;
  const length = source.length;
  const srcL = source.getChannelData(0);
  const srcR = source.numberOfChannels > 1 ? source.getChannelData(1) : srcL;

  const renderFiltered = async (
    inputBuffer: AudioBuffer,
    filters: Array<{ type: BiquadFilterType; freq: number; q?: number }>
  ): Promise<AudioBuffer> => {
    const offline = new OfflineAudioContext(2, length, sampleRate);
    const node = offline.createBufferSource();
    node.buffer = inputBuffer;

    let cursor: AudioNode = node;
    for (const f of filters) {
      const bq = offline.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.value = f.freq;
      bq.Q.value = f.q ?? 0.707;
      cursor.connect(bq);
      cursor = bq;
    }
    cursor.connect(offline.destination);
    node.start(0);
    return offline.startRendering();
  };

  // Pre-build Mid (center) and Side (stereo width) source AudioBuffers
  const midCtx = new OfflineAudioContext(2, length, sampleRate);
  const midBuf = midCtx.createBuffer(2, length, sampleRate);
  const sideBuf = midCtx.createBuffer(2, length, sampleRate);
  const midL = midBuf.getChannelData(0);
  const midR = midBuf.getChannelData(1);
  const sideL = sideBuf.getChannelData(0);
  const sideR = sideBuf.getChannelData(1);

  let sideEnergy = 0;
  for (let i = 0; i < length; i++) {
    const m = (srcL[i] + srcR[i]) * 0.5;
    const s = (srcL[i] - srcR[i]) * 0.5;
    midL[i] = m;
    midR[i] = m;
    sideL[i] = s;
    sideR[i] = -s;
    sideEnergy += s * s;
  }

  // If input is pure mono (zero side energy), use upper-mid harmonic band for Melodics stem
  const isPureMono = Math.sqrt(sideEnergy / Math.max(1, length)) < 0.002;
  const melodicSource = isPureMono ? source : sideBuf;
  const highLabel = `${(highCrossHz / 1000).toFixed(1)} kHz`;

  const [bassBuf, centerBuf, melodicsBuf, airBuf] = await Promise.all([
    // 1. Sub & Bass: cascaded 24dB/oct lowpass @ lowCrossHz
    renderFiltered(source, [
      { type: 'lowpass', freq: lowCrossHz, q: 0.707 },
      { type: 'lowpass', freq: lowCrossHz, q: 0.707 },
    ]),
    // 2. Center Drums & Vocals: Mid channel bandpass lowCrossHz - highCrossHz
    renderFiltered(midBuf, [
      { type: 'highpass', freq: lowCrossHz, q: 0.707 },
      { type: 'highpass', freq: lowCrossHz, q: 0.707 },
      { type: 'lowpass', freq: highCrossHz, q: 0.707 },
      { type: 'lowpass', freq: highCrossHz, q: 0.707 },
    ]),
    // 3. Stereo Synths & Melodics: Side channel (or harmonic mid-high on mono)
    renderFiltered(
      melodicSource,
      isPureMono
        ? [
            { type: 'highpass', freq: Math.max(380, lowCrossHz * 2), q: 0.85 },
            { type: 'lowpass', freq: Math.min(6800, highCrossHz * 1.15), q: 0.85 },
          ]
        : [
            { type: 'highpass', freq: Math.max(140, Math.round(lowCrossHz * 0.85)), q: 0.707 },
            { type: 'lowpass', freq: Math.min(9500, Math.round(highCrossHz * 1.5)), q: 0.707 },
          ]
    ),
    // 4. Hats, Transients & Air: cascaded 24dB/oct highpass @ highCrossHz
    renderFiltered(source, [
      { type: 'highpass', freq: highCrossHz, q: 0.707 },
      { type: 'highpass', freq: highCrossHz, q: 0.707 },
    ]),
  ]);

  const specs: Array<{
    id: SplitStemId;
    name: string;
    subtitle: string;
    bandSpec: string;
    accentHex: string;
    buffer: AudioBuffer;
  }> = [
    {
      id: 'bass',
      name: 'Sub & Bass',
      subtitle: 'Kick sub weight, 808s & low foundation',
      bandSpec: `20 – ${lowCrossHz} Hz · 24dB/oct LP`,
      accentHex: '#22D3EE',
      buffer: bassBuf,
    },
    {
      id: 'drumsVocals',
      name: 'Center Drums & Vocals',
      subtitle: 'Mono-centered punch, snare body & lead voice',
      bandSpec: `Mid · ${lowCrossHz} Hz – ${highLabel}`,
      accentHex: '#F43F5E',
      buffer: centerBuf,
    },
    {
      id: 'melodics',
      name: 'Stereo Synths & Melodics',
      subtitle: isPureMono
        ? 'Harmonic mid-band chords & melodic body'
        : 'Wide stereo pads, chords, guitars & FX',
      bandSpec: isPureMono
        ? `${Math.max(380, lowCrossHz * 2)} Hz – ${(Math.min(6800, highCrossHz * 1.15) / 1000).toFixed(1)} kHz`
        : `Side · ${Math.max(140, Math.round(lowCrossHz * 0.85))} Hz – ${(Math.min(9500, Math.round(highCrossHz * 1.5)) / 1000).toFixed(1)} kHz`,
      accentHex: '#A855F7',
      buffer: melodicsBuf,
    },
    {
      id: 'hatsAir',
      name: 'Hats, Transients & Air',
      subtitle: 'Hi-hats, shakers, cymbal shimmer & top air',
      bandSpec: `${highLabel} – 20 kHz · 24dB/oct HP`,
      accentHex: '#34D399',
      buffer: airBuf,
    },
  ];

  return specs.map((sp) => {
    const chL = sp.buffer.getChannelData(0);
    const chR = sp.buffer.numberOfChannels > 1 ? sp.buffer.getChannelData(1) : chL;
    // Side-extracted stereo stem has chR = -chL, so summing L+R cancels to zero; meter chL directly
    const meterSignal = sp.id === 'melodics' && !isPureMono ? chL : mixToMono(chL, chR);
    let peak = 0;
    let sq = 0;
    const stride = Math.max(1, Math.floor(meterSignal.length / 24000));
    let n = 0;
    for (let i = 0; i < meterSignal.length; i += stride) {
      const v = meterSignal[i];
      const av = Math.abs(v);
      if (av > peak) peak = av;
      sq += v * v;
      n++;
    }
    const rms = n > 0 ? Math.sqrt(sq / n) : 0;

    return {
      id: sp.id,
      name: sp.name,
      subtitle: sp.subtitle,
      bandSpec: sp.bandSpec,
      accentHex: sp.accentHex,
      rmsDb: Number(linearToDb(rms).toFixed(1)),
      peakDb: Number(linearToDb(peak).toFixed(1)),
      peaks: computeWaveformPeaks(meterSignal, 120),
      buffer: sp.buffer,
    };
  });
}

/**
 * Generates a rich stereo 124 BPM C-minor 4-bar studio demo loop (kick, snare,
 * crisp hi-hats, sub bass, and wide stereo synth chords) for instant zero-upload testing.
 */
export async function synthesizeStudioDemoBuffer(
  sampleRate = 44100
): Promise<AudioBuffer> {
  const bpm = 124;
  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4;
  const totalSteps = 32; // 2 bars of 16th notes
  const durationSec = totalSteps * stepSec + 0.15;
  const length = Math.ceil(durationSec * sampleRate);

  const offline = new OfflineAudioContext(2, length, sampleRate);

  // Shared white noise buffer
  const noiseBuf = offline.createBuffer(1, sampleRate, sampleRate);
  const nd = noiseBuf.getChannelData(0);
  let seed = 0x1337c0de;
  for (let i = 0; i < nd.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    nd[i] = (seed / 0xffffffff) * 2 - 1;
  }

  // C Minor chord progression (Cm7 -> Abmaj7)
  const chordHzA = [261.63, 311.13, 392.0, 466.16];
  const chordHzB = [207.65, 261.63, 311.13, 392.0];

  for (let bar = 0; bar < 2; bar++) {
    const chord = bar === 0 ? chordHzA : chordHzB;
    const barStart = bar * 16 * stepSec + 0.01;

    // Wide stereo synth pad/chord
    chord.forEach((hz, idx) => {
      const osc = offline.createOscillator();
      const filter = offline.createBiquadFilter();
      const pan = offline.createStereoPanner();
      const gain = offline.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, barStart);
      osc.detune.setValueAtTime((idx - 1.5) * 9, barStart);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, barStart);
      filter.Q.value = 1.4;

      pan.pan.setValueAtTime(idx % 2 === 0 ? -0.68 : 0.68, barStart);

      gain.gain.setValueAtTime(0.0001, barStart);
      gain.gain.linearRampToValueAtTime(0.075, barStart + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, barStart + 15.5 * stepSec);

      osc.connect(filter);
      filter.connect(pan);
      pan.connect(gain);
      gain.connect(offline.destination);
      osc.start(barStart);
      osc.stop(barStart + 16 * stepSec);
    });
  }

  for (let s = 0; s < totalSteps; s++) {
    const t = s * stepSec + 0.01;
    const stepInBar = s % 16;

    // 4-on-the-floor punchy kick + syncopated ghost
    if (stepInBar % 4 === 0 || (s === 14)) {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.065);
      gain.gain.setValueAtTime(stepInBar % 4 === 0 ? 0.62 : 0.34, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    }

    // Sub bassline (C2 / G1 / Ab1)
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      const subHz = s < 16 ? (stepInBar === 10 ? 98.0 : 65.41) : 51.91;
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(subHz, t);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 2.6);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(t);
      osc.stop(t + stepSec * 2.8);
    }

    // Center snare on 2 & 4
    if (stepInBar === 4 || stepInBar === 12) {
      const tone = offline.createOscillator();
      const toneGain = offline.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(210, t);
      tone.frequency.exponentialRampToValueAtTime(125, t + 0.07);
      toneGain.gain.setValueAtTime(0.28, t);
      toneGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      tone.connect(toneGain);
      toneGain.connect(offline.destination);
      tone.start(t);
      tone.stop(t + 0.14);

      const noise = offline.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = offline.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850;
      bp.Q.value = 0.9;
      const ng = offline.createGain();
      ng.gain.setValueAtTime(0.32, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(offline.destination);
      noise.start(t);
      noise.stop(t + 0.18);
    }

    // Crisp 16th hi-hats
    if (stepInBar % 2 === 0 || stepInBar === 7 || stepInBar === 15) {
      const isOpen = stepInBar === 10;
      const noise = offline.createBufferSource();
      noise.buffer = noiseBuf;
      const hp = offline.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6800;
      const pan = offline.createStereoPanner();
      pan.pan.value = stepInBar % 4 === 2 ? 0.3 : -0.25;
      const ng = offline.createGain();
      ng.gain.setValueAtTime(isOpen ? 0.2 : 0.13, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + (isOpen ? 0.18 : 0.055));
      noise.connect(hp);
      hp.connect(pan);
      pan.connect(ng);
      ng.connect(offline.destination);
      noise.start(t);
      noise.stop(t + (isOpen ? 0.2 : 0.07));
    }
  }

  return offline.startRendering();
}

export function mapScaleToStudioScale(scale: 'major' | 'minor'): MusicalScaleId {
  return scale === 'major' ? 'major' : 'minor';
}

import {
  DrumKitId,
  GenerationAlgorithm,
  GeneratorConfig,
  PatternMetrics,
  PhraseMode,
  RhythmPattern,
  RhythmStyle,
  SoundFxConfig,
  StepProbability,
  StepRatchet,
  StepVelocity,
  SurpriseResult,
  TimeSignatureId,
  TimeSignatureSpec,
  TrackId,
  TrackState,
  VariationBank,
} from './types';

export const TIME_SIGNATURES: Record<TimeSignatureId, TimeSignatureSpec> = {
  '4/4': {
    id: '4/4',
    label: '4/4',
    steps: 16,
    beatsPerBar: 4,
    stepsPerBeat: 4,
    subdivisionLabel: '16th notes',
  },
  '3/4': {
    id: '3/4',
    label: '3/4',
    steps: 12,
    beatsPerBar: 3,
    stepsPerBeat: 4,
    subdivisionLabel: '16th notes',
  },
  '6/8': {
    id: '6/8',
    label: '6/8',
    steps: 12,
    beatsPerBar: 2,
    stepsPerBeat: 6,
    subdivisionLabel: 'Compound 16th',
  },
  '5/4': {
    id: '5/4',
    label: '5/4',
    steps: 10,
    beatsPerBar: 5,
    stepsPerBeat: 2,
    subdivisionLabel: '8th notes',
  },
  '7/8': {
    id: '7/8',
    label: '7/8',
    steps: 14,
    beatsPerBar: 7,
    stepsPerBeat: 2,
    subdivisionLabel: '16th notes',
  },
  '9/8': {
    id: '9/8',
    label: '9/8',
    steps: 18,
    beatsPerBar: 3,
    stepsPerBeat: 6,
    subdivisionLabel: 'Aksak 16th',
  },
  '11/8': {
    id: '11/8',
    label: '11/8',
    steps: 11,
    beatsPerBar: 11,
    stepsPerBeat: 1,
    subdivisionLabel: '8th pulses',
  },
  '12/8': {
    id: '12/8',
    label: '12/8',
    steps: 12,
    beatsPerBar: 4,
    stepsPerBeat: 3,
    subdivisionLabel: 'Triplet 8th',
  },
};

export const DRUM_KITS: Array<{ id: DrumKitId; label: string }> = [
  { id: 'analog', label: 'Analog 808' },
  { id: 'acoustic', label: 'Acoustic Studio' },
  { id: 'modular', label: 'Modular FM' },
  { id: 'lofi', label: 'Lo-Fi Dusty' },
  { id: 'world', label: 'World Percussion' },
  { id: 'industrial', label: 'Industrial Techno' },
  { id: 'glitch', label: 'IDM / Glitch' },
  { id: 'dub', label: 'Dub / Reggae' },
];

export const KIT_LABEL_MAP: Record<DrumKitId, string> = Object.fromEntries(
  DRUM_KITS.map((k) => [k.id, k.label])
) as Record<DrumKitId, string>;

export const TRACK_METADATA: Array<{
  id: TrackId;
  name: string;
  shortName: string;
  midiNote: number;
  defaultVolume: number;
}> = [
  { id: 'kick', name: 'Kick', shortName: 'BD', midiNote: 36, defaultVolume: 0.92 },
  { id: 'snare', name: 'Snare', shortName: 'SD', midiNote: 38, defaultVolume: 0.85 },
  { id: 'closedHat', name: 'Closed Hat', shortName: 'CH', midiNote: 42, defaultVolume: 0.72 },
  { id: 'openHat', name: 'Open Hat', shortName: 'OH', midiNote: 46, defaultVolume: 0.66 },
  { id: 'clap', name: 'Clap / Rim', shortName: 'CP', midiNote: 39, defaultVolume: 0.76 },
  { id: 'perc', name: 'Perc / Tom', shortName: 'PC', midiNote: 45, defaultVolume: 0.78 },
  { id: 'shaker', name: 'Shaker', shortName: 'SH', midiNote: 70, defaultVolume: 0.62 },
  { id: 'accent', name: 'Cowbell', shortName: 'CB', midiNote: 56, defaultVolume: 0.68 },
];

export const DEFAULT_GENERATOR_CONFIG: GeneratorConfig = {
  algorithm: 'groove',
  style: 'balanced',
  density: 55,
  syncopation: 42,
  complexity: 48,
  humanize: 18,
};

export const DEFAULT_SOUND_FX: SoundFxConfig = {
  pitchSemitones: 0,
  filterCutoff: 100,
  delaySend: 0,
  reverbSend: 18,
  drive: 0,
  stereoWidth: 100,
};

export const DEFAULT_TRACK_PAN: Record<TrackId, number> = {
  kick: 0,
  snare: -0.05,
  closedHat: -0.26,
  openHat: -0.32,
  clap: 0.18,
  perc: 0.28,
  shaker: 0.36,
  accent: -0.22,
};

export function normalizeFx(fx?: Partial<SoundFxConfig>): SoundFxConfig {
  return {
    pitchSemitones: Math.max(-12, Math.min(12, Math.round(fx?.pitchSemitones ?? 0))),
    filterCutoff: Math.max(15, Math.min(100, Math.round(fx?.filterCutoff ?? 100))),
    delaySend: Math.max(0, Math.min(75, Math.round(fx?.delaySend ?? 0))),
    reverbSend: Math.max(0, Math.min(75, Math.round(fx?.reverbSend ?? 18))),
    drive: Math.max(0, Math.min(100, Math.round(fx?.drive ?? 0))),
    stereoWidth: Math.max(0, Math.min(150, Math.round(fx?.stereoWidth ?? 100))),
  };
}

/**
 * Deterministic PRNG (Mulberry32) so tests and reproducible seeds work cleanly.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Bjorklund's algorithm for Euclidean rhythms E(pulses, steps).
 */
export function generateEuclideanSteps(
  pulses: number,
  steps: number,
  rotation = 0
): boolean[] {
  if (steps <= 0) return [];
  const clampedPulses = Math.max(0, Math.min(Math.round(pulses), steps));
  if (clampedPulses === 0) return Array(steps).fill(false);
  if (clampedPulses === steps) return Array(steps).fill(true);

  let pattern: number[][] = [];
  let remainder: number[][] = [];

  for (let i = 0; i < clampedPulses; i++) {
    pattern.push([1]);
  }
  for (let i = 0; i < steps - clampedPulses; i++) {
    remainder.push([0]);
  }

  while (remainder.length > 1) {
    const nextPattern: number[][] = [];
    const minLen = Math.min(pattern.length, remainder.length);

    for (let i = 0; i < minLen; i++) {
      nextPattern.push([...pattern[i], ...remainder[i]]);
    }

    const leftoverPattern = pattern.slice(minLen);
    const leftoverRemainder = remainder.slice(minLen);

    pattern = nextPattern;
    remainder = leftoverPattern.length > 0 ? leftoverPattern : leftoverRemainder;
  }

  const flat = [...pattern, ...remainder].flat().map((v) => v === 1);
  return rotateArray(flat, rotation);
}

export function rotateArray<T>(items: T[], offset: number): T[] {
  const n = items.length;
  if (n === 0) return [];
  const shift = ((offset % n) + n) % n;
  if (shift === 0) return [...items];
  return [...items.slice(n - shift), ...items.slice(0, n - shift)];
}

export function createEmptyTracks(stepCount: number): TrackState[] {
  return TRACK_METADATA.map((meta) => ({
    id: meta.id,
    name: meta.name,
    shortName: meta.shortName,
    midiNote: meta.midiNote,
    steps: Array<StepVelocity>(stepCount).fill(0),
    length: stepCount,
    ratchets: Array<StepRatchet>(stepCount).fill(1),
    probabilities: Array<StepProbability>(stepCount).fill(100),
    muted: false,
    solo: false,
    locked: false,
    volume: meta.defaultVolume,
  }));
}

/**
 * Normalizes any track array (including legacy 6-track or pre-polymeter patterns) to the full 8-voice layout.
 */
export function normalizeTracks(
  tracks: TrackState[],
  timeSignature: TimeSignatureId
): TrackState[] {
  const targetSteps = TIME_SIGNATURES[timeSignature].steps;
  const byId = new Map(tracks.map((t) => [t.id, t]));

  return TRACK_METADATA.map((meta) => {
    const existing = byId.get(meta.id);
    const nextSteps: StepVelocity[] = Array(targetSteps).fill(0);
    const nextRatchets: StepRatchet[] = Array(targetSteps).fill(1);
    const nextProbs: StepProbability[] = Array(targetSteps).fill(100);
    const nextStepNotes: number[] = Array(targetSteps).fill(-1);
    const defaultPan = DEFAULT_TRACK_PAN[meta.id] ?? 0;
    const defaultReverb = meta.id === 'kick' ? 12 : 65;
    const defaultDelay = meta.id === 'kick' ? 0 : 45;

    if (existing) {
      const prevLen = existing.steps?.length ?? targetSteps;
      const rawLength =
        typeof existing.length === 'number' && existing.length >= 2
          ? existing.length === prevLen
            ? targetSteps
            : Math.min(targetSteps, Math.max(2, Math.round(existing.length)))
          : targetSteps;

      for (let i = 0; i < targetSteps; i++) {
        const val = existing.steps?.[i];
        nextSteps[i] = val === 1 || val === 2 || val === 3 ? val : 0;

        const rat = existing.ratchets?.[i];
        nextRatchets[i] = rat === 2 || rat === 3 ? rat : 1;

        const prob = existing.probabilities?.[i];
        nextProbs[i] = prob === 25 || prob === 50 || prob === 75 ? prob : 100;

        const deg = existing.stepNotes?.[i];
        nextStepNotes[i] =
          typeof deg === 'number' && Number.isFinite(deg) && deg >= 0 && deg <= 7
            ? Math.round(deg)
            : -1;
      }

      const pan =
        typeof existing.pan === 'number' && Number.isFinite(existing.pan)
          ? Math.max(-1, Math.min(1, existing.pan))
          : defaultPan;
      const tuneSemitones =
        typeof existing.tuneSemitones === 'number' && Number.isFinite(existing.tuneSemitones)
          ? Math.max(-12, Math.min(12, Math.round(existing.tuneSemitones)))
          : 0;
      const tone =
        typeof existing.tone === 'number' && Number.isFinite(existing.tone)
          ? Math.max(-100, Math.min(100, Math.round(existing.tone)))
          : 0;
      const reverbSend =
        typeof existing.reverbSend === 'number' && Number.isFinite(existing.reverbSend)
          ? Math.max(0, Math.min(100, Math.round(existing.reverbSend)))
          : defaultReverb;
      const delaySend =
        typeof existing.delaySend === 'number' && Number.isFinite(existing.delaySend)
          ? Math.max(0, Math.min(100, Math.round(existing.delaySend)))
          : defaultDelay;

      return {
        ...existing,
        name: meta.name,
        shortName: meta.shortName,
        midiNote: meta.midiNote,
        instrumentId: existing.instrumentId,
        steps: nextSteps,
        length: rawLength,
        ratchets: nextRatchets,
        probabilities: nextProbs,
        stepNotes: nextStepNotes,
        pan,
        tuneSemitones,
        tone,
        reverbSend,
        delaySend,
      };
    }
    return {
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      midiNote: meta.midiNote,
      steps: nextSteps,
      length: targetSteps,
      ratchets: nextRatchets,
      probabilities: nextProbs,
      stepNotes: nextStepNotes,
      muted: false,
      solo: false,
      locked: false,
      volume: meta.defaultVolume,
      pan: defaultPan,
      tuneSemitones: 0,
      tone: 0,
      reverbSend: defaultReverb,
      delaySend: defaultDelay,
    };
  });
}

export function resizeTracksForTimeSignature(
  tracks: TrackState[],
  targetTimeSignature: TimeSignatureId
): TrackState[] {
  return normalizeTracks(tracks, targetTimeSignature);
}

export function syncAllTrackLengths(
  tracks: TrackState[],
  timeSignature: TimeSignatureId
): TrackState[] {
  const target = TIME_SIGNATURES[timeSignature].steps;
  return tracks.map((t) => ({ ...t, length: target }));
}

export function randomizePolymeterLengths(
  tracks: TrackState[],
  timeSignature: TimeSignatureId,
  rng: () => number = Math.random
): TrackState[] {
  const maxSteps = TIME_SIGNATURES[timeSignature].steps;
  const candidatePool = [5, 6, 7, 9, 10, 11, 12, 13, 14, 15].filter((n) => n < maxSteps && n >= 4);
  if (candidatePool.length === 0) return tracks;

  return tracks.map((tr) => {
    if (tr.locked) return tr;
    // Keep kick anchored most of the time so the polymeter grooves against a steady floor
    if (tr.id === 'kick') {
      return { ...tr, length: maxSteps };
    }
    if (tr.id === 'snare' && rng() < 0.65) {
      return { ...tr, length: maxSteps };
    }
    const chosen = candidatePool[Math.floor(rng() * candidatePool.length)];
    return { ...tr, length: chosen };
  });
}

export function resolveActiveBankForBar(
  phraseMode: PhraseMode,
  barIndex: number
): VariationBank {
  if (phraseMode === 'loopB') return 'B';
  if (phraseMode === 'ab') return barIndex % 2 === 0 ? 'A' : 'B';
  if (phraseMode === 'aaab') return barIndex % 4 === 3 ? 'B' : 'A';
  return 'A';
}

function getBeatRoleWeight(
  trackId: TrackId,
  stepIndex: number,
  spec: TimeSignatureSpec,
  style: RhythmStyle,
  syncopationNorm: number
): number {
  const isDownbeat = stepIndex === 0;
  const isBeatStart =
    spec.stepsPerBeat > 1 ? stepIndex % spec.stepsPerBeat === 0 : stepIndex % 2 === 0;
  const beatNumber = Math.floor(stepIndex / Math.max(1, spec.stepsPerBeat));
  const subStep = stepIndex % Math.max(1, spec.stepsPerBeat);
  const isEighthOffbeat =
    spec.stepsPerBeat >= 4 ? subStep === Math.floor(spec.stepsPerBeat / 2) : subStep === 1;
  const isBackbeat =
    spec.beatsPerBar === 4
      ? isBeatStart && (beatNumber === 1 || beatNumber === 3)
      : spec.beatsPerBar === 3
        ? isBeatStart && beatNumber === 2
        : isBeatStart && beatNumber === Math.floor(spec.beatsPerBar / 2);
  const isHalfTimeSnare = stepIndex === Math.floor(spec.steps / 2);

  let weight = 0.24;

  if (trackId === 'kick') {
    if (style === 'house') {
      weight = isBeatStart ? 0.94 : isEighthOffbeat ? 0.14 + syncopationNorm * 0.22 : 0.08;
    } else if (style === 'reggaeton') {
      weight = isBeatStart ? 0.92 : 0.08 + syncopationNorm * 0.12;
    } else if (style === 'dub') {
      // One-drop reggae emphasizes beat 3 (half-bar) over beat 1
      weight = isHalfTimeSnare ? 0.92 : isDownbeat ? 0.22 : !isBeatStart ? 0.24 : 0.12;
    } else if (style === 'ukg') {
      // 2-step UK Garage: strong beat 1, skipped beat 2, syncopated 16ths before beat 3/4
      weight = isDownbeat
        ? 0.96
        : stepIndex === 7 || stepIndex === 10 || stepIndex === 14
          ? 0.62 + syncopationNorm * 0.22
          : isBackbeat
            ? 0.06
            : 0.14;
    } else if (style === 'dnb') {
      // Jungle / Amen: strong beat 1 + late syncopated kick on 10/11
      weight = isDownbeat
        ? 0.96
        : stepIndex === 10 || stepIndex === 11
          ? 0.78
          : isBackbeat
            ? 0.08
            : 0.18 + syncopationNorm * 0.2;
    } else if (style === 'idm') {
      weight = isDownbeat ? 0.72 : !isBeatStart ? 0.42 + syncopationNorm * 0.36 : 0.22;
    } else if (style === 'trap') {
      weight = isDownbeat
        ? 0.95
        : isHalfTimeSnare
          ? 0.12
          : isEighthOffbeat
            ? 0.44 + syncopationNorm * 0.34
            : 0.2 + syncopationNorm * 0.22;
    } else if (style === 'hiphop') {
      weight = isDownbeat
        ? 0.94
        : isBackbeat
          ? 0.12
          : isEighthOffbeat
            ? 0.45 + syncopationNorm * 0.32
            : 0.24;
    } else if (style === 'funk') {
      weight = isDownbeat ? 0.96 : !isBeatStart ? 0.44 + syncopationNorm * 0.34 : 0.24;
    } else if (style === 'bossa') {
      weight = isDownbeat || stepIndex % 4 === 3 ? 0.78 : isBeatStart ? 0.45 : 0.12;
    } else if (style === 'jazz') {
      weight = isDownbeat ? 0.62 : !isBeatStart ? 0.3 + syncopationNorm * 0.26 : 0.2;
    } else if (style === 'breakbeat') {
      weight = isDownbeat
        ? 0.95
        : isBeatStart
          ? 0.32 - syncopationNorm * 0.12
          : isEighthOffbeat
            ? 0.46 + syncopationNorm * 0.34
            : 0.24 + syncopationNorm * 0.22;
    } else if (style === 'afrolatin') {
      weight = isDownbeat ? 0.68 : isEighthOffbeat ? 0.56 + syncopationNorm * 0.24 : 0.26;
    } else if (style === 'minimal') {
      weight = isDownbeat ? 0.85 : isBeatStart ? 0.36 : 0.12 + syncopationNorm * 0.18;
    } else {
      weight = isDownbeat
        ? 0.92
        : isBeatStart
          ? 0.52 - syncopationNorm * 0.2
          : isEighthOffbeat
            ? 0.28 + syncopationNorm * 0.35
            : 0.16 + syncopationNorm * 0.2;
    }
  } else if (trackId === 'snare') {
    if (style === 'reggaeton') {
      const mod8 = stepIndex % 8;
      weight = mod8 === 3 || mod8 === 6 ? 0.94 : 0.08 + syncopationNorm * 0.14;
    } else if (style === 'dub') {
      weight = isHalfTimeSnare ? 0.92 : !isBeatStart ? 0.24 : 0.08;
    } else if (style === 'ukg') {
      weight = isBackbeat ? 0.88 : stepIndex === 7 || stepIndex === 15 ? 0.42 : 0.1;
    } else if (style === 'dnb') {
      weight = isBackbeat ? 0.96 : stepIndex === 7 || stepIndex === 9 || stepIndex === 15 ? 0.56 : 0.14;
    } else if (style === 'idm') {
      weight = !isBeatStart ? 0.46 + syncopationNorm * 0.34 : 0.22;
    } else if (style === 'trap') {
      weight = isHalfTimeSnare ? 0.96 : !isBeatStart ? 0.16 + syncopationNorm * 0.28 : 0.08;
    } else if (style === 'funk') {
      weight = isBackbeat ? 0.92 : !isBeatStart ? 0.36 + syncopationNorm * 0.32 : 0.1;
    } else if (style === 'jazz') {
      weight = !isBeatStart ? 0.34 + syncopationNorm * 0.36 : 0.18;
    } else if (style === 'bossa') {
      weight = stepIndex % 3 === 2 ? 0.52 : 0.12;
    } else if (style === 'house') {
      weight = isBackbeat ? 0.62 : 0.08 + syncopationNorm * 0.15;
    } else if (style === 'breakbeat' || style === 'hiphop') {
      weight = isBackbeat ? 0.92 : isBeatStart ? 0.1 : 0.22 + syncopationNorm * 0.32;
    } else if (style === 'minimal') {
      weight = isBackbeat ? 0.6 : 0.08 + syncopationNorm * 0.14;
    } else {
      weight = isBackbeat
        ? 0.86
        : isBeatStart
          ? 0.12
          : isEighthOffbeat
            ? 0.22 + syncopationNorm * 0.26
            : 0.14 + syncopationNorm * 0.24;
    }
  } else if (trackId === 'closedHat') {
    if (style === 'trap' || style === 'dnb') {
      weight = 0.78 + (stepIndex % 2 === 1 ? 0.14 : 0);
    } else if (style === 'ukg') {
      weight = isEighthOffbeat ? 0.88 : subStep === 3 ? 0.68 : 0.22;
    } else if (style === 'dub') {
      weight = isEighthOffbeat ? 0.82 : 0.26;
    } else if (style === 'jazz') {
      weight = isBeatStart || stepIndex % 3 === 2 ? 0.82 : 0.18;
    } else if (style === 'house') {
      weight = isEighthOffbeat ? 0.86 : isBeatStart ? 0.34 : 0.48;
    } else if (style === 'minimal') {
      weight = isEighthOffbeat ? 0.48 : 0.2;
    } else {
      weight = isBeatStart || isEighthOffbeat ? 0.72 : 0.38 + syncopationNorm * 0.25;
    }
  } else if (trackId === 'openHat') {
    if (style === 'house' || style === 'ukg') {
      weight = isEighthOffbeat ? 0.62 : 0.06;
    } else if (style === 'jazz') {
      weight = isBackbeat ? 0.56 : 0.14;
    } else if (style === 'dub') {
      weight = isEighthOffbeat ? 0.42 : 0.08;
    } else {
      weight = isEighthOffbeat ? 0.28 + syncopationNorm * 0.22 : 0.08 + syncopationNorm * 0.12;
    }
  } else if (trackId === 'clap') {
    if (style === 'house' || style === 'ukg') {
      weight = isBackbeat ? 0.88 : 0.08 + syncopationNorm * 0.18;
    } else if (style === 'dub') {
      weight = isHalfTimeSnare ? 0.78 : isEighthOffbeat ? 0.26 : 0.08;
    } else if (style === 'bossa' || style === 'afrolatin') {
      const claveHits =
        stepIndex === 0 || stepIndex === 3 || stepIndex === 6 || stepIndex === 10 || stepIndex === 12;
      weight = claveHits ? 0.82 : 0.12 + syncopationNorm * 0.18;
    } else if (style === 'trap') {
      weight = isHalfTimeSnare ? 0.85 : 0.12 + syncopationNorm * 0.2;
    } else {
      weight = isBackbeat ? 0.54 : 0.12 + syncopationNorm * 0.26;
    }
  } else if (trackId === 'perc') {
    if (style === 'afrolatin' || style === 'bossa' || style === 'oddmeter' || style === 'idm') {
      weight = isBeatStart ? 0.32 : 0.54 + syncopationNorm * 0.3;
    } else if (style === 'dub') {
      weight = !isBeatStart ? 0.42 + syncopationNorm * 0.28 : 0.14;
    } else if (style === 'reggaeton') {
      weight = stepIndex % 4 === 2 || stepIndex % 4 === 3 ? 0.48 : 0.18;
    } else {
      weight = isBeatStart ? 0.18 : 0.26 + syncopationNorm * 0.34;
    }
  } else if (trackId === 'shaker') {
    if (style === 'bossa' || style === 'afrolatin' || style === 'funk' || style === 'ukg') {
      weight = 0.72;
    } else if (style === 'house' || style === 'reggaeton' || style === 'dnb') {
      weight = !isBeatStart ? 0.62 : 0.28;
    } else if (style === 'minimal' || style === 'dub') {
      weight = isEighthOffbeat ? 0.38 : 0.12;
    } else {
      weight = !isBeatStart ? 0.44 + syncopationNorm * 0.22 : 0.22;
    }
  } else if (trackId === 'accent') {
    if (style === 'afrolatin') {
      weight = stepIndex % 2 === 0 || stepIndex % 3 === 1 ? 0.55 : 0.2;
    } else if (style === 'idm') {
      weight = !isBeatStart ? 0.42 + syncopationNorm * 0.3 : 0.18;
    } else if (style === 'funk' || style === 'house') {
      weight = isEighthOffbeat ? 0.36 + syncopationNorm * 0.28 : 0.1;
    } else if (style === 'oddmeter') {
      weight = stepIndex % 3 === 0 ? 0.58 : 0.14;
    } else {
      weight = !isBeatStart ? 0.22 + syncopationNorm * 0.28 : 0.12;
    }
  }

  if (style === 'oddmeter') {
    weight = Math.min(0.95, weight * 0.78 + (stepIndex % 3 === 0 ? 0.34 : 0.12));
  }

  return Math.max(0.03, Math.min(0.97, weight));
}

function assignVelocity(
  trackId: TrackId,
  stepIndex: number,
  spec: TimeSignatureSpec,
  complexityNorm: number,
  rng: () => number
): StepVelocity {
  const isStrongBeat =
    spec.stepsPerBeat > 1 ? stepIndex % spec.stepsPerBeat === 0 : stepIndex % 3 === 0;
  const roll = rng();

  if (trackId === 'shaker') {
    if (roll < 0.45 + complexityNorm * 0.25) return 1;
    return roll > 0.88 ? 3 : 2;
  }

  if (trackId === 'kick' || trackId === 'snare') {
    if (isStrongBeat && roll < 0.45 + complexityNorm * 0.25) return 3;
    if (!isStrongBeat && roll < complexityNorm * 0.44) return 1;
    return roll < 0.18 * complexityNorm ? 3 : 2;
  }

  if (roll < complexityNorm * 0.38) return 1;
  if (roll > 0.82 - complexityNorm * 0.18) return 3;
  return 2;
}

function generateCellularSteps(
  trackIndex: number,
  stepCount: number,
  densityNorm: number,
  complexityNorm: number,
  spec: TimeSignatureSpec,
  trackId: TrackId,
  rng: () => number
): StepVelocity[] {
  const rules = [30, 90, 110, 150];
  const rule = rules[Math.floor(rng() * rules.length)];

  let row: number[] = Array.from({ length: stepCount }, (_, i) => {
    if (i === 0 && trackIndex === 0) return 1;
    return rng() < 0.25 + densityNorm * 0.4 ? 1 : 0;
  });

  const generations = 2 + (trackIndex % 4);
  for (let g = 0; g < generations; g++) {
    const next = Array(stepCount).fill(0);
    for (let i = 0; i < stepCount; i++) {
      const left = row[(i - 1 + stepCount) % stepCount];
      const center = row[i];
      const right = row[(i + 1) % stepCount];
      const patternBits = (left << 2) | (center << 1) | right;
      next[i] = (rule >> patternBits) & 1;
    }
    row = next;
  }

  const keepProb =
    trackId === 'openHat' || trackId === 'accent'
      ? 0.45 + densityNorm * 0.35
      : trackId === 'clap'
        ? 0.55 + densityNorm * 0.3
        : 0.72 + densityNorm * 0.25;

  const steps: StepVelocity[] = row.map((alive, idx) =>
    alive && rng() < keepProb ? assignVelocity(trackId, idx, spec, complexityNorm, rng) : 0
  );

  if (trackId === 'kick' && !steps.some((s) => s > 0)) {
    steps[0] = 3;
  }
  return steps;
}

export function generateTrackSteps(
  trackId: TrackId,
  timeSignature: TimeSignatureId,
  config: GeneratorConfig,
  rng: () => number = Math.random
): StepVelocity[] {
  const spec = TIME_SIGNATURES[timeSignature];
  const stepCount = spec.steps;
  const densityNorm = Math.max(0.1, Math.min(1, config.density / 100));
  const syncNorm = Math.max(0, Math.min(1, config.syncopation / 100));
  const complexityNorm = Math.max(0, Math.min(1, config.complexity / 100));

  const styleDensityScale: Record<RhythmStyle, number> = {
    balanced: 1.0,
    house: 1.05,
    breakbeat: 1.04,
    dnb: 1.12,
    hiphop: 0.92,
    trap: 0.98,
    ukg: 1.02,
    dub: 0.78,
    afrolatin: 1.14,
    funk: 1.08,
    reggaeton: 1.0,
    bossa: 1.02,
    jazz: 0.9,
    idm: 1.06,
    oddmeter: 1.0,
    minimal: 0.62,
  };
  const effectiveDensity = Math.min(0.96, densityNorm * styleDensityScale[config.style]);

  if (config.algorithm === 'euclidean') {
    const basePulseShare: Record<TrackId, number> = {
      kick: 0.26,
      snare: 0.2,
      closedHat: 0.54,
      openHat: 0.16,
      clap: 0.18,
      perc: 0.32,
      shaker: 0.58,
      accent: 0.22,
    };
    const rawPulses = Math.round(
      stepCount * basePulseShare[trackId] * (0.45 + effectiveDensity * 1.1)
    );
    const pulses = Math.max(
      trackId === 'kick' || trackId === 'closedHat' ? 2 : 1,
      Math.min(stepCount - 1, rawPulses)
    );
    const maxRotation = Math.max(1, Math.round(stepCount * (0.15 + syncNorm * 0.75)));
    const rotation =
      trackId === 'kick' && syncNorm < 0.35 ? 0 : Math.floor(rng() * maxRotation);
    const mask = generateEuclideanSteps(pulses, stepCount, rotation);

    return mask.map((active, idx) =>
      active ? assignVelocity(trackId, idx, spec, complexityNorm, rng) : 0
    );
  }

  if (config.algorithm === 'polyrhythm') {
    const cyclePool: Record<TrackId, number[]> = {
      kick: [4, 3, 5],
      snare: [4, 5, 6],
      closedHat: [2, 3, 5],
      openHat: [5, 7, 6],
      clap: [6, 5, 7],
      perc: [3, 5, 7],
      shaker: [2, 3, 4],
      accent: [5, 7, 3],
    };
    const candidates = cyclePool[trackId];
    const cycleLen = candidates[Math.floor(rng() * candidates.length)];
    const offset =
      trackId === 'kick' && syncNorm < 0.3
        ? 0
        : Math.floor(rng() * Math.max(1, Math.ceil(cycleLen * (0.4 + syncNorm * 0.6))));

    const steps: StepVelocity[] = Array(stepCount).fill(0);
    for (let i = 0; i < stepCount; i++) {
      const hitsCycle = (i - offset + cycleLen * 4) % cycleLen === 0;
      const fillChance = effectiveDensity * 0.22 * syncNorm;
      if (hitsCycle && rng() < 0.55 + effectiveDensity * 0.45) {
        steps[i] = spec.stepsPerBeat > 1 && i % spec.stepsPerBeat === 0 ? 3 : 2;
      } else if (!hitsCycle && rng() < fillChance) {
        steps[i] = complexityNorm > 0.35 ? 1 : 2;
      }
    }
    return steps;
  }

  if (config.algorithm === 'callResponse') {
    const half = Math.ceil(stepCount / 2);
    const isCallVoice = trackId === 'kick' || trackId === 'closedHat' || trackId === 'shaker';
    const isResponseVoice =
      trackId === 'snare' || trackId === 'clap' || trackId === 'perc' || trackId === 'accent';

    const steps: StepVelocity[] = Array.from({ length: stepCount }, (_, idx) => {
      const inFirstHalf = idx < half;
      const isTurnaround = idx >= stepCount - 3;
      const baseWeight = getBeatRoleWeight(trackId, idx, spec, config.style, syncNorm);

      let phrasingBoost = 1.0;
      if (isCallVoice) {
        phrasingBoost = inFirstHalf ? 1.25 : 0.72;
      } else if (isResponseVoice) {
        phrasingBoost = inFirstHalf ? 0.58 : 1.32;
      }
      if (isTurnaround && (trackId === 'snare' || trackId === 'perc' || trackId === 'accent')) {
        phrasingBoost *= 1.35;
      }

      const prob = Math.max(
        0.02,
        Math.min(0.95, baseWeight * phrasingBoost * (0.42 + effectiveDensity * 0.88))
      );
      return rng() < prob ? assignVelocity(trackId, idx, spec, complexityNorm, rng) : 0;
    });

    if (trackId === 'kick' && !steps.some((s) => s > 0)) {
      steps[0] = 3;
    }
    return steps;
  }

  if (config.algorithm === 'syncopatedBreak') {
    const steps: StepVelocity[] = Array(stepCount).fill(0);
    for (let idx = 0; idx < stepCount; idx++) {
      const isBeat = spec.stepsPerBeat > 1 && idx % spec.stepsPerBeat === 0;
      const baseWeight = getBeatRoleWeight(
        trackId,
        idx,
        spec,
        config.style,
        Math.min(1, syncNorm + 0.35)
      );
      const offbeatBoost = isBeat && idx !== 0 ? 0.55 : 1.28;
      const prob = Math.min(0.94, baseWeight * offbeatBoost * (0.45 + effectiveDensity * 0.9));
      if (rng() < prob) {
        steps[idx] = assignVelocity(trackId, idx, spec, Math.min(1, complexityNorm + 0.25), rng);
      }
    }
    if (trackId === 'snare') {
      for (let i = 1; i < stepCount; i++) {
        if (steps[i] >= 2 && steps[i - 1] === 0 && rng() < 0.35 + complexityNorm * 0.45) {
          steps[i - 1] = 1;
        }
      }
    }
    if (trackId === 'kick' && !steps.some((s) => s > 0)) {
      steps[0] = 3;
    }
    return steps;
  }

  if (config.algorithm === 'cellular') {
    const trackIdx = TRACK_METADATA.findIndex((m) => m.id === trackId);
    return generateCellularSteps(
      Math.max(0, trackIdx),
      stepCount,
      effectiveDensity,
      complexityNorm,
      spec,
      trackId,
      rng
    );
  }

  if (config.algorithm === 'chaos') {
    const trackScale: Record<TrackId, number> = {
      kick: 0.62,
      snare: 0.52,
      closedHat: 0.8,
      openHat: 0.32,
      clap: 0.4,
      perc: 0.54,
      shaker: 0.68,
      accent: 0.36,
    };
    const prob = Math.min(0.92, effectiveDensity * trackScale[trackId]);
    return Array.from({ length: stepCount }, (_, idx) => {
      if (rng() < prob) {
        return assignVelocity(trackId, idx, spec, complexityNorm, rng);
      }
      return 0;
    });
  }

  const steps: StepVelocity[] = Array.from({ length: stepCount }, (_, idx) => {
    const baseWeight = getBeatRoleWeight(trackId, idx, spec, config.style, syncNorm);
    const scaledProb = Math.max(
      0.02,
      Math.min(0.96, baseWeight * (0.42 + effectiveDensity * 0.92))
    );
    if (rng() < scaledProb) {
      return assignVelocity(trackId, idx, spec, complexityNorm, rng);
    }
    return 0;
  });

  if (trackId === 'kick' && !steps.some((s) => s > 0)) {
    steps[0] = 3;
  }
  if (trackId === 'snare' && !steps.some((s) => s > 0)) {
    const anchor = Math.min(stepCount - 1, Math.max(1, spec.stepsPerBeat));
    steps[anchor] = 2;
  }

  return steps;
}

function generateTrackArticulations(
  trackId: TrackId,
  steps: StepVelocity[],
  config: GeneratorConfig,
  rng: () => number
): { ratchets: StepRatchet[]; probabilities: StepProbability[] } {
  const complexityNorm = config.complexity / 100;
  const ratchetStyleBoost =
    config.style === 'trap' || config.style === 'idm' || config.style === 'dnb'
      ? 0.24
      : config.style === 'breakbeat' || config.style === 'ukg' || config.style === 'funk'
        ? 0.12
        : 0.04;

  const probStyleBoost =
    config.style === 'idm' || config.style === 'dub' || config.style === 'jazz' || config.style === 'minimal'
      ? 0.26
      : 0.1;

  const ratchets: StepRatchet[] = steps.map((vel, idx) => {
    if (vel === 0) return 1;
    const isRollVoice =
      trackId === 'closedHat' ||
      trackId === 'snare' ||
      trackId === 'perc' ||
      trackId === 'shaker';
    if (!isRollVoice) return 1;
    const isEndTurn = idx >= steps.length - 3;
    const chance = (ratchetStyleBoost + (isEndTurn ? 0.1 : 0)) * (0.4 + complexityNorm * 0.9);
    if (rng() < chance) {
      return rng() < 0.35 && (config.style === 'trap' || config.style === 'idm') ? 3 : 2;
    }
    return 1;
  });

  const probabilities: StepProbability[] = steps.map((vel, idx) => {
    if (vel === 0) return 100;
    // Never make downbeat kick uncertain
    if (trackId === 'kick' && idx === 0) return 100;
    const isOrnament =
      vel === 1 ||
      trackId === 'perc' ||
      trackId === 'accent' ||
      trackId === 'shaker' ||
      trackId === 'openHat';
    const chance = (isOrnament ? probStyleBoost : probStyleBoost * 0.35) * complexityNorm;
    if (rng() < chance) {
      const roll = rng();
      return roll < 0.55 ? 75 : roll < 0.88 ? 50 : 25;
    }
    return 100;
  });

  return { ratchets, probabilities };
}

/**
 * Generates a full 8-track rhythm pattern with expressive ratchets, probabilities, and optional polymeters.
 */
export function generateRandomTracks(
  currentTracks: TrackState[],
  timeSignature: TimeSignatureId,
  config: GeneratorConfig,
  rng: () => number = Math.random
): TrackState[] {
  const normalized = normalizeTracks(currentTracks, timeSignature);
  const spec = TIME_SIGNATURES[timeSignature];

  let nextTracks = normalized.map((track) => {
    if (track.locked) {
      return track;
    }
    const steps = generateTrackSteps(track.id, timeSignature, config, rng);
    const { ratchets, probabilities } = generateTrackArticulations(track.id, steps, config, rng);
    return {
      ...track,
      steps,
      ratchets,
      probabilities,
    };
  });

  // For Polyrhythm engine or IDM style, organically introduce subtle polymetric lengths on unlocked auxiliary voices
  if (config.algorithm === 'polyrhythm' || config.style === 'idm') {
    const auxCandidates = [5, 7, 9, 11, 12, 13, 15].filter((n) => n < spec.steps && n >= 5);
    if (auxCandidates.length > 0) {
      nextTracks = nextTracks.map((tr) => {
        if (tr.locked) return tr;
        if (tr.id === 'perc' || tr.id === 'accent' || (tr.id === 'shaker' && rng() < 0.6)) {
          const len = auxCandidates[Math.floor(rng() * auxCandidates.length)];
          return { ...tr, length: len };
        }
        return tr;
      });
    }
  }

  // Clean up closed/open hat collisions unless either track is locked
  const chIndex = nextTracks.findIndex((t) => t.id === 'closedHat');
  const ohIndex = nextTracks.findIndex((t) => t.id === 'openHat');
  if (
    chIndex !== -1 &&
    ohIndex !== -1 &&
    !nextTracks[chIndex].locked &&
    !nextTracks[ohIndex].locked
  ) {
    const chSteps = [...nextTracks[chIndex].steps];
    const ohSteps = [...nextTracks[ohIndex].steps];
    for (let i = 0; i < spec.steps; i++) {
      if (chSteps[i] > 0 && ohSteps[i] > 0) {
        chSteps[i] = 0;
      }
    }
    nextTracks[chIndex] = { ...nextTracks[chIndex], steps: chSteps };
  }

  return nextTracks;
}

/**
 * Generates a complementary B-section phrase variation from Bank A with turnaround fills & subtle mutations.
 */
export function createVariationB(
  tracksA: TrackState[],
  rng: () => number = Math.random
): TrackState[] {
  return tracksA.map((track) => {
    if (track.locked) {
      return {
        ...track,
        steps: [...track.steps],
        ratchets: [...track.ratchets],
        probabilities: [...track.probabilities],
      };
    }

    const activeLen = Math.max(2, Math.min(track.steps.length, track.length));
    const steps: StepVelocity[] = [...track.steps];
    const ratchets: StepRatchet[] = [...track.ratchets];
    const probabilities: StepProbability[] = [...track.probabilities];

    // Gentle mid-bar evolution (keep step 0 kick intact)
    for (let i = 0; i < activeLen; i++) {
      if (track.id === 'kick' && i === 0) continue;
      if (rng() < 0.22) {
        if (steps[i] === 0) {
          steps[i] = rng() < 0.5 ? 1 : 2;
        } else if (rng() < 0.45) {
          steps[i] = 0;
          ratchets[i] = 1;
        } else {
          steps[i] = steps[i] === 3 ? 2 : 3;
        }
      }
    }

    // Turnaround phrasing on the last 3 active steps of Bank B
    const tailStart = Math.max(1, activeLen - 3);
    if (track.id === 'snare' || track.id === 'perc') {
      for (let i = tailStart; i < activeLen; i++) {
        if (rng() < 0.62) {
          steps[i] = i === activeLen - 1 ? 3 : rng() < 0.5 ? 2 : 1;
          if (i === activeLen - 1 && rng() < 0.5) {
            ratchets[i] = 2;
          }
        }
      }
    } else if (track.id === 'openHat' || track.id === 'accent') {
      if (rng() < 0.55) {
        steps[activeLen - 1] = 2;
      }
    }

    return { ...track, steps, ratchets, probabilities };
  });
}

const SURPRISE_ADJECTIVES = [
  'Velvet',
  'Kinetic',
  'Amber',
  'Cobalt',
  'Solar',
  'Ghost',
  'Subterranean',
  'Polyrhythmic',
  'Clockwork',
  'Nocturne',
  'Mirage',
  'Magnetic',
  'Liquid',
  'Fractured',
];

const SURPRISE_NOUNS = [
  'Pulse',
  'Pocket',
  'Clave',
  'Drift',
  'Orbit',
  'Cadence',
  'Break',
  'Shuffle',
  'Circuit',
  'Ritual',
  'Engine',
  'Bounce',
  'Dub',
  'Matrix',
];

const STYLE_TEMPO_RANGE: Record<RhythmStyle, [number, number, number]> = {
  balanced: [100, 128, 12],
  house: [120, 134, 14],
  breakbeat: [124, 148, 10],
  dnb: [162, 176, 6],
  hiphop: [82, 98, 28],
  trap: [128, 148, 8],
  ukg: [128, 138, 36],
  dub: [70, 86, 16],
  afrolatin: [104, 124, 12],
  funk: [98, 116, 22],
  reggaeton: [90, 104, 6],
  bossa: [112, 132, 16],
  jazz: [108, 142, 42],
  idm: [118, 152, 14],
  oddmeter: [110, 144, 6],
  minimal: [112, 126, 18],
};

/**
 * Rolls a cohesive surprise rhythm across algorithm, style, drum kit, meter, BPM, swing, Sound FX, and A/B banks.
 */
export function generateSurpriseRhythm(
  currentTracks: TrackState[],
  rng: () => number = Math.random
): SurpriseResult {
  const algorithms: GenerationAlgorithm[] = [
    'groove',
    'euclidean',
    'polyrhythm',
    'callResponse',
    'syncopatedBreak',
    'cellular',
  ];
  const styles: RhythmStyle[] = [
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
  const kits: DrumKitId[] = [
    'analog',
    'acoustic',
    'modular',
    'lofi',
    'world',
    'industrial',
    'glitch',
    'dub',
  ];
  const meters: TimeSignatureId[] = ['4/4', '4/4', '4/4', '3/4', '6/8', '5/4', '7/8', '9/8', '12/8'];

  const algorithm = algorithms[Math.floor(rng() * algorithms.length)];
  const style = styles[Math.floor(rng() * styles.length)];
  const kit =
    style === 'dub'
      ? 'dub'
      : style === 'idm'
        ? rng() < 0.7
          ? 'glitch'
          : 'modular'
        : kits[Math.floor(rng() * kits.length)];
  const timeSignature =
    style === 'oddmeter'
      ? (['5/4', '7/8', '9/8', '11/8'] as TimeSignatureId[])[Math.floor(rng() * 4)]
      : meters[Math.floor(rng() * meters.length)];

  const [minBpm, maxBpm, baseSwing] = STYLE_TEMPO_RANGE[style];
  const bpm = Math.round(minBpm + rng() * (maxBpm - minBpm));
  const swing = Math.max(0, Math.min(60, Math.round(baseSwing + (rng() * 14 - 6))));

  const config: GeneratorConfig = {
    algorithm,
    style,
    density: Math.round(38 + rng() * 42),
    syncopation: Math.round(22 + rng() * 66),
    complexity: Math.round(34 + rng() * 54),
    humanize: Math.round(10 + rng() * 38),
  };

  const fx: SoundFxConfig = {
    pitchSemitones: Math.round((rng() - 0.5) * 6),
    filterCutoff: style === 'lofi' as never || kit === 'lofi' || style === 'dub' ? Math.round(62 + rng() * 26) : Math.round(80 + rng() * 20),
    delaySend: style === 'dub' ? Math.round(32 + rng() * 24) : rng() < 0.45 ? Math.round(12 + rng() * 24) : 0,
    drive: kit === 'industrial' || kit === 'lofi' ? Math.round(20 + rng() * 35) : rng() < 0.35 ? Math.round(8 + rng() * 22) : 0,
  };

  const syncedBase = syncAllTrackLengths(
    normalizeTracks(currentTracks, timeSignature),
    timeSignature
  );
  const tracks = generateRandomTracks(syncedBase, timeSignature, config, rng);
  const tracksB = createVariationB(tracks, rng);

  const adj = SURPRISE_ADJECTIVES[Math.floor(rng() * SURPRISE_ADJECTIVES.length)];
  const noun = SURPRISE_NOUNS[Math.floor(rng() * SURPRISE_NOUNS.length)];

  return {
    bpm,
    swing,
    timeSignature,
    kit,
    config,
    fx,
    tracks,
    tracksB,
    name: `${adj} ${noun}`,
  };
}

/**
 * Gently mutates ~18% of steps on unlocked tracks for organic groove evolution.
 */
export function mutateTracks(
  currentTracks: TrackState[],
  mutationRate = 0.18,
  rng: () => number = Math.random
): TrackState[] {
  return currentTracks.map((track) => {
    if (track.locked) return track;
    const nextSteps: StepVelocity[] = track.steps.map((vel) => {
      if (rng() > mutationRate) return vel;
      if (vel === 0) {
        const roll = rng();
        return roll < 0.35 ? 1 : roll < 0.8 ? 2 : 3;
      }
      const roll = rng();
      if (roll < 0.55) return 0;
      if (vel === 1) return 2;
      if (vel === 2) return roll < 0.78 ? 3 : 1;
      return 2;
    });
    const nextRatchets: StepRatchet[] = track.ratchets.map((r, i) => {
      if (nextSteps[i] === 0) return 1;
      if (rng() < mutationRate * 0.25) {
        return r === 1 ? 2 : 1;
      }
      return r;
    });
    return { ...track, steps: nextSteps, ratchets: nextRatchets };
  });
}

export function cycleStepVelocity(current: StepVelocity): StepVelocity {
  if (current === 0) return 2;
  if (current === 2) return 3;
  if (current === 3) return 1;
  return 0;
}

export function cycleStepRatchet(current: StepRatchet): StepRatchet {
  if (current === 1) return 2;
  if (current === 2) return 3;
  return 1;
}

export function cycleStepProbability(current: StepProbability): StepProbability {
  if (current === 100) return 75;
  if (current === 75) return 50;
  if (current === 50) return 25;
  return 100;
}

export function computePatternMetrics(
  tracks: TrackState[],
  bpm: number,
  timeSignature: TimeSignatureId
): PatternMetrics {
  const spec = TIME_SIGNATURES[timeSignature];
  let totalSteps = 0;
  let activeHits = 0;
  let accentHits = 0;
  let ghostHits = 0;
  let offbeatHits = 0;
  let ratchetSteps = 0;
  let probabilisticSteps = 0;
  let isPolymetric = false;

  for (const track of tracks) {
    const activeLen = Math.max(2, Math.min(spec.steps, track.length || spec.steps));
    if (activeLen !== spec.steps) {
      isPolymetric = true;
    }
    totalSteps += activeLen;

    for (let i = 0; i < activeLen; i++) {
      const v = track.steps[i] ?? 0;
      if (v > 0) {
        activeHits++;
        if (v === 3) accentHits++;
        if (v === 1) ghostHits++;
        if ((track.ratchets?.[i] ?? 1) > 1) ratchetSteps++;
        if ((track.probabilities?.[i] ?? 100) < 100) probabilisticSteps++;
        if (spec.stepsPerBeat > 1 ? i % spec.stepsPerBeat !== 0 : i % 2 !== 0) {
          offbeatHits++;
        }
      }
    }
  }

  const densityPercent = totalSteps > 0 ? Math.round((activeHits / totalSteps) * 100) : 0;
  const syncopationPercent = activeHits > 0 ? Math.round((offbeatHits / activeHits) * 100) : 0;
  const stepDurationSec = getStepDurationSeconds(bpm, timeSignature);
  const barDurationSec = Number((stepDurationSec * spec.steps).toFixed(2));

  return {
    totalSteps,
    activeHits,
    accentHits,
    ghostHits,
    ratchetSteps,
    probabilisticSteps,
    isPolymetric,
    densityPercent,
    syncopationPercent,
    barDurationSec,
  };
}

export function getStepDurationSeconds(bpm: number, timeSignature: TimeSignatureId): number {
  const spec = TIME_SIGNATURES[timeSignature];
  if (timeSignature === '11/8') {
    return 60 / bpm / 2;
  }
  return 60 / bpm / spec.stepsPerBeat;
}

export function createStarterPresets(): RhythmPattern[] {
  const makePattern = (
    id: string,
    name: string,
    bpm: number,
    swing: number,
    timeSignature: TimeSignatureId,
    kit: DrumKitId,
    stepMap: Record<TrackId, StepVelocity[]>,
    createdAt: number,
    opts?: {
      lengths?: Partial<Record<TrackId, number>>;
      ratchets?: Partial<Record<TrackId, StepRatchet[]>>;
      probabilities?: Partial<Record<TrackId, StepProbability[]>>;
      fx?: Partial<SoundFxConfig>;
    }
  ): RhythmPattern => {
    const stepCount = TIME_SIGNATURES[timeSignature].steps;
    const tracks: TrackState[] = TRACK_METADATA.map((meta) => ({
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      midiNote: meta.midiNote,
      steps: [...stepMap[meta.id]],
      length: opts?.lengths?.[meta.id] ?? stepCount,
      ratchets: opts?.ratchets?.[meta.id]
        ? [...opts.ratchets[meta.id]!]
        : Array<StepRatchet>(stepCount).fill(1),
      probabilities: opts?.probabilities?.[meta.id]
        ? [...opts.probabilities[meta.id]!]
        : Array<StepProbability>(stepCount).fill(100),
      muted: false,
      solo: false,
      locked: false,
      volume: meta.defaultVolume,
    }));

    return {
      id,
      name,
      bpm,
      swing,
      timeSignature,
      kit,
      createdAt,
      fx: normalizeFx(opts?.fx),
      tracks,
      tracksB: createVariationB(tracks, createSeededRng(createdAt % 100000)),
    };
  };

  return [
    makePattern(
      'preset-berlin-drive',
      'Berlin Pulse',
      124,
      14,
      '4/4',
      'analog',
      {
        kick:      [3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 1, 3, 0, 0, 0],
        snare:     [0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0, 2, 0, 1, 0],
        closedHat: [2, 1, 0, 2, 2, 1, 0, 2, 2, 1, 0, 2, 2, 1, 0, 2],
        openHat:   [0, 0, 3, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 2, 0],
        clap:      [0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 1],
        perc:      [0, 0, 0, 2, 0, 0, 2, 0, 0, 1, 0, 0, 0, 2, 0, 0],
        shaker:    [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1],
        accent:    [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 3, 0],
      },
      1734800000000
    ),
    makePattern(
      'preset-kingston-dub',
      'Kingston One-Drop',
      76,
      18,
      '4/4',
      'dub',
      {
        kick:      [0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 1, 0],
        snare:     [0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 2, 0],
        closedHat: [1, 0, 2, 0, 1, 0, 2, 1, 1, 0, 2, 0, 1, 0, 2, 1],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        clap:      [0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0],
        perc:      [0, 0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 2, 0, 2, 0, 0],
        shaker:    [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
        accent:    [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      1734750000000,
      {
        fx: { pitchSemitones: -2, filterCutoff: 78, delaySend: 42, drive: 14 },
        probabilities: {
          perc: [100, 100, 75, 100, 100, 50, 100, 100, 100, 100, 100, 75, 100, 50, 100, 100],
        },
      }
    ),
    makePattern(
      'preset-microcircuit-idm',
      'Microcircuit Glitch',
      134,
      12,
      '4/4',
      'glitch',
      {
        kick:      [3, 0, 0, 2, 0, 0, 1, 0, 0, 0, 3, 0, 0, 1, 0, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2],
        closedHat: [2, 1, 2, 0, 2, 1, 2, 2, 2, 0, 2, 1, 2, 2, 1, 2],
        openHat:   [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        clap:      [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0],
        perc:      [2, 0, 1, 0, 3, 0, 2, 0, 1, 0, 2, 0, 0, 0, 0, 0],
        shaker:    [1, 2, 0, 1, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        accent:    [3, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      1734730000000,
      {
        lengths: { perc: 11, shaker: 7, accent: 5 },
        ratchets: {
          closedHat: [1, 1, 1, 1, 1, 1, 1, 3, 1, 1, 1, 1, 1, 2, 1, 3],
          snare:     [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
        },
        probabilities: {
          perc:      [100, 100, 75, 100, 100, 100, 50, 100, 75, 100, 100, 100, 100, 100, 100, 100],
          accent:    [100, 100, 100, 75, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
        },
        fx: { pitchSemitones: 2, filterCutoff: 95, delaySend: 24, drive: 18 },
      }
    ),
    makePattern(
      'preset-london-ukg',
      'London 2-Step',
      132,
      40,
      '4/4',
      'analog',
      {
        kick:      [3, 0, 0, 0, 0, 0, 0, 2, 0, 0, 3, 0, 0, 0, 0, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 1],
        closedHat: [0, 0, 2, 1, 0, 0, 2, 1, 0, 0, 2, 1, 0, 0, 2, 2],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
        clap:      [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0],
        perc:      [0, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0],
        shaker:    [1, 0, 2, 1, 1, 0, 2, 1, 1, 0, 2, 1, 1, 0, 2, 1],
        accent:    [0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      1734710000000,
      {
        ratchets: {
          closedHat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
        },
        fx: { pitchSemitones: 1, filterCutoff: 94, delaySend: 12, drive: 8 },
      }
    ),
    makePattern(
      'preset-amen-chop',
      'Amen Chop 168',
      168,
      6,
      '4/4',
      'acoustic',
      {
        kick:      [3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 3, 2, 0, 0, 0, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 1, 0, 1, 0, 0, 3, 0, 0, 2],
        closedHat: [2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
        clap:      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
        perc:      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2],
        shaker:    [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1],
        accent:    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      1734705000000,
      {
        ratchets: {
          snare: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
        },
        fx: { pitchSemitones: 2, filterCutoff: 96, delaySend: 10, drive: 26 },
      }
    ),
    makePattern(
      'preset-dusty-boom',
      'Dusty Boom Bap',
      90,
      32,
      '4/4',
      'lofi',
      {
        kick:      [3, 0, 0, 0, 0, 0, 0, 2, 0, 0, 3, 0, 0, 1, 0, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 1, 0, 1, 0, 0, 3, 0, 0, 1],
        closedHat: [2, 0, 2, 1, 2, 0, 2, 0, 2, 0, 2, 1, 2, 0, 2, 1],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
        clap:      [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
        perc:      [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0],
        shaker:    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        accent:    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
      },
      1734700000000,
      {
        fx: { pitchSemitones: -1, filterCutoff: 74, delaySend: 8, drive: 22 },
      }
    ),
    makePattern(
      'preset-world-afro',
      'West African Bell',
      114,
      8,
      '12/8',
      'world',
      {
        kick:      [3, 0, 0, 2, 0, 0, 3, 0, 0, 0, 2, 0],
        snare:     [0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 1],
        closedHat: [1, 0, 2, 1, 0, 2, 1, 0, 2, 1, 0, 2],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        clap:      [3, 0, 2, 0, 3, 0, 0, 2, 0, 2, 0, 0],
        perc:      [0, 2, 0, 0, 2, 1, 0, 2, 0, 0, 3, 0],
        shaker:    [2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1],
        accent:    [3, 0, 2, 0, 2, 3, 0, 2, 0, 2, 0, 2],
      },
      1734600000000
    ),
    makePattern(
      'preset-dembow-heat',
      'Dembow Heat',
      96,
      6,
      '4/4',
      'analog',
      {
        kick:      [3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0],
        snare:     [0, 0, 0, 3, 0, 0, 2, 0, 0, 0, 0, 3, 0, 0, 2, 0],
        closedHat: [2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 1],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        clap:      [0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0],
        perc:      [0, 0, 2, 0, 0, 1, 0, 2, 0, 0, 2, 0, 0, 1, 0, 0],
        shaker:    [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1],
        accent:    [0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 2, 0],
      },
      1734500000000
    ),
    makePattern(
      'preset-balkan-nine',
      'Balkan Aksak',
      128,
      0,
      '9/8',
      'world',
      {
        kick:      [3, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 2, 0, 0],
        snare:     [0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 2, 0, 1, 0],
        closedHat: [2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 2, 0, 1],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
        clap:      [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0],
        perc:      [0, 2, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 2, 0, 0, 3, 0],
        shaker:    [2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 1, 2, 1, 0],
        accent:    [3, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 0, 0],
      },
      1734400000000
    ),
    makePattern(
      'preset-warehouse-ind',
      'Foundry Steel',
      136,
      10,
      '4/4',
      'industrial',
      {
        kick:      [3, 0, 0, 0, 3, 0, 0, 2, 3, 0, 0, 0, 3, 0, 1, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 2],
        closedHat: [2, 2, 1, 2, 2, 2, 1, 2, 2, 2, 1, 2, 2, 2, 1, 2],
        openHat:   [0, 0, 3, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 2, 0],
        clap:      [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 3, 0, 0, 0],
        perc:      [0, 0, 0, 3, 0, 0, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0],
        shaker:    [0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2],
        accent:    [0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0],
      },
      1734300000000,
      {
        fx: { pitchSemitones: -1, filterCutoff: 90, delaySend: 18, drive: 38 },
      }
    ),
    makePattern(
      'preset-seven-math',
      'Seven-Eight Orbit',
      132,
      0,
      '7/8',
      'modular',
      {
        kick:      [3, 0, 0, 0, 2, 0, 0, 0, 3, 0, 2, 0, 0, 0],
        snare:     [0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 2, 1],
        closedHat: [2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1],
        openHat:   [0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0],
        clap:      [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 3, 0, 0, 0],
        perc:      [0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 3, 0],
        shaker:    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        accent:    [0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      },
      1734200000000
    ),
    makePattern(
      'preset-funk-pocket',
      'Syncopated Funk',
      106,
      24,
      '4/4',
      'acoustic',
      {
        kick:      [3, 0, 0, 2, 0, 0, 0, 2, 0, 0, 3, 0, 0, 0, 2, 0],
        snare:     [0, 0, 0, 0, 3, 0, 0, 1, 0, 1, 0, 0, 3, 0, 0, 1],
        closedHat: [2, 1, 2, 1, 2, 1, 2, 0, 2, 1, 2, 1, 2, 1, 2, 1],
        openHat:   [0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
        clap:      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
        perc:      [0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 1, 0, 0],
        shaker:    [2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2],
        accent:    [0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 3, 0],
      },
      1734100000000
    ),
  ];
}

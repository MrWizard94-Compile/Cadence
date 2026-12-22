import { ArrangementSection, MusicalKeyRoot, MusicalScaleId } from './types';

export const MUSICAL_KEYS: MusicalKeyRoot[] = [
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

export const KEY_TO_SEMITONE: Record<MusicalKeyRoot, number> = {
  C: 0,
  'C#': 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

export interface ScaleSpec {
  id: MusicalScaleId;
  label: string;
  intervals: number[]; // Semitones relative to root (ascending)
}

export const MUSICAL_SCALES: ScaleSpec[] = [
  { id: 'minor', label: 'Natural Minor', intervals: [0, 2, 3, 5, 7, 8, 10, 12] },
  { id: 'major', label: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11, 12] },
  { id: 'dorian', label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10, 12] },
  { id: 'phrygian', label: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10, 12] },
  { id: 'lydian', label: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11, 12] },
  { id: 'mixolydian', label: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10, 12] },
  { id: 'harmonicMinor', label: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11, 12] },
  { id: 'pentatonicMinor', label: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10, 12, 15, 17] },
  { id: 'blues', label: 'Blues', intervals: [0, 3, 5, 6, 7, 10, 12, 15] },
  { id: 'hirajoshi', label: 'Hirajoshi', intervals: [0, 2, 3, 7, 8, 12, 14, 15] },
];

export const SCALE_MAP: Record<MusicalScaleId, ScaleSpec> = Object.fromEntries(
  MUSICAL_SCALES.map((s) => [s.id, s])
) as Record<MusicalScaleId, ScaleSpec>;

// Default musical contour across a 16-step bar when per-step degree is unset (-1)
const AUTO_DEGREE_CONTOUR = [0, 2, 3, 4, 6, 4, 3, 2, 0, 4, 3, 5, 7, 6, 4, 2];

export const DEFAULT_KEY: MusicalKeyRoot = 'C';
export const DEFAULT_SCALE: MusicalScaleId = 'minor';

export function getScaleDegreeSemitone(
  keyRoot: MusicalKeyRoot,
  scaleId: MusicalScaleId,
  degreeIndex: number
): number {
  const scale = SCALE_MAP[scaleId] ?? SCALE_MAP.minor;
  const rootSemi = KEY_TO_SEMITONE[keyRoot] ?? 0;
  const len = scale.intervals.length;
  const octaveOffset = Math.floor(degreeIndex / len) * 12;
  const wrapped = ((degreeIndex % len) + len) % len;
  return rootSemi + scale.intervals[wrapped] + octaveOffset;
}

/**
 * Resolves a pitched instrument's playback frequency in Hz from its base MIDI note,
 * session Key & Scale, step index, optional explicit step scale degree, and transpose.
 */
export function resolvePitchedFrequencyHz(
  baseMidiNote: number,
  keyRoot: MusicalKeyRoot,
  scaleId: MusicalScaleId,
  stepIndex: number,
  explicitDegree?: number,
  totalSemitoneShift = 0
): number {
  const midi = resolvePitchedMidiNote(
    baseMidiNote,
    keyRoot,
    scaleId,
    stepIndex,
    explicitDegree,
    totalSemitoneShift
  );
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Resolves the exact MIDI note number (0..127) for a pitched instrument step.
 */
export function resolvePitchedMidiNote(
  baseMidiNote: number,
  keyRoot: MusicalKeyRoot,
  scaleId: MusicalScaleId,
  stepIndex: number,
  explicitDegree?: number,
  totalSemitoneShift = 0
): number {
  // Snap instrument register to nearest C octave around its base MIDI note
  const baseOctaveC = Math.floor(baseMidiNote / 12) * 12;
  const degree =
    typeof explicitDegree === 'number' && explicitDegree >= 0
      ? explicitDegree
      : AUTO_DEGREE_CONTOUR[((stepIndex % AUTO_DEGREE_CONTOUR.length) + AUTO_DEGREE_CONTOUR.length) % AUTO_DEGREE_CONTOUR.length];
  const semi = getScaleDegreeSemitone(keyRoot, scaleId, degree);
  return Math.max(24, Math.min(108, Math.round(baseOctaveC + semi + totalSemitoneShift)));
}

export function midiNoteToLabel(midiNote: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midiNote)));
  const noteName = MUSICAL_KEYS[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${noteName}${octave}`;
}

export function cycleStepNoteDegree(current?: number): number {
  if (typeof current !== 'number' || current < 0) return 0;
  if (current >= 7) return -1; // Cycle back to Auto contour
  return current + 1;
}

export function formatKeyScaleLabel(keyRoot?: MusicalKeyRoot, scaleId?: MusicalScaleId): string {
  const k = keyRoot ?? DEFAULT_KEY;
  const s = SCALE_MAP[scaleId ?? DEFAULT_SCALE] ?? SCALE_MAP.minor;
  return `${k} ${s.label}`;
}

export const DEFAULT_ARRANGEMENT: ArrangementSection[] = [
  { id: 'sec-intro', label: 'Intro', bank: 'A', bars: 2, focus: 'filtered' },
  { id: 'sec-verse', label: 'Verse', bank: 'A', bars: 4, focus: 'full' },
  { id: 'sec-build', label: 'Pre-Drop', bank: 'B', bars: 2, focus: 'noKick' },
  { id: 'sec-drop', label: 'Drop / Chorus', bank: 'AB', bars: 4, focus: 'full' },
  { id: 'sec-outro', label: 'Outro', bank: 'B', bars: 2, focus: 'drumsOnly' },
];

export function getArrangementTotalBars(sections: ArrangementSection[]): number {
  return sections.reduce((sum, sec) => sum + Math.max(1, sec.bars), 0);
}

export interface ResolvedArrangementBar {
  sectionIndex: number;
  section: ArrangementSection;
  barWithinSection: number;
  activeBank: 'A' | 'B';
}

export function resolveArrangementBar(
  sections: ArrangementSection[],
  globalBarIndex: number
): ResolvedArrangementBar {
  const list = sections.length > 0 ? sections : DEFAULT_ARRANGEMENT;
  const totalBars = Math.max(1, getArrangementTotalBars(list));
  let wrappedBar = ((globalBarIndex % totalBars) + totalBars) % totalBars;

  for (let i = 0; i < list.length; i++) {
    const sec = list[i];
    if (wrappedBar < sec.bars) {
      const activeBank: 'A' | 'B' =
        sec.bank === 'A'
          ? 'A'
          : sec.bank === 'B'
            ? 'B'
            : wrappedBar % 2 === 1
              ? 'B'
              : 'A';
      return {
        sectionIndex: i,
        section: sec,
        barWithinSection: wrappedBar,
        activeBank,
      };
    }
    wrappedBar -= sec.bars;
  }

  return {
    sectionIndex: 0,
    section: list[0],
    barWithinSection: 0,
    activeBank: list[0].bank === 'B' ? 'B' : 'A',
  };
}

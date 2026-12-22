export type TrackId =
  | 'kick'
  | 'snare'
  | 'closedHat'
  | 'openHat'
  | 'clap'
  | 'perc'
  | 'shaker'
  | 'accent';

/**
 * Step velocity level:
 * 0 = Rest (off)
 * 1 = Ghost note (soft)
 * 2 = Normal hit
 * 3 = Accented hit (loud)
 */
export type StepVelocity = 0 | 1 | 2 | 3;

/**
 * Per-step sub-trigger roll count:
 * 1 = Single trigger
 * 2 = 2x flam / double roll
 * 3 = 3x triplet stutter roll
 */
export type StepRatchet = 1 | 2 | 3;

/**
 * Per-step trigger probability percentage.
 */
export type StepProbability = 25 | 50 | 75 | 100;

export type PadEditMode = 'velocity' | 'ratchet' | 'probability' | 'pitch';

export type StudioRackTab = 'matrix' | 'mixer' | 'arranger';

export type VariationBank = 'A' | 'B';

export type PhraseMode = 'loopA' | 'loopB' | 'ab' | 'aaab' | 'song';

export type MusicalKeyRoot =
  | 'C'
  | 'C#'
  | 'D'
  | 'Eb'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'Ab'
  | 'A'
  | 'Bb'
  | 'B';

export type MusicalScaleId =
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'harmonicMinor'
  | 'pentatonicMinor'
  | 'blues'
  | 'hirajoshi';

export type ArrangementSectionFocus =
  | 'full'
  | 'noKick'
  | 'drumsOnly'
  | 'melodicOnly'
  | 'filtered';

export interface ArrangementSection {
  id: string;
  label: string;
  bank: 'A' | 'B' | 'AB';
  bars: 1 | 2 | 4 | 8;
  focus: ArrangementSectionFocus;
}

export type WavBitDepth = 16 | 24;
export type WavSampleRate = 44100 | 48000;

export interface WavRenderOptions {
  bars?: number;
  bitDepth?: WavBitDepth;
  sampleRate?: WavSampleRate;
  useArrangement?: boolean;
}

export type GenerationAlgorithm =
  | 'groove'
  | 'euclidean'
  | 'polyrhythm'
  | 'callResponse'
  | 'syncopatedBreak'
  | 'cellular'
  | 'chaos';

export type RhythmStyle =
  | 'balanced'
  | 'house'
  | 'breakbeat'
  | 'dnb'
  | 'hiphop'
  | 'trap'
  | 'ukg'
  | 'dub'
  | 'afrolatin'
  | 'funk'
  | 'reggaeton'
  | 'bossa'
  | 'jazz'
  | 'idm'
  | 'oddmeter'
  | 'minimal';

export type DrumKitId =
  | 'analog'
  | 'acoustic'
  | 'modular'
  | 'lofi'
  | 'world'
  | 'industrial'
  | 'glitch'
  | 'dub';

export type InstrumentCategory =
  | 'drums'
  | 'cymbals'
  | 'percussion'
  | 'bass'
  | 'keys'
  | 'mallets'
  | 'synths'
  | 'guitars'
  | 'orchestra'
  | 'fx';

export type SynthArchetype =
  | 'kick'
  | 'snare'
  | 'rim_wood'
  | 'clap'
  | 'hand_drum'
  | 'cymbal_hat'
  | 'metallic_bell'
  | 'sub_bass'
  | 'acid_bass'
  | 'reese_bass'
  | 'fm_bass'
  | 'acoustic_keys'
  | 'electric_keys'
  | 'organ'
  | 'mallet'
  | 'fm_pluck'
  | 'chiptune'
  | 'plucked_string'
  | 'woodwind'
  | 'bowed_string'
  | 'brass'
  | 'synth_lead'
  | 'synth_pad'
  | 'vocal_formant'
  | 'fx_sweep'
  | 'fx_impact';

export type InstrumentId =
  // 1. Drums & Kicks (16)
  | 'kick_808'
  | 'kick_acoustic'
  | 'kick_909'
  | 'kick_trap_sub'
  | 'kick_lofi_vinyl'
  | 'kick_ukg_tight'
  | 'kick_industrial'
  | 'snare_acoustic'
  | 'snare_808'
  | 'snare_909'
  | 'snare_piccolo'
  | 'snare_brush'
  | 'rimshot'
  | 'clap_studio'
  | 'tom_floor'
  | 'tom_rack'
  // 2. Cymbals & Hats (10)
  | 'hat_closed'
  | 'hat_open'
  | 'hat_pedal'
  | 'hat_909_closed'
  | 'hat_lofi_dusty'
  | 'ride_cymbal'
  | 'ride_bell'
  | 'crash_cymbal'
  | 'china_cymbal'
  | 'splash_metallic'
  // 3. World & Percussion (16)
  | 'conga'
  | 'conga_slap'
  | 'bongo'
  | 'djembe'
  | 'tabla'
  | 'taiko'
  | 'timbale'
  | 'cajon'
  | 'surdo'
  | 'darbuka'
  | 'cowbell'
  | 'agogo'
  | 'woodblock'
  | 'clave'
  | 'shaker_cabasa'
  | 'tambourine'
  // 4. Bass & Low-End (12)
  | 'bass_808_sub'
  | 'bass_808_glide'
  | 'bass_acid_303'
  | 'bass_electric_funk'
  | 'bass_precision_pick'
  | 'bass_upright'
  | 'bass_reese'
  | 'bass_slap'
  | 'bass_moog_sub'
  | 'bass_fm_lately'
  | 'bass_dub_sine'
  | 'bass_wobble'
  // 5. Keys & Organs (12)
  | 'piano_grand'
  | 'piano_upright_felt'
  | 'epiano_rhodes'
  | 'epiano_wurlitzer'
  | 'clavinet_funk'
  | 'organ_hammond'
  | 'organ_church_pipe'
  | 'harpsichord'
  | 'celesta'
  | 'accordion'
  | 'synth_dx_epiano'
  | 'piano_house_m1'
  // 6. Mallets & Chromatic (10)
  | 'marimba'
  | 'vibraphone'
  | 'kalimba'
  | 'steelpan'
  | 'tubular_bell'
  | 'xylophone'
  | 'glockenspiel'
  | 'handpan'
  | 'balafon'
  | 'music_box'
  // 7. Synthesizers (14)
  | 'synth_saw_lead'
  | 'synth_dream_pad'
  | 'synth_fm_pluck'
  | 'synth_chiptune'
  | 'synth_supersaw'
  | 'synth_juno_brass'
  | 'synth_arp_acid'
  | 'synth_bell_glass'
  | 'synth_choir_pad'
  | 'synth_cyber_basslead'
  | 'synth_vapor_poly'
  | 'synth_modular_blip'
  | 'synth_sub_drone'
  | 'synth_pluck_trance'
  // 8. Guitars & Plucked (10)
  | 'guitar_clean'
  | 'guitar_nylon'
  | 'guitar_steel_acoustic'
  | 'guitar_jazz_hollow'
  | 'guitar_muted_funk'
  | 'guitar_overdrive'
  | 'harp_concert'
  | 'sitar_pluck'
  | 'koto_japanese'
  | 'banjo_clawhammer'
  // 9. Orchestra & Brass (12)
  | 'strings_orchestra'
  | 'strings_pizzicato'
  | 'cello_solo'
  | 'violin_staccato'
  | 'brass_stab'
  | 'french_horn'
  | 'trumpet_jazz'
  | 'trombone_low'
  | 'saxophone_tenor'
  | 'flute_concert'
  | 'clarinet_warm'
  | 'oboe_expressive'
  // 10. Studio FX & Foley (8)
  | 'fx_sub_drop'
  | 'fx_riser_sweep'
  | 'fx_laser_zap'
  | 'fx_vinyl_crackle'
  | 'fx_tape_stop'
  | 'fx_vocal_chop'
  | 'fx_metal_hit'
  | 'fx_reverse_cymbal';

export interface InstrumentSynthProfile {
  archetype: SynthArchetype;
  wave?: OscillatorType;
  decaySec: number;
  attackSec?: number;
  brightnessHz?: number;
  resonanceQ?: number;
  detuneCents?: number;
  fmRatio?: number;
  fmIndex?: number;
  pitchSweepMult?: number;
  noiseMix?: number;
  chordIntervals?: number[];
  stereoSpread?: number;
}

export interface InstrumentSpec {
  id: InstrumentId;
  name: string;
  shortName: string;
  category: InstrumentCategory;
  midiNote: number;
  isPitched: boolean;
  baseFreqHz: number;
  description: string;
  sunoTag: string;
  tags: string[];
  synth: InstrumentSynthProfile;
}

export interface EnsemblePreset {
  id: string;
  name: string;
  genre: string;
  description: string;
  suggestedBpm: number;
  suggestedKey: MusicalKeyRoot;
  suggestedScale: MusicalScaleId;
  assignments: Record<TrackId, InstrumentId>;
}

export type TimeSignatureId =
  | '4/4'
  | '3/4'
  | '6/8'
  | '5/4'
  | '7/8'
  | '9/8'
  | '11/8'
  | '12/8';

export interface TimeSignatureSpec {
  id: TimeSignatureId;
  label: string;
  steps: number;
  beatsPerBar: number;
  stepsPerBeat: number;
  subdivisionLabel: string;
}

export interface SoundFxConfig {
  pitchSemitones: number; // -12 to +12
  filterCutoff: number; // 15 to 100 (% master low-pass openness)
  delaySend: number; // 0 to 75 (% tempo-synced dotted-8th dub space)
  reverbSend?: number; // 0 to 75 (% studio stereo convolution room reverb)
  drive: number; // 0 to 100 (% master console saturation)
  stereoWidth?: number; // 0 to 150 (% stereo image width, 100 = neutral)
}

export type EqPresetId =
  | 'flat'
  | 'club_sub'
  | 'studio_clarity'
  | 'warm_vinyl'
  | 'neon_scoop'
  | 'punchy_drums'
  | 'custom';

export interface EqBandSpec {
  id: string;
  freqHz: number;
  label: string;
  type: BiquadFilterType;
  q: number;
}

export interface EqConfig {
  enabled: boolean;
  presetId: EqPresetId;
  gains: number[]; // 8 bands in dB (-12 to +12)
}

export type VisualizerMode = 'spectrum' | 'oscilloscope' | 'radial' | 'mirror';

export interface TrackState {
  id: TrackId;
  name: string;
  shortName: string;
  midiNote: number;
  instrumentId?: InstrumentId; // Optional override from the 120-instrument Studio Library
  steps: StepVelocity[];
  length: number; // Polymetric active step length (2..spec.steps)
  ratchets: StepRatchet[];
  probabilities: StepProbability[];
  stepNotes?: number[]; // Optional per-step scale degree index (0..7, -1 = auto groove)
  muted: boolean;
  solo: boolean;
  locked: boolean;
  volume: number; // 0 to 1
  pan?: number; // -1 (L) to +1 (R)
  tuneSemitones?: number; // -12 to +12 per-channel tuning
  tone?: number; // -100 (warm/dark) to +100 (bright/air)
  reverbSend?: number; // 0 to 100 per-channel reverb send multiplier
  delaySend?: number; // 0 to 100 per-channel delay send multiplier
}

export interface GeneratorConfig {
  algorithm: GenerationAlgorithm;
  style: RhythmStyle;
  density: number; // 15 to 95
  syncopation: number; // 0 to 100
  complexity: number; // 0 to 100 (ghost notes, ratchets, probability & accent variety)
  humanize: number; // 0 to 100 (subtle timing & velocity micro-variation)
}

export interface RhythmPattern {
  id: string;
  name: string;
  bpm: number;
  swing: number; // 0 to 65
  timeSignature: TimeSignatureId;
  kit: DrumKitId;
  musicalKey?: MusicalKeyRoot;
  scale?: MusicalScaleId;
  tracks: TrackState[];
  tracksB?: TrackState[];
  arrangement?: ArrangementSection[];
  fx?: SoundFxConfig;
  eq?: EqConfig;
  createdAt: number;
}

export interface PatternMetrics {
  totalSteps: number;
  activeHits: number;
  accentHits: number;
  ghostHits: number;
  ratchetSteps: number;
  probabilisticSteps: number;
  isPolymetric: boolean;
  densityPercent: number;
  syncopationPercent: number;
  barDurationSec: number;
}

export interface SurpriseResult {
  bpm: number;
  swing: number;
  timeSignature: TimeSignatureId;
  kit: DrumKitId;
  config: GeneratorConfig;
  fx: SoundFxConfig;
  tracks: TrackState[];
  tracksB: TrackState[];
  name: string;
}

export type SunoVibeId =
  | 'auto'
  | 'cyberpunk'
  | 'club'
  | 'lofi'
  | 'cinematic'
  | 'afrofusion'
  | 'indie';

export interface SunoExportOptions {
  instrumental: boolean;
  vibe: SunoVibeId;
  songTitle?: string;
}

export interface SunoExportPackage {
  title: string;
  stylePrompt: string;
  lyricsAndStructure: string;
  fullBrief: string;
  detectedInstruments: string[];
  recommendedWavBars: 4 | 8;
}

export interface MidiOutputDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export interface ExternalMidiConfig {
  enabled: boolean;
  outputId: string;
  channel: number; // 1..16 (10 = GM drums)
  sendClock: boolean;
}

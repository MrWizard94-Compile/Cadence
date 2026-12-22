import {
  DrumKitId,
  EqConfig,
  InstrumentId,
  MusicalKeyRoot,
  MusicalScaleId,
  RhythmPattern,
  SoundFxConfig,
  StepVelocity,
  TrackId,
  WavRenderOptions,
} from './types';
import {
  DEFAULT_SOUND_FX,
  DEFAULT_TRACK_PAN,
  TIME_SIGNATURES,
  getStepDurationSeconds,
  normalizeFx,
  normalizeTracks,
} from './rhythmEngine';
import { DEFAULT_EQ_CONFIG, EQ_BANDS, normalizeEqConfig } from './equalizer';
import { encodeWavPcm16, encodeWavPcm24 } from './exporters';
import { triggerLibraryInstrument } from './instrumentSynth';
import { getInstrumentById } from './instrumentLibrary';
import {
  DEFAULT_ARRANGEMENT,
  DEFAULT_KEY,
  DEFAULT_SCALE,
  getArrangementTotalBars,
  resolveArrangementBar,
} from './musicTheory';

export interface ChannelMixOptions {
  pan?: number;
  tuneSemitones?: number;
  tone?: number;
  reverbSend?: number;
  delaySend?: number;
  musicalKey?: MusicalKeyRoot;
  scale?: MusicalScaleId;
  explicitNoteDegree?: number;
  stereoWidth?: number;
  customSampleBuffer?: AudioBuffer;
}

const customTrackSamples: Partial<Record<TrackId, { buffer: AudioBuffer; label: string }>> = {};

export function setCustomTrackSample(
  trackId: TrackId,
  buffer: AudioBuffer | null,
  label = ''
): void {
  if (!buffer) {
    delete customTrackSamples[trackId];
    return;
  }
  customTrackSamples[trackId] = { buffer, label };
}

export function getCustomTrackSample(
  trackId: TrackId
): { buffer: AudioBuffer; label: string } | undefined {
  return customTrackSamples[trackId];
}

export function clearAllCustomTrackSamples(): void {
  (Object.keys(customTrackSamples) as TrackId[]).forEach((k) => {
    delete customTrackSamples[k];
  });
}

export interface AudioVisualizerSnapshot {
  frequencyData: Uint8Array;
  waveformData: Uint8Array;
  peakLeft: number; // 0..1
  peakRight: number; // 0..1
  rms: number; // 0..1
  isActive: boolean;
}

const TRACK_STEREO_PAN: Record<TrackId, number> = {
  kick: 0,
  snare: -0.05,
  closedHat: -0.26,
  openHat: -0.32,
  clap: 0.18,
  perc: 0.28,
  shaker: 0.36,
  accent: -0.22,
};

const METALLIC_HAT_FREQS = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];

function createStereoReverbIR(ctx: BaseAudioContext, durationSec = 1.45): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lpState = 0;
    let seed = ch === 0 ? 0x243f6a88 : 0x85a308d3;
    for (let i = 0; i < length; i++) {
      // Deterministic stereo-decorrelated noise for reproducible high-quality room tail
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const t = i / length;
      // Progressive high-frequency air damping
      const damp = 0.22 + (1 - t) * 0.42;
      lpState = lpState + damp * (white - lpState);
      // Early reflection bloom + smooth exponential decay
      const env = i < sampleRate * 0.015
        ? (i / (sampleRate * 0.015)) * 0.75
        : Math.pow(1 - t, 2.75);
      data[i] = lpState * env * 0.65;
    }
  }
  return buffer;
}

const VELOCITY_GAIN: Record<StepVelocity, number> = {
  0: 0,
  1: 0.34,
  2: 0.72,
  3: 1.0,
};

function createNoiseBuffer(ctx: BaseAudioContext, durationSec = 1.0): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createSaturationCurve(amount = 24): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  if (amount <= 0.5) {
    for (let i = 0; i < samples; i++) {
      curve[i] = (i * 2) / samples - 1;
    }
    return curve;
  }
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function semitonesToRatio(semitones: number): number {
  return Math.pow(2, Math.max(-12, Math.min(12, semitones)) / 12);
}

function cutoffPercentToHz(percent: number): number {
  const norm = Math.max(0.15, Math.min(1, percent / 100));
  return 420 * Math.pow(44, norm);
}

function triggerKick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type =
    kit === 'modular' || kit === 'industrial' || kit === 'glitch' ? 'triangle' : 'sine';

  const startFreq =
    (kit === 'analog'
      ? 148
      : kit === 'acoustic'
        ? 128
        : kit === 'modular'
          ? 220
          : kit === 'lofi'
            ? 112
            : kit === 'world'
              ? 136
              : kit === 'glitch'
                ? 290
                : kit === 'dub'
                  ? 118
                  : 185) * pitchRatio;
  const endFreq =
    (kit === 'analog'
      ? 42
      : kit === 'acoustic'
        ? 48
        : kit === 'modular'
          ? 38
          : kit === 'lofi'
            ? 46
            : kit === 'world'
              ? 64
              : kit === 'glitch'
                ? 44
                : kit === 'dub'
                  ? 44
                  : 40) * pitchRatio;
  const decay =
    kit === 'analog'
      ? 0.42
      : kit === 'acoustic'
        ? 0.28
        : kit === 'modular'
          ? 0.34
          : kit === 'lofi'
            ? 0.26
            : kit === 'world'
              ? 0.32
              : kit === 'glitch'
                ? 0.17
                : kit === 'dub'
                  ? 0.52
                  : 0.38;

  osc.frequency.setValueAtTime(Math.min(16000, startFreq), time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), time + (kit === 'glitch' ? 0.035 : 0.065));
  osc.frequency.exponentialRampToValueAtTime(Math.max(22, endFreq * 0.65), time + decay);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount * 1.15, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  if (kit === 'industrial' || kit === 'lofi' || kit === 'glitch') {
    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(
      kit === 'industrial' ? 42 : kit === 'glitch' ? 30 : 12
    );
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(
      kit === 'lofi' ? 900 : kit === 'glitch' ? 3600 : 2800,
      time
    );
    osc.connect(shaper);
    shaper.connect(lpf);
    lpf.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);

  // Subtle transient click for attack definition
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = kit === 'glitch' ? 'square' : 'triangle';
  clickOsc.frequency.setValueAtTime(
    Math.min(
      14000,
      (kit === 'acoustic'
        ? 1400
        : kit === 'industrial'
          ? 1850
          : kit === 'glitch'
            ? 3200
            : kit === 'lofi' || kit === 'dub'
              ? 520
              : 900) * pitchRatio
    ),
    time
  );
  clickOsc.frequency.exponentialRampToValueAtTime(140, time + (kit === 'glitch' ? 0.011 : 0.018));

  clickGain.gain.setValueAtTime(
    gainAmount *
      (kit === 'acoustic' || kit === 'industrial' || kit === 'glitch'
        ? 0.4
        : kit === 'lofi' || kit === 'dub'
          ? 0.14
          : 0.22),
    time
  );
  clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.02);

  clickOsc.connect(clickGain);
  clickGain.connect(dest);
  clickOsc.start(time);
  clickOsc.stop(time + 0.025);

  // Warm 2nd-harmonic chest punch layer so kicks translate clearly on laptops and studio monitors
  const punchOsc = ctx.createOscillator();
  const punchGain = ctx.createGain();
  punchOsc.type = 'sine';
  punchOsc.frequency.setValueAtTime(Math.min(600, 190 * pitchRatio), time);
  punchOsc.frequency.exponentialRampToValueAtTime(Math.max(48, 86 * pitchRatio), time + 0.055);
  punchGain.gain.setValueAtTime(0.001, time);
  punchGain.gain.linearRampToValueAtTime(gainAmount * 0.36, time + 0.003);
  punchGain.gain.exponentialRampToValueAtTime(0.001, time + 0.095);
  punchOsc.connect(punchGain);
  punchGain.connect(dest);
  punchOsc.start(time);
  punchOsc.stop(time + 0.11);
}

function triggerSnare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type =
    kit === 'modular' || kit === 'lofi' || kit === 'industrial' || kit === 'glitch'
      ? 'bandpass'
      : 'highpass';
  filter.frequency.setValueAtTime(
    Math.min(
      14000,
      (kit === 'acoustic'
        ? 1450
        : kit === 'modular'
          ? 1950
          : kit === 'lofi'
            ? 1250
            : kit === 'world'
              ? 2400
              : kit === 'industrial'
                ? 2800
                : kit === 'glitch'
                  ? 4200
                  : kit === 'dub'
                    ? 1650
                    : 1100) * pitchRatio
    ),
    time
  );
  filter.Q.setValueAtTime(
    kit === 'industrial' || kit === 'glitch' ? 3.8 : kit === 'modular' ? 2.4 : kit === 'dub' ? 1.8 : 0.9,
    time
  );

  const noiseGain = ctx.createGain();
  const noiseDecay =
    kit === 'acoustic'
      ? 0.2
      : kit === 'modular'
        ? 0.13
        : kit === 'lofi'
          ? 0.15
          : kit === 'world'
            ? 0.1
            : kit === 'industrial'
              ? 0.24
              : kit === 'glitch'
                ? 0.075
                : kit === 'dub'
                  ? 0.22
                  : 0.17;
  noiseGain.gain.setValueAtTime(gainAmount * (kit === 'world' ? 0.42 : 0.78), time);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, time + noiseDecay);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(dest);
  noise.start(time);
  noise.stop(time + noiseDecay + 0.02);

  // Snare shell body tone
  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = kit === 'industrial' || kit === 'glitch' ? 'sawtooth' : 'triangle';
  const startBody =
    (kit === 'modular'
      ? 260
      : kit === 'lofi'
        ? 162
        : kit === 'world'
          ? 340
          : kit === 'industrial'
            ? 230
            : kit === 'glitch'
              ? 640
              : kit === 'dub'
                ? 245
                : 195) * pitchRatio;
  bodyOsc.frequency.setValueAtTime(Math.min(12000, startBody), time);
  bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(40, startBody * 0.56), time + 0.09);

  bodyGain.gain.setValueAtTime(gainAmount * (kit === 'world' || kit === 'dub' ? 0.76 : 0.56), time);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, time + (kit === 'glitch' ? 0.07 : 0.12));

  bodyOsc.connect(bodyGain);
  bodyGain.connect(dest);
  bodyOsc.start(time);
  bodyOsc.stop(time + 0.14);

  // Secondary snare shell modal ring (1.58x) for realistic acoustic/studio crack
  const ringOsc = ctx.createOscillator();
  const ringGain = ctx.createGain();
  ringOsc.type = 'sine';
  ringOsc.frequency.setValueAtTime(Math.min(12000, startBody * 1.58), time);
  ringOsc.frequency.exponentialRampToValueAtTime(Math.max(80, startBody * 1.26), time + 0.065);
  ringGain.gain.setValueAtTime(gainAmount * 0.24, time);
  ringGain.gain.exponentialRampToValueAtTime(0.001, time + 0.085);
  ringOsc.connect(ringGain);
  ringGain.connect(dest);
  ringOsc.start(time);
  ringOsc.stop(time + 0.095);
}

function triggerHiHat(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  isOpen: boolean,
  pitchRatio: number
): GainNode {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(
    Math.min(
      16000,
      (kit === 'modular'
        ? 8500
        : kit === 'lofi'
          ? 5200
          : kit === 'world'
            ? 6400
            : kit === 'industrial'
              ? 7800
              : kit === 'glitch'
                ? 9600
                : kit === 'dub'
                  ? 6800
                  : 7000) * Math.pow(pitchRatio, 0.45)
    ),
    time
  );

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(
    Math.min(
      16000,
      (kit === 'acoustic'
        ? 9800
        : kit === 'lofi'
          ? 6400
          : kit === 'industrial'
            ? 11600
            : kit === 'glitch'
              ? 12400
              : kit === 'dub'
                ? 8800
                : 10500) * Math.pow(pitchRatio, 0.45)
    ),
    time
  );
  bp.Q.setValueAtTime(
    kit === 'modular' || kit === 'industrial' || kit === 'glitch' ? 2.8 : 1.1,
    time
  );

  const gain = ctx.createGain();
  const decay = isOpen
    ? kit === 'acoustic' || kit === 'dub'
      ? 0.34
      : kit === 'lofi'
        ? 0.22
        : kit === 'glitch'
          ? 0.16
          : 0.28
    : kit === 'lofi'
      ? 0.042
      : kit === 'glitch'
        ? 0.026
        : 0.052;

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount * (isOpen ? 0.54 : 0.46), time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  source.connect(hp);
  hp.connect(bp);
  bp.connect(gain);

  // Classic 6-oscillator inharmonic metallic cymbal cluster blended with filtered air
  const metalHp = ctx.createBiquadFilter();
  metalHp.type = 'highpass';
  metalHp.frequency.setValueAtTime(Math.min(14000, 5600 * Math.pow(pitchRatio, 0.4)), time);
  const metalGain = ctx.createGain();
  metalGain.gain.setValueAtTime(0.001, time);
  metalGain.gain.linearRampToValueAtTime(
    gainAmount * (isOpen ? 0.22 : 0.18),
    time + 0.0015
  );
  metalGain.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.9);
  for (const mf of METALLIC_HAT_FREQS) {
    const mOsc = ctx.createOscillator();
    mOsc.type = 'square';
    mOsc.frequency.setValueAtTime(
      Math.min(16000, mf * (kit === 'lofi' ? 0.85 : kit === 'glitch' ? 1.25 : 1.0) * Math.pow(pitchRatio, 0.5)),
      time
    );
    mOsc.connect(metalHp);
    mOsc.start(time);
    mOsc.stop(time + decay + 0.03);
  }
  metalHp.connect(metalGain);
  metalGain.connect(gain);

  gain.connect(dest);

  source.start(time);
  source.stop(time + decay + 0.03);
  return gain;
}

function triggerClapOrRim(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  if (kit === 'acoustic' || kit === 'world' || kit === 'dub') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = (kit === 'world' ? 980 : kit === 'dub' ? 680 : 490) * pitchRatio;
    osc.frequency.setValueAtTime(Math.min(12000, baseFreq), time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, baseFreq * 0.45), time + 0.045);

    gain.gain.setValueAtTime(gainAmount * 0.85, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + (kit === 'dub' ? 0.065 : 0.05));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.07);
    return;
  }

  if (kit === 'glitch') {
    // Razor digital burst + FM ping
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(Math.min(14000, 1850 * pitchRatio), time);
    osc.frequency.exponentialRampToValueAtTime(310, time + 0.032);
    gain.gain.setValueAtTime(gainAmount * 0.48, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.038);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.045);
    return;
  }

  const offsets = [0, 0.011, 0.022, 0.034];
  offsets.forEach((offset, idx) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      Math.min(
        14000,
        (kit === 'modular'
          ? 2100
          : kit === 'lofi'
            ? 1050
            : kit === 'industrial'
              ? 2450
              : 1380) * Math.pow(pitchRatio, 0.5)
      ),
      time + offset
    );
    bp.Q.setValueAtTime(kit === 'industrial' ? 2.6 : 1.7, time + offset);

    const g = ctx.createGain();
    const isTail = idx === offsets.length - 1;
    const dur = isTail ? (kit === 'lofi' ? 0.12 : 0.17) : 0.022;
    g.gain.setValueAtTime(gainAmount * (isTail ? 0.62 : 0.42), time + offset);
    g.gain.exponentialRampToValueAtTime(0.001, time + offset + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(time + offset);
    src.stop(time + offset + dur + 0.02);
  });
}

function triggerPercOrTom(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  if (kit === 'modular' || kit === 'industrial' || kit === 'glitch') {
    osc.type = kit === 'glitch' ? 'sawtooth' : 'sine';
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    mod.frequency.setValueAtTime(
      Math.min(12000, (kit === 'industrial' ? 420 : kit === 'glitch' ? 980 : 620) * pitchRatio),
      time
    );
    modGain.gain.setValueAtTime(
      kit === 'industrial' ? 540 : kit === 'glitch' ? 860 : 320,
      time
    );
    modGain.gain.exponentialRampToValueAtTime(1, time + (kit === 'glitch' ? 0.045 : 0.09));

    osc.frequency.setValueAtTime(
      Math.min(12000, (kit === 'industrial' ? 260 : kit === 'glitch' ? 520 : 360) * pitchRatio),
      time
    );
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, 110 * pitchRatio), time + 0.13);

    mod.connect(modGain);
    modGain.connect(osc.frequency);
    mod.start(time);
    mod.stop(time + 0.15);
  } else {
    osc.type = kit === 'world' || kit === 'dub' ? 'sine' : 'triangle';
    const startFreq =
      (kit === 'acoustic'
        ? 220
        : kit === 'lofi'
          ? 185
          : kit === 'world'
            ? 310
            : kit === 'dub'
              ? 280
              : 255) * pitchRatio;
    const endFreq =
      (kit === 'world' ? 195 : kit === 'dub' ? 165 : kit === 'lofi' ? 96 : 112) * pitchRatio;
    osc.frequency.setValueAtTime(Math.min(12000, startFreq), time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), time + 0.16);
  }

  const decay = kit === 'world' || kit === 'dub' ? 0.22 : kit === 'glitch' ? 0.09 : 0.18;
  gain.gain.setValueAtTime(gainAmount * 0.78, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);
}

function triggerShaker(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(
    Math.min(
      16000,
      (kit === 'lofi'
        ? 4400
        : kit === 'world' || kit === 'dub'
          ? 6800
          : kit === 'industrial' || kit === 'glitch'
            ? 9400
            : 7600) * Math.pow(pitchRatio, 0.35)
    ),
    time
  );
  bp.Q.setValueAtTime(kit === 'world' ? 1.8 : 2.6, time);

  const gain = ctx.createGain();
  const dur = kit === 'world' ? 0.085 : kit === 'glitch' ? 0.032 : 0.065;
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount * 0.42, time + (kit === 'glitch' ? 0.002 : 0.014));
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  src.connect(bp);
  bp.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + dur + 0.02);
}

function triggerAccentBell(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number
) {
  const pair: [number, number] =
    kit === 'world'
      ? [640, 960]
      : kit === 'dub'
        ? [520, 780]
        : kit === 'glitch'
          ? [1320, 2110]
          : kit === 'industrial'
            ? [420, 715]
            : kit === 'lofi'
              ? [480, 720]
              : [540, 800];

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(
    Math.min(14000, (kit === 'industrial' ? 1200 : 1550) * Math.pow(pitchRatio, 0.6)),
    time
  );
  bp.Q.setValueAtTime(kit === 'world' || kit === 'dub' ? 2.4 : 1.6, time);

  const gain = ctx.createGain();
  const decay = kit === 'world' || kit === 'dub' ? 0.28 : kit === 'glitch' ? 0.11 : 0.19;
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(gainAmount * 0.56, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

  for (const freq of pair) {
    const osc = ctx.createOscillator();
    osc.type = kit === 'world' || kit === 'dub' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(Math.min(14000, freq * pitchRatio), time);
    osc.connect(bp);
    osc.start(time);
    osc.stop(time + decay + 0.02);
  }

  bp.connect(gain);
  gain.connect(dest);
}

function triggerMetronome(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  accent: boolean
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(accent ? 1560 : 1040, time);
  gain.gain.setValueAtTime(accent ? 0.25 : 0.14, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.032);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.04);
}

function routeVoiceTrigger(
  ctx: BaseAudioContext,
  dryDest: AudioNode,
  delayDest: AudioNode | null,
  reverbDest: AudioNode | null,
  noiseBuffer: AudioBuffer,
  trackId: TrackId,
  time: number,
  gainAmount: number,
  kit: DrumKitId,
  pitchRatio: number,
  instrumentId?: InstrumentId,
  stepIndex = 0,
  channel?: ChannelMixOptions
): GainNode | null {
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(1.0, time);

  // Per-channel Tone EQ shaping (-100 warm dark .. +100 bright studio air)
  let stageNode: AudioNode = bus;
  const toneVal = channel?.tone ?? 0;
  if (Math.abs(toneVal) >= 4) {
    const toneFilter = ctx.createBiquadFilter();
    if (toneVal < 0) {
      toneFilter.type = 'lowpass';
      const darkHz = 18000 * Math.pow(0.06, Math.abs(toneVal) / 100);
      toneFilter.frequency.setValueAtTime(Math.max(480, darkHz), time);
    } else {
      toneFilter.type = 'highshelf';
      toneFilter.frequency.setValueAtTime(2400, time);
      toneFilter.gain.setValueAtTime((toneVal / 100) * 9.5, time);
    }
    stageNode.connect(toneFilter);
    stageNode = toneFilter;
  }

  // Per-channel Stereo Pan scaled by Master Stereo Width (0..150%)
  const basePan = channel?.pan ?? DEFAULT_TRACK_PAN[trackId] ?? TRACK_STEREO_PAN[trackId] ?? 0;
  const widthFactor = Math.max(0, Math.min(1.5, (channel?.stereoWidth ?? 100) / 100));
  const panValue = Math.max(-1, Math.min(1, basePan * widthFactor));
  let routedOut: AudioNode = stageNode;
  if (typeof ctx.createStereoPanner === 'function' && Math.abs(panValue) > 0.01) {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panValue, time);
    stageNode.connect(panner);
    routedOut = panner;
  }

  routedOut.connect(dryDest);
  const isSubLow =
    (trackId === 'kick' && !instrumentId) ||
    instrumentId === 'kick_808' ||
    instrumentId === 'kick_acoustic' ||
    instrumentId === 'kick_909' ||
    instrumentId === 'kick_trap_sub' ||
    instrumentId === 'bass_808_sub' ||
    instrumentId === 'bass_808_glide' ||
    instrumentId === 'bass_dub_sine';

  const chDelayMult =
    typeof channel?.delaySend === 'number'
      ? Math.max(0, Math.min(1, channel.delaySend / 100))
      : isSubLow
        ? 0
        : 1;
  if (delayDest && chDelayMult > 0.02) {
    if (chDelayMult < 0.98) {
      const dg = ctx.createGain();
      dg.gain.setValueAtTime(chDelayMult, time);
      routedOut.connect(dg);
      dg.connect(delayDest);
    } else {
      routedOut.connect(delayDest);
    }
  }

  const chReverbMult =
    typeof channel?.reverbSend === 'number'
      ? Math.max(0, Math.min(1, channel.reverbSend / 100))
      : isSubLow
        ? 0.18
        : 1;
  if (reverbDest && chReverbMult > 0.02) {
    if (chReverbMult < 0.98) {
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(chReverbMult, time);
      routedOut.connect(rg);
      rg.connect(reverbDest);
    } else {
      routedOut.connect(reverbDest);
    }
  }

  const channelTune = channel?.tuneSemitones ?? 0;
  const combinedPitchRatio = pitchRatio * Math.pow(2, channelTune / 12);

  // If a custom imported sample/slice from Audio Lab is assigned to this track, play it through the studio chain
  const customSample = channel?.customSampleBuffer ?? customTrackSamples[trackId]?.buffer;
  if (customSample) {
    const src = ctx.createBufferSource();
    src.buffer = customSample;
    src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(4.0, combinedPitchRatio)), time);
    const amp = ctx.createGain();
    const peakGain = Math.max(0.02, Math.min(1.25, gainAmount * 1.15));
    const maxDur = Math.min(customSample.duration / Math.max(0.25, combinedPitchRatio), 4.0);
    amp.gain.setValueAtTime(0.0001, time);
    amp.gain.linearRampToValueAtTime(peakGain, time + 0.004);
    amp.gain.setValueAtTime(peakGain, time + Math.max(0.01, maxDur - 0.025));
    amp.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.02, maxDur));
    src.connect(amp);
    amp.connect(bus);
    src.start(time);
    src.stop(time + Math.max(0.03, maxDur + 0.01));
    return null;
  }

  if (instrumentId) {
    return triggerLibraryInstrument(
      ctx,
      bus,
      noiseBuffer,
      instrumentId,
      time,
      gainAmount,
      pitchRatio,
      {
        stepIndex,
        musicalKey: channel?.musicalKey,
        scale: channel?.scale,
        explicitNoteDegree: channel?.explicitNoteDegree,
        tuneSemitones: channelTune,
      }
    );
  }

  switch (trackId) {
    case 'kick':
      triggerKick(ctx, bus, time, gainAmount, kit, combinedPitchRatio);
      return null;
    case 'snare':
      triggerSnare(ctx, bus, noiseBuffer, time, gainAmount, kit, combinedPitchRatio);
      return null;
    case 'closedHat':
      triggerHiHat(ctx, bus, noiseBuffer, time, gainAmount, kit, false, combinedPitchRatio);
      return null;
    case 'openHat':
      return triggerHiHat(ctx, bus, noiseBuffer, time, gainAmount, kit, true, combinedPitchRatio);
    case 'clap':
      triggerClapOrRim(ctx, bus, noiseBuffer, time, gainAmount, kit, combinedPitchRatio);
      return null;
    case 'perc':
      triggerPercOrTom(ctx, bus, time, gainAmount, kit, combinedPitchRatio);
      return null;
    case 'shaker':
      triggerShaker(ctx, bus, noiseBuffer, time, gainAmount, kit, combinedPitchRatio);
      return null;
    case 'accent':
      triggerAccentBell(ctx, bus, time, gainAmount, kit, combinedPitchRatio);
      return null;
  }
}

export class RhythmAudioEngine {
  private ctx: AudioContext | null = null;
  private voiceBus: GainNode | null = null;
  private delaySendBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayReturnGain: GainNode | null = null;
  private reverbSendBus: GainNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private masterDrive: WaveShaperNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private masterFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private leftAnalyser: AnalyserNode | null = null;
  private rightAnalyser: AnalyserNode | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> = new Uint8Array(128);
  private waveBuf: Uint8Array<ArrayBuffer> = new Uint8Array(256);
  private leftWaveBuf: Float32Array<ArrayBuffer> = new Float32Array(256);
  private rightWaveBuf: Float32Array<ArrayBuffer> = new Float32Array(256);
  private noiseBuffer: AudioBuffer | null = null;
  private activeOpenHatGain: GainNode | null = null;
  private currentFx: SoundFxConfig = { ...DEFAULT_SOUND_FX };
  private currentEq: EqConfig = normalizeEqConfig(DEFAULT_EQ_CONFIG);
  private currentBpm = 120;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const now = this.ctx.currentTime;

      // Studio glue compressor + transparent brickwall peak limiter
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, now);
      compressor.knee.setValueAtTime(14, now);
      compressor.ratio.setValueAtTime(3.6, now);
      compressor.attack.setValueAtTime(0.004, now);
      compressor.release.setValueAtTime(0.13, now);

      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-1.2, now);
      limiter.knee.setValueAtTime(0, now);
      limiter.ratio.setValueAtTime(20, now);
      limiter.attack.setValueAtTime(0.001, now);
      limiter.release.setValueAtTime(0.055, now);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.88, now);

      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.setValueAtTime(cutoffPercentToHz(this.currentFx.filterCutoff), now);
      this.masterFilter.Q.setValueAtTime(0.8, now);

      this.masterDrive = this.ctx.createWaveShaper();
      this.masterDrive.curve = createSaturationCurve(this.currentFx.drive * 0.55);
      this.masterDrive.oversample = '2x';

      // 8-band mastering parametric EQ chain
      this.eqNodes = EQ_BANDS.map((band, idx) => {
        const node = this.ctx!.createBiquadFilter();
        node.type = band.type;
        node.frequency.setValueAtTime(band.freqHz, now);
        node.Q.setValueAtTime(band.q, now);
        node.gain.setValueAtTime(
          this.currentEq.enabled ? (this.currentEq.gains[idx] ?? 0) : 0,
          now
        );
        return node;
      });

      this.voiceBus = this.ctx.createGain();
      this.voiceBus.gain.setValueAtTime(1.0, now);

      // Tempo-synced warm dub space delay send
      this.delaySendBus = this.ctx.createGain();
      this.delaySendBus.gain.setValueAtTime(1.0, now);

      const delayHpf = this.ctx.createBiquadFilter();
      delayHpf.type = 'highpass';
      delayHpf.frequency.setValueAtTime(340, now);

      this.delayNode = this.ctx.createDelay(1.5);
      this.delayNode.delayTime.setValueAtTime(this.computeDottedEighthSec(this.currentBpm), now);

      const delayTapeLpf = this.ctx.createBiquadFilter();
      delayTapeLpf.type = 'lowpass';
      delayTapeLpf.frequency.setValueAtTime(2900, now);

      const feedback = this.ctx.createGain();
      feedback.gain.setValueAtTime(0.4, now);

      this.delayReturnGain = this.ctx.createGain();
      this.delayReturnGain.gain.setValueAtTime((this.currentFx.delaySend / 100) * 0.72, now);

      this.delaySendBus.connect(delayHpf);
      delayHpf.connect(this.delayNode);
      this.delayNode.connect(delayTapeLpf);
      delayTapeLpf.connect(feedback);
      feedback.connect(this.delayNode);
      delayTapeLpf.connect(this.delayReturnGain);
      this.delayReturnGain.connect(this.masterDrive);

      // True algorithmic stereo studio convolution room reverb
      this.reverbSendBus = this.ctx.createGain();
      this.reverbSendBus.gain.setValueAtTime(1.0, now);
      const revHpf = this.ctx.createBiquadFilter();
      revHpf.type = 'highpass';
      revHpf.frequency.setValueAtTime(260, now);
      const convolver = this.ctx.createConvolver();
      convolver.buffer = createStereoReverbIR(this.ctx, 1.45);
      this.reverbReturnGain = this.ctx.createGain();
      this.reverbReturnGain.gain.setValueAtTime(
        ((this.currentFx.reverbSend ?? 18) / 100) * 0.58,
        now
      );

      this.reverbSendBus.connect(revHpf);
      revHpf.connect(convolver);
      convolver.connect(this.reverbReturnGain);
      this.reverbReturnGain.connect(this.masterDrive);

      // Real-time stereo analyzer tap for live visualizer & L/R meters
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.waveBuf = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));

      const splitter = this.ctx.createChannelSplitter(2);
      this.leftAnalyser = this.ctx.createAnalyser();
      this.leftAnalyser.fftSize = 256;
      this.rightAnalyser = this.ctx.createAnalyser();
      this.rightAnalyser.fftSize = 256;
      this.leftWaveBuf = new Float32Array(new ArrayBuffer(this.leftAnalyser.fftSize * 4));
      this.rightWaveBuf = new Float32Array(new ArrayBuffer(this.rightAnalyser.fftSize * 4));

      // Connect mastering chain: voiceBus -> drive -> EQ[0..7] -> filter -> masterGain -> comp -> limiter -> analyser -> destination
      this.voiceBus.connect(this.masterDrive);
      let cursor: AudioNode = this.masterDrive;
      for (const eqNode of this.eqNodes) {
        cursor.connect(eqNode);
        cursor = eqNode;
      }
      cursor.connect(this.masterFilter);
      this.masterFilter.connect(this.masterGain);
      this.masterGain.connect(compressor);
      compressor.connect(limiter);
      limiter.connect(this.analyser);
      limiter.connect(splitter);
      splitter.connect(this.leftAnalyser, 0);
      splitter.connect(this.rightAnalyser, 1);
      this.analyser.connect(this.ctx.destination);

      this.noiseBuffer = createNoiseBuffer(this.ctx, 1.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private computeDottedEighthSec(bpm: number): number {
    const dotted = (60 / Math.max(50, bpm)) * 0.75;
    return Math.max(0.12, Math.min(1.1, dotted));
  }

  public updateFx(fx: SoundFxConfig, bpm: number): void {
    this.currentFx = normalizeFx(fx);
    this.currentBpm = bpm;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (this.masterFilter) {
      const hz = cutoffPercentToHz(this.currentFx.filterCutoff);
      const q =
        this.currentFx.filterCutoff < 85
          ? 1.0 + ((85 - this.currentFx.filterCutoff) / 70) * 2.2
          : 0.75;
      this.masterFilter.frequency.setTargetAtTime(hz, now, 0.025);
      this.masterFilter.Q.setTargetAtTime(q, now, 0.025);
    }
    if (this.masterDrive) {
      this.masterDrive.curve = createSaturationCurve(this.currentFx.drive * 0.55);
    }
    if (this.delayReturnGain) {
      this.delayReturnGain.gain.setTargetAtTime((this.currentFx.delaySend / 100) * 0.72, now, 0.03);
    }
    if (this.reverbReturnGain) {
      this.reverbReturnGain.gain.setTargetAtTime(
        ((this.currentFx.reverbSend ?? 18) / 100) * 0.58,
        now,
        0.03
      );
    }
    if (this.delayNode) {
      this.delayNode.delayTime.setTargetAtTime(this.computeDottedEighthSec(bpm), now, 0.04);
    }
  }

  public updateEq(eq: EqConfig): void {
    this.currentEq = normalizeEqConfig(eq);
    if (!this.ctx || this.eqNodes.length === 0) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.eqNodes.length; i++) {
      const gainDb = this.currentEq.enabled ? (this.currentEq.gains[i] ?? 0) : 0;
      this.eqNodes[i].gain.setTargetAtTime(gainDb, now, 0.02);
    }
  }

  public getVisualizerSnapshot(): AudioVisualizerSnapshot {
    if (!this.analyser || !this.leftAnalyser || !this.rightAnalyser) {
      return {
        frequencyData: this.freqBuf,
        waveformData: this.waveBuf,
        peakLeft: 0,
        peakRight: 0,
        rms: 0,
        isActive: false,
      };
    }

    this.analyser.getByteFrequencyData(this.freqBuf);
    this.analyser.getByteTimeDomainData(this.waveBuf);
    this.leftAnalyser.getFloatTimeDomainData(this.leftWaveBuf);
    this.rightAnalyser.getFloatTimeDomainData(this.rightWaveBuf);

    let maxL = 0;
    let maxR = 0;
    let sumSq = 0;
    const len = this.leftWaveBuf.length;
    for (let i = 0; i < len; i++) {
      const l = Math.abs(this.leftWaveBuf[i]);
      const r = Math.abs(this.rightWaveBuf[i]);
      if (l > maxL) maxL = l;
      if (r > maxR) maxR = r;
      sumSq += 0.5 * (l * l + r * r);
    }
    const rms = Math.min(1, Math.sqrt(sumSq / Math.max(1, len)) * 1.9);
    const peakLeft = Math.min(1, maxL * 1.15);
    const peakRight = Math.min(1, maxR * 1.15);

    return {
      frequencyData: this.freqBuf,
      waveformData: this.waveBuf,
      peakLeft,
      peakRight,
      rms,
      isActive: peakLeft > 0.004 || peakRight > 0.004,
    };
  }

  public getCurrentTime(): number {
    const ctx = this.ensureContext();
    return ctx ? ctx.currentTime : 0;
  }

  public resume(): void {
    this.ensureContext();
  }

  public triggerVoice(
    trackId: TrackId,
    velocity: StepVelocity,
    volume: number,
    kit: DrumKitId,
    scheduledTime?: number,
    velocityScale = 1.0,
    instrumentId?: InstrumentId,
    stepIndex = 0,
    channel?: ChannelMixOptions
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceBus || !this.noiseBuffer || velocity === 0) return;

    const time = scheduledTime ?? ctx.currentTime;
    const gainAmount = Math.max(
      0.01,
      Math.min(1.0, VELOCITY_GAIN[velocity] * volume * velocityScale)
    );
    const pitchRatio = semitonesToRatio(this.currentFx.pitchSemitones);

    if ((trackId === 'closedHat' || instrumentId === 'hat_closed' || instrumentId === 'hat_909_closed') && this.activeOpenHatGain) {
      try {
        this.activeOpenHatGain.gain.cancelScheduledValues(time);
        this.activeOpenHatGain.gain.setTargetAtTime(0.0001, time, 0.008);
      } catch {
        // Ignore if open hat already finished
      }
      this.activeOpenHatGain = null;
    }

    const openHatNode = routeVoiceTrigger(
      ctx,
      this.voiceBus,
      this.currentFx.delaySend > 0 ? this.delaySendBus : null,
      (this.currentFx.reverbSend ?? 18) > 0 ? this.reverbSendBus : null,
      this.noiseBuffer,
      trackId,
      time,
      gainAmount,
      kit,
      pitchRatio,
      instrumentId,
      stepIndex,
      {
        ...channel,
        stereoWidth: this.currentFx.stereoWidth ?? 100,
      }
    );
    if (openHatNode) {
      this.activeOpenHatGain = openHatNode;
    }
  }

  public auditionInstrument(
    instrumentId: InstrumentId,
    stepIndex = 0,
    musicalKey: MusicalKeyRoot = DEFAULT_KEY,
    scale: MusicalScaleId = DEFAULT_SCALE,
    playRiffPreview = false
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceBus || !this.noiseBuffer) return;
    const pitchRatio = semitonesToRatio(this.currentFx.pitchSemitones);
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1.0, ctx.currentTime);
    bus.connect(this.voiceBus);
    if ((this.currentFx.reverbSend ?? 18) > 0 && this.reverbSendBus) {
      bus.connect(this.reverbSendBus);
    }

    const spec = getInstrumentById(instrumentId);
    if (playRiffPreview && spec?.isPitched) {
      // Musical 3-note scale motif preview (Root -> 3rd -> 5th) so producers hear melodic character
      const degrees = [0, 2, 4];
      degrees.forEach((deg, idx) => {
        triggerLibraryInstrument(
          ctx,
          bus,
          this.noiseBuffer!,
          instrumentId,
          ctx.currentTime + idx * 0.14,
          idx === 0 ? 0.85 : 0.72,
          pitchRatio,
          {
            stepIndex: idx,
            musicalKey,
            scale,
            explicitNoteDegree: deg,
          }
        );
      });
      return;
    }

    triggerLibraryInstrument(
      ctx,
      bus,
      this.noiseBuffer,
      instrumentId,
      ctx.currentTime,
      0.85,
      pitchRatio,
      {
        stepIndex,
        musicalKey,
        scale,
      }
    );
  }

  public triggerMetronomeClick(accent: boolean, scheduledTime?: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    triggerMetronome(ctx, this.masterGain, scheduledTime ?? ctx.currentTime, accent);
  }
}

async function renderOfflinePatternBuffer(
  pattern: RhythmPattern,
  options: WavRenderOptions = {},
  onlyTrackId?: TrackId
): Promise<AudioBuffer> {
  const sampleRate = options.sampleRate ?? 44100;
  const useArrangement = Boolean(options.useArrangement);
  const arrangement =
    pattern.arrangement && pattern.arrangement.length > 0
      ? pattern.arrangement
      : DEFAULT_ARRANGEMENT;

  const spec = TIME_SIGNATURES[pattern.timeSignature];
  const stepSec = getStepDurationSeconds(pattern.bpm, pattern.timeSignature);
  const clampedBars = useArrangement
    ? Math.max(1, Math.min(32, getArrangementTotalBars(arrangement)))
    : Math.max(1, Math.min(16, Math.round(options.bars ?? 2)));
  const fx = normalizeFx(pattern.fx);
  const eq = normalizeEqConfig(pattern.eq);
  const keyRoot = pattern.musicalKey ?? DEFAULT_KEY;
  const scaleId = pattern.scale ?? DEFAULT_SCALE;
  const tailSec = fx.delaySend > 0 || (fx.reverbSend ?? 0) > 0 ? 1.45 : 0.45;
  const totalDuration = clampedBars * spec.steps * stepSec + tailSec;
  const totalFrames = Math.ceil(totalDuration * sampleRate);

  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, 0);
  compressor.ratio.setValueAtTime(3.6, 0);

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.2, 0);
  limiter.knee.setValueAtTime(0, 0);
  limiter.ratio.setValueAtTime(20, 0);
  limiter.attack.setValueAtTime(0.001, 0);
  limiter.release.setValueAtTime(0.055, 0);

  const master = offline.createGain();
  master.gain.setValueAtTime(0.88, 0);

  const masterFilter = offline.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.setValueAtTime(cutoffPercentToHz(fx.filterCutoff), 0);
  masterFilter.Q.setValueAtTime(
    fx.filterCutoff < 85 ? 1.0 + ((85 - fx.filterCutoff) / 70) * 2.2 : 0.75,
    0
  );

  const masterDrive = offline.createWaveShaper();
  masterDrive.curve = createSaturationCurve(fx.drive * 0.55);

  const eqNodes = EQ_BANDS.map((band, idx) => {
    const node = offline.createBiquadFilter();
    node.type = band.type;
    node.frequency.setValueAtTime(band.freqHz, 0);
    node.Q.setValueAtTime(band.q, 0);
    node.gain.setValueAtTime(eq.enabled ? (eq.gains[idx] ?? 0) : 0, 0);
    return node;
  });

  const voiceBus = offline.createGain();
  voiceBus.gain.setValueAtTime(1.0, 0);

  let delaySendBus: GainNode | null = null;
  if (fx.delaySend > 0) {
    delaySendBus = offline.createGain();
    const hpf = offline.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(340, 0);
    const delay = offline.createDelay(1.5);
    delay.delayTime.setValueAtTime(Math.max(0.12, Math.min(1.1, (60 / pattern.bpm) * 0.75)), 0);
    const tapeLpf = offline.createBiquadFilter();
    tapeLpf.type = 'lowpass';
    tapeLpf.frequency.setValueAtTime(2900, 0);
    const fb = offline.createGain();
    fb.gain.setValueAtTime(0.4, 0);
    const ret = offline.createGain();
    ret.gain.setValueAtTime((fx.delaySend / 100) * 0.72, 0);

    delaySendBus.connect(hpf);
    hpf.connect(delay);
    delay.connect(tapeLpf);
    tapeLpf.connect(fb);
    fb.connect(delay);
    tapeLpf.connect(ret);
    ret.connect(masterDrive);
  }

  let reverbSendBus: GainNode | null = null;
  if ((fx.reverbSend ?? 18) > 0) {
    reverbSendBus = offline.createGain();
    const revHpf = offline.createBiquadFilter();
    revHpf.type = 'highpass';
    revHpf.frequency.setValueAtTime(260, 0);
    const conv = offline.createConvolver();
    conv.buffer = createStereoReverbIR(offline, 1.45);
    const ret = offline.createGain();
    ret.gain.setValueAtTime(((fx.reverbSend ?? 18) / 100) * 0.58, 0);

    reverbSendBus.connect(revHpf);
    revHpf.connect(conv);
    conv.connect(ret);
    ret.connect(masterDrive);
  }

  voiceBus.connect(masterDrive);
  let cursor: AudioNode = masterDrive;
  for (const eqNode of eqNodes) {
    cursor.connect(eqNode);
    cursor = eqNode;
  }
  cursor.connect(masterFilter);
  masterFilter.connect(master);
  master.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(offline.destination);

  const noiseBuffer = createNoiseBuffer(offline, 1.0);
  const normA = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const normB = pattern.tracksB
    ? normalizeTracks(pattern.tracksB, pattern.timeSignature)
    : normA;
  const swingRatio = (pattern.swing / 100) * 0.5;
  const pitchRatio = semitonesToRatio(fx.pitchSemitones);

  for (let bar = 0; bar < clampedBars; bar++) {
    const arrState = useArrangement ? resolveArrangementBar(arrangement, bar) : null;
    const bankTracks = arrState?.activeBank === 'B' ? normB : normA;
    const focus = arrState?.section.focus ?? 'full';
    const hasSolo = bankTracks.some((t) => t.solo);
    const audibleTracks = onlyTrackId
      ? bankTracks.filter((t) => t.id === onlyTrackId)
      : bankTracks.filter((t) => (hasSolo ? t.solo : !t.muted));

    for (let step = 0; step < spec.steps; step++) {
      const globalStep = bar * spec.steps + step;
      const swingOffset = step % 2 === 1 ? stepSec * swingRatio : 0;
      const baseTime = globalStep * stepSec + swingOffset + 0.01;

      for (const track of audibleTracks) {
        const instSpec = getInstrumentById(track.instrumentId);
        const isMelodic = Boolean(instSpec?.isPitched);
        if (focus === 'noKick' && track.id === 'kick') continue;
        if (focus === 'drumsOnly' && isMelodic) continue;
        if (focus === 'melodicOnly' && !isMelodic) continue;

        const trackLen = Math.max(2, Math.min(spec.steps, track.length || spec.steps));
        const localStep = globalStep % trackLen;
        const vel = track.steps[localStep] ?? 0;
        if (vel === 0) continue;

        const ratchet = track.ratchets?.[localStep] ?? 1;
        const subStepSec = stepSec / ratchet;

        for (let r = 0; r < ratchet; r++) {
          const hitTime = baseTime + r * subStepSec;
          const rScale = r === 0 ? 1.0 : Math.max(0.55, 1.0 - r * 0.16);
          const gainAmount = Math.max(
            0.01,
            Math.min(1.0, VELOCITY_GAIN[vel] * track.volume * rScale)
          );
          routeVoiceTrigger(
            offline,
            voiceBus,
            delaySendBus,
            reverbSendBus,
            noiseBuffer,
            track.id,
            hitTime,
            gainAmount,
            pattern.kit,
            pitchRatio,
            track.instrumentId,
            localStep,
            {
              pan: track.pan,
              tuneSemitones: track.tuneSemitones,
              tone: focus === 'filtered' ? Math.min(-55, track.tone ?? 0) : track.tone,
              reverbSend: track.reverbSend,
              delaySend: track.delaySend,
              musicalKey: keyRoot,
              scale: scaleId,
              explicitNoteDegree: track.stepNotes?.[localStep],
              stereoWidth: fx.stereoWidth ?? 100,
            }
          );
        }
      }
    }
  }

  return offline.startRendering();
}

async function renderOfflinePatternMix(
  pattern: RhythmPattern,
  options: WavRenderOptions = {},
  onlyTrackId?: TrackId
): Promise<Uint8Array> {
  const sampleRate = options.sampleRate ?? 44100;
  const bitDepth = options.bitDepth ?? 16;
  const rendered = await renderOfflinePatternBuffer(pattern, options, onlyTrackId);
  return bitDepth === 24
    ? encodeWavPcm24(rendered.getChannelData(0), rendered.getChannelData(1), sampleRate)
    : encodeWavPcm16(rendered.getChannelData(0), rendered.getChannelData(1), sampleRate);
}

/**
 * Renders the current pattern offline directly to a stereo AudioBuffer
 * for instant spectral analysis, stem splitting, and transient slicing.
 */
export async function renderPatternToAudioBuffer(
  pattern: RhythmPattern,
  barsOrOptions: number | WavRenderOptions = 2
): Promise<AudioBuffer> {
  const opts: WavRenderOptions =
    typeof barsOrOptions === 'number' ? { bars: barsOrOptions } : barsOrOptions;
  return renderOfflinePatternBuffer(pattern, opts);
}

/**
 * Renders the current pattern (or full Song Arrangement) offline via OfflineAudioContext
 * into a downloadable 16-bit or 24-bit stereo WAV file (44.1 kHz or 48 kHz).
 */
export async function renderPatternToWav(
  pattern: RhythmPattern,
  barsOrOptions: number | WavRenderOptions = 2
): Promise<Uint8Array> {
  const opts: WavRenderOptions =
    typeof barsOrOptions === 'number' ? { bars: barsOrOptions } : barsOrOptions;
  return renderOfflinePatternMix(pattern, opts);
}

/**
 * Renders an isolated single-track stereo WAV stem (16-bit or 24-bit, 44.1/48 kHz)
 * for direct drag-and-drop into Ableton, Logic, Pro Tools, or FL Studio.
 */
export async function renderTrackStemToWav(
  pattern: RhythmPattern,
  trackId: TrackId,
  barsOrOptions: number | WavRenderOptions = 2
): Promise<Uint8Array> {
  const opts: WavRenderOptions =
    typeof barsOrOptions === 'number' ? { bars: barsOrOptions } : barsOrOptions;
  return renderOfflinePatternMix(pattern, opts, trackId);
}

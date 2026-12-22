import {
  DrumKitId,
  InstrumentId,
  RhythmPattern,
  StepProbability,
  StepRatchet,
  StepVelocity,
  SunoExportOptions,
  SunoExportPackage,
  SunoVibeId,
  TimeSignatureId,
  TrackId,
} from './types';
import {
  KIT_LABEL_MAP,
  TIME_SIGNATURES,
  TRACK_METADATA,
  computePatternMetrics,
  normalizeFx,
  normalizeTracks,
} from './rhythmEngine';
import {
  VALID_INSTRUMENT_IDS,
  getInstrumentById,
  getTrackDisplayMeta,
} from './instrumentLibrary';
import {
  DEFAULT_KEY,
  DEFAULT_SCALE,
  formatKeyScaleLabel,
  resolvePitchedMidiNote,
} from './musicTheory';

const VALID_TIME_SIGNATURES = new Set<TimeSignatureId>([
  '4/4',
  '3/4',
  '6/8',
  '5/4',
  '7/8',
  '9/8',
  '11/8',
  '12/8',
]);
const VALID_KITS = new Set<DrumKitId>([
  'analog',
  'acoustic',
  'modular',
  'lofi',
  'world',
  'industrial',
  'glitch',
  'dub',
]);

const PROB_TO_CHAR: Record<StepProbability, string> = {
  100: '3',
  75: '2',
  50: '1',
  25: '0',
};

const CHAR_TO_PROB: Record<string, StepProbability> = {
  '3': 100,
  '2': 75,
  '1': 50,
  '0': 25,
};

/**
 * Encodes a rhythm pattern into a compact, portable CAD1-... code string.
 * Polymeter lengths, ratchets, probabilities, and master FX are included compactly when non-default.
 */
export function encodePatternCode(pattern: RhythmPattern): string {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const specSteps = TIME_SIGNATURES[pattern.timeSignature].steps;
  const hasPolymeter = normalized.some((tr) => tr.length !== specSteps);
  const hasRatchets = normalized.some((tr) => tr.ratchets.some((r) => r > 1));
  const hasProbs = normalized.some((tr) => tr.probabilities.some((p) => p < 100));
  const fx = normalizeFx(pattern.fx);
  const hasFx =
    fx.pitchSemitones !== 0 ||
    fx.filterCutoff !== 100 ||
    fx.delaySend !== 0 ||
    fx.drive !== 0;

  const payload: Record<string, unknown> = {
    v: 1,
    n: pattern.name.slice(0, 48),
    b: Math.round(pattern.bpm),
    s: Math.round(pattern.swing),
    t: pattern.timeSignature,
    k: pattern.kit,
    g: normalized.map((tr) => tr.steps.join('')),
  };
  const hasCustomInstruments = normalized.some((tr) => Boolean(tr.instrumentId));
  if (hasPolymeter) {
    payload.l = normalized.map((tr) => tr.length);
  }
  if (hasRatchets) {
    payload.r = normalized.map((tr) => tr.ratchets.join(''));
  }
  if (hasProbs) {
    payload.p = normalized.map((tr) => tr.probabilities.map((p) => PROB_TO_CHAR[p]).join(''));
  }
  if (hasFx) {
    payload.fx = [fx.pitchSemitones, fx.filterCutoff, fx.delaySend, fx.drive];
  }
  if (hasCustomInstruments) {
    payload.i = normalized.map((tr) => tr.instrumentId ?? '');
  }

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `CAD1-${b64}`;
}

export type DecodePatternResult =
  | { ok: true; pattern: RhythmPattern }
  | { ok: false; error: string };

/**
 * Decodes a CAD1-... pattern code with strict validation and legacy 6-track / pre-polymeter compatibility.
 */
export function decodePatternCode(rawCode: string): DecodePatternResult {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a pattern code before importing.' };
  }
  if (!trimmed.startsWith('CAD1-')) {
    return { ok: false, error: 'Invalid code format. Pattern codes must begin with "CAD1-".' };
  }

  try {
    const b64 = trimmed.slice(5).replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const data = JSON.parse(json);

    if (
      !data ||
      data.v !== 1 ||
      typeof data.b !== 'number' ||
      typeof data.s !== 'number' ||
      !VALID_TIME_SIGNATURES.has(data.t) ||
      !VALID_KITS.has(data.k) ||
      !Array.isArray(data.g) ||
      (data.g.length !== TRACK_METADATA.length && data.g.length !== 6)
    ) {
      return { ok: false, error: 'Pattern code is malformed or uses an unsupported format.' };
    }

    const expectedSteps = TIME_SIGNATURES[data.t as TimeSignatureId].steps;
    const tracks = TRACK_METADATA.map((meta, idx) => {
      if (idx >= data.g.length) {
        return {
          id: meta.id as TrackId,
          name: meta.name,
          shortName: meta.shortName,
          midiNote: meta.midiNote,
          steps: Array<StepVelocity>(expectedSteps).fill(0),
          length: expectedSteps,
          ratchets: Array<StepRatchet>(expectedSteps).fill(1),
          probabilities: Array<StepProbability>(expectedSteps).fill(100),
          muted: false,
          solo: false,
          locked: false,
          volume: meta.defaultVolume,
        };
      }
      const rowStr = String(data.g[idx] ?? '');
      if (rowStr.length !== expectedSteps || !/^[0-3]+$/.test(rowStr)) {
        throw new Error('Invalid step row');
      }
      const steps = rowStr.split('').map((ch) => Number(ch) as StepVelocity);

      const rawLen = Array.isArray(data.l) ? Number(data.l[idx]) : expectedSteps;
      const length =
        Number.isFinite(rawLen) && rawLen >= 2 && rawLen <= expectedSteps
          ? Math.round(rawLen)
          : expectedSteps;

      const ratStr = Array.isArray(data.r) ? String(data.r[idx] ?? '') : '';
      const ratchets: StepRatchet[] =
        ratStr.length === expectedSteps && /^[1-3]+$/.test(ratStr)
          ? ratStr.split('').map((ch) => Number(ch) as StepRatchet)
          : Array<StepRatchet>(expectedSteps).fill(1);

      const probStr = Array.isArray(data.p) ? String(data.p[idx] ?? '') : '';
      const probabilities: StepProbability[] =
        probStr.length === expectedSteps && /^[0-3]+$/.test(probStr)
          ? probStr.split('').map((ch) => CHAR_TO_PROB[ch] ?? 100)
          : Array<StepProbability>(expectedSteps).fill(100);

      const rawInst = Array.isArray(data.i) ? String(data.i[idx] ?? '') : '';
      const instrumentId = VALID_INSTRUMENT_IDS.has(rawInst)
        ? (rawInst as InstrumentId)
        : undefined;

      return {
        id: meta.id as TrackId,
        name: meta.name,
        shortName: meta.shortName,
        midiNote: meta.midiNote,
        instrumentId,
        steps,
        length,
        ratchets,
        probabilities,
        muted: false,
        solo: false,
        locked: false,
        volume: meta.defaultVolume,
      };
    });

    const bpm = Math.max(50, Math.min(200, Math.round(data.b)));
    const swing = Math.max(0, Math.min(65, Math.round(data.s)));
    const name = typeof data.n === 'string' && data.n.trim() ? data.n.trim() : 'Imported Rhythm';
    const fx =
      Array.isArray(data.fx) && data.fx.length === 4
        ? normalizeFx({
            pitchSemitones: Number(data.fx[0]),
            filterCutoff: Number(data.fx[1]),
            delaySend: Number(data.fx[2]),
            drive: Number(data.fx[3]),
          })
        : normalizeFx();

    return {
      ok: true,
      pattern: {
        id: `imported-${Date.now()}`,
        name,
        bpm,
        swing,
        timeSignature: data.t as TimeSignatureId,
        kit: data.k as DrumKitId,
        tracks,
        fx,
        createdAt: Date.now(),
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse pattern code. Check that the full code was copied.' };
  }
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const bytes: number[] = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function uint32BE(val: number): number[] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function uint16BE(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff];
}

/**
 * Generates a Standard MIDI File (Type 0, GM Drum Channel 10) honoring polymetric track lengths and ratchets.
 */
export function buildMidiFileBytes(pattern: RhythmPattern, bars = 4): Uint8Array {
  const ppq = 480;
  const spec = TIME_SIGNATURES[pattern.timeSignature];
  const stepTicks =
    pattern.timeSignature === '11/8'
      ? Math.round(ppq / 2)
      : Math.round(ppq / spec.stepsPerBeat);
  const swingTicks = Math.round(stepTicks * (pattern.swing / 100) * 0.5);

  const velocityMap: Record<StepVelocity, number> = {
    0: 0,
    1: 48,
    2: 96,
    3: 124,
  };

  interface MidiEvent {
    tick: number;
    bytes: number[];
  }

  const events: MidiEvent[] = [];

  const usPerQuarter = Math.round(60_000_000 / Math.max(40, pattern.bpm));
  events.push({
    tick: 0,
    bytes: [
      0xff,
      0x51,
      0x03,
      (usPerQuarter >>> 16) & 0xff,
      (usPerQuarter >>> 8) & 0xff,
      usPerQuarter & 0xff,
    ],
  });

  const [numStr, denStr] = pattern.timeSignature.split('/');
  const num = Number(numStr) || 4;
  const den = Number(denStr) || 4;
  const denPow = Math.round(Math.log2(den));
  events.push({
    tick: 0,
    bytes: [0xff, 0x58, 0x04, num, denPow, 24, 8],
  });

  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const hasSolo = normalized.some((t) => t.solo);
  const activeTracks = normalized.filter((t) => (hasSolo ? t.solo : !t.muted));

  const clampedBars = Math.max(1, Math.min(16, Math.round(bars)));
  for (let bar = 0; bar < clampedBars; bar++) {
    for (let step = 0; step < spec.steps; step++) {
      const globalStep = bar * spec.steps + step;
      const swingOffset = step % 2 === 1 ? swingTicks : 0;
      const baseTick = globalStep * stepTicks + swingOffset;

      for (const track of activeTracks) {
        const trackLen = Math.max(2, Math.min(spec.steps, track.length || spec.steps));
        const localStep = globalStep % trackLen;
        const velLevel = track.steps[localStep] ?? 0;
        if (velLevel === 0) continue;

        const ratchet = track.ratchets?.[localStep] ?? 1;
        const subSpacing = Math.max(10, Math.floor(stepTicks / ratchet));
        const noteLen = Math.max(12, Math.floor(subSpacing * 0.55));
        const baseVel = Math.max(
          16,
          Math.min(127, Math.round(velocityMap[velLevel] * track.volume))
        );

        const meta = getTrackDisplayMeta(track);
        const keyRoot = pattern.musicalKey ?? DEFAULT_KEY;
        const scaleId = pattern.scale ?? DEFAULT_SCALE;
        const resolvedNote = meta.isPitched
          ? resolvePitchedMidiNote(
              meta.midiNote,
              keyRoot,
              scaleId,
              localStep,
              track.stepNotes?.[localStep],
              track.tuneSemitones ?? 0
            )
          : meta.midiNote;
        // Route percussion to GM Channel 10 (index 9) and pitched instruments to melodic Channels 1-8
        const midiCh = meta.isPitched ? Math.min(7, activeTracks.indexOf(track)) : 9;
        const noteOnStatus = 0x90 | (midiCh & 0x0f);
        const noteOffStatus = 0x80 | (midiCh & 0x0f);
        for (let r = 0; r < ratchet; r++) {
          const hitTick = baseTick + r * subSpacing;
          const hitVel = r === 0 ? baseVel : Math.max(18, Math.round(baseVel * (1 - r * 0.14)));
          events.push({ tick: hitTick, bytes: [noteOnStatus, resolvedNote & 0x7f, hitVel] });
          events.push({ tick: hitTick + noteLen, bytes: [noteOffStatus, resolvedNote & 0x7f, 0] });
        }
      }
    }
  }

  events.sort((a, b) => a.tick - b.tick);

  const trackBytes: number[] = [];
  let lastTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick);
    trackBytes.push(...encodeVlq(delta), ...ev.bytes);
    lastTick = ev.tick;
  }
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    ...uint16BE(0),
    ...uint16BE(1),
    ...uint16BE(ppq),
  ];

  const trackChunk = [
    0x4d, 0x54, 0x72, 0x6b,
    ...uint32BE(trackBytes.length),
    ...trackBytes,
  ];

  return new Uint8Array([...header, ...trackChunk]);
}

/**
 * Encodes stereo Float32 PCM buffers into a standard 16-bit PCM WAV byte array.
 */
export function encodeWavPcm16(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numFrames = left.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Encodes stereo Float32 PCM buffers into a studio-grade 24-bit PCM WAV byte array.
 */
export function encodeWavPcm24(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numFrames = left.length;
  const numChannels = 2;
  const bytesPerSample = 3;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 24, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    const li = Math.round(l < 0 ? l * 0x800000 : l * 0x7fffff);
    const ri = Math.round(r < 0 ? r * 0x800000 : r * 0x7fffff);
    view.setUint8(offset, li & 0xff);
    view.setUint8(offset + 1, (li >> 8) & 0xff);
    view.setUint8(offset + 2, (li >> 16) & 0xff);
    offset += 3;
    view.setUint8(offset, ri & 0xff);
    view.setUint8(offset + 1, (ri >> 8) & 0xff);
    view.setUint8(offset + 2, (ri >> 16) & 0xff);
    offset += 3;
  }

  return new Uint8Array(buffer);
}

const KIT_SUNO_TAGS: Record<DrumKitId, string> = {
  analog: 'analog 808 drum machine, warm electronic groove',
  acoustic: 'live acoustic drum kit, tight studio room',
  modular: 'modular FM synthesis, futuristic electronic percussion',
  lofi: 'dusty lo-fi hip-hop drums, warm vinyl saturation',
  world: 'organic world percussion, acoustic hand drums',
  industrial: 'heavy industrial techno, dark metallic percussion',
  glitch: 'IDM glitch micro-beats, intricate electronic chops',
  dub: 'deep dub reggae, hypnotic tape-echo rhythm',
};

const VIBE_SUNO_TAGS: Record<SunoVibeId, string> = {
  auto: '',
  cyberpunk: 'dark chrome cyberpunk, neon synthwave, nocturnal energy',
  club: 'high-energy club anthem, crisp sub-bass, peak-hour dancefloor',
  lofi: 'chill lo-fi beats, warm tape haze, late-night study mood',
  cinematic: 'epic cinematic score, widescreen tension, modern trailer percussion',
  afrofusion: 'vibrant afro-fusion groove, hypnotic polyrhythms, sunlit percussion',
  indie: 'modern indie electronic, warm analog textures, crisp live pocket',
};

/**
 * Generates a ready-to-paste Suno Custom Mode package (Style of Music prompt,
 * structured meta-tag arrangement, and WAV seed bar recommendation) derived directly
 * from the active pattern's tempo, meter, instruments, polymeters, and FX chain.
 */
export function buildSunoExport(
  pattern: RhythmPattern,
  options: SunoExportOptions = { instrumental: true, vibe: 'auto' }
): SunoExportPackage {
  const normalized = normalizeTracks(pattern.tracks, pattern.timeSignature);
  const metrics = computePatternMetrics(normalized, pattern.bpm, pattern.timeSignature);
  const fx = normalizeFx(pattern.fx);
  const hasSolo = normalized.some((t) => t.solo);

  const activeTracks = normalized.filter((tr) => {
    const audible = hasSolo ? tr.solo : !tr.muted;
    const len = Math.max(2, Math.min(tr.steps.length, tr.length || tr.steps.length));
    return audible && tr.steps.slice(0, len).some((v) => v > 0);
  });

  const detectedInstruments: string[] = [];
  const sunoInstTags: string[] = [];
  for (const tr of activeTracks) {
    const custom = getInstrumentById(tr.instrumentId);
    if (custom) {
      if (!detectedInstruments.includes(custom.name)) {
        detectedInstruments.push(custom.name);
        sunoInstTags.push(custom.sunoTag);
      }
    } else if (!detectedInstruments.includes(tr.name)) {
      detectedInstruments.push(tr.name);
    }
  }

  const parts: string[] = [];
  const vibeTag = VIBE_SUNO_TAGS[options.vibe];
  if (vibeTag) {
    parts.push(vibeTag);
  }
  parts.push(KIT_SUNO_TAGS[pattern.kit] ?? KIT_LABEL_MAP[pattern.kit]);
  parts.push(`${Math.round(pattern.bpm)} BPM`);
  if (pattern.musicalKey || pattern.scale) {
    parts.push(`key of ${formatKeyScaleLabel(pattern.musicalKey, pattern.scale)}`);
  }
  if (pattern.timeSignature !== '4/4') {
    parts.push(`${pattern.timeSignature} odd meter`);
  }
  if (sunoInstTags.length > 0) {
    for (const tag of sunoInstTags.slice(0, 4)) {
      parts.push(tag);
    }
  }
  if (metrics.isPolymetric) {
    parts.push('polymetric interlocking rhythms');
  }
  if (pattern.swing >= 25) {
    parts.push('swung pocket groove');
  } else if (metrics.syncopationPercent >= 60) {
    parts.push('syncopated off-beat groove');
  }
  if (metrics.ratchetSteps >= 2) {
    parts.push('stutter hi-hat & snare rolls');
  }
  if (fx.delaySend >= 18) {
    parts.push('dotted-eighth dub tape delay');
  }
  if (fx.drive >= 22) {
    parts.push('saturated analog drive');
  }
  if (fx.filterCutoff <= 65) {
    parts.push('warm low-pass filtered tone');
  }
  if (options.instrumental) {
    parts.push('instrumental');
  } else {
    parts.push('expressive modern vocals');
  }

  // Keep Suno Style of Music crisp and well within Suno's classic 200-char sweet spot
  let stylePrompt = '';
  for (const segment of parts) {
    const candidate = stylePrompt ? `${stylePrompt}, ${segment}` : segment;
    if (candidate.length <= 198) {
      stylePrompt = candidate;
    } else if (!stylePrompt) {
      stylePrompt = segment.slice(0, 198);
    }
  }

  const title = (options.songTitle?.trim() || pattern.name || 'Cadence Groove').slice(0, 60);
  const featuredLine =
    detectedInstruments.length > 0
      ? detectedInstruments.slice(0, 5).join(', ')
      : `${KIT_LABEL_MAP[pattern.kit]} percussion`;
  const rhythmFeel = metrics.isPolymetric
    ? `polymetric ${pattern.timeSignature} groove`
    : `${pattern.timeSignature} ${pattern.swing >= 22 ? 'swung' : 'tight'} rhythm`;

  const lyricsAndStructure = options.instrumental
    ? [
        `[Intro - ${Math.round(pattern.bpm)} BPM, ${rhythmFeel}]`,
        `[Minimal pulse with ${featuredLine}, filtered sweep building tension]`,
        '',
        `[Groove Section A - Main Pattern]`,
        `[Full lock-in: ${featuredLine}, ${metrics.densityPercent}% rhythmic density, crisp dynamics]`,
        '',
        `[Variation Section B - Turnaround & Evolution]`,
        `[${metrics.ratchetSteps > 0 ? 'Intricate ratchet rolls and syncopated fills' : 'Syncopated percussion fills and harmonic lift'}]`,
        '',
        `[Breakdown - Space & Texture]`,
        `[${fx.delaySend > 0 ? 'Dub delay echoes and stripped-back low end' : 'Stripped-back rhythm pocket with atmospheric shimmer'}]`,
        '',
        `[Peak Drop / Finale]`,
        `[Full arrangement driving at ${Math.round(pattern.bpm)} BPM, wide stereo punch]`,
        '',
        `[Outro - Clean Loop Fade]`,
      ].join('\n')
    : [
        `[Intro - ${Math.round(pattern.bpm)} BPM, ${rhythmFeel}]`,
        `[Instrumental groove enters with ${featuredLine}]`,
        '',
        `[Verse 1]`,
        `(Write your opening verse locked to the ${Math.round(pattern.bpm)} BPM ${pattern.timeSignature} pocket)`,
        '',
        `[Pre-Chorus - Percussion Build]`,
        `(Rising hook over syncopated ${metrics.ratchetSteps > 0 ? 'ratchet rolls' : 'drum fills'})`,
        '',
        `[Chorus - Full Groove Drop]`,
        `(Anthemic vocal hook riding ${featuredLine})`,
        '',
        `[Bridge - Variation B Breakdown]`,
        `[${fx.delaySend > 0 ? 'Spacious dub echo breakdown' : 'Half-time atmospheric break'}]`,
        '',
        `[Final Chorus]`,
        `(Full energy peak with layered harmonies and driving groove)`,
        '',
        `[Outro]`,
        `[Percussion fades cleanly on the ${pattern.timeSignature} pulse]`,
      ].join('\n');

  const fullBrief = [
    `SUNO TITLE: ${title}`,
    `MODE: ${options.instrumental ? 'Custom Mode (Instrumental ON)' : 'Custom Mode (With Vocals)'}`,
    '',
    `STYLE OF MUSIC:`,
    stylePrompt,
    '',
    `LYRICS / STRUCTURE META-TAGS:`,
    lyricsAndStructure,
  ].join('\n');

  const recommendedWavBars: 4 | 8 = pattern.bpm >= 125 ? 8 : 4;

  return {
    title,
    stylePrompt,
    lyricsAndStructure,
    fullBrief,
    detectedInstruments,
    recommendedWavBars,
  };
}


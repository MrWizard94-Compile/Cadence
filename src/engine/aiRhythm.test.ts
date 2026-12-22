import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MODEL_ID,
  AiGenerateRequest,
  AiRhythmResponsePayload,
  applyAiRhythmPayload,
  buildAiRhythmPrompt,
  parseProbabilityPatternString,
  parseRatchetPatternString,
  parseStepPatternString,
} from './aiRhythm';
import { DEFAULT_GENERATOR_CONFIG, DEFAULT_SOUND_FX, createEmptyTracks } from './rhythmEngine';

test('parseStepPatternString, ratchet, and probability parsers handle compact AI notation cleanly', () => {
  const steps = parseStepPatternString('3..1 2.3. 10xX ....', 16);
  assert.deepEqual(steps, [3, 0, 0, 1, 2, 0, 3, 0, 1, 0, 2, 3, 0, 0, 0, 0]);

  const ratchets = parseRatchetPatternString('1231213111233333', 16, steps);
  assert.equal(ratchets[0], 1);
  assert.equal(ratchets[1], 1); // rest step forced to 1
  assert.equal(ratchets[4], 2);
  assert.equal(ratchets[6], 3);
  assert.equal(ratchets[15], 1); // rest step forced to 1

  const probs = parseProbabilityPatternString('4123241434211111', 16, steps);
  assert.equal(probs[0], 100);
  assert.equal(probs[3], 75);
  assert.equal(probs[4], 50);
  assert.equal(probs[6], 25);
  assert.equal(probs[15], 100); // rest step forced to 100
});

test('applyAiRhythmPayload preserves locked tracks and clamps out-of-range AI parameters in Surprise mode', () => {
  const baseTracks = createEmptyTracks(16).map((t) =>
    t.id === 'kick'
      ? {
          ...t,
          locked: true,
          steps: [3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0] as (0 | 1 | 2 | 3)[],
        }
      : t
  );

  const req: AiGenerateRequest = {
    mode: 'surprise',
    prompt: 'hypnotic 7/8 acid break',
    timeSignature: '4/4',
    bpm: 124,
    swing: 12,
    kit: 'analog',
    musicalKey: 'C',
    scale: 'minor',
    config: DEFAULT_GENERATOR_CONFIG,
    lockedTrackIds: ['kick'],
  };

  const payload: AiRhythmResponsePayload = {
    name: 'Cobalt Acid 7/8',
    note: 'Syncopated 7/8 modular pocket with ghost snare drags.',
    bpm: 260, // out of range -> clamped to 180
    swing: 99, // clamped to 55
    timeSignature: '7/8',
    kit: 'modular',
    musicalKey: 'F#',
    scale: 'phrygian',
    algorithm: 'polyrhythm',
    style: 'idm',
    density: 68,
    syncopation: 75,
    complexity: 62,
    humanize: 24,
    fx: {
      pitchSemitones: -2,
      filterCutoff: 88,
      delaySend: 32,
      drive: 18,
    },
    tracksA: [
      { id: 'kick', steps: '33333333333333' }, // should be ignored because kick is locked!
      { id: 'snare', steps: '....2..1..2..1', ratchets: '11111111111112' },
      { id: 'closedHat', steps: '21212121212121', length: 11 },
    ],
  };

  const applied = applyAiRhythmPayload(payload, baseTracks, req, DEFAULT_SOUND_FX);
  assert.equal(AI_MODEL_ID, 'gemini-3.5-flash-lite');
  assert.equal(applied.timeSignature, '7/8');
  assert.equal(applied.bpm, 180);
  assert.equal(applied.swing, 55);
  assert.equal(applied.kit, 'modular');
  assert.equal(applied.musicalKey, 'F#');
  assert.equal(applied.scale, 'phrygian');
  assert.equal(applied.name, 'Cobalt Acid 7/8');

  const kick = applied.tracksA.find((t) => t.id === 'kick')!;
  assert.equal(kick.steps.length, 14);
  assert.equal(kick.steps[1], 0); // locked original pattern preserved (resized to 14)

  const snare = applied.tracksA.find((t) => t.id === 'snare')!;
  assert.deepEqual(snare.steps, [0, 0, 0, 0, 2, 0, 0, 1, 0, 0, 2, 0, 0, 1]);
  assert.equal(snare.ratchets[13], 2);

  const hat = applied.tracksA.find((t) => t.id === 'closedHat')!;
  assert.equal(hat.length, 11);
  assert.equal(applied.tracksB.length, 8);
});

test('buildAiRhythmPrompt encodes meter, style, locked voices, and creative direction cleanly', () => {
  const prompt = buildAiRhythmPrompt({
    mode: 'generate',
    prompt: 'late-night Berlin dub techno',
    timeSignature: '4/4',
    bpm: 122,
    swing: 18,
    kit: 'dub',
    musicalKey: 'D',
    scale: 'dorian',
    config: { ...DEFAULT_GENERATOR_CONFIG, style: 'dub', algorithm: 'euclidean' },
    lockedTrackIds: ['kick', 'snare'],
  });
  assert.match(prompt, /4\/4 \(16 steps/);
  assert.match(prompt, /122 BPM/);
  assert.match(prompt, /late-night Berlin dub techno/);
  assert.match(prompt, /kick, snare/);
});

test('parseStepPatternString expands odd-meter 8th-note strings, strips bar dividers, and tiles short motifs', () => {
  // 7/8 (14 steps) with 7 eighth-note chars aligns onto beats 1..7 (even indices)
  const oddSeven = parseStepPatternString('3..2.2.', 14);
  assert.deepEqual(oddSeven, [3, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0]);

  // Pipe separators are stripped cleanly
  const piped = parseStepPatternString('3..1|2..1|3..1|2..1', 16);
  assert.deepEqual(piped, [3, 0, 0, 1, 2, 0, 0, 1, 3, 0, 0, 1, 2, 0, 0, 1]);

  // Short 4-step motif tiles cleanly across 16 steps without trailing dead silence
  const tiled = parseStepPatternString('3.12', 16);
  assert.deepEqual(tiled, [3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2]);
});

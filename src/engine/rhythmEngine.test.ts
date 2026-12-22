import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRUM_KITS,
  TIME_SIGNATURES,
  computePatternMetrics,
  createEmptyTracks,
  createSeededRng,
  createStarterPresets,
  createVariationB,
  cycleStepProbability,
  cycleStepRatchet,
  cycleStepVelocity,
  generateEuclideanSteps,
  generateRandomTracks,
  generateSurpriseRhythm,
  mutateTracks,
  normalizeTracks,
  randomizePolymeterLengths,
  resizeTracksForTimeSignature,
  resolveActiveBankForBar,
  syncAllTrackLengths,
} from './rhythmEngine';
import { GeneratorConfig, TimeSignatureId } from './types';

test('Bjorklund Euclidean algorithm distributes pulses evenly', () => {
  const e38 = generateEuclideanSteps(3, 8);
  assert.equal(e38.length, 8);
  assert.equal(e38.filter(Boolean).length, 3);
  assert.deepEqual(
    e38.map((v) => (v ? 1 : 0)),
    [1, 0, 0, 1, 0, 0, 1, 0]
  );

  const e58 = generateEuclideanSteps(5, 8);
  assert.equal(e58.filter(Boolean).length, 5);
  assert.deepEqual(
    e58.map((v) => (v ? 1 : 0)),
    [1, 0, 1, 1, 0, 1, 1, 0]
  );

  const rotated = generateEuclideanSteps(3, 8, 1);
  assert.deepEqual(
    rotated.map((v) => (v ? 1 : 0)),
    [0, 1, 0, 0, 1, 0, 0, 1]
  );
});

test('generateRandomTracks respects locked tracks and 8-voice layout', () => {
  const base = createEmptyTracks(TIME_SIGNATURES['4/4'].steps);
  base[0].steps = [3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0];
  base[0].locked = true;

  const config: GeneratorConfig = {
    algorithm: 'groove',
    style: 'balanced',
    density: 65,
    syncopation: 50,
    complexity: 50,
    humanize: 20,
  };

  const generated = generateRandomTracks(base, '4/4', config, createSeededRng(42));
  assert.equal(generated.length, 8);
  assert.deepEqual(generated[0].steps, base[0].steps);

  const unlockedHits = generated
    .slice(1)
    .flatMap((t) => t.steps)
    .filter((v) => v > 0).length;
  assert.ok(unlockedHits > 0, 'Unlocked tracks should receive generated rhythm hits');
});

test('seeded generation is deterministic across all 7 algorithms and new meters', () => {
  const algorithms: GeneratorConfig['algorithm'][] = [
    'groove',
    'euclidean',
    'polyrhythm',
    'callResponse',
    'syncopatedBreak',
    'cellular',
    'chaos',
  ];
  const meters: TimeSignatureId[] = ['4/4', '7/8', '9/8', '11/8', '12/8'];

  for (const algorithm of algorithms) {
    for (const meter of meters) {
      const steps = TIME_SIGNATURES[meter].steps;
      const config: GeneratorConfig = {
        algorithm,
        style: 'funk',
        density: 60,
        syncopation: 55,
        complexity: 50,
        humanize: 18,
      };
      const runA = generateRandomTracks(
        createEmptyTracks(steps),
        meter,
        config,
        createSeededRng(999)
      );
      const runB = generateRandomTracks(
        createEmptyTracks(steps),
        meter,
        config,
        createSeededRng(999)
      );
      assert.deepEqual(
        runA.map((t) => t.steps),
        runB.map((t) => t.steps)
      );
      assert.equal(runA.length, 8);
      for (const track of runA) {
        assert.equal(track.steps.length, steps);
        assert.equal(track.ratchets.length, steps);
        assert.equal(track.probabilities.length, steps);
      }
    }
  }
});

test('all 16 rhythm styles generate valid musical output', () => {
  const styles: GeneratorConfig['style'][] = [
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

  for (const style of styles) {
    const config: GeneratorConfig = {
      algorithm: 'groove',
      style,
      density: 62,
      syncopation: 48,
      complexity: 56,
      humanize: 15,
    };
    const generated = generateRandomTracks(
      createEmptyTracks(16),
      '4/4',
      config,
      createSeededRng(123)
    );
    const totalHits = generated.flatMap((t) => t.steps).filter((v) => v > 0).length;
    assert.ok(totalHits > 4, `Style ${style} should produce active percussion hits`);
  }
});

test('polymetric length randomization, sync, and Bank B phrase helpers work cleanly', () => {
  const base = createEmptyTracks(16);
  const poly = randomizePolymeterLengths(base, '4/4', createSeededRng(55));
  assert.equal(poly[0].length, 16, 'Kick stays anchored on polymeter roll');
  assert.ok(
    poly.some((t) => t.length < 16),
    'At least one auxiliary voice should receive a shorter polymetric loop'
  );

  const synced = syncAllTrackLengths(poly, '4/4');
  assert.ok(synced.every((t) => t.length === 16));

  assert.equal(resolveActiveBankForBar('loopA', 3), 'A');
  assert.equal(resolveActiveBankForBar('loopB', 0), 'B');
  assert.deepEqual(
    [0, 1, 2, 3].map((b) => resolveActiveBankForBar('ab', b)),
    ['A', 'B', 'A', 'B']
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((b) => resolveActiveBankForBar('aaab', b)),
    ['A', 'A', 'A', 'B']
  );

  const preset = createStarterPresets()[0];
  const varB = createVariationB(preset.tracks, createSeededRng(11));
  assert.equal(varB.length, 8);
  assert.equal(varB[0].steps[0], 3, 'Variation B preserves beat 1 kick anchor');
});

test('generateSurpriseRhythm randomizes kit, meter, tempo, FX, A/B banks, and preserves locked tracks', () => {
  const base = createEmptyTracks(16);
  base[0].steps = [3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0];
  base[0].locked = true;

  const surprise = generateSurpriseRhythm(base, createSeededRng(2026));
  assert.equal(DRUM_KITS.length, 8);
  assert.ok(surprise.bpm >= 60 && surprise.bpm <= 190);
  assert.ok(surprise.swing >= 0 && surprise.swing <= 60);
  assert.ok(DRUM_KITS.some((k) => k.id === surprise.kit));
  assert.ok(surprise.name.length > 3);
  assert.equal(surprise.tracks.length, 8);
  assert.equal(surprise.tracksB.length, 8);
  assert.ok(surprise.fx.filterCutoff >= 15 && surprise.fx.filterCutoff <= 100);
  assert.equal(surprise.tracks[0].steps[0], 3);
});

test('normalizeTracks upgrades legacy 6-track patterns to full 8-voice polymeter layout', () => {
  const legacySix = createEmptyTracks(16).slice(0, 6);
  legacySix[0].steps[0] = 3;
  const normalized = normalizeTracks(legacySix, '4/4');
  assert.equal(normalized.length, 8);
  assert.equal(normalized[0].steps[0], 3);
  assert.equal(normalized[6].id, 'shaker');
  assert.equal(normalized[7].id, 'accent');
  assert.equal(normalized[6].length, 16);
  assert.equal(normalized[7].ratchets.length, 16);
  assert.equal(normalized[7].probabilities.length, 16);
});

test('mutateTracks preserves locked tracks and 12 starter presets load cleanly', () => {
  const presets = createStarterPresets();
  assert.equal(presets.length, 12);
  const tracks = presets[0].tracks.map((t, i) => ({ ...t, locked: i === 0 }));
  const mutated = mutateTracks(tracks, 0.5, createSeededRng(7));

  assert.deepEqual(mutated[0].steps, tracks[0].steps);
  const diffCount = mutated.slice(1).reduce((acc, tr, idx) => {
    const orig = tracks[idx + 1];
    return acc + tr.steps.filter((v, stepIdx) => v !== orig.steps[stepIdx]).length;
  }, 0);
  assert.ok(diffCount > 0, 'Mutation should alter unlocked track steps');
});

test('resizeTracksForTimeSignature adjusts step arrays cleanly across 9/8, 11/8, and 12/8', () => {
  const tracks = createStarterPresets()[0].tracks;
  const toNine = resizeTracksForTimeSignature(tracks, '9/8');
  for (const tr of toNine) {
    assert.equal(tr.steps.length, 18);
    assert.equal(tr.length, 18);
  }
  const toEleven = resizeTracksForTimeSignature(toNine, '11/8');
  for (const tr of toEleven) {
    assert.equal(tr.steps.length, 11);
  }
  const toTwelve = resizeTracksForTimeSignature(toEleven, '12/8');
  for (const tr of toTwelve) {
    assert.equal(tr.steps.length, 12);
  }
});

test('step velocity, ratchet, and probability cyclers and metrics compute accurately', () => {
  assert.equal(cycleStepVelocity(0), 2);
  assert.equal(cycleStepVelocity(2), 3);
  assert.equal(cycleStepVelocity(3), 1);
  assert.equal(cycleStepVelocity(1), 0);

  assert.equal(cycleStepRatchet(1), 2);
  assert.equal(cycleStepRatchet(2), 3);
  assert.equal(cycleStepRatchet(3), 1);

  assert.equal(cycleStepProbability(100), 75);
  assert.equal(cycleStepProbability(75), 50);
  assert.equal(cycleStepProbability(50), 25);
  assert.equal(cycleStepProbability(25), 100);

  const glitchPreset = createStarterPresets()[2]; // Microcircuit Glitch (polymetric + ratchets + probs)
  const metrics = computePatternMetrics(
    glitchPreset.tracks,
    glitchPreset.bpm,
    glitchPreset.timeSignature
  );
  assert.equal(metrics.isPolymetric, true);
  assert.ok(metrics.ratchetSteps >= 3);
  assert.ok(metrics.probabilisticSteps >= 3);
  assert.ok(metrics.densityPercent > 0 && metrics.densityPercent <= 100);
});

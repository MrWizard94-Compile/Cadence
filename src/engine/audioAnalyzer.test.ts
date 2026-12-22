import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAudioChannels,
  buildEqualGridSlices,
  computeWaveformPeaks,
  detectMusicalKey,
  detectTransientSlices,
  extractAudioSliceChannels,
  extractRhythmFromAudio,
} from './audioAnalyzer';

function makeSine(freqHz: number, durationSec: number, sampleRate = 44100, amp = 0.5): Float32Array {
  const len = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amp;
  }
  return out;
}

function makePulseTrain(bpm: number, durationSec: number, sampleRate = 44100): Float32Array {
  const len = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(len);
  const beatSamples = Math.round((60 / bpm) * sampleRate);
  const hitLen = Math.floor(sampleRate * 0.055);

  for (let start = Math.floor(sampleRate * 0.05); start < len - hitLen; start += beatSamples) {
    for (let i = 0; i < hitLen; i++) {
      const env = Math.exp(-i / (sampleRate * 0.012));
      out[start + i] += Math.sin((2 * Math.PI * 110 * i) / sampleRate) * env * 0.85;
    }
  }
  return out;
}

test('analyzeAudioChannels computes accurate peak, RMS dBFS, and stereo correlation', () => {
  const sr = 44100;
  const sine = makeSine(440, 1.5, sr, 0.5);
  const resMono = analyzeAudioChannels(sine, sine, sr, 64);

  assert.equal(resMono.channels, 2);
  assert.ok(Math.abs(resMono.peakDb - -6.0) < 0.3, `expected ~-6 dBFS, got ${resMono.peakDb}`);
  // Sine wave RMS is peak / sqrt(2) -> ~ -9.03 dBFS
  assert.ok(Math.abs(resMono.rmsDb - -9.0) < 0.4, `expected ~-9 dBFS, got ${resMono.rmsDb}`);
  assert.ok(resMono.stereoCorrelation > 0.98);
  assert.equal(resMono.stereoWidthPercent, 0);
  assert.equal(resMono.waveformPeaks.length, 64);

  // Phase-inverted right channel should give -1 correlation and 100% stereo width
  const invRight = sine.map((v) => -v);
  const resWide = analyzeAudioChannels(sine, invRight, sr, 32);
  assert.ok(resWide.stereoCorrelation < -0.98);
  assert.equal(resWide.stereoWidthPercent, 100);
});

test('estimateBpm via analyzeAudioChannels accurately detects 120 BPM and 140 BPM pulses', () => {
  const sr = 22050;
  const track120 = makePulseTrain(120, 6.0, sr);
  const res120 = analyzeAudioChannels(track120, undefined, sr, 64);
  assert.ok(
    Math.abs(res120.estimatedBpm - 120) <= 3,
    `expected ~120 BPM, got ${res120.estimatedBpm}`
  );

  const track140 = makePulseTrain(140, 6.0, sr);
  const res140 = analyzeAudioChannels(track140, undefined, sr, 64);
  assert.ok(
    Math.abs(res140.estimatedBpm - 140) <= 3,
    `expected ~140 BPM, got ${res140.estimatedBpm}`
  );
});

test('detectMusicalKey identifies C major and A minor triads accurately', () => {
  const sr = 22050;
  const len = sr * 2;
  const cMaj = new Float32Array(len);
  const aMin = new Float32Array(len);
  // C4, E4, G4, C5
  const cFreqs = [261.63, 329.63, 392.0, 523.25];
  // A3, C4, E4, A4
  const aFreqs = [220.0, 261.63, 329.63, 440.0];

  for (let i = 0; i < len; i++) {
    let sc = 0;
    let sa = 0;
    for (const f of cFreqs) sc += Math.sin((2 * Math.PI * f * i) / sr);
    for (const f of aFreqs) sa += Math.sin((2 * Math.PI * f * i) / sr);
    cMaj[i] = sc * 0.2;
    aMin[i] = sa * 0.2;
  }

  const resC = detectMusicalKey(cMaj, sr);
  assert.equal(resC.key, 'C');
  assert.equal(resC.scale, 'major');
  assert.equal(resC.chromaProfile.length, 12);

  const resA = detectMusicalKey(aMin, sr);
  assert.equal(resA.key, 'A');
  assert.equal(resA.scale, 'minor');
});

test('detectTransientSlices and buildEqualGridSlices split audio accurately with contiguous boundaries', () => {
  const sr = 22050;
  const pulses = makePulseTrain(120, 4.0, sr);
  const transient = detectTransientSlices(pulses, sr, 65, 180);

  assert.ok(transient.slices.length >= 4, `expected >= 4 slices, got ${transient.slices.length}`);
  assert.equal(transient.slices[0].startSec, 0);
  const lastSlice = transient.slices[transient.slices.length - 1];
  assert.ok(Math.abs(lastSlice.endSec - 4.0) < 0.01);

  const grid = buildEqualGridSlices(pulses, sr, 8);
  assert.equal(grid.slices.length, 8);
  assert.ok(Math.abs(grid.slices[0].durationSec - 0.5) < 0.01);
});

test('extractAudioSliceChannels trims cleanly and applies micro edge fades', () => {
  const sr = 22050;
  const full = makeSine(220, 2.0, sr, 0.8);
  const slice = extractAudioSliceChannels(full, full, sr, 0.5, 1.0);

  assert.equal(slice.left.length, Math.floor(0.5 * sr));
  assert.equal(slice.right.length, slice.left.length);
  assert.equal(slice.left[0], 0);
  assert.equal(slice.left[slice.left.length - 1], 0);
});

test('extractRhythmFromAudio populates 8 playable Cadence tracks from beat impulses', () => {
  const sr = 22050;
  const pulses = makePulseTrain(120, 4.0, sr);
  const tracks = extractRhythmFromAudio(pulses, sr, 120, '4/4');

  assert.equal(tracks.length, 8);
  const kick = tracks.find((t) => t.id === 'kick');
  assert.ok(kick);
  const kickHits = kick.steps.filter((v) => v > 0).length;
  assert.ok(kickHits >= 2, `expected kick hits extracted, got ${kickHits}`);

  const peaks = computeWaveformPeaks(pulses, 100);
  assert.equal(peaks.length, 100);
});

test('normalizeAudioChannels, reverseAudioChannels, applyEdgeFades, and buildAnalysisReportJson work accurately', async () => {
  const {
    normalizeAudioChannels,
    reverseAudioChannels,
    applyEdgeFades,
    buildAnalysisReportJson,
  } = await import('./audioAnalyzer');

  const sr = 22050;
  const quiet = makeSine(440, 0.5, sr, 0.1);
  const norm = normalizeAudioChannels(quiet, quiet, -0.5);
  let maxPeak = 0;
  for (let i = 0; i < norm.left.length; i++) {
    const a = Math.abs(norm.left[i]);
    if (a > maxPeak) maxPeak = a;
  }
  const expectedPeak = Math.pow(10, -0.5 / 20);
  assert.ok(Math.abs(maxPeak - expectedPeak) < 0.01, `expected peak ~${expectedPeak}, got ${maxPeak}`);
  assert.ok(norm.gainAppliedDb > 18);

  const ramp = new Float32Array([0.1, 0.3, 0.6, 0.9]);
  const rev = reverseAudioChannels(ramp, ramp);
  assert.ok(Math.abs(rev.left[0] - 0.9) < 1e-6);
  assert.ok(Math.abs(rev.left[3] - 0.1) < 1e-6);

  const faded = applyEdgeFades(norm.left, norm.right, sr, 0.05, 0.05);
  assert.equal(faded.left[0], 0);
  assert.equal(faded.left[faded.left.length - 1], 0);

  const analysis = analyzeAudioChannels(norm.left, norm.right, sr, 48);
  const report = JSON.parse(buildAnalysisReportJson('Test Loop.wav', analysis, 8, 4));
  assert.equal(report.source, 'Test Loop.wav');
  assert.equal(report.splitter.sliceCount, 8);
  assert.equal(report.splitter.stemsGenerated, 4);
  assert.equal(report.spectralBalance.length, 5);
});

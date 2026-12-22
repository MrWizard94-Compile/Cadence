import test from 'node:test';
import assert from 'node:assert/strict';
import { createStarterPresets } from './rhythmEngine';
import {
  buildMidiFileBytes,
  decodePatternCode,
  encodePatternCode,
  encodeWavPcm16,
} from './exporters';

test('pattern code round-trip preserves polymetric lengths, ratchets, probabilities, and FX', () => {
  const original = createStarterPresets()[2]; // Microcircuit Glitch (glitch kit, polymetric, ratchets, probs, FX)
  const code = encodePatternCode(original);
  assert.ok(code.startsWith('CAD1-'));

  const decoded = decodePatternCode(code);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.pattern.name, original.name);
    assert.equal(decoded.pattern.bpm, original.bpm);
    assert.equal(decoded.pattern.swing, original.swing);
    assert.equal(decoded.pattern.timeSignature, original.timeSignature);
    assert.equal(decoded.pattern.kit, original.kit);
    assert.equal(decoded.pattern.tracks.length, 8);
    assert.deepEqual(
      decoded.pattern.tracks.map((t) => t.length),
      original.tracks.map((t) => t.length)
    );
    assert.deepEqual(
      decoded.pattern.tracks.map((t) => t.ratchets),
      original.tracks.map((t) => t.ratchets)
    );
    assert.deepEqual(
      decoded.pattern.tracks.map((t) => t.probabilities),
      original.tracks.map((t) => t.probabilities)
    );
    assert.deepEqual(decoded.pattern.fx, original.fx);
  }
});

test('decodePatternCode upgrades legacy 6-track CAD1 codes cleanly to 8 tracks', () => {
  const legacyPayload = {
    v: 1,
    n: 'Legacy Beat',
    b: 120,
    s: 10,
    t: '4/4',
    k: 'analog',
    g: [
      '3000300030003000',
      '0000200000002000',
      '2020202020202020',
      '0000000000000020',
      '0000300000003000',
      '0002000000020000',
    ],
  };
  const encoded =
    'CAD1-' +
    Buffer.from(JSON.stringify(legacyPayload), 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  const decoded = decodePatternCode(encoded);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.pattern.tracks.length, 8);
    assert.equal(decoded.pattern.tracks[0].steps[0], 3);
    assert.equal(decoded.pattern.tracks[0].length, 16);
    assert.equal(decoded.pattern.tracks[6].id, 'shaker');
    assert.equal(decoded.pattern.tracks[7].id, 'accent');
    assert.equal(decoded.pattern.tracks[6].steps.length, 16);
  }
});

test('decodePatternCode rejects empty and malformed codes cleanly', () => {
  const emptyRes = decodePatternCode('   ');
  assert.equal(emptyRes.ok, false);

  const badPrefix = decodePatternCode('XYZ-12345');
  assert.equal(badPrefix.ok, false);

  const badPayload = decodePatternCode('CAD1-not_valid_base64!!!');
  assert.equal(badPayload.ok, false);
});

test('buildMidiFileBytes emits valid SMF Type 0 header across standard, polymetric, and odd-meter presets', () => {
  const presets = createStarterPresets();
  for (const idx of [0, 1, 2, 8]) {
    const pattern = presets[idx];
    const oneBar = buildMidiFileBytes(pattern, 1);
    const fourBars = buildMidiFileBytes(pattern, 4);

    const headerTag = new TextDecoder().decode(oneBar.slice(0, 4));
    const trackTag = new TextDecoder().decode(oneBar.slice(14, 18));
    assert.equal(headerTag, 'MThd');
    assert.equal(trackTag, 'MTrk');
    assert.ok(
      fourBars.length > oneBar.length * 2,
      `4-bar MIDI for ${pattern.name} (${pattern.timeSignature}) should scale cleanly`
    );
  }
});

test('encodeWavPcm16 writes valid RIFF WAVE header and exact PCM payload length', () => {
  const samples = new Float32Array(100);
  samples[0] = 0.5;
  samples[1] = -0.5;
  const wav = encodeWavPcm16(samples, samples, 44100);

  const riff = new TextDecoder().decode(wav.slice(0, 4));
  const wave = new TextDecoder().decode(wav.slice(8, 12));
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(wav.length, 44 + 100 * 2 * 2);
});

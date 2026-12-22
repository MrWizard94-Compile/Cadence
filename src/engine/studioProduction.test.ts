import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ARRANGEMENT,
  MUSICAL_KEYS,
  MUSICAL_SCALES,
  cycleStepNoteDegree,
  formatKeyScaleLabel,
  getArrangementTotalBars,
  midiNoteToLabel,
  resolveArrangementBar,
  resolvePitchedFrequencyHz,
  resolvePitchedMidiNote,
} from './musicTheory';
import { buildMidiFileBytes, encodeWavPcm24 } from './exporters';
import { createStarterPresets, normalizeTracks } from './rhythmEngine';
import { RhythmPattern } from './types';

test('musicTheory resolves scale-locked MIDI notes, frequencies, and labels accurately', () => {
  assert.equal(MUSICAL_KEYS.length, 12);
  assert.equal(MUSICAL_SCALES.length, 10);

  // C4 = MIDI 60 (baseOctaveC = 60); degree 0 in C minor -> C4 (60), degree 2 -> Eb4 (63), degree 4 -> G4 (67)
  assert.equal(resolvePitchedMidiNote(60, 'C', 'minor', 0, 0), 60);
  assert.equal(resolvePitchedMidiNote(60, 'C', 'minor', 0, 2), 63);
  assert.equal(resolvePitchedMidiNote(60, 'C', 'minor', 0, 4), 67);
  assert.equal(midiNoteToLabel(60), 'C4');
  assert.equal(midiNoteToLabel(63), 'Eb4');
  assert.equal(midiNoteToLabel(69), 'A4');

  const a4Freq = resolvePitchedFrequencyHz(60, 'A', 'major', 0, 0);
  assert.ok(Math.abs(a4Freq - 440) < 0.01, `Expected 440 Hz for A4, got ${a4Freq}`);

  assert.equal(cycleStepNoteDegree(-1), 0);
  assert.equal(cycleStepNoteDegree(0), 1);
  assert.equal(cycleStepNoteDegree(7), -1);
  assert.equal(formatKeyScaleLabel('Eb', 'dorian'), 'Eb Dorian');
});

test('Song Arranger resolves section boundaries, bar wrapping, and A/B bank alternation', () => {
  const total = getArrangementTotalBars(DEFAULT_ARRANGEMENT);
  assert.equal(total, 14); // 2 + 4 + 2 + 4 + 2

  const bar0 = resolveArrangementBar(DEFAULT_ARRANGEMENT, 0);
  assert.equal(bar0.section.label, 'Intro');
  assert.equal(bar0.activeBank, 'A');

  const bar6 = resolveArrangementBar(DEFAULT_ARRANGEMENT, 6);
  assert.equal(bar6.section.label, 'Pre-Drop');
  assert.equal(bar6.section.focus, 'noKick');
  assert.equal(bar6.activeBank, 'B');

  // Drop / Chorus is bank 'AB' spanning bars 8, 9, 10, 11 -> alternates A, B, A, B
  assert.equal(resolveArrangementBar(DEFAULT_ARRANGEMENT, 8).activeBank, 'A');
  assert.equal(resolveArrangementBar(DEFAULT_ARRANGEMENT, 9).activeBank, 'B');

  // Wrapping around bar 14 returns to Intro bar 0
  const wrapped = resolveArrangementBar(DEFAULT_ARRANGEMENT, 14);
  assert.equal(wrapped.sectionIndex, 0);
  assert.equal(wrapped.barWithinSection, 0);
});

test('encodeWavPcm24 generates valid 24-bit 48 kHz stereo RIFF WAV header and byte length', () => {
  const frames = 256;
  const left = new Float32Array(frames).fill(0.5);
  const right = new Float32Array(frames).fill(-0.25);

  const bytes = encodeWavPcm24(left, right, 48000);
  // 44-byte header + 256 frames * 2 channels * 3 bytes/sample
  assert.equal(bytes.length, 44 + frames * 6);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(view.getUint16(22, true), 2); // Stereo
  assert.equal(view.getUint32(24, true), 48000); // 48 kHz
  assert.equal(view.getUint16(32, true), 6); // Block align = 2ch * 3 bytes
  assert.equal(view.getUint16(34, true), 24); // 24-bit PCM
});

test('normalizeTracks initializes channel mixer defaults and buildMidiFileBytes routes melodic voices', () => {
  const base = createStarterPresets()[0];
  const normalized = normalizeTracks(base.tracks, base.timeSignature);
  assert.equal(normalized.length, 8);
  for (const tr of normalized) {
    assert.equal(typeof tr.pan, 'number');
    assert.equal(tr.tuneSemitones, 0);
    assert.equal(tr.tone, 0);
    assert.ok(Array.isArray(tr.stepNotes));
    assert.equal(tr.stepNotes?.length, tr.steps.length);
  }

  const melodicPattern: RhythmPattern = {
    ...base,
    musicalKey: 'D',
    scale: 'dorian',
    tracks: normalized.map((tr) =>
      tr.id === 'accent'
        ? {
            ...tr,
            instrumentId: 'saxophone_tenor' as const,
            steps: tr.steps.map((_, i) => (i % 4 === 0 ? 3 : 0)),
            stepNotes: tr.steps.map((_, i) => (i === 0 ? 0 : i === 4 ? 2 : -1)),
          }
        : tr
    ),
  };

  const midi = buildMidiFileBytes(melodicPattern, 2);
  const header = String.fromCharCode(midi[0], midi[1], midi[2], midi[3]);
  assert.equal(header, 'MThd');
  assert.ok(midi.length > 64);
});

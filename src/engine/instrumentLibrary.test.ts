import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ENSEMBLE_PRESETS,
  INSTRUMENT_CATEGORIES,
  INSTRUMENT_LIBRARY,
  VALID_INSTRUMENT_IDS,
  getInstrumentById,
  getTrackDisplayMeta,
} from './instrumentLibrary';
import { createStarterPresets } from './rhythmEngine';
import { buildSunoExport, decodePatternCode, encodePatternCode } from './exporters';
import { RhythmPattern, TrackId } from './types';

const ALL_TRACK_IDS: TrackId[] = [
  'kick',
  'snare',
  'closedHat',
  'openHat',
  'clap',
  'perc',
  'shaker',
  'accent',
];

test('instrument library exposes 120 unique instruments spanning all 10 categories', () => {
  assert.equal(INSTRUMENT_LIBRARY.length, 120);
  assert.equal(VALID_INSTRUMENT_IDS.size, 120);
  assert.equal(INSTRUMENT_CATEGORIES.length, 10);

  const representedCategories = new Set(INSTRUMENT_LIBRARY.map((item) => item.category));
  for (const cat of INSTRUMENT_CATEGORIES) {
    assert.ok(representedCategories.has(cat.id), `Missing category: ${cat.id}`);
  }

  for (const inst of INSTRUMENT_LIBRARY) {
    assert.ok(inst.name.length > 0, `Instrument ${inst.id} needs a name`);
    assert.ok(inst.shortName.length >= 2 && inst.shortName.length <= 4);
    assert.ok(inst.midiNote >= 0 && inst.midiNote <= 127);
    assert.ok(inst.baseFreqHz > 0);
    assert.ok(inst.sunoTag.length > 0);
    assert.ok(inst.tags.length > 0, `Instrument ${inst.id} needs search tags`);
    assert.ok(inst.synth && inst.synth.archetype.length > 0);
    assert.equal(getInstrumentById(inst.id)?.id, inst.id);
  }
});

test('all 12 studio ensemble presets map every sequencer track lane to a valid instrument', () => {
  assert.equal(ENSEMBLE_PRESETS.length, 12);

  for (const preset of ENSEMBLE_PRESETS) {
    assert.ok(preset.suggestedBpm >= 50 && preset.suggestedBpm <= 200);
    for (const trackId of ALL_TRACK_IDS) {
      const assigned = preset.assignments[trackId];
      assert.ok(
        VALID_INSTRUMENT_IDS.has(assigned),
        `Preset ${preset.id} assigned invalid instrument "${assigned}" to ${trackId}`
      );
    }
  }
});

test('getTrackDisplayMeta returns custom instrument details when assigned and kit defaults otherwise', () => {
  const base = createStarterPresets()[0].tracks[0];
  const defaultMeta = getTrackDisplayMeta(base);
  assert.equal(defaultMeta.isCustom, false);
  assert.equal(defaultMeta.name, base.name);

  const customMeta = getTrackDisplayMeta({ ...base, instrumentId: 'marimba' });
  assert.equal(customMeta.isCustom, true);
  assert.equal(customMeta.name, 'Rosewood Marimba');
  assert.equal(customMeta.shortName, 'MR');
});

test('CAD1 pattern codes round-trip custom instrument assignments while remaining backward-compatible', () => {
  const base = createStarterPresets()[0];
  const customized: RhythmPattern = {
    ...base,
    name: 'Prism Band',
    tracks: base.tracks.map((tr) =>
      tr.id === 'perc'
        ? { ...tr, instrumentId: 'marimba' as const }
        : tr.id === 'accent'
          ? { ...tr, instrumentId: 'bass_acid_303' as const }
          : tr
    ),
  };

  const code = encodePatternCode(customized);
  const decoded = decodePatternCode(code);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;

  assert.equal(decoded.pattern.tracks.find((t) => t.id === 'perc')?.instrumentId, 'marimba');
  assert.equal(
    decoded.pattern.tracks.find((t) => t.id === 'accent')?.instrumentId,
    'bass_acid_303'
  );
  assert.equal(decoded.pattern.tracks.find((t) => t.id === 'kick')?.instrumentId, undefined);
});

test('buildSunoExport creates a <=200-char style prompt with custom instruments and structured meta-tags', () => {
  const base = createStarterPresets()[0];
  const pattern: RhythmPattern = {
    ...base,
    name: 'Chrome Mirage',
    bpm: 126,
    swing: 18,
    tracks: base.tracks.map((tr) =>
      tr.id === 'kick'
        ? { ...tr, instrumentId: 'marimba' as const }
        : tr.id === 'snare'
          ? { ...tr, instrumentId: 'synth_saw_lead' as const }
          : tr
    ),
    fx: { filterCutoff: 65, drive: 45, delaySend: 50, pitchSemitones: 0 },
  };

  const instrumentalPkg = buildSunoExport(pattern, {
    songTitle: 'Chrome Mirage',
    instrumental: true,
    vibe: 'cyberpunk',
  });

  assert.equal(instrumentalPkg.title, 'Chrome Mirage');
  assert.ok(
    instrumentalPkg.stylePrompt.length <= 200,
    `Style prompt exceeded 200 chars: ${instrumentalPkg.stylePrompt.length}`
  );
  assert.ok(instrumentalPkg.stylePrompt.includes('126 BPM'));
  assert.ok(instrumentalPkg.detectedInstruments.includes('Rosewood Marimba'));
  assert.ok(instrumentalPkg.stylePrompt.includes('marimba'));
  assert.ok(instrumentalPkg.lyricsAndStructure.includes('[Groove Section A - Main Pattern]'));
  assert.ok(instrumentalPkg.lyricsAndStructure.includes('[Intro'));
  assert.ok(instrumentalPkg.fullBrief.includes('SUNO TITLE: Chrome Mirage'));
  assert.equal(instrumentalPkg.recommendedWavBars, 8);

  const vocalPkg = buildSunoExport(pattern, {
    songTitle: 'Chrome Mirage',
    instrumental: false,
    vibe: 'cinematic',
  });
  assert.ok(vocalPkg.lyricsAndStructure.includes('[Verse 1]'));
  assert.ok(vocalPkg.lyricsAndStructure.includes('[Chorus'));
  assert.ok(vocalPkg.stylePrompt.length <= 200);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_EQ_CONFIG,
  EQ_BANDS,
  EQ_PRESETS,
  applyEqPreset,
  clampEqGainDb,
  evaluateEqResponseDb,
  normalizeEqConfig,
  sampleEqCurve,
} from './equalizer';
import {
  buildAiPlatformPrompts,
  buildExternalSessionManifest,
  buildSonicPiCode,
  buildStrudelCode,
  validateWebhookUrl,
} from './externalTools';
import { createStarterPresets } from './rhythmEngine';

test('8-band mastering EQ presets, clamping, and frequency curve math work accurately', () => {
  assert.equal(EQ_BANDS.length, 8);
  assert.equal(EQ_PRESETS.length, 6);

  assert.equal(clampEqGainDb(18), 12);
  assert.equal(clampEqGainDb(-20), -12);
  assert.equal(clampEqGainDb(3.26), 3.5);

  const clubSub = applyEqPreset('club_sub');
  assert.equal(clubSub.enabled, true);
  assert.equal(clubSub.gains.length, 8);
  assert.ok(evaluateEqResponseDb(clubSub, 55) > 3.5, 'Club Sub should boost 55Hz sub-bass');

  const bypassed = { ...clubSub, enabled: false };
  assert.equal(evaluateEqResponseDb(bypassed, 55), 0);
  assert.equal(evaluateEqResponseDb(bypassed, 10000), 0);

  const curve = sampleEqCurve(DEFAULT_EQ_CONFIG, 40);
  assert.equal(curve.length, 40);
  assert.ok(curve[0].freqHz < 35);
  assert.ok(curve[curve.length - 1].freqHz > 19000);

  const norm = normalizeEqConfig({ gains: [99, -99] });
  assert.equal(norm.gains.length, 8);
  assert.equal(norm.gains[0], 12);
  assert.equal(norm.gains[1], -12);
  assert.equal(norm.gains[2], 0);
});

test('Strudel and Sonic Pi live-coding exporters generate valid runnable rhythm scripts', () => {
  const preset = createStarterPresets()[0];
  const strudel = buildStrudelCode(preset);
  assert.ok(strudel.includes('setcps('));
  assert.ok(strudel.includes('stack('));
  assert.ok(strudel.includes('s("'));

  const sonicPi = buildSonicPiCode(preset);
  assert.ok(sonicPi.includes(`use_bpm ${Math.round(preset.bpm)}`));
  assert.ok(sonicPi.includes('live_loop :cadence_kick do'));
  assert.ok(sonicPi.includes('(ring '));
});

test('External session manifest, AI platform prompts, and webhook URL validator work cleanly', () => {
  const preset = createStarterPresets()[0];
  const manifest = buildExternalSessionManifest(preset);
  assert.equal(manifest.schema, 'cadence.studio.session.v2');
  assert.equal(manifest.mastering.equalizer.bands.length, 8);
  assert.equal(manifest.tracks.length, 8);
  assert.ok(manifest.oscMessages.some((m) => m.address === '/cadence/transport/bpm'));

  const prompts = buildAiPlatformPrompts(preset);
  assert.ok(prompts.udioTags.includes(`${Math.round(preset.bpm)} bpm`));
  assert.ok(prompts.riffusionPrompt.includes(`${Math.round(preset.bpm)} BPM`));

  assert.equal(validateWebhookUrl('').ok, false);
  assert.equal(validateWebhookUrl('javascript:alert(1)').ok, false);
  assert.equal(validateWebhookUrl('ftp://example.com').ok, false);
  const valid = validateWebhookUrl('https://example.com/hook');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.url, 'https://example.com/hook');
  }
});

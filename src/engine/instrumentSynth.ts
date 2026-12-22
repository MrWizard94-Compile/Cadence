import { InstrumentId, MusicalKeyRoot, MusicalScaleId } from './types';
import { INSTRUMENT_MAP } from './instrumentLibrary';
import { DEFAULT_KEY, DEFAULT_SCALE, resolvePitchedFrequencyHz } from './musicTheory';

function clampFreq(hz: number): number {
  return Math.max(24, Math.min(16500, hz));
}

export interface LibraryTriggerOptions {
  stepIndex?: number;
  musicalKey?: MusicalKeyRoot;
  scale?: MusicalScaleId;
  explicitNoteDegree?: number;
  tuneSemitones?: number;
}

/**
 * Synthesizes any of the 120 instruments in the Cadence Studio Instrument Library
 * via pure Web Audio API (compatible with both real-time AudioContext and OfflineAudioContext).
 * Every instrument uses its curated InstrumentSynthProfile so all 120 voices have distinct,
 * studio-grade acoustic, electronic, orchestral, or foley character.
 */
export function triggerLibraryInstrument(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  instrumentId: InstrumentId,
  time: number,
  gainAmount: number,
  pitchRatio: number,
  options: number | LibraryTriggerOptions = 0
): GainNode | null {
  const opts: LibraryTriggerOptions =
    typeof options === 'number' ? { stepIndex: options } : options;
  const stepIndex = opts.stepIndex ?? 0;
  const keyRoot = opts.musicalKey ?? DEFAULT_KEY;
  const scaleId = opts.scale ?? DEFAULT_SCALE;
  const trackTune = opts.tuneSemitones ?? 0;
  const masterSemitones = Math.round(12 * Math.log2(Math.max(0.25, pitchRatio)));
  const totalSemitones = masterSemitones + trackTune;
  const combinedPitchRatio = Math.pow(2, totalSemitones / 12);

  const spec = INSTRUMENT_MAP[instrumentId];
  const synth = spec?.synth;
  const baseHz = spec ? spec.baseFreqHz : 220;

  const noteHz = spec?.isPitched
    ? clampFreq(
        resolvePitchedFrequencyHz(
          spec.midiNote,
          keyRoot,
          scaleId,
          stepIndex,
          opts.explicitNoteDegree,
          totalSemitones
        )
      )
    : clampFreq(baseHz * combinedPitchRatio);

  if (!spec || !synth) return null;

  const decay = Math.max(0.03, synth.decaySec);
  const attack = Math.max(0.002, synth.attackSec ?? 0.004);
  const brightness = synth.brightnessHz ?? 2800;
  const qVal = synth.resonanceQ ?? 1.4;
  const noiseMix = synth.noiseMix ?? 0.12;
  const detune = synth.detuneCents ?? 8;

  switch (synth.archetype) {
    // ==================== 1. KICKS & TAIKO ====================
    case 'kick': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      const sweepMult = synth.pitchSweepMult ?? 3.0;
      const startHz = clampFreq(baseHz * sweepMult * combinedPitchRatio);
      const endHz = clampFreq(baseHz * combinedPitchRatio);

      osc.frequency.setValueAtTime(startHz, time);
      osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.055);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(endHz * 0.72), time + decay);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 1.08, time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      if (instrumentId === 'kick_industrial' || instrumentId === 'kick_trap_sub') {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(clampFreq(brightness), time);
        osc.connect(lpf);
        lpf.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.025);

      // 2nd-harmonic studio chest punch layer
      const punch = ctx.createOscillator();
      const pg = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(clampFreq(baseHz * 3.1 * combinedPitchRatio), time);
      punch.frequency.exponentialRampToValueAtTime(clampFreq(baseHz * 1.45 * combinedPitchRatio), time + 0.055);
      pg.gain.setValueAtTime(0.001, time);
      pg.gain.linearRampToValueAtTime(gainAmount * 0.34, time + 0.003);
      pg.gain.exponentialRampToValueAtTime(0.001, time + 0.095);
      punch.connect(pg);
      pg.connect(dest);
      punch.start(time);
      punch.stop(time + 0.11);

      // Beater click / attack transient
      if (noiseMix > 0.05) {
        const click = ctx.createOscillator();
        const cg = ctx.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(clampFreq(brightness * Math.pow(combinedPitchRatio, 0.5)), time);
        click.frequency.exponentialRampToValueAtTime(140, time + 0.018);
        cg.gain.setValueAtTime(gainAmount * Math.min(0.45, noiseMix * 1.4), time);
        cg.gain.exponentialRampToValueAtTime(0.001, time + 0.022);
        click.connect(cg);
        cg.connect(dest);
        click.start(time);
        click.stop(time + 0.028);
      }
      return null;
    }

    // ==================== 2. SNARES ====================
    case 'snare': {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = instrumentId === 'snare_brush' ? 'bandpass' : 'highpass';
      filt.frequency.setValueAtTime(clampFreq(brightness * Math.pow(combinedPitchRatio, 0.5)), time);
      filt.Q.setValueAtTime(qVal, time);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, time);
      ng.gain.linearRampToValueAtTime(
        gainAmount * Math.min(0.9, noiseMix * 0.92),
        time + (instrumentId === 'snare_brush' ? 0.02 : 0.002)
      );
      ng.gain.exponentialRampToValueAtTime(0.001, time + decay);
      noise.connect(filt);
      filt.connect(ng);
      ng.connect(dest);
      noise.start(time);
      noise.stop(time + decay + 0.03);

      // Dual modal snare shell body
      const body = ctx.createOscillator();
      const bg = ctx.createGain();
      body.type = synth.wave ?? 'triangle';
      body.frequency.setValueAtTime(clampFreq(noteHz * 1.15), time);
      body.frequency.exponentialRampToValueAtTime(clampFreq(noteHz * 0.62), time + 0.075);
      bg.gain.setValueAtTime(
        gainAmount * (instrumentId === 'snare_brush' ? 0.22 : 0.6),
        time
      );
      bg.gain.exponentialRampToValueAtTime(0.001, time + Math.min(0.13, decay * 0.85));
      body.connect(bg);
      bg.connect(dest);
      body.start(time);
      body.stop(time + 0.14);

      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(clampFreq(noteHz * 1.62), time);
      rg.gain.setValueAtTime(gainAmount * 0.2, time);
      rg.gain.exponentialRampToValueAtTime(0.001, time + 0.075);
      ring.connect(rg);
      rg.connect(dest);
      ring.start(time);
      ring.stop(time + 0.085);
      return null;
    }

    // ==================== 3. RIMSHOT / WOODBLOCK / CLAVE ====================
    case 'rim_wood': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      const endMult = synth.pitchSweepMult ?? 0.78;
      osc.frequency.setValueAtTime(noteHz, time);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(noteHz * endMult), time + decay * 0.75);
      g.gain.setValueAtTime(gainAmount * 0.86, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.02);

      // Harmonic woody click
      const click = ctx.createOscillator();
      const cg = ctx.createGain();
      click.type = 'sine';
      click.frequency.setValueAtTime(clampFreq(noteHz * 2.58), time);
      cg.gain.setValueAtTime(gainAmount * 0.28, time);
      cg.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.45);
      click.connect(cg);
      cg.connect(dest);
      click.start(time);
      click.stop(time + decay * 0.5 + 0.01);
      return null;
    }

    // ==================== 4. CLAPS ====================
    case 'clap': {
      [0, 0.011, 0.022, 0.034].forEach((offset, idx) => {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(clampFreq(brightness * Math.pow(combinedPitchRatio, 0.45)), time + offset);
        bp.Q.setValueAtTime(qVal, time + offset);
        const g = ctx.createGain();
        const dur = idx === 3 ? decay : 0.02;
        g.gain.setValueAtTime(gainAmount * (idx === 3 ? 0.68 : 0.44), time + offset);
        g.gain.exponentialRampToValueAtTime(0.001, time + offset + dur);
        src.connect(bp);
        bp.connect(g);
        g.connect(dest);
        src.start(time + offset);
        src.stop(time + offset + dur + 0.02);
      });
      return null;
    }

    // ==================== 5. HAND DRUMS & TOMS ====================
    case 'hand_drum': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      const startMult = synth.pitchSweepMult ?? 1.42;
      osc.frequency.setValueAtTime(clampFreq(noteHz * startMult), time);
      osc.frequency.exponentialRampToValueAtTime(noteHz, time + Math.min(0.085, decay * 0.4));
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.85, time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.025);

      const ov = ctx.createOscillator();
      const og = ctx.createGain();
      ov.type = 'sine';
      ov.frequency.setValueAtTime(clampFreq(noteHz * (synth.fmRatio ?? 2.2)), time);
      og.gain.setValueAtTime(gainAmount * 0.28, time);
      og.gain.exponentialRampToValueAtTime(0.001, time + Math.min(0.09, decay * 0.48));
      ov.connect(og);
      og.connect(dest);
      ov.start(time);
      ov.stop(time + 0.1);

      if (noiseMix > 0.1) {
        const slap = ctx.createBufferSource();
        slap.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(clampFreq(noteHz * 5.2), time);
        bp.Q.setValueAtTime(1.8, time);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(gainAmount * noiseMix * 0.65, time);
        sg.gain.exponentialRampToValueAtTime(0.001, time + 0.03);
        slap.connect(bp);
        bp.connect(sg);
        sg.connect(dest);
        slap.start(time);
        slap.stop(time + 0.04);
      }
      return null;
    }

    // ==================== 6. CYMBALS, HATS & SHAKERS ====================
    case 'cymbal_hat': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(clampFreq(brightness * Math.pow(combinedPitchRatio, 0.35)), time);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampFreq(baseHz * Math.pow(combinedPitchRatio, 0.35)), time);
      bp.Q.setValueAtTime(qVal, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(
        gainAmount * (decay > 0.4 ? 0.52 : 0.48),
        time + (instrumentId === 'shaker_cabasa' ? 0.012 : 0.002)
      );
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      src.connect(hp);
      hp.connect(bp);
      bp.connect(g);
      g.connect(dest);
      src.start(time);
      src.stop(time + decay + 0.03);

      // 6-oscillator inharmonic metallic cymbal cluster when fmRatio > 0
      const metalScale = synth.fmRatio ?? 1.0;
      if (metalScale > 0) {
        const metalHp = ctx.createBiquadFilter();
        metalHp.type = 'highpass';
        metalHp.frequency.setValueAtTime(clampFreq(brightness * 0.72), time);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(0.001, time);
        mg.gain.linearRampToValueAtTime(gainAmount * 0.21, time + 0.002);
        mg.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.88);
        const partials = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
        for (const mf of partials) {
          const mOsc = ctx.createOscillator();
          mOsc.type = 'square';
          mOsc.frequency.setValueAtTime(clampFreq(mf * metalScale * Math.pow(combinedPitchRatio, 0.45)), time);
          mOsc.connect(metalHp);
          mOsc.start(time);
          mOsc.stop(time + decay + 0.03);
        }
        metalHp.connect(mg);
        mg.connect(dest);
      }

      if (instrumentId === 'ride_cymbal' || instrumentId === 'tambourine') {
        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'triangle';
        ping.frequency.setValueAtTime(clampFreq((instrumentId === 'ride_cymbal' ? 2850 : 4100) * combinedPitchRatio), time);
        pg.gain.setValueAtTime(gainAmount * 0.22, time);
        pg.gain.exponentialRampToValueAtTime(0.001, time + Math.min(0.32, decay * 0.7));
        ping.connect(pg);
        pg.connect(dest);
        ping.start(time);
        ping.stop(time + 0.35);
      }

      return instrumentId === 'hat_open' ? g : null;
    }

    // ==================== 7. METALLIC BELLS / COWBELL / ANVIL ====================
    case 'metallic_bell': {
      const ratio = synth.fmRatio ?? 1.48;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clampFreq(brightness * Math.pow(combinedPitchRatio, 0.5)), time);
      bp.Q.setValueAtTime(qVal, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.58, time + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      for (const mult of [1.0, ratio, ratio * 1.49]) {
        const osc = ctx.createOscillator();
        osc.type = synth.wave ?? 'square';
        osc.frequency.setValueAtTime(clampFreq(noteHz * mult), time);
        osc.connect(bp);
        osc.start(time);
        osc.stop(time + decay + 0.02);
      }
      bp.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 8. SUB & UPRIGHT BASS ====================
    case 'sub_bass': {
      const osc = ctx.createOscillator();
      const lpf = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      const sweep = synth.pitchSweepMult ?? 1.04;
      osc.frequency.setValueAtTime(clampFreq(noteHz * sweep), time);
      osc.frequency.exponentialRampToValueAtTime(noteHz, time + (instrumentId === 'bass_808_glide' ? 0.09 : 0.028));

      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(clampFreq(brightness), time);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.9, time + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.03);

      // Subtle 2nd harmonic warmth for small speakers
      const sub2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      sub2.type = 'sine';
      sub2.frequency.setValueAtTime(clampFreq(noteHz * 2), time);
      g2.gain.setValueAtTime(gainAmount * 0.16, time);
      g2.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.6);
      sub2.connect(g2);
      g2.connect(dest);
      sub2.start(time);
      sub2.stop(time + decay * 0.65);
      return null;
    }

    // ==================== 9. ACID / ELECTRIC / SLAP BASS ====================
    case 'acid_bass': {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sawtooth';
      osc.frequency.setValueAtTime(noteHz, time);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(180, noteHz * 2.1)), time + decay * 0.72);
      filt.Q.setValueAtTime(qVal, time);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.78, time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      osc.connect(filt);
      filt.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.025);

      if (noiseMix > 0.1) {
        const pick = ctx.createBufferSource();
        pick.buffer = noiseBuffer;
        const pbp = ctx.createBiquadFilter();
        pbp.type = 'bandpass';
        pbp.frequency.setValueAtTime(2400, time);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(gainAmount * noiseMix, time);
        pg.gain.exponentialRampToValueAtTime(0.001, time + 0.015);
        pick.connect(pbp);
        pbp.connect(pg);
        pg.connect(dest);
        pick.start(time);
        pick.stop(time + 0.02);
      }
      return null;
    }

    // ==================== 10. REESE / MOOG / DRONE BASS ====================
    case 'reese_bass': {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(160, brightness * 0.3)), time + decay * 0.85);
      filt.Q.setValueAtTime(qVal, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.64, time + Math.max(0.014, attack));
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      for (const d of [-detune, 0, detune]) {
        const osc = ctx.createOscillator();
        osc.type = synth.wave ?? 'sawtooth';
        osc.frequency.setValueAtTime(noteHz, time);
        osc.detune.setValueAtTime(d, time);
        osc.connect(filt);
        osc.start(time);
        osc.stop(time + decay + 0.03);
      }
      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 11. FM HOUSE / WOBBLE / CYBER BASS ====================
    case 'fm_bass': {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();

      carrier.type = 'sine';
      mod.type = 'sine';
      carrier.frequency.setValueAtTime(noteHz, time);
      mod.frequency.setValueAtTime(clampFreq(noteHz * (synth.fmRatio ?? 2.0)), time);

      const index = synth.fmIndex ?? 3.2;
      modGain.gain.setValueAtTime(noteHz * index, time);
      modGain.gain.exponentialRampToValueAtTime(Math.max(1, noteHz * 0.15), time + decay * 0.72);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(240, brightness * 0.25)), time + decay);
      filt.Q.setValueAtTime(instrumentId === 'bass_wobble' ? 6.5 : 1.5, time);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.74, time + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filt);
      filt.connect(g);
      g.connect(dest);

      carrier.start(time);
      mod.start(time);
      carrier.stop(time + decay + 0.025);
      mod.stop(time + decay + 0.025);
      return null;
    }

    // ==================== 12. ACOUSTIC KEYS & M1 HOUSE PIANO ====================
    case 'acoustic_keys': {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness * (0.65 + gainAmount * 0.5)), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(brightness * 0.24), time + decay * 0.85);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.56, time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      const chordSemis = synth.chordIntervals ?? [0];
      const chordScale = 1 / Math.sqrt(chordSemis.length);

      for (const semi of chordSemis) {
        const freq = clampFreq(noteHz * Math.pow(2, semi / 12));
        const partials = [1, 1.002, 2, 3.008, 4.014];
        partials.forEach((mult, idx) => {
          const osc = ctx.createOscillator();
          const pg = ctx.createGain();
          osc.type = idx <= 1 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(clampFreq(freq * mult), time);
          const lvl = (idx === 0 ? 0.54 : idx === 1 ? 0.3 : idx === 2 ? 0.18 : 0.08) * chordScale;
          pg.gain.setValueAtTime(lvl, time);
          osc.connect(pg);
          pg.connect(filt);
          osc.start(time);
          osc.stop(time + decay + 0.025);
        });
      }

      // Felt hammer transient
      const hammer = ctx.createBufferSource();
      hammer.buffer = noiseBuffer;
      const hbp = ctx.createBiquadFilter();
      hbp.type = 'bandpass';
      hbp.frequency.setValueAtTime(instrumentId === 'piano_upright_felt' ? 1400 : 2500, time);
      hbp.Q.setValueAtTime(2.0, time);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(gainAmount * noiseMix, time);
      hg.gain.exponentialRampToValueAtTime(0.001, time + 0.018);
      hammer.connect(hbp);
      hbp.connect(hg);
      hg.connect(dest);
      hammer.start(time);
      hammer.stop(time + 0.024);

      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 13. ELECTRIC KEYS (RHODES, WURLI, DX7) ====================
    case 'electric_keys': {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();

      carrier.type = 'sine';
      mod.type = 'sine';
      carrier.frequency.setValueAtTime(noteHz, time);
      mod.frequency.setValueAtTime(clampFreq(noteHz * (synth.fmRatio ?? 3.0)), time);

      modGain.gain.setValueAtTime(noteHz * (synth.fmIndex ?? 1.1), time);
      modGain.gain.exponentialRampToValueAtTime(1, time + decay * 0.45);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(brightness * 0.35), time + decay);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.62, time + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(filt);

      // Warm fundamental body
      const body = ctx.createOscillator();
      const bg = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(noteHz, time);
      bg.gain.setValueAtTime(0.32, time);
      body.connect(bg);
      bg.connect(filt);

      filt.connect(g);
      g.connect(dest);

      carrier.start(time);
      mod.start(time);
      body.start(time);
      carrier.stop(time + decay + 0.025);
      mod.stop(time + decay + 0.025);
      body.stop(time + decay + 0.025);
      return null;
    }

    // ==================== 14. ORGANS & ACCORDION ====================
    case 'organ': {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.5, time + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      const drawbars = [0.5, 1, 2, 3, 4];
      const chordSemis = synth.chordIntervals ?? [0];
      for (const semi of chordSemis) {
        const fBase = clampFreq(noteHz * Math.pow(2, semi / 12));
        drawbars.forEach((mult, idx) => {
          const osc = ctx.createOscillator();
          const pg = ctx.createGain();
          osc.type = instrumentId === 'accordion' ? 'sawtooth' : idx === 1 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(clampFreq(fBase * mult), time);
          osc.detune.setValueAtTime(idx % 2 === 0 ? -detune : detune, time);
          pg.gain.setValueAtTime((idx === 1 ? 0.42 : 0.2) / Math.sqrt(chordSemis.length), time);
          osc.connect(pg);
          pg.connect(filt);
          osc.start(time);
          osc.stop(time + decay + 0.03);
        });
      }

      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 15. MALLETS & CHROMATIC ====================
    case 'mallet': {
      const chordSemis = synth.chordIntervals ?? [0];
      const harmonic = synth.fmRatio ?? 3.0;
      for (const semi of chordSemis) {
        const f = clampFreq(noteHz * Math.pow(2, semi / 12));
        const carrier = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const cg = ctx.createGain();
        const og = ctx.createGain();

        carrier.type = 'sine';
        overtone.type = synth.wave ?? 'sine';
        carrier.frequency.setValueAtTime(f, time);
        overtone.frequency.setValueAtTime(clampFreq(f * harmonic), time);

        const scale = 1 / Math.sqrt(chordSemis.length);
        cg.gain.setValueAtTime(0.001, time);
        cg.gain.linearRampToValueAtTime(gainAmount * 0.66 * scale, time + 0.003);
        cg.gain.exponentialRampToValueAtTime(0.001, time + decay);

        og.gain.setValueAtTime(0.001, time);
        og.gain.linearRampToValueAtTime(gainAmount * 0.3 * scale, time + 0.002);
        og.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.45);

        carrier.connect(cg);
        overtone.connect(og);
        cg.connect(dest);
        og.connect(dest);

        carrier.start(time);
        overtone.start(time);
        carrier.stop(time + decay + 0.025);
        overtone.stop(time + decay * 0.5 + 0.025);
      }
      return null;
    }

    // ==================== 16. FM PLUCKS & SITAR ====================
    case 'fm_pluck': {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const g = ctx.createGain();

      carrier.type = synth.wave ?? 'sine';
      mod.type = 'sine';
      carrier.frequency.setValueAtTime(noteHz, time);
      mod.frequency.setValueAtTime(clampFreq(noteHz * (synth.fmRatio ?? 2.0)), time);

      modGain.gain.setValueAtTime(noteHz * (synth.fmIndex ?? 2.2), time);
      modGain.gain.exponentialRampToValueAtTime(1, time + decay * 0.65);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.58, time + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      const bp = ctx.createBiquadFilter();
      bp.type = instrumentId === 'sitar_pluck' ? 'bandpass' : 'lowpass';
      bp.frequency.setValueAtTime(
        instrumentId === 'sitar_pluck' ? clampFreq(noteHz * 3.8) : clampFreq(brightness),
        time
      );
      bp.Q.setValueAtTime(qVal, time);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(bp);
      bp.connect(g);
      g.connect(dest);

      carrier.start(time);
      mod.start(time);
      carrier.stop(time + decay + 0.025);
      mod.stop(time + decay + 0.025);
      return null;
    }

    // ==================== 17. CHIPTUNE ====================
    case 'chiptune': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(noteHz, time);
      osc.frequency.setValueAtTime(clampFreq(noteHz * 1.25), time + 0.048);
      osc.frequency.setValueAtTime(clampFreq(noteHz * 1.5), time + 0.096);
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.36, time + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);
      osc.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.02);
      return null;
    }

    // ==================== 18. GUITARS, HARP, KOTO, CLAVINET, PIZZICATO ====================
    case 'plucked_string': {
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(320, brightness * 0.16)), time + decay * 0.82);
      filt.Q.setValueAtTime(qVal, time);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.56, time + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      for (const d of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.type = synth.wave ?? 'sawtooth';
        osc.frequency.setValueAtTime(noteHz, time);
        if (instrumentId === 'koto_japanese') {
          osc.frequency.exponentialRampToValueAtTime(clampFreq(noteHz * 1.03), time + 0.04);
          osc.frequency.exponentialRampToValueAtTime(noteHz, time + 0.11);
        }
        osc.detune.setValueAtTime(d, time);
        osc.connect(filt);
        osc.start(time);
        osc.stop(time + decay + 0.025);
      }

      // Plectrum / finger-pluck transient
      if (noiseMix > 0.04) {
        const pluck = ctx.createBufferSource();
        pluck.buffer = noiseBuffer;
        const pbp = ctx.createBiquadFilter();
        pbp.type = 'bandpass';
        pbp.frequency.setValueAtTime(clampFreq(brightness * 0.8), time);
        pbp.Q.setValueAtTime(1.8, time);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(gainAmount * noiseMix, time);
        pg.gain.exponentialRampToValueAtTime(0.001, time + 0.013);
        pluck.connect(pbp);
        pbp.connect(pg);
        pg.connect(dest);
        pluck.start(time);
        pluck.stop(time + 0.02);
      }

      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 19. WOODWINDS & SAXOPHONE ====================
    case 'woodwind': {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      osc.frequency.setValueAtTime(noteHz, time);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      filt.Q.setValueAtTime(qVal, time);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.54, time + attack);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      osc.connect(filt);
      filt.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.03);

      // Breath / reed air impulse
      if (noiseMix > 0.05) {
        const breath = ctx.createBufferSource();
        breath.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(clampFreq(noteHz * 2.2), time);
        bp.Q.setValueAtTime(4.2, time);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.001, time);
        bg.gain.linearRampToValueAtTime(gainAmount * noiseMix, time + attack * 0.8);
        bg.gain.exponentialRampToValueAtTime(0.001, time + decay * 0.55);
        breath.connect(bp);
        bp.connect(bg);
        bg.connect(dest);
        breath.start(time);
        breath.stop(time + decay * 0.6);
      }
      return null;
    }

    // ==================== 20. BOWED STRINGS & CELLO ====================
    case 'bowed_string': {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness * 0.55), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(brightness), time + attack + 0.05);
      filt.Q.setValueAtTime(1.1, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.44, time + attack);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      for (const d of [-detune, 0, detune]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(noteHz, time);
        osc.detune.setValueAtTime(d, time);
        osc.connect(filt);
        osc.start(time);
        osc.stop(time + decay + 0.03);
      }
      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 21. BRASS & HORNS ====================
    case 'brass': {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness * 0.18), time);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(brightness), time + attack + 0.035);
      filt.frequency.exponentialRampToValueAtTime(clampFreq(brightness * 0.38), time + decay);
      filt.Q.setValueAtTime(qVal, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.54, time + attack);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      for (const d of [-detune, detune]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(noteHz, time);
        osc.detune.setValueAtTime(d, time);
        osc.connect(filt);
        osc.start(time);
        osc.stop(time + decay + 0.03);
      }
      filt.connect(g);
      g.connect(dest);
      return null;
    }

    // ==================== 22. VOCAL FORMANT CHOIR & CHOPS ====================
    case 'vocal_formant': {
      const srcGain = ctx.createGain();
      srcGain.gain.setValueAtTime(0.001, time);
      srcGain.gain.linearRampToValueAtTime(gainAmount * 0.52, time + attack);
      srcGain.gain.exponentialRampToValueAtTime(0.001, time + decay);

      // Dual vocal formant resonators ("Ah" / "Oo" vowel sweep)
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(720, time);
      f1.Q.setValueAtTime(4.5, time);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1280, time);
      f2.frequency.exponentialRampToValueAtTime(1850, time + decay * 0.7);
      f2.Q.setValueAtTime(5.2, time);

      for (const d of [-detune, 0, detune]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(noteHz, time);
        osc.detune.setValueAtTime(d, time);
        osc.connect(f1);
        osc.connect(f2);
        osc.start(time);
        osc.stop(time + decay + 0.03);
      }
      f1.connect(srcGain);
      f2.connect(srcGain);
      srcGain.connect(dest);
      return null;
    }

    // ==================== 23. STUDIO FX SWEEPS (RISER / REVERSE CYMBAL) ====================
    case 'fx_sweep': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const startHz = clampFreq(brightness / Math.max(1.2, synth.pitchSweepMult ?? 3.0));
      bp.frequency.setValueAtTime(startHz, time);
      bp.frequency.exponentialRampToValueAtTime(clampFreq(brightness), time + decay);
      bp.Q.setValueAtTime(qVal, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.exponentialRampToValueAtTime(Math.max(0.01, gainAmount * 0.55), time + decay * 0.9);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      src.connect(bp);
      bp.connect(g);
      g.connect(dest);
      src.start(time);
      src.stop(time + decay + 0.03);
      return null;
    }

    // ==================== 24. STUDIO FX IMPACTS (SUB DROP / LASER / TAPE STOP) ====================
    case 'fx_impact': {
      const osc = ctx.createOscillator();
      const lpf = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = synth.wave ?? 'sine';
      const endMult = synth.pitchSweepMult ?? 0.25;
      osc.frequency.setValueAtTime(noteHz, time);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(noteHz * endMult), time + decay);

      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(clampFreq(brightness), time);
      lpf.frequency.exponentialRampToValueAtTime(180, time + decay);

      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * 0.82, time + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      osc.connect(lpf);
      lpf.connect(g);
      g.connect(dest);
      osc.start(time);
      osc.stop(time + decay + 0.03);
      return null;
    }

    // ==================== 25. SYNTH LEADS & PADS (DEFAULT) ====================
    case 'synth_lead':
    case 'synth_pad':
    default: {
      const isPad = synth.archetype === 'synth_pad';
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(clampFreq(brightness), time);
      if (!isPad) {
        filt.frequency.exponentialRampToValueAtTime(clampFreq(Math.max(320, brightness * 0.26)), time + decay);
      }
      filt.Q.setValueAtTime(qVal, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(gainAmount * (isPad ? 0.44 : 0.52), time + attack);
      g.gain.exponentialRampToValueAtTime(0.001, time + decay);

      const chordSemis = synth.chordIntervals ?? [0];
      const detunes = isPad || detune >= 16 ? [-detune, 0, detune] : [-detune, detune];
      for (const semi of chordSemis) {
        const freq = clampFreq(noteHz * Math.pow(2, semi / 12));
        for (const d of detunes) {
          const osc = ctx.createOscillator();
          osc.type = synth.wave ?? 'sawtooth';
          osc.frequency.setValueAtTime(freq, time);
          osc.detune.setValueAtTime(d, time);
          osc.connect(filt);
          osc.start(time);
          osc.stop(time + decay + 0.03);
        }
      }

      filt.connect(g);
      g.connect(dest);
      return null;
    }
  }
}

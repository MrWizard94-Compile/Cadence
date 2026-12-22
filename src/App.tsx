import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrangementSection,
  DrumKitId,
  EnsemblePreset,
  EqConfig,
  ExternalMidiConfig,
  GeneratorConfig,
  InstrumentId,
  MidiOutputDeviceInfo,
  MusicalKeyRoot,
  MusicalScaleId,
  PadEditMode,
  PhraseMode,
  RhythmPattern,
  SoundFxConfig,
  StudioRackTab,
  TimeSignatureId,
  TrackId,
  TrackState,
  VariationBank,
} from './engine/types';
import {
  DEFAULT_GENERATOR_CONFIG,
  DEFAULT_SOUND_FX,
  DEFAULT_TRACK_PAN,
  KIT_LABEL_MAP,
  TIME_SIGNATURES,
  computePatternMetrics,
  createStarterPresets,
  createVariationB,
  cycleStepProbability,
  cycleStepRatchet,
  cycleStepVelocity,
  generateRandomTracks,
  generateSurpriseRhythm,
  generateTrackSteps,
  getStepDurationSeconds,
  mutateTracks,
  normalizeFx,
  normalizeTracks,
  randomizePolymeterLengths,
  resizeTracksForTimeSignature,
  resolveActiveBankForBar,
  rotateArray,
  syncAllTrackLengths,
} from './engine/rhythmEngine';
import {
  RhythmAudioEngine,
  clearAllCustomTrackSamples,
  setCustomTrackSample,
} from './engine/audioEngine';
import { DEFAULT_EQ_CONFIG, normalizeEqConfig } from './engine/equalizer';
import { getInstrumentById, getTrackDisplayMeta } from './engine/instrumentLibrary';
import {
  DEFAULT_ARRANGEMENT,
  DEFAULT_KEY,
  DEFAULT_SCALE,
  cycleStepNoteDegree,
  formatKeyScaleLabel,
  midiNoteToLabel,
  resolveArrangementBar,
  resolvePitchedMidiNote,
} from './engine/musicTheory';
import { WebMidiBridge } from './engine/webMidi';
import {
  AiGenerateRequest,
  AiRhythmResponsePayload,
  applyAiRhythmPayload,
} from './engine/aiRhythm';
import { loadSavedPatterns, persistSavedPatterns } from './engine/storage';
import { ActiveView, TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { StepSequencer } from './components/StepSequencer';
import { ChannelMixer } from './components/ChannelMixer';
import { SongArranger } from './components/SongArranger';
import { EqualizerPanel } from './components/EqualizerPanel';
import { AudioVisualizer } from './components/AudioVisualizer';
import { GeneratorPanel } from './components/GeneratorPanel';
import { RhythmRing3D } from './components/RhythmRing3D';
import { SavedPatternsView } from './components/SavedPatternsView';
import { IntegrationsView } from './components/IntegrationsView';
import { ExportView } from './components/ExportView';
import { SavePatternModal } from './components/SavePatternModal';
import { InstrumentLibraryModal } from './components/InstrumentLibraryModal';
import { SpaceBackdrop } from './components/SpaceBackdrop';
import { AudioLabView } from './components/AudioLabView';

const MAX_UNDO_HISTORY = 20;

interface UndoSnapshot {
  tracksA: TrackState[];
  tracksB: TrackState[];
}

export default function App() {
  const [savedPatterns, setSavedPatterns] = useState<RhythmPattern[]>(() => loadSavedPatterns());
  const initialPattern = useMemo(
    () => savedPatterns[0] ?? createStarterPresets()[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [activePatternId, setActivePatternId] = useState<string>(initialPattern.id);
  const [patternName, setPatternName] = useState<string>(initialPattern.name);
  const [bpm, setBpm] = useState<number>(initialPattern.bpm);
  const [swing, setSwing] = useState<number>(initialPattern.swing);
  const [timeSignature, setTimeSignature] = useState<TimeSignatureId>(
    initialPattern.timeSignature
  );
  const [kit, setKit] = useState<DrumKitId>(initialPattern.kit);
  const [musicalKey, setMusicalKey] = useState<MusicalKeyRoot>(
    initialPattern.musicalKey ?? DEFAULT_KEY
  );
  const [scale, setScale] = useState<MusicalScaleId>(initialPattern.scale ?? DEFAULT_SCALE);
  const [arrangement, setArrangement] = useState<ArrangementSection[]>(() =>
    initialPattern.arrangement && initialPattern.arrangement.length > 0
      ? initialPattern.arrangement.map((s) => ({ ...s }))
      : DEFAULT_ARRANGEMENT.map((s) => ({ ...s }))
  );
  const [studioRackTab, setStudioRackTab] = useState<StudioRackTab>('matrix');
  const [activeSectionIndex, setActiveSectionIndex] = useState<number>(0);

  const [tracksA, setTracksA] = useState<TrackState[]>(() =>
    normalizeTracks(initialPattern.tracks, initialPattern.timeSignature)
  );
  const [tracksB, setTracksB] = useState<TrackState[]>(() =>
    initialPattern.tracksB
      ? normalizeTracks(initialPattern.tracksB, initialPattern.timeSignature)
      : createVariationB(normalizeTracks(initialPattern.tracks, initialPattern.timeSignature))
  );
  const [editingBank, setEditingBank] = useState<VariationBank>('A');
  const [playingBank, setPlayingBank] = useState<VariationBank>('A');
  const [phraseMode, setPhraseMode] = useState<PhraseMode>('loopA');
  const [padEditMode, setPadEditMode] = useState<PadEditMode>('velocity');

  const [generatorConfig, setGeneratorConfig] = useState<GeneratorConfig>(
    DEFAULT_GENERATOR_CONFIG
  );
  const [fx, setFx] = useState<SoundFxConfig>(() =>
    initialPattern.fx ? normalizeFx(initialPattern.fx) : { ...DEFAULT_SOUND_FX }
  );
  const [eq, setEq] = useState<EqConfig>(() =>
    initialPattern.eq ? normalizeEqConfig(initialPattern.eq) : normalizeEqConfig(DEFAULT_EQ_CONFIG)
  );

  const [history, setHistory] = useState<UndoSnapshot[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [globalStep, setGlobalStep] = useState(0);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [autoFillEnabled, setAutoFillEnabled] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [isInstrumentModalOpen, setIsInstrumentModalOpen] = useState(false);
  const [instrumentModalTrackId, setInstrumentModalTrackId] = useState<TrackId>('kick');
  const [customSampleLabels, setCustomSampleLabels] = useState<Partial<Record<TrackId, string>>>({});
  const [aiEnabled, setAiEnabled] = useState<boolean>(true);
  const [aiBusyMode, setAiBusyMode] = useState<'generate' | 'surprise' | null>(null);
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [aiLastNote, setAiLastNote] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = useState<boolean>(false);

  const midiBridgeRef = useRef<WebMidiBridge | null>(null);
  if (!midiBridgeRef.current) {
    midiBridgeRef.current = new WebMidiBridge();
  }
  const [midiConnected, setMidiConnected] = useState(false);
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputDeviceInfo[]>([]);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [midiConfig, setMidiConfig] = useState<ExternalMidiConfig>({
    enabled: false,
    outputId: '',
    channel: 10,
    sendClock: true,
  });

  const audioRef = useRef<RhythmAudioEngine | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const timerRef = useRef<number | null>(null);
  const nextNoteTimeRef = useRef<number>(0);
  const schedulerStepRef = useRef<number>(0);
  const globalStepRef = useRef<number>(0);
  const barCountRef = useRef<number>(0);

  const activeTracks = editingBank === 'A' ? tracksA : tracksB;

  const liveStateRef = useRef({
    tracksA,
    tracksB,
    bpm,
    swing,
    timeSignature,
    kit,
    musicalKey,
    scale,
    arrangement,
    phraseMode,
    metronomeEnabled,
    autoFillEnabled,
    humanize: generatorConfig.humanize,
    midiConfig,
  });

  useEffect(() => {
    liveStateRef.current = {
      tracksA,
      tracksB,
      bpm,
      swing,
      timeSignature,
      kit,
      musicalKey,
      scale,
      arrangement,
      phraseMode,
      metronomeEnabled,
      autoFillEnabled,
      humanize: generatorConfig.humanize,
      midiConfig,
    };
  }, [
    tracksA,
    tracksB,
    bpm,
    swing,
    timeSignature,
    kit,
    musicalKey,
    scale,
    arrangement,
    phraseMode,
    metronomeEnabled,
    autoFillEnabled,
    generatorConfig.humanize,
    midiConfig,
  ]);

  useEffect(() => {
    audioRef.current?.updateFx(fx, bpm);
  }, [fx, bpm]);

  useEffect(() => {
    audioRef.current?.updateEq(eq);
  }, [eq]);

  useEffect(() => {
    const bridge = midiBridgeRef.current;
    if (!bridge) return;
    return bridge.subscribe(() => {
      const outs = bridge.getOutputs();
      setMidiOutputs(outs);
      setMidiConfig((prev) => {
        if (prev.outputId && outs.some((o) => o.id === prev.outputId)) return prev;
        return { ...prev, outputId: outs[0]?.id ?? '' };
      });
    });
  }, []);

  useEffect(() => {
    persistSavedPatterns(savedPatterns);
  }, [savedPatterns]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView]);

  const showNotice = useCallback((message: string, isError = false) => {
    setFeedbackNotice(message);
    setFeedbackIsError(isError);
  }, []);

  useEffect(() => {
    if (!feedbackNotice) return;
    const id = window.setTimeout(() => setFeedbackNotice(null), feedbackIsError ? 5200 : 3200);
    return () => window.clearTimeout(id);
  }, [feedbackNotice, feedbackIsError]);

  const getAudioEngine = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new RhythmAudioEngine();
    }
    audioRef.current.updateFx(fx, bpm);
    audioRef.current.updateEq(eq);
    return audioRef.current;
  }, [fx, bpm, eq]);

  const getVisualizerSnapshot = useCallback(() => {
    if (!audioRef.current) {
      return {
        frequencyData: new Uint8Array(128),
        waveformData: new Uint8Array(256),
        peakLeft: 0,
        peakRight: 0,
        rms: 0,
        isActive: false,
      };
    }
    return audioRef.current.getVisualizerSnapshot();
  }, []);

  const handleConnectMidi = useCallback(async () => {
    const bridge = midiBridgeRef.current;
    if (!bridge) return;
    setMidiError(null);
    const res = await bridge.connect();
    if (!res.ok) {
      setMidiConnected(false);
      setMidiOutputs([]);
      setMidiError(res.error ?? 'Unable to connect to Web MIDI.');
      return;
    }
    setMidiConnected(true);
    setMidiOutputs(res.outputs);
    if (res.outputs.length > 0) {
      setMidiConfig((prev) => ({
        ...prev,
        outputId: prev.outputId || res.outputs[0].id,
        enabled: true,
      }));
      showNotice(`Connected Web MIDI: ${res.outputs.length} output port(s) ready.`);
    } else {
      showNotice('Web MIDI ready — connect a hardware synth or virtual MIDI port.');
    }
  }, [showNotice]);

  const handleTestMidiNote = useCallback(() => {
    const bridge = midiBridgeRef.current;
    if (!bridge || !midiConfig.outputId) return;
    const sent = bridge.sendNote(midiConfig.outputId, midiConfig.channel, 36, 112, 120);
    if (sent) {
      showNotice(`Sent MIDI test note (36 / Kick) on Channel ${midiConfig.channel}.`);
    }
  }, [midiConfig.outputId, midiConfig.channel, showNotice]);

  const pushUndoSnapshot = useCallback((prevA: TrackState[], prevB: TrackState[]) => {
    setHistory((prev) => [
      ...prev.slice(-(MAX_UNDO_HISTORY - 1)),
      { tracksA: prevA, tracksB: prevB },
    ]);
  }, []);

  const updateActiveBankTracks = useCallback(
    (updater: (prev: TrackState[]) => TrackState[], recordUndo = true) => {
      if (recordUndo) {
        pushUndoSnapshot(tracksA, tracksB);
      }
      if (editingBank === 'A') {
        setTracksA(updater);
      } else {
        setTracksB(updater);
      }
    },
    [editingBank, pushUndoSnapshot, tracksA, tracksB]
  );

  // Precision lookahead Web Audio scheduler with polymeters, ratchets, probabilities, humanize, and A/B phrase chaining
  useEffect(() => {
    if (!isPlaying) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const engine = getAudioEngine();
    engine.resume();
    const midiBridge = midiBridgeRef.current;
    if (
      midiBridge &&
      liveStateRef.current.midiConfig.enabled &&
      liveStateRef.current.midiConfig.outputId &&
      liveStateRef.current.midiConfig.sendClock
    ) {
      midiBridge.sendTransport(liveStateRef.current.midiConfig.outputId, 'start');
    }

    schedulerStepRef.current = 0;
    globalStepRef.current = 0;
    barCountRef.current = 0;
    nextNoteTimeRef.current = engine.getCurrentTime() + 0.04;
    setCurrentStep(0);
    setGlobalStep(0);

    const scheduleAheadSec = 0.1;
    const lookaheadMs = 25;

    const tick = () => {
      const now = engine.getCurrentTime();
      const state = liveStateRef.current;
      const spec = TIME_SIGNATURES[state.timeSignature];
      const baseStepSec = getStepDurationSeconds(state.bpm, state.timeSignature);
      const swingRatio = (state.swing / 100) * 0.5;
      const humanizeNorm = state.humanize / 100;

      while (nextNoteTimeRef.current < now + scheduleAheadSec) {
        const stepIdx = schedulerStepRef.current % spec.steps;
        const gStep = globalStepRef.current;
        const barIdx = barCountRef.current;
        const arrBar =
          state.phraseMode === 'song'
            ? resolveArrangementBar(state.arrangement, barIdx)
            : null;
        const bankForBar: VariationBank = arrBar
          ? arrBar.activeBank
          : resolveActiveBankForBar(state.phraseMode, barIdx);
        const sectionFocus = arrBar?.section.focus ?? 'full';
        const sectionIndexForBar = arrBar?.sectionIndex ?? 0;
        const bankTracks = bankForBar === 'A' ? state.tracksA : state.tracksB;

        const swingDelay = stepIdx % 2 === 1 ? baseStepSec * swingRatio : 0;
        const baseTriggerTime = nextNoteTimeRef.current + swingDelay;
        const isFillBar = state.autoFillEnabled && barIdx % 2 === 1;
        const isFillWindow = isFillBar && stepIdx >= spec.steps - 3;

        const hasSolo = bankTracks.some((t) => t.solo);
        for (const tr of bankTracks) {
          const isAudible = hasSolo ? tr.solo : !tr.muted;
          if (!isAudible) continue;

          const instSpec = getInstrumentById(tr.instrumentId);
          const isMelodic = Boolean(instSpec?.isPitched);
          if (sectionFocus === 'noKick' && tr.id === 'kick') continue;
          if (sectionFocus === 'drumsOnly' && isMelodic) continue;
          if (sectionFocus === 'melodicOnly' && !isMelodic) continue;

          const trackLen = Math.max(2, Math.min(spec.steps, tr.length || spec.steps));
          const localStep = gStep % trackLen;
          let vel = tr.steps[localStep] ?? 0;
          let ratchet = tr.ratchets?.[localStep] ?? 1;
          const prob = tr.probabilities?.[localStep] ?? 100;

          // Subtle 2-bar turnaround fill on the final 3 steps of every second bar
          if (isFillWindow && !tr.locked && vel === 0) {
            if (tr.id === 'snare' && Math.random() < 0.45) {
              vel = stepIdx === spec.steps - 1 ? 3 : 1;
              if (stepIdx === spec.steps - 1 && Math.random() < 0.4) ratchet = 2;
            } else if (tr.id === 'perc' && Math.random() < 0.52) {
              vel = stepIdx === spec.steps - 2 ? 2 : 3;
            } else if (tr.id === 'accent' && stepIdx === spec.steps - 1 && Math.random() < 0.4) {
              vel = 2;
            }
          }

          if (vel === 0) continue;
          if (prob < 100 && Math.random() * 100 > prob) continue;

          const subSpacing = baseStepSec / ratchet;
          for (let r = 0; r < ratchet; r++) {
            const jitterSec =
              humanizeNorm > 0 ? (Math.random() - 0.5) * 0.018 * humanizeNorm : 0;
            const triggerTime = Math.max(now, baseTriggerTime + r * subSpacing + jitterSec);
            const rTaper = r === 0 ? 1 : Math.max(0.55, 1 - r * 0.16);
            const velocityScale =
              rTaper *
              (humanizeNorm > 0 ? 1 + (Math.random() - 0.5) * 0.28 * humanizeNorm : 1);
            engine.triggerVoice(
              tr.id,
              vel,
              tr.volume,
              state.kit,
              triggerTime,
              velocityScale,
              tr.instrumentId,
              localStep,
              {
                pan: tr.pan,
                tuneSemitones: tr.tuneSemitones,
                tone: sectionFocus === 'filtered' ? Math.min(-55, tr.tone ?? 0) : tr.tone,
                reverbSend: tr.reverbSend,
                delaySend: tr.delaySend,
                musicalKey: state.musicalKey,
                scale: state.scale,
                explicitNoteDegree: tr.stepNotes?.[localStep],
              }
            );

            // Live Web MIDI output routing when connected
            if (midiBridge && state.midiConfig.enabled && state.midiConfig.outputId) {
              const displayMeta = getTrackDisplayMeta(tr);
              const midiNote = displayMeta.isPitched
                ? resolvePitchedMidiNote(
                    displayMeta.midiNote,
                    state.musicalKey,
                    state.scale,
                    localStep,
                    tr.stepNotes?.[localStep],
                    tr.tuneSemitones ?? 0
                  )
                : displayMeta.midiNote;
              const midiVel = Math.max(
                20,
                Math.min(127, Math.round((vel === 1 ? 48 : vel === 2 ? 96 : 124) * tr.volume * rTaper))
              );
              const delayMs = Math.max(0, (triggerTime - now) * 1000);
              window.setTimeout(() => {
                midiBridge.sendNote(
                  state.midiConfig.outputId,
                  state.midiConfig.channel,
                  midiNote,
                  midiVel,
                  Math.max(45, subSpacing * 550)
                );
              }, delayMs);
            }
          }
        }

        if (
          midiBridge &&
          state.midiConfig.enabled &&
          state.midiConfig.outputId &&
          state.midiConfig.sendClock
        ) {
          midiBridge.sendClockPulse(state.midiConfig.outputId);
        }

        if (state.metronomeEnabled && stepIdx % spec.stepsPerBeat === 0) {
          engine.triggerMetronomeClick(stepIdx === 0, baseTriggerTime);
        }

        const uiDelayMs = Math.max(0, (baseTriggerTime - now) * 1000);
        const capturedStep = stepIdx;
        const capturedGlobal = gStep;
        const capturedBank = bankForBar;
        const capturedSecIdx = sectionIndexForBar;
        window.setTimeout(() => {
          setCurrentStep(capturedStep);
          setGlobalStep(capturedGlobal);
          setPlayingBank(capturedBank);
          setActiveSectionIndex(capturedSecIdx);
        }, uiDelayMs);

        nextNoteTimeRef.current += baseStepSec;
        const nextStep = (stepIdx + 1) % spec.steps;
        if (nextStep === 0) {
          barCountRef.current += 1;
        }
        schedulerStepRef.current = nextStep;
        globalStepRef.current += 1;
      }
    };

    tick();
    timerRef.current = window.setInterval(tick, lookaheadMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (
        midiBridge &&
        liveStateRef.current.midiConfig.enabled &&
        liveStateRef.current.midiConfig.outputId &&
        liveStateRef.current.midiConfig.sendClock
      ) {
        midiBridge.sendTransport(liveStateRef.current.midiConfig.outputId, 'stop');
      }
    };
  }, [isPlaying, getAudioEngine]);

  const runAiRhythmGeneration = useCallback(
    async (
      mode: 'generate' | 'surprise',
      overrideConfig?: GeneratorConfig,
      promptOverride?: string
    ) => {
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
      }
      const controller = new AbortController();
      aiAbortRef.current = controller;
      setAiBusyMode(mode);

      const cfg = overrideConfig ?? generatorConfig;
      const baseTracks = editingBank === 'A' || mode === 'surprise' ? tracksA : tracksB;
      const requestBody: AiGenerateRequest = {
        mode,
        prompt: (promptOverride ?? aiPrompt).trim() || undefined,
        timeSignature,
        bpm,
        swing,
        kit,
        musicalKey,
        scale,
        config: cfg,
        lockedTrackIds: baseTracks.filter((t) => t.locked).map((t) => t.id),
      };

      try {
        const res = await fetch('/api/ai/generate-rhythm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => ({}))) as {
          payload?: AiRhythmResponsePayload;
          error?: string;
        };

        if (!res.ok || !data.payload) {
          throw new Error(
            data.error || `AI rhythm request failed (HTTP ${res.status}).`
          );
        }

        const applied = applyAiRhythmPayload(data.payload, baseTracks, requestBody, fx);
        pushUndoSnapshot(tracksA, tracksB);

        if (mode === 'surprise') {
          setBpm(applied.bpm);
          setSwing(applied.swing);
          setTimeSignature(applied.timeSignature);
          setKit(applied.kit);
          setMusicalKey(applied.musicalKey);
          setScale(applied.scale);
          setGeneratorConfig(applied.config);
          setFx(applied.fx);
          setTracksA(applied.tracksA);
          setTracksB(applied.tracksB);
          setEditingBank('A');
          setCurrentStep(0);
          setGlobalStep(0);
        } else if (editingBank === 'A') {
          setTracksA(applied.tracksA);
          setTracksB(applied.tracksB);
        } else {
          setTracksB(applied.tracksA);
        }

        setPatternName(applied.name);
        setActivePatternId('');
        setAiLastNote(applied.note);
        if (activeView !== 'studio') {
          setActiveView('studio');
        }
        showNotice(
          mode === 'surprise'
            ? `AI Surprise "${applied.name}" — ${applied.timeSignature}, ${applied.bpm} BPM, ${KIT_LABEL_MAP[applied.kit]} kit · ${applied.note}`
            : `AI Composed "${applied.name}" — ${applied.note}`
        );
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Unable to reach AI rhythm engine.';
        showNotice(msg, true);
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
          setAiBusyMode(null);
        }
      }
    },
    [
      generatorConfig,
      editingBank,
      tracksA,
      tracksB,
      aiPrompt,
      timeSignature,
      bpm,
      swing,
      kit,
      musicalKey,
      scale,
      fx,
      pushUndoSnapshot,
      activeView,
      showNotice,
    ]
  );

  const handleRandomize = useCallback(
    (overrideConfig?: GeneratorConfig) => {
      if (aiEnabled) {
        void runAiRhythmGeneration('generate', overrideConfig);
        return;
      }
      const cfg = overrideConfig ?? generatorConfig;
      pushUndoSnapshot(tracksA, tracksB);
      if (editingBank === 'A') {
        const nextA = generateRandomTracks(tracksA, timeSignature, cfg);
        setTracksA(nextA);
        setTracksB(createVariationB(nextA));
      } else {
        setTracksB(generateRandomTracks(tracksB, timeSignature, cfg));
      }
      setActivePatternId('');
      setPatternName('Untitled Rhythm');
      if (activeView !== 'studio') {
        setActiveView('studio');
      }
    },
    [
      aiEnabled,
      runAiRhythmGeneration,
      generatorConfig,
      timeSignature,
      pushUndoSnapshot,
      tracksA,
      tracksB,
      editingBank,
      activeView,
    ]
  );

  const handleSurpriseAll = useCallback(() => {
    if (aiEnabled) {
      void runAiRhythmGeneration('surprise');
      return;
    }
    pushUndoSnapshot(tracksA, tracksB);
    const result = generateSurpriseRhythm(tracksA);
    setBpm(result.bpm);
    setSwing(result.swing);
    setTimeSignature(result.timeSignature);
    setKit(result.kit);
    setGeneratorConfig(result.config);
    setFx(result.fx);
    setTracksA(result.tracks);
    setTracksB(result.tracksB);
    setEditingBank('A');
    setPatternName(result.name);
    setActivePatternId('');
    setCurrentStep(0);
    setGlobalStep(0);
    if (activeView !== 'studio') {
      setActiveView('studio');
    }
    showNotice(
      `Generated "${result.name}" — ${result.timeSignature}, ${result.bpm} BPM, ${KIT_LABEL_MAP[result.kit]} kit.`
    );
  }, [
    aiEnabled,
    runAiRhythmGeneration,
    tracksA,
    tracksB,
    pushUndoSnapshot,
    activeView,
    showNotice,
  ]);

  const handleMutate = useCallback(() => {
    updateActiveBankTracks((prev) => mutateTracks(prev, 0.2));
    setActivePatternId('');
  }, [updateActiveBankTracks]);

  const handleSpinBankB = useCallback(() => {
    pushUndoSnapshot(tracksA, tracksB);
    const nextB = createVariationB(tracksA);
    setTracksB(nextB);
    setEditingBank('B');
    if (phraseMode === 'loopA') {
      setPhraseMode('ab');
    }
    showNotice('Generated a fresh Bank B turnaround variation and enabled A → B phrasing.');
  }, [pushUndoSnapshot, tracksA, tracksB, phraseMode, showNotice]);

  const handleSelectBank = useCallback(
    (bank: VariationBank) => {
      setEditingBank(bank);
      if (phraseMode === 'loopA' || phraseMode === 'loopB') {
        setPhraseMode(bank === 'A' ? 'loopA' : 'loopB');
        setPlayingBank(bank);
      }
    },
    [phraseMode]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setTracksA(resizeTracksForTimeSignature(last.tracksA, timeSignature));
      setTracksB(resizeTracksForTimeSignature(last.tracksB, timeSignature));
      return prev.slice(0, -1);
    });
  }, [timeSignature]);

  const handleClearAll = useCallback(() => {
    updateActiveBankTracks((prev) =>
      prev.map((tr) =>
        tr.locked
          ? tr
          : {
              ...tr,
              steps: tr.steps.map(() => 0),
              ratchets: tr.ratchets.map(() => 1),
              probabilities: tr.probabilities.map(() => 100),
            }
      )
    );
    setActivePatternId('');
  }, [updateActiveBankTracks]);

  // Keyboard shortcuts: Space to Play/Stop, R to Randomize
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        isSaveModalOpen ||
        isInstrumentModalOpen
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleRandomize();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRandomize, isSaveModalOpen, isInstrumentModalOpen]);

  const handleTimeSignatureChange = (nextTs: TimeSignatureId) => {
    pushUndoSnapshot(tracksA, tracksB);
    setTimeSignature(nextTs);
    const resizeBank = (prev: TrackState[]) => {
      const resized = resizeTracksForTimeSignature(prev, nextTs);
      if (TIME_SIGNATURES[nextTs].steps > prev[0].steps.length) {
        const fresh = generateRandomTracks(resized, nextTs, generatorConfig);
        return resized.map((tr, idx) => {
          if (tr.locked) return tr;
          const merged = [...tr.steps];
          for (let i = prev[idx].steps.length; i < merged.length; i++) {
            merged[i] = fresh[idx].steps[i];
          }
          return { ...tr, steps: merged };
        });
      }
      return resized;
    };
    setTracksA(resizeBank);
    setTracksB(resizeBank);
    setCurrentStep(0);
    setGlobalStep(0);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2400);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);

    if (recent.length >= 2) {
      let totalInterval = 0;
      for (let i = 1; i < recent.length; i++) {
        totalInterval += recent[i] - recent[i - 1];
      }
      const avgMs = totalInterval / (recent.length - 1);
      const detectedBpm = Math.max(50, Math.min(200, Math.round(60000 / avgMs)));
      setBpm(detectedBpm);
    }
  };

  const handleStepInteract = (trackId: TrackId, stepIndex: number) => {
    const engine = getAudioEngine();
    updateActiveBankTracks((prev) =>
      prev.map((tr) => {
        if (tr.id !== trackId) return tr;
        const nextSteps = [...tr.steps];
        const nextRatchets = [...tr.ratchets];
        const nextProbs = [...tr.probabilities];
        const nextNotes = tr.stepNotes ? [...tr.stepNotes] : tr.steps.map(() => -1);

        if (padEditMode === 'velocity') {
          const nextVel = cycleStepVelocity(nextSteps[stepIndex] ?? 0);
          nextSteps[stepIndex] = nextVel;
          if (nextVel === 0) {
            nextRatchets[stepIndex] = 1;
            nextProbs[stepIndex] = 100;
          } else if (!isPlaying) {
            engine.triggerVoice(
              tr.id,
              nextVel,
              tr.volume,
              kit,
              undefined,
              1.0,
              tr.instrumentId,
              stepIndex,
              {
                pan: tr.pan,
                tuneSemitones: tr.tuneSemitones,
                tone: tr.tone,
                reverbSend: tr.reverbSend,
                delaySend: tr.delaySend,
                musicalKey,
                scale,
                explicitNoteDegree: nextNotes[stepIndex],
              }
            );
          }
        } else if (padEditMode === 'ratchet') {
          if ((nextSteps[stepIndex] ?? 0) === 0) {
            nextSteps[stepIndex] = 2;
            nextRatchets[stepIndex] = 2;
          } else {
            nextRatchets[stepIndex] = cycleStepRatchet(nextRatchets[stepIndex] ?? 1);
          }
          if (!isPlaying) {
            engine.triggerVoice(
              tr.id,
              nextSteps[stepIndex],
              tr.volume,
              kit,
              undefined,
              1.0,
              tr.instrumentId,
              stepIndex,
              {
                pan: tr.pan,
                tuneSemitones: tr.tuneSemitones,
                tone: tr.tone,
                reverbSend: tr.reverbSend,
                delaySend: tr.delaySend,
                musicalKey,
                scale,
                explicitNoteDegree: nextNotes[stepIndex],
              }
            );
          }
        } else if (padEditMode === 'pitch') {
          if ((nextSteps[stepIndex] ?? 0) === 0) {
            nextSteps[stepIndex] = 2;
          }
          const nextDegree = cycleStepNoteDegree(nextNotes[stepIndex]);
          nextNotes[stepIndex] = nextDegree;
          if (!isPlaying) {
            engine.triggerVoice(
              tr.id,
              nextSteps[stepIndex],
              tr.volume,
              kit,
              undefined,
              1.0,
              tr.instrumentId,
              stepIndex,
              {
                pan: tr.pan,
                tuneSemitones: tr.tuneSemitones,
                tone: tr.tone,
                reverbSend: tr.reverbSend,
                delaySend: tr.delaySend,
                musicalKey,
                scale,
                explicitNoteDegree: nextDegree,
              }
            );
          }
          const meta = getTrackDisplayMeta(tr);
          if (meta.isPitched) {
            const label =
              nextDegree < 0
                ? 'Auto scale contour'
                : midiNoteToLabel(
                    resolvePitchedMidiNote(
                      meta.midiNote,
                      musicalKey,
                      scale,
                      stepIndex,
                      nextDegree,
                      tr.tuneSemitones ?? 0
                    )
                  );
            showNotice(`${meta.name} step ${stepIndex + 1} pitched to ${label}.`);
          }
        } else {
          if ((nextSteps[stepIndex] ?? 0) === 0) {
            nextSteps[stepIndex] = 2;
            nextProbs[stepIndex] = 75;
          } else {
            nextProbs[stepIndex] = cycleStepProbability(nextProbs[stepIndex] ?? 100);
          }
        }

        return {
          ...tr,
          steps: nextSteps,
          ratchets: nextRatchets,
          probabilities: nextProbs,
          stepNotes: nextNotes,
        };
      })
    );
  };

  const handleTrackLengthChange = (trackId: TrackId, nextLength: number) => {
    const maxSteps = TIME_SIGNATURES[timeSignature].steps;
    const clamped = Math.max(2, Math.min(maxSteps, nextLength));
    updateActiveBankTracks((prev) =>
      prev.map((tr) => (tr.id === trackId ? { ...tr, length: clamped } : tr))
    );
  };

  const handleRandomizePolymeters = () => {
    updateActiveBankTracks((prev) => randomizePolymeterLengths(prev, timeSignature));
    showNotice('Applied independent polymetric loop lengths across unlocked voices.');
  };

  const handleSyncLengths = () => {
    updateActiveBankTracks((prev) => syncAllTrackLengths(prev, timeSignature));
    showNotice(`Synced all voices back to ${TIME_SIGNATURES[timeSignature].steps} steps.`);
  };

  const handleAuditionTrack = (trackId: TrackId) => {
    const tr = activeTracks.find((t) => t.id === trackId);
    if (!tr) return;
    getAudioEngine().triggerVoice(
      tr.id,
      3,
      tr.volume,
      kit,
      undefined,
      1.0,
      tr.instrumentId,
      0,
      {
        pan: tr.pan,
        tuneSemitones: tr.tuneSemitones,
        tone: tr.tone,
        reverbSend: tr.reverbSend,
        delaySend: tr.delaySend,
        musicalKey,
        scale,
        explicitNoteDegree: tr.stepNotes?.[0],
      }
    );
  };

  const handleOpenInstrumentLibrary = (trackId?: TrackId) => {
    setInstrumentModalTrackId(trackId ?? 'kick');
    setIsInstrumentModalOpen(true);
  };

  const handleAssignInstrument = (
    trackId: TrackId,
    instrumentId: InstrumentId | undefined
  ) => {
    pushUndoSnapshot(tracksA, tracksB);
    setCustomTrackSample(trackId, null);
    setCustomSampleLabels((prev) => {
      if (!prev[trackId]) return prev;
      const next = { ...prev };
      delete next[trackId];
      return next;
    });
    const apply = (prev: TrackState[]) =>
      prev.map((tr) => (tr.id === trackId ? { ...tr, instrumentId } : tr));
    setTracksA(apply);
    setTracksB(apply);
    setActivePatternId('');
    const inst = getInstrumentById(instrumentId);
    if (inst) {
      showNotice(`Assigned ${inst.name} to ${trackId.toUpperCase()} lane.`);
    } else {
      showNotice(`Restored ${trackId.toUpperCase()} lane to active kit default.`);
    }
  };

  const handleApplyEnsemble = (preset: EnsemblePreset, syncSessionTempoAndKey = true) => {
    pushUndoSnapshot(tracksA, tracksB);
    clearAllCustomTrackSamples();
    setCustomSampleLabels({});
    const apply = (prev: TrackState[]) =>
      prev.map((tr) => ({ ...tr, instrumentId: preset.assignments[tr.id] }));
    setTracksA(apply);
    setTracksB(apply);
    if (syncSessionTempoAndKey) {
      if (preset.suggestedBpm) setBpm(preset.suggestedBpm);
      if (preset.suggestedKey) setMusicalKey(preset.suggestedKey);
      if (preset.suggestedScale) setScale(preset.suggestedScale);
    }
    setActivePatternId('');
    showNotice(
      `Loaded "${preset.name}" studio rig${
        syncSessionTempoAndKey && preset.suggestedBpm
          ? ` (${preset.suggestedBpm} BPM · ${formatKeyScaleLabel(preset.suggestedKey, preset.suggestedScale)})`
          : ''
      }.`
    );
  };

  const handleResetAllInstruments = () => {
    pushUndoSnapshot(tracksA, tracksB);
    clearAllCustomTrackSamples();
    setCustomSampleLabels({});
    const apply = (prev: TrackState[]) =>
      prev.map((tr) => ({ ...tr, instrumentId: undefined }));
    setTracksA(apply);
    setTracksB(apply);
    setActivePatternId('');
    showNotice('Restored all 8 lanes to the active drum kit defaults.');
  };

  const handleAuditionInstrument = (instrumentId: InstrumentId, playRiffPreview = false) => {
    getAudioEngine().auditionInstrument(instrumentId, 0, musicalKey, scale, playRiffPreview);
  };

  const handleUpdateTrackMix = (
    trackId: TrackId,
    patch: Partial<
      Pick<TrackState, 'volume' | 'pan' | 'tuneSemitones' | 'tone' | 'reverbSend' | 'delaySend'>
    >
  ) => {
    const apply = (prev: TrackState[]) =>
      prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr));
    setTracksA(apply);
    setTracksB(apply);
  };

  const handleResetMix = () => {
    const reset = (prev: TrackState[]) =>
      prev.map((tr) => ({
        ...tr,
        volume: tr.id === 'kick' ? 0.92 : tr.id === 'snare' ? 0.85 : 0.72,
        pan: DEFAULT_TRACK_PAN[tr.id] ?? 0,
        tuneSemitones: 0,
        tone: 0,
        reverbSend: tr.id === 'kick' ? 12 : 65,
        delaySend: tr.id === 'kick' ? 0 : 45,
      }));
    setTracksA(reset);
    setTracksB(reset);
    setFx((prev) => ({ ...prev, stereoWidth: 100 }));
    showNotice('Reset 8-channel studio mixer to balanced unity defaults.');
  };

  const handlePlaySongMode = () => {
    if (isPlaying && phraseMode === 'song') {
      setIsPlaying(false);
      return;
    }
    setPhraseMode('song');
    setIsPlaying(true);
    showNotice('Playing full multi-section Song Arrangement.');
  };

  const handleResetArrangement = () => {
    setArrangement(DEFAULT_ARRANGEMENT.map((s) => ({ ...s })));
    showNotice('Restored default 5-section studio song structure.');
  };

  const handleToggleMute = (trackId: TrackId) => {
    updateActiveBankTracks(
      (prev) => prev.map((tr) => (tr.id === trackId ? { ...tr, muted: !tr.muted } : tr)),
      false
    );
  };

  const handleToggleSolo = (trackId: TrackId) => {
    updateActiveBankTracks(
      (prev) => prev.map((tr) => (tr.id === trackId ? { ...tr, solo: !tr.solo } : tr)),
      false
    );
  };

  const handleToggleLock = (trackId: TrackId) => {
    updateActiveBankTracks(
      (prev) => prev.map((tr) => (tr.id === trackId ? { ...tr, locked: !tr.locked } : tr)),
      false
    );
  };

  const handleRandomizeTrack = (trackId: TrackId) => {
    updateActiveBankTracks((prev) =>
      prev.map((tr) => {
        if (tr.id !== trackId) return tr;
        return {
          ...tr,
          steps: generateTrackSteps(tr.id, timeSignature, generatorConfig),
          ratchets: tr.ratchets.map(() => 1),
          probabilities: tr.probabilities.map(() => 100),
        };
      })
    );
  };

  const handleRotateTrack = (trackId: TrackId, direction: -1 | 1) => {
    updateActiveBankTracks((prev) =>
      prev.map((tr) => {
        if (tr.id !== trackId) return tr;
        const len = Math.max(2, Math.min(tr.steps.length, tr.length || tr.steps.length));
        const rotSteps = [...rotateArray(tr.steps.slice(0, len), direction), ...tr.steps.slice(len)];
        const rotRatchets = [
          ...rotateArray(tr.ratchets.slice(0, len), direction),
          ...tr.ratchets.slice(len),
        ];
        const rotProbs = [
          ...rotateArray(tr.probabilities.slice(0, len), direction),
          ...tr.probabilities.slice(len),
        ];
        return { ...tr, steps: rotSteps, ratchets: rotRatchets, probabilities: rotProbs };
      })
    );
  };

  const handleClearTrack = (trackId: TrackId) => {
    updateActiveBankTracks((prev) =>
      prev.map((tr) =>
        tr.id === trackId
          ? {
              ...tr,
              steps: tr.steps.map(() => 0),
              ratchets: tr.ratchets.map(() => 1),
              probabilities: tr.probabilities.map(() => 100),
            }
          : tr
      )
    );
  };

  const handleVolumeChange = (trackId: TrackId, volume: number) => {
    updateActiveBankTracks(
      (prev) => prev.map((tr) => (tr.id === trackId ? { ...tr, volume } : tr)),
      false
    );
  };

  const currentPattern: RhythmPattern = useMemo(
    () => ({
      id: activePatternId || 'working-draft',
      name: patternName,
      bpm,
      swing,
      timeSignature,
      kit,
      musicalKey,
      scale,
      tracks: activeTracks,
      tracksB,
      arrangement,
      fx,
      eq,
      createdAt: Date.now(),
    }),
    [
      activePatternId,
      patternName,
      bpm,
      swing,
      timeSignature,
      kit,
      musicalKey,
      scale,
      activeTracks,
      tracksB,
      arrangement,
      fx,
      eq,
    ]
  );

  const metrics = useMemo(
    () => computePatternMetrics(activeTracks, bpm, timeSignature),
    [activeTracks, bpm, timeSignature]
  );

  const handleConfirmSave = (name: string) => {
    const cloneTracks = (list: TrackState[]) =>
      list.map((t) => ({
        ...t,
        steps: [...t.steps],
        ratchets: [...t.ratchets],
        probabilities: [...t.probabilities],
        stepNotes: t.stepNotes ? [...t.stepNotes] : undefined,
      }));
    const newPattern: RhythmPattern = {
      id: `pat-${Date.now()}`,
      name,
      bpm,
      swing,
      timeSignature,
      kit,
      musicalKey,
      scale,
      tracks: cloneTracks(tracksA),
      tracksB: cloneTracks(tracksB),
      arrangement: arrangement.map((s) => ({ ...s })),
      fx: { ...fx },
      eq: { ...eq, gains: [...eq.gains] },
      createdAt: Date.now(),
    };
    setSavedPatterns((prev) => [newPattern, ...prev]);
    setActivePatternId(newPattern.id);
    setPatternName(newPattern.name);
    setIsSaveModalOpen(false);
    showNotice(`Saved "${newPattern.name}" to your pattern library.`);
  };

  const handleLoadPattern = (pattern: RhythmPattern) => {
    pushUndoSnapshot(tracksA, tracksB);
    const normA = normalizeTracks(pattern.tracks, pattern.timeSignature);
    const normB = pattern.tracksB
      ? normalizeTracks(pattern.tracksB, pattern.timeSignature)
      : createVariationB(normA);
    setActivePatternId(pattern.id);
    setPatternName(pattern.name);
    setBpm(pattern.bpm);
    setSwing(pattern.swing);
    setTimeSignature(pattern.timeSignature);
    setKit(pattern.kit);
    setMusicalKey(pattern.musicalKey ?? DEFAULT_KEY);
    setScale(pattern.scale ?? DEFAULT_SCALE);
    setArrangement(
      pattern.arrangement && pattern.arrangement.length > 0
        ? pattern.arrangement.map((s) => ({ ...s }))
        : DEFAULT_ARRANGEMENT.map((s) => ({ ...s }))
    );
    setTracksA(normA);
    setTracksB(normB);
    setFx(pattern.fx ? normalizeFx(pattern.fx) : { ...DEFAULT_SOUND_FX });
    setEq(pattern.eq ? normalizeEqConfig(pattern.eq) : normalizeEqConfig(DEFAULT_EQ_CONFIG));
    setEditingBank('A');
    setCurrentStep(0);
    setGlobalStep(0);
    setActiveView('studio');
    showNotice(`Loaded "${pattern.name}".`);
  };

  const handleDuplicatePattern = (pattern: RhythmPattern) => {
    const copy: RhythmPattern = {
      ...pattern,
      id: `pat-${Date.now()}`,
      name: `${pattern.name} Copy`,
      tracks: normalizeTracks(pattern.tracks, pattern.timeSignature),
      tracksB: pattern.tracksB
        ? normalizeTracks(pattern.tracksB, pattern.timeSignature)
        : undefined,
      arrangement: pattern.arrangement?.map((s) => ({ ...s })),
      fx: pattern.fx ? { ...pattern.fx } : { ...DEFAULT_SOUND_FX },
      createdAt: Date.now(),
    };
    setSavedPatterns((prev) => [copy, ...prev]);
  };

  const handleDeletePattern = (id: string) => {
    setSavedPatterns((prev) => prev.filter((p) => p.id !== id));
    if (activePatternId === id) {
      setActivePatternId('');
    }
  };

  const handleImportPattern = (pattern: RhythmPattern) => {
    handleLoadPattern(pattern);
  };

  const handleSyncBpmAndKeyFromAudio = (
    nextBpm: number,
    nextKey: MusicalKeyRoot,
    nextScale: MusicalScaleId
  ) => {
    setBpm(Math.max(40, Math.min(220, Math.round(nextBpm))));
    setMusicalKey(nextKey);
    setScale(nextScale);
    showNotice(`Synced Studio tempo & key to ${Math.round(nextBpm)} BPM · ${formatKeyScaleLabel(nextKey, nextScale)}.`);
  };

  const handleLoadExtractedAudioPattern = (
    extractedTracks: TrackState[],
    nextBpm: number,
    nextKey: MusicalKeyRoot,
    nextScale: MusicalScaleId,
    sourceLabel: string
  ) => {
    pushUndoSnapshot(tracksA, tracksB);
    const normA = normalizeTracks(extractedTracks, timeSignature);
    const normB = createVariationB(normA);
    setTracksA(normA);
    setTracksB(normB);
    setBpm(Math.max(40, Math.min(220, Math.round(nextBpm))));
    setMusicalKey(nextKey);
    setScale(nextScale);
    setPatternName(sourceLabel.slice(0, 32) || 'Extracted Groove');
    setActivePatternId('');
    setEditingBank('A');
    setCurrentStep(0);
    setGlobalStep(0);
    setActiveView('studio');
    showNotice(
      `Extracted groove from "${sourceLabel}" into Studio (${Math.round(nextBpm)} BPM · ${formatKeyScaleLabel(nextKey, nextScale)}).`
    );
  };

  const handleAssignSampleToTrack = useCallback(
    (trackId: TrackId, buffer: AudioBuffer, label: string) => {
      setCustomTrackSample(trackId, buffer, label);
      setCustomSampleLabels((prev) => ({ ...prev, [trackId]: label }));
      showNotice(`Loaded custom sample "${label}" onto ${trackId.toUpperCase()} Studio pad.`);
    },
    [showNotice]
  );

  const handleClearTrackSample = useCallback(
    (trackId: TrackId) => {
      setCustomTrackSample(trackId, null);
      setCustomSampleLabels((prev) => {
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
      showNotice(`Cleared custom sample on ${trackId.toUpperCase()} — restored studio synth/kit voice.`);
    },
    [showNotice]
  );

  return (
    <div className="relative min-h-screen flex flex-col text-slate-100">
      <SpaceBackdrop isPlaying={isPlaying} bpm={bpm} />

      <div className="relative z-10 min-h-screen flex flex-col">
      <TopBar
        activeView={activeView}
        savedCount={savedPatterns.length}
        onSelectView={setActiveView}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {feedbackNotice && (
          <div
            role={feedbackIsError ? 'alert' : 'status'}
            data-testid="studio-feedback-notice"
            className={`mb-4 px-4 py-2.5 chrome-panel text-xs font-medium rounded-lg flex items-center justify-between ${
              feedbackIsError
                ? 'border border-rose-400/60 text-rose-200 shadow-[0_0_24px_rgba(244,63,94,0.22)]'
                : 'border border-cyan-400/50 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.2)]'
            }`}
          >
            <span>{feedbackNotice}</span>
          </div>
        )}

        {activeView === 'studio' && (
          <div className="flex flex-col gap-5">
            {/* Compact Workspace Title Row */}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="font-display text-2xl font-bold tracking-tight prism-chrome-text">
                  {patternName}
                </h1>
                <span className="text-xs text-slate-400">
                  Press Space to play or R to randomize
                </span>
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {formatKeyScaleLabel(musicalKey, scale)}
                {' · '}
                {activeTracks.filter((t) => t.locked).length > 0
                  ? `${activeTracks.filter((t) => t.locked).length} locked`
                  : `All ${activeTracks.length} voices unlocked`}
                {metrics.isPolymetric ? ' · Polymetric' : ''}
              </div>
            </div>

            <TransportBar
              patternName={patternName}
              isPlaying={isPlaying}
              bpm={bpm}
              timeSignature={timeSignature}
              kit={kit}
              musicalKey={musicalKey}
              scale={scale}
              metronomeEnabled={metronomeEnabled}
              autoFillEnabled={autoFillEnabled}
              editingBank={editingBank}
              playingBank={playingBank}
              phraseMode={phraseMode}
              canUndo={history.length > 0}
              aiEnabled={aiEnabled}
              aiBusyMode={aiBusyMode}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onBpmChange={setBpm}
              onTapTempo={handleTapTempo}
              onTimeSignatureChange={handleTimeSignatureChange}
              onKitChange={setKit}
              onMusicalKeyChange={setMusicalKey}
              onScaleChange={setScale}
              onToggleMetronome={() => setMetronomeEnabled((m) => !m)}
              onToggleAutoFill={() => setAutoFillEnabled((f) => !f)}
              onSelectBank={handleSelectBank}
              onSpinBankB={handleSpinBankB}
              onPhraseModeChange={setPhraseMode}
              onToggleAi={() =>
                setAiEnabled((prev) => {
                  const next = !prev;
                  showNotice(
                    next
                      ? 'Flash-Lite AI composer enabled for Randomize and Surprise All.'
                      : 'Switched Randomize and Surprise All to instant local algorithmic mode.'
                  );
                  return next;
                })
              }
              onRandomize={() => handleRandomize()}
              onSurpriseAll={handleSurpriseAll}
              onMutate={handleMutate}
              onUndo={handleUndo}
              onClearAll={handleClearAll}
              onOpenSave={() => setIsSaveModalOpen(true)}
              onOpenSunoExport={() => setActiveView('export')}
            />

            {/* Primary Studio Rack: Step Matrix | Channel Mixer | Song Arranger */}
            <StepSequencer
              tracks={activeTracks}
              timeSignature={timeSignature}
              musicalKey={musicalKey}
              scale={scale}
              currentStep={currentStep}
              globalStep={globalStep}
              isPlaying={isPlaying}
              editingBank={editingBank}
              padEditMode={padEditMode}
              studioRackTab={studioRackTab}
              onStudioRackTabChange={setStudioRackTab}
              onPadEditModeChange={setPadEditMode}
              onStepInteract={handleStepInteract}
              onTrackLengthChange={handleTrackLengthChange}
              onRandomizePolymeters={handleRandomizePolymeters}
              onSyncLengths={handleSyncLengths}
              onToggleMute={handleToggleMute}
              onToggleSolo={handleToggleSolo}
              onToggleLock={handleToggleLock}
              onRandomizeTrack={handleRandomizeTrack}
              onRotateTrack={handleRotateTrack}
              onClearTrack={handleClearTrack}
              onVolumeChange={handleVolumeChange}
              onAuditionTrack={handleAuditionTrack}
              onOpenInstrumentLibrary={handleOpenInstrumentLibrary}
              customSampleLabels={customSampleLabels}
              onClearTrackSample={handleClearTrackSample}
              mixerSlot={
                <ChannelMixer
                  tracks={activeTracks}
                  isPlaying={isPlaying}
                  globalStep={globalStep}
                  stereoWidth={fx.stereoWidth ?? 100}
                  onUpdateTrackMix={handleUpdateTrackMix}
                  onToggleMute={handleToggleMute}
                  onToggleSolo={handleToggleSolo}
                  onAuditionTrack={handleAuditionTrack}
                  onOpenInstrumentLibrary={handleOpenInstrumentLibrary}
                  onStereoWidthChange={(w) => setFx((prev) => ({ ...prev, stereoWidth: w }))}
                  onResetMix={handleResetMix}
                />
              }
              arrangerSlot={
                <SongArranger
                  sections={arrangement}
                  bpm={bpm}
                  timeSignature={timeSignature}
                  isPlaying={isPlaying}
                  phraseMode={phraseMode}
                  activeSectionIndex={activeSectionIndex}
                  onSectionsChange={setArrangement}
                  onPlaySongMode={handlePlaySongMode}
                  onResetArrangement={handleResetArrangement}
                />
              }
            />

            {/* Mastering 8-Band Equalizer + Real-Time Multi-Mode Audio Visualizer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 flex flex-col">
                <EqualizerPanel
                  eq={eq}
                  reverbSend={fx.reverbSend ?? 18}
                  onEqChange={setEq}
                  onReverbSendChange={(val) => setFx((prev) => ({ ...prev, reverbSend: val }))}
                />
              </div>
              <div className="lg:col-span-5 flex flex-col">
                <AudioVisualizer
                  isPlaying={isPlaying}
                  bpm={bpm}
                  getSnapshot={getVisualizerSnapshot}
                />
              </div>
            </div>

            {/* Lower Asymmetric Split: Generator & Sound Sculpt + Rhythm Geometry Visualizer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 flex flex-col">
                <GeneratorPanel
                  config={generatorConfig}
                  swing={swing}
                  fx={fx}
                  aiEnabled={aiEnabled}
                  isAiGenerating={aiBusyMode !== null}
                  aiPrompt={aiPrompt}
                  aiLastNote={aiLastNote}
                  onConfigChange={setGeneratorConfig}
                  onSwingChange={setSwing}
                  onFxChange={setFx}
                  onApplyAndRandomize={(nextCfg) => {
                    setGeneratorConfig(nextCfg);
                    handleRandomize(nextCfg);
                  }}
                  onAiPromptChange={setAiPrompt}
                  onAiGenerate={(promptOverride) => {
                    setAiEnabled(true);
                    void runAiRhythmGeneration('generate', generatorConfig, promptOverride);
                  }}
                />
              </div>
              <div className="lg:col-span-5 flex flex-col">
                <RhythmRing3D
                  tracks={activeTracks}
                  timeSignature={timeSignature}
                  currentStep={currentStep}
                  globalStep={globalStep}
                  isPlaying={isPlaying}
                  editingBank={editingBank}
                  metrics={metrics}
                />
              </div>
            </div>
          </div>
        )}

        <div className={activeView === 'audioLab' ? 'block' : 'hidden'}>
          <AudioLabView
            currentPattern={currentPattern}
            customSampleLabels={customSampleLabels}
            onSyncBpmAndKey={handleSyncBpmAndKeyFromAudio}
            onLoadExtractedPattern={handleLoadExtractedAudioPattern}
            onAssignSampleToTrack={handleAssignSampleToTrack}
            onClearTrackSample={handleClearTrackSample}
          />
        </div>

        {activeView === 'saved' && (
          <SavedPatternsView
            patterns={savedPatterns}
            activePatternId={activePatternId}
            onLoadPattern={handleLoadPattern}
            onDuplicatePattern={handleDuplicatePattern}
            onDeletePattern={handleDeletePattern}
            onReturnToStudio={() => setActiveView('studio')}
          />
        )}

        {activeView === 'tools' && (
          <IntegrationsView
            currentPattern={currentPattern}
            midiSupported={midiBridgeRef.current?.isSupported() ?? false}
            midiConnected={midiConnected}
            midiOutputs={midiOutputs}
            midiConfig={midiConfig}
            midiError={midiError}
            onConnectMidi={handleConnectMidi}
            onMidiConfigChange={setMidiConfig}
            onTestMidiNote={handleTestMidiNote}
            onOpenSunoExport={() => setActiveView('export')}
          />
        )}

        {activeView === 'export' && (
          <ExportView
            currentPattern={currentPattern}
            onImportPattern={handleImportPattern}
          />
        )}
      </main>

      <SavePatternModal
        isOpen={isSaveModalOpen}
        defaultName={patternName === 'Untitled Rhythm' ? '' : patternName}
        onClose={() => setIsSaveModalOpen(false)}
        onConfirmSave={handleConfirmSave}
      />

      <InstrumentLibraryModal
        isOpen={isInstrumentModalOpen}
        initialTrackId={instrumentModalTrackId}
        tracks={activeTracks}
        musicalKey={musicalKey}
        scale={scale}
        onClose={() => setIsInstrumentModalOpen(false)}
        onAssignInstrument={handleAssignInstrument}
        onApplyEnsemble={handleApplyEnsemble}
        onResetAllInstruments={handleResetAllInstruments}
        onAuditionInstrument={handleAuditionInstrument}
      />
      </div>
    </div>
  );
}

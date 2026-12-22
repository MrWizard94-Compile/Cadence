import {
  ChangeEvent,
  DragEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  ArrowLeftRight,
  AudioWaveform,
  Crop,
  Download,
  FileAudio,
  FileJson,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Send,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  AudioAnalysisResult,
  AudioSlice,
  SplitStemId,
  SplitStemItem,
  WaveformPeakBin,
  analyzeAudioChannels,
  applyEdgeFades,
  buildAnalysisReportJson,
  buildEqualGridSlices,
  buildSlicesFromSplitPoints,
  detectTransientSlices,
  extractAudioSliceChannels,
  extractRhythmFromAudio,
  mapScaleToStudioScale,
  mixToMono,
  normalizeAudioChannels,
  reverseAudioChannels,
  splitAudioIntoStemsWebAudio,
  synthesizeStudioDemoBuffer,
} from '../engine/audioAnalyzer';
import {
  MusicalKeyRoot,
  MusicalScaleId,
  RhythmPattern,
  TrackId,
  TrackState,
  WavBitDepth,
} from '../engine/types';
import { renderPatternToAudioBuffer } from '../engine/audioEngine';
import { encodeWavPcm16, encodeWavPcm24 } from '../engine/exporters';

interface AudioLabViewProps {
  currentPattern: RhythmPattern;
  customSampleLabels: Partial<Record<TrackId, string>>;
  onSyncBpmAndKey: (bpm: number, key: MusicalKeyRoot, scale: MusicalScaleId) => void;
  onLoadExtractedPattern: (
    tracks: TrackState[],
    bpm: number,
    key: MusicalKeyRoot,
    scale: MusicalScaleId,
    sourceName: string
  ) => void;
  onAssignSampleToTrack: (trackId: TrackId, buffer: AudioBuffer, label: string) => void;
  onClearTrackSample: (trackId: TrackId) => void;
}

type AudioLabTab = 'analyzer' | 'stems' | 'slicer';
type SlicerMode = 'transients' | 'grid';

interface StemMixChannel {
  volume: number;
  muted: boolean;
  solo: boolean;
}

const DEFAULT_STEM_MIX: Record<SplitStemId, StemMixChannel> = {
  bass: { volume: 1, muted: false, solo: false },
  drumsVocals: { volume: 1, muted: false, solo: false },
  melodics: { volume: 1, muted: false, solo: false },
  hatsAir: { volume: 1, muted: false, solo: false },
};

const STUDIO_TRACK_TARGETS: Array<{ id: TrackId; label: string }> = [
  { id: 'kick', label: 'Kick' },
  { id: 'snare', label: 'Snare' },
  { id: 'closedHat', label: 'Closed Hat' },
  { id: 'openHat', label: 'Open Hat' },
  { id: 'clap', label: 'Clap / Rim' },
  { id: 'perc', label: 'Perc / Tom' },
  { id: 'shaker', label: 'Shaker' },
  { id: 'accent', label: 'Accent / Lead' },
];

function downloadBlobData(data: Uint8Array | string, filename: string, mimeType: string) {
  let part: BlobPart;
  if (typeof data === 'string') {
    part = data;
  } else {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    part = copy;
  }
  const blob = new Blob([part], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function slugifyName(name: string): string {
  return (
    name
      .replace(/\.[^/.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cadence-audio'
  );
}

function createStereoAudioBuffer(
  ctx: AudioContext,
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): AudioBuffer {
  const buf = ctx.createBuffer(2, left.length, sampleRate);
  buf.getChannelData(0).set(left);
  buf.getChannelData(1).set(right);
  return buf;
}

function MiniStemWaveform({
  peaks,
  color,
  dimmed,
}: {
  peaks: WaveformPeakBin[];
  color: string;
  dimmed: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 260;
    const h = canvas.clientHeight || 42;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, w, h);
    const midY = h / 2;
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (peaks.length === 0) return;
    let maxPeak = 0;
    for (let i = 0; i < peaks.length; i++) {
      const amp = Math.max(Math.abs(peaks[i].min), Math.abs(peaks[i].max));
      if (amp > maxPeak) maxPeak = amp;
    }
    const normScale = maxPeak > 0.002 ? Math.min(6, 0.92 / maxPeak) : 1;
    const barW = w / peaks.length;
    ctx.fillStyle = color;
    ctx.globalAlpha = dimmed ? 0.28 : 0.92;

    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i];
      const amp = Math.min(1, Math.max(Math.abs(p.min), Math.abs(p.max)) * normScale);
      const barH = Math.max(2, amp * (h - 6));
      ctx.fillRect(i * barW, midY - barH / 2, Math.max(1.2, barW - 0.7), barH);
    }
    ctx.globalAlpha = 1;
  }, [peaks, color, dimmed]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="w-full h-11 rounded bg-[#050811] border border-slate-400/15"
    />
  );
}

export function AudioLabView({
  currentPattern,
  customSampleLabels,
  onSyncBpmAndKey,
  onLoadExtractedPattern,
  onAssignSampleToTrack,
  onClearTrackSample,
}: AudioLabViewProps) {
  const [activeTab, setActiveTab] = useState<AudioLabTab>('analyzer');
  const [sourceName, setSourceName] = useState<string>('');
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [originalBuffer, setOriginalBuffer] = useState<AudioBuffer | null>(null);
  const [hasEdits, setHasEdits] = useState(false);
  const [analysis, setAnalysis] = useState<AudioAnalysisResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Mic / Line-In Recorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);

  // Waveform transport & selection trim state
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(0);
  const [zoom, setZoom] = useState<1 | 2 | 4>(1);
  const [exportBitDepth, setExportBitDepth] = useState<WavBitDepth>(24);

  // Slicer state
  const [slicerMode, setSlicerMode] = useState<SlicerMode>('transients');
  const [sensitivity, setSensitivity] = useState<number>(58);
  const [minGapMs, setMinGapMs] = useState<number>(160);
  const [gridSliceCount, setGridSliceCount] = useState<4 | 8 | 16 | 32>(8);
  const [splitPoints, setSplitPoints] = useState<number[]>([]);
  const [activeSliceId, setActiveSliceId] = useState<string | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<TrackId>('perc');

  // 4-Stem Splitter state + custom crossovers
  const [lowCrossHz, setLowCrossHz] = useState<number>(240);
  const [highCrossHz, setHighCrossHz] = useState<number>(4200);
  const [stems, setStems] = useState<SplitStemItem[]>([]);
  const [isSplittingStems, setIsSplittingStems] = useState(false);
  const [isPlayingStems, setIsPlayingStems] = useState(false);
  const [auditioningStemId, setAuditioningStemId] = useState<SplitStemId | null>(null);
  const [stemMix, setStemMix] = useState<Record<SplitStemId, StemMixChannel>>(DEFAULT_STEM_MIX);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveFftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const stemSourcesRef = useRef<
    Array<{ id: SplitStemId; source: AudioBufferSourceNode; gain: GainNode }>
  >([]);
  const playStartCtxTimeRef = useRef<number>(0);
  const playOffsetRef = useRef<number>(0);
  const rafRef = useRef<number>(0);
  const fftRafRef = useRef<number>(0);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setStatusNotice(null), 3600);
  }, []);

  const ensureAudioCtx = useCallback(async (): Promise<{ ctx: AudioContext; analyser: AnalyserNode }> => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserNodeRef.current = analyser;
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    return { ctx: audioCtxRef.current, analyser: analyserNodeRef.current! };
  }, []);

  const stopAllPlayback = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
      activeSourceRef.current = null;
    }
    for (const entry of stemSourcesRef.current) {
      try {
        entry.source.onended = null;
        entry.source.stop();
        entry.source.disconnect();
        entry.gain.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    stemSourcesRef.current = [];
    setIsPlaying(false);
    setIsPlayingStems(false);
    setAuditioningStemId(null);
    setActiveSliceId(null);
  }, []);

  const stopMicCapture = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAllPlayback();
      stopMicCapture();
      if (fftRafRef.current) cancelAnimationFrame(fftRafRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopAllPlayback, stopMicCapture]);

  const monoChannel = useMemo(() => {
    if (!audioBuffer) return null;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : undefined;
    return mixToMono(ch0, ch1);
  }, [audioBuffer]);

  const slices: AudioSlice[] = useMemo(() => {
    if (!monoChannel || !audioBuffer) return [];
    return buildSlicesFromSplitPoints(monoChannel, audioBuffer.sampleRate, splitPoints);
  }, [monoChannel, audioBuffer, splitPoints]);

  const applyAnalyzedBuffer = useCallback(
    (buffer: AudioBuffer, name: string, isOriginalLoad: boolean, customNotice?: string) => {
      stopAllPlayback();
      const ch0 = buffer.getChannelData(0);
      const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : undefined;
      const mono = mixToMono(ch0, ch1);
      const result = analyzeAudioChannels(ch0, ch1, buffer.sampleRate, 320);
      const initialTransients = detectTransientSlices(mono, buffer.sampleRate, 58, 160);

      setAudioBuffer(buffer);
      if (isOriginalLoad) {
        setOriginalBuffer(buffer);
        setHasEdits(false);
      } else {
        setHasEdits(true);
      }
      setSourceName(name);
      setAnalysis(result);
      setPlayheadSec(0);
      setTrimStartSec(0);
      setTrimEndSec(buffer.duration);
      setStems([]);
      setStemMix(DEFAULT_STEM_MIX);
      setSlicerMode('transients');
      setSensitivity(58);
      setMinGapMs(160);
      setSplitPoints(initialTransients.splitPoints);
      setErrorMsg(null);
      showNotice(
        customNotice ??
          `Analyzed "${name}" — ${result.estimatedBpm} BPM · ${result.detectedKey} ${
            result.detectedScale === 'major' ? 'Major' : 'Minor'
          } · ${initialTransients.slices.length} slices`
      );
    },
    [stopAllPlayback, showNotice]
  );

  const handleDecodeFile = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setIsLoading(true);
      setLoadingLabel(`Decoding ${file.name}…`);
      try {
        const arrayBuf = await file.arrayBuffer();
        const { ctx } = await ensureAudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        applyAnalyzedBuffer(decoded, file.name, true);
      } catch {
        setErrorMsg(
          `Could not decode "${file.name}". Please upload a valid WAV, MP3, OGG, FLAC, M4A, or WebM audio file.`
        );
      } finally {
        setIsLoading(false);
        setLoadingLabel('');
      }
    },
    [ensureAudioCtx, applyAnalyzedBuffer]
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleDecodeFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleDecodeFile(file);
    }
  };

  // Live Microphone / Line-In Recording Importer
  const handleToggleMicRecord = async () => {
    if (isRecording) {
      stopMicCapture();
      return;
    }
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Live microphone recording is not supported in this browser environment.');
      return;
    }

    try {
      stopAllPlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = recordChunksRef.current;
        if (chunks.length === 0) return;
        setIsLoading(true);
        setLoadingLabel('Decoding live recording…');
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const ab = await blob.arrayBuffer();
          const { ctx } = await ensureAudioCtx();
          const decoded = await ctx.decodeAudioData(ab.slice(0));
          applyAnalyzedBuffer(
            decoded,
            `Mic Capture (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
            true
          );
        } catch {
          setErrorMsg('Could not decode captured microphone audio.');
        } finally {
          setIsLoading(false);
          setLoadingLabel('');
        }
      };

      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg('Microphone permission was denied or no audio input device is available.');
    }
  };

  const handleLoadCurrentStudioPattern = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    setLoadingLabel(`Bouncing "${currentPattern.name}" from Studio…`);
    try {
      const rendered = await renderPatternToAudioBuffer(currentPattern, {
        bars: 2,
        sampleRate: 44100,
      });
      applyAnalyzedBuffer(rendered, `${currentPattern.name} (Studio Bounce)`, true);
    } catch {
      setErrorMsg('Failed to bounce the active Studio pattern into Audio Lab.');
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  const handleLoadDemoTrack = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    setLoadingLabel('Synthesizing 124 BPM C-Minor Studio Demo Loop…');
    try {
      const demoBuf = await synthesizeStudioDemoBuffer(44100);
      applyAnalyzedBuffer(demoBuf, 'Neon Horizon Demo (124 BPM · Cm)', true);
    } catch {
      setErrorMsg('Failed to generate the built-in demo loop.');
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  // Non-Destructive Audio DSP Operations (Crop, Normalize, Reverse, Fade, Restore)
  const handleCropToSelection = async () => {
    if (!audioBuffer) return;
    if (trimEndSec - trimStartSec < 0.08) {
      showNotice('Select at least 80ms between In and Out markers to crop.');
      return;
    }
    const { ctx } = await ensureAudioCtx();
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const trimmed = extractAudioSliceChannels(
      chL,
      chR,
      audioBuffer.sampleRate,
      trimStartSec,
      trimEndSec
    );
    const nextBuf = createStereoAudioBuffer(
      ctx,
      trimmed.left,
      trimmed.right,
      audioBuffer.sampleRate
    );
    applyAnalyzedBuffer(
      nextBuf,
      sourceName,
      false,
      `Cropped audio to ${formatTimeSec(trimStartSec)} → ${formatTimeSec(trimEndSec)} (${nextBuf.duration.toFixed(2)}s).`
    );
  };

  const handleNormalizeAudio = async () => {
    if (!audioBuffer) return;
    const { ctx } = await ensureAudioCtx();
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const norm = normalizeAudioChannels(chL, chR, -0.5);
    const nextBuf = createStereoAudioBuffer(ctx, norm.left, norm.right, audioBuffer.sampleRate);
    applyAnalyzedBuffer(
      nextBuf,
      sourceName,
      false,
      `Normalized peaks to -0.5 dBFS (${norm.gainAppliedDb >= 0 ? '+' : ''}${norm.gainAppliedDb} dB).`
    );
  };

  const handleReverseAudio = async () => {
    if (!audioBuffer) return;
    const { ctx } = await ensureAudioCtx();
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const rev = reverseAudioChannels(chL, chR);
    const nextBuf = createStereoAudioBuffer(ctx, rev.left, rev.right, audioBuffer.sampleRate);
    applyAnalyzedBuffer(nextBuf, sourceName, false, 'Reversed audio buffer.');
  };

  const handleFadeEdges = async () => {
    if (!audioBuffer) return;
    const { ctx } = await ensureAudioCtx();
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const faded = applyEdgeFades(chL, chR, audioBuffer.sampleRate, 0.04, 0.08);
    const nextBuf = createStereoAudioBuffer(ctx, faded.left, faded.right, audioBuffer.sampleRate);
    applyAnalyzedBuffer(nextBuf, sourceName, false, 'Applied smooth cosine fade-in & fade-out.');
  };

  const handleRestoreOriginal = () => {
    if (!originalBuffer) return;
    applyAnalyzedBuffer(originalBuffer, sourceName, true, 'Restored original unedited audio.');
  };

  const handleExportMasterWav = () => {
    if (!audioBuffer) return;
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const wav =
      exportBitDepth === 24
        ? encodeWavPcm24(chL, chR, audioBuffer.sampleRate)
        : encodeWavPcm16(chL, chR, audioBuffer.sampleRate);
    downloadBlobData(wav, `${slugifyName(sourceName)}-master-${exportBitDepth}bit.wav`, 'audio/wav');
    showNotice(`Exported Master WAV (${exportBitDepth}-bit).`);
  };

  const handleExportAnalysisReport = () => {
    if (!analysis) return;
    const json = buildAnalysisReportJson(sourceName, analysis, slices.length, stems.length);
    downloadBlobData(json, `${slugifyName(sourceName)}-analysis.json`, 'application/json');
    showNotice('Downloaded studio audio analysis report (.json).');
  };

  // Start main waveform playback from offset
  const startMainPlayback = useCallback(
    async (offsetSec: number) => {
      if (!audioBuffer) return;
      stopAllPlayback();
      const { ctx, analyser } = await ensureAudioCtx();
      const safeStart = Math.max(0, Math.min(trimStartSec, audioBuffer.duration - 0.05));
      const safeEnd = Math.max(safeStart + 0.05, Math.min(trimEndSec || audioBuffer.duration, audioBuffer.duration));
      const startPos =
        offsetSec >= safeStart && offsetSec < safeEnd - 0.02 ? offsetSec : safeStart;

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = loopEnabled;
      source.loopStart = safeStart;
      source.loopEnd = safeEnd;
      source.connect(analyser);

      if (loopEnabled) {
        source.start(0, startPos);
      } else {
        source.start(0, startPos, Math.max(0.03, safeEnd - startPos));
      }

      activeSourceRef.current = source;
      playStartCtxTimeRef.current = ctx.currentTime;
      playOffsetRef.current = startPos;
      setIsPlaying(true);

      source.onended = () => {
        if (activeSourceRef.current === source) {
          stopAllPlayback();
          setPlayheadSec(safeStart);
        }
      };

      const span = Math.max(0.05, safeEnd - safeStart);
      const tick = () => {
        if (!activeSourceRef.current || !audioCtxRef.current) return;
        const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
        if (loopEnabled) {
          const rel = (playOffsetRef.current - safeStart + elapsed) % span;
          setPlayheadSec(safeStart + rel);
        } else {
          setPlayheadSec(Math.min(safeEnd, playOffsetRef.current + elapsed));
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [audioBuffer, loopEnabled, trimStartSec, trimEndSec, ensureAudioCtx, stopAllPlayback]
  );

  const handleTogglePlayMain = () => {
    if (!audioBuffer) return;
    if (isPlaying) {
      stopAllPlayback();
    } else {
      void startMainPlayback(playheadSec);
    }
  };

  const handleAuditionSlice = async (slice: AudioSlice) => {
    if (!audioBuffer) return;
    stopAllPlayback();
    const { ctx, analyser } = await ensureAudioCtx();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);
    source.start(0, slice.startSec, Math.max(0.03, slice.durationSec));

    activeSourceRef.current = source;
    playStartCtxTimeRef.current = ctx.currentTime;
    playOffsetRef.current = slice.startSec;
    setActiveSliceId(slice.id);
    setPlayheadSec(slice.startSec);

    source.onended = () => {
      if (activeSourceRef.current === source) {
        activeSourceRef.current = null;
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        setActiveSliceId(null);
      }
    };

    const tick = () => {
      if (!activeSourceRef.current || !audioCtxRef.current) return;
      const pos =
        slice.startSec + (audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
      setPlayheadSec(Math.min(slice.endSec, pos));
      if (pos < slice.endSec) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleSendSliceToStudioTrack = async (slice: AudioSlice) => {
    if (!audioBuffer) return;
    const { ctx } = await ensureAudioCtx();
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const extracted = extractAudioSliceChannels(
      chL,
      chR,
      audioBuffer.sampleRate,
      slice.startSec,
      slice.endSec
    );
    const sliceBuf = createStereoAudioBuffer(
      ctx,
      extracted.left,
      extracted.right,
      audioBuffer.sampleRate
    );
    const idxStr = String(slice.index).padStart(2, '0');
    const label = `${sourceName.slice(0, 14)} #${idxStr}`;
    onAssignSampleToTrack(targetTrackId, sliceBuf, label);
    const trackLabel = STUDIO_TRACK_TARGETS.find((t) => t.id === targetTrackId)?.label ?? targetTrackId;
    showNotice(`Loaded Slice ${idxStr} onto Studio "${trackLabel}" pad.`);
  };

  // Re-detect transients or equal grid
  const applyTransientDetection = (nextSens: number, nextGap: number) => {
    setSensitivity(nextSens);
    setMinGapMs(nextGap);
    setSlicerMode('transients');
    if (monoChannel && audioBuffer) {
      const res = detectTransientSlices(monoChannel, audioBuffer.sampleRate, nextSens, nextGap);
      setSplitPoints(res.splitPoints);
    }
  };

  const applyEqualGrid = (count: 4 | 8 | 16 | 32) => {
    setGridSliceCount(count);
    setSlicerMode('grid');
    if (monoChannel && audioBuffer) {
      const res = buildEqualGridSlices(monoChannel, audioBuffer.sampleRate, count);
      setSplitPoints(res.splitPoints);
    }
  };

  const handleAddSplitAtPlayhead = () => {
    if (!audioBuffer) return;
    if (playheadSec <= 0.04 || playheadSec >= audioBuffer.duration - 0.04) {
      showNotice('Move the waveform playhead inside the track to insert a split marker.');
      return;
    }
    const clamped = Number(playheadSec.toFixed(4));
    setSplitPoints((prev) => {
      if (prev.some((p) => Math.abs(p - clamped) < 0.04)) return prev;
      return [...prev, clamped].sort((a, b) => a - b);
    });
    showNotice(`Added split marker at ${formatTimeSec(clamped)}.`);
  };

  const handleRemoveSliceBoundary = (sliceStartSec: number) => {
    setSplitPoints((prev) => prev.filter((p) => Math.abs(p - sliceStartSec) > 0.01));
  };

  const handleExportSliceWav = (slice: AudioSlice) => {
    if (!audioBuffer) return;
    const chL = audioBuffer.getChannelData(0);
    const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : chL;
    const extracted = extractAudioSliceChannels(
      chL,
      chR,
      audioBuffer.sampleRate,
      slice.startSec,
      slice.endSec
    );
    const wav =
      exportBitDepth === 24
        ? encodeWavPcm24(extracted.left, extracted.right, audioBuffer.sampleRate)
        : encodeWavPcm16(extracted.left, extracted.right, audioBuffer.sampleRate);
    const idxStr = String(slice.index).padStart(2, '0');
    downloadBlobData(wav, `${slugifyName(sourceName)}-slice-${idxStr}-${exportBitDepth}bit.wav`, 'audio/wav');
    showNotice(`Downloaded Slice ${idxStr} (${exportBitDepth}-bit WAV).`);
  };

  const handleDownloadAllSlices = () => {
    const batch = slices.slice(0, 16);
    batch.forEach((slice, idx) => {
      setTimeout(() => handleExportSliceWav(slice), idx * 170);
    });
    showNotice(
      slices.length > 16
        ? 'Exporting first 16 slices as WAV files…'
        : `Exporting all ${batch.length} slices as ${exportBitDepth}-bit WAV files…`
    );
  };

  // 4-Stem Splitting with custom crossovers
  const handleRunStemSplit = async () => {
    if (!audioBuffer) return;
    stopAllPlayback();
    setIsSplittingStems(true);
    setErrorMsg(null);
    try {
      const results = await splitAudioIntoStemsWebAudio(audioBuffer, {
        lowCrossHz,
        highCrossHz,
      });
      setStems(results);
      setStemMix(DEFAULT_STEM_MIX);
      showNotice(
        `Split audio into 4 studio stems (Crossovers: ${lowCrossHz} Hz / ${(highCrossHz / 1000).toFixed(1)} kHz).`
      );
    } catch {
      setErrorMsg('Stem separation failed for this audio buffer.');
    } finally {
      setIsSplittingStems(false);
    }
  };

  // Update live gain on running stem sources
  useEffect(() => {
    if (stemSourcesRef.current.length === 0 || !audioCtxRef.current) return;
    const anySolo = Object.values(stemMix).some((ch) => ch.solo);
    const now = audioCtxRef.current.currentTime;
    for (const entry of stemSourcesRef.current) {
      const ch = stemMix[entry.id];
      const audible = anySolo ? ch.solo : !ch.muted;
      entry.gain.gain.setTargetAtTime(audible ? ch.volume : 0, now, 0.015);
    }
  }, [stemMix]);

  const handleTogglePlaySyncedStems = async () => {
    if (stems.length === 0) return;
    if (isPlayingStems) {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();
    const { ctx, analyser } = await ensureAudioCtx();
    const anySolo = Object.values(stemMix).some((ch) => ch.solo);
    const startAt = ctx.currentTime + 0.03;

    const entries: Array<{ id: SplitStemId; source: AudioBufferSourceNode; gain: GainNode }> = [];
    for (const stem of stems) {
      const src = ctx.createBufferSource();
      src.buffer = stem.buffer;
      src.loop = loopEnabled;
      const gain = ctx.createGain();
      const ch = stemMix[stem.id];
      const audible = anySolo ? ch.solo : !ch.muted;
      gain.gain.setValueAtTime(audible ? ch.volume : 0, startAt);
      src.connect(gain);
      gain.connect(analyser);
      src.start(startAt);
      entries.push({ id: stem.id, source: src, gain });
    }

    stemSourcesRef.current = entries;
    playStartCtxTimeRef.current = startAt;
    playOffsetRef.current = 0;
    setIsPlayingStems(true);

    const leadDur = stems[0].buffer.duration;
    entries[0].source.onended = () => {
      if (stemSourcesRef.current === entries) {
        stopAllPlayback();
        setPlayheadSec(0);
      }
    };

    const tick = () => {
      if (stemSourcesRef.current !== entries || !audioCtxRef.current) return;
      const elapsed = Math.max(0, audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
      setPlayheadSec(loopEnabled ? elapsed % leadDur : Math.min(leadDur, elapsed));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleAuditionSingleStem = async (stem: SplitStemItem) => {
    if (auditioningStemId === stem.id) {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();
    const { ctx, analyser } = await ensureAudioCtx();
    const src = ctx.createBufferSource();
    src.buffer = stem.buffer;
    src.loop = loopEnabled;
    src.connect(analyser);
    src.start(0);

    activeSourceRef.current = src;
    playStartCtxTimeRef.current = ctx.currentTime;
    playOffsetRef.current = 0;
    setAuditioningStemId(stem.id);

    src.onended = () => {
      if (activeSourceRef.current === src) {
        stopAllPlayback();
        setPlayheadSec(0);
      }
    };

    const tick = () => {
      if (activeSourceRef.current !== src || !audioCtxRef.current) return;
      const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
      setPlayheadSec(loopEnabled ? elapsed % stem.buffer.duration : Math.min(stem.buffer.duration, elapsed));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleDownloadStemWav = (stem: SplitStemItem) => {
    const chL = stem.buffer.getChannelData(0);
    const chR = stem.buffer.numberOfChannels > 1 ? stem.buffer.getChannelData(1) : chL;
    const wav =
      exportBitDepth === 24
        ? encodeWavPcm24(chL, chR, stem.buffer.sampleRate)
        : encodeWavPcm16(chL, chR, stem.buffer.sampleRate);
    downloadBlobData(wav, `${slugifyName(sourceName)}-${stem.id}-${exportBitDepth}bit.wav`, 'audio/wav');
    showNotice(`Downloaded ${stem.name} stem (${exportBitDepth}-bit WAV).`);
  };

  const handleDownloadAllStems = () => {
    stems.forEach((stem, idx) => {
      setTimeout(() => handleDownloadStemWav(stem), idx * 180);
    });
  };

  const handleExtractGrooveToStudio = () => {
    if (!monoChannel || !audioBuffer || !analysis) return;
    const extracted = extractRhythmFromAudio(
      monoChannel,
      audioBuffer.sampleRate,
      analysis.estimatedBpm,
      currentPattern.timeSignature
    );
    onLoadExtractedPattern(
      extracted,
      analysis.estimatedBpm,
      analysis.detectedKey,
      mapScaleToStudioScale(analysis.detectedScale),
      sourceName.replace(/\.[^/.]+$/, '') || 'Imported Groove'
    );
  };

  // Real-Time Live FFT Spectrum Strip
  const anyAudioActive = isPlaying || isPlayingStems || Boolean(auditioningStemId) || Boolean(activeSliceId);
  useEffect(() => {
    const canvas = liveFftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bins = new Uint8Array(64);

    const drawFrame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 180;
      const h = canvas.clientHeight || 32;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (analyserNodeRef.current && anyAudioActive) {
        analyserNodeRef.current.getByteFrequencyData(bins);
      } else {
        bins.fill(0);
      }

      const barCount = 24;
      const gap = 2;
      const barW = (w - gap * (barCount - 1)) / barCount;
      for (let i = 0; i < barCount; i++) {
        const val = anyAudioActive ? bins[Math.floor((i / barCount) * 44)] / 255 : 0.08;
        const barH = Math.max(2, val * (h - 4));
        const hue = 185 + (i / barCount) * 155;
        ctx.fillStyle = anyAudioActive
          ? `hsla(${hue % 360}, 92%, 62%, 0.92)`
          : 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(i * (barW + gap), h - barH, barW, barH);
      }

      if (anyAudioActive) {
        fftRafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (fftRafRef.current) cancelAnimationFrame(fftRafRef.current);
    };
  }, [anyAudioActive]);

  // Interactive Waveform Canvas Renderer
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || !analysis || !audioBuffer) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 900;
    const height = canvas.clientHeight || 156;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#04060D';
    ctx.fillRect(0, 0, width, height);

    const dur = Math.max(0.001, audioBuffer.duration);
    const visibleDur = dur / zoom;
    const viewStart = Math.max(0, Math.min(dur - visibleDur, playheadSec - visibleDur * 0.35));
    const viewEnd = viewStart + visibleDur;
    const timeToX = (t: number) => ((t - viewStart) / visibleDur) * width;

    // Dim areas outside Trim In/Out region when user set custom bounds
    const hasTrim = trimStartSec > 0.02 || trimEndSec < dur - 0.02;
    if (hasTrim) {
      const inX = Math.max(0, Math.min(width, timeToX(trimStartSec)));
      const outX = Math.max(0, Math.min(width, timeToX(trimEndSec)));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      if (inX > 0) ctx.fillRect(0, 0, inX, height);
      if (outX < width) ctx.fillRect(outX, 0, width - outX, height);
    }

    // Subtle beat grid synced to detected BPM
    const beatSec = 60 / Math.max(60, analysis.estimatedBpm);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 1;
    const firstBeat = Math.floor(viewStart / beatSec) * beatSec;
    for (let bt = firstBeat; bt <= viewEnd; bt += beatSec) {
      const bx = timeToX(bt);
      if (bx < 0 || bx > width) continue;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, height);
      ctx.stroke();
    }

    const midY = height / 2;
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // Highlight active slice region
    if (activeSliceId) {
      const sl = slices.find((s) => s.id === activeSliceId);
      if (sl) {
        const sx = timeToX(sl.startSec);
        const ex = timeToX(sl.endSec);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
        ctx.fillRect(sx, 0, Math.max(2, ex - sx), height);
      }
    }

    // Prismatic waveform envelope
    const peaks = analysis.waveformPeaks;
    const waveGrad = ctx.createLinearGradient(0, 0, width, 0);
    waveGrad.addColorStop(0, '#22D3EE');
    waveGrad.addColorStop(0.28, '#34D399');
    waveGrad.addColorStop(0.55, '#A855F7');
    waveGrad.addColorStop(0.8, '#FB7185');
    waveGrad.addColorStop(1, '#FACC15');

    const startBin = Math.floor((viewStart / dur) * peaks.length);
    const endBin = Math.min(peaks.length, Math.ceil((viewEnd / dur) * peaks.length));
    const visibleBins = Math.max(1, endBin - startBin);
    const barW = width / visibleBins;

    for (let i = startBin; i < endBin; i++) {
      const p = peaks[i];
      const x = (i - startBin) * barW;
      const topH = Math.max(1.5, Math.abs(p.max) * (height * 0.44));
      const botH = Math.max(1.5, Math.abs(p.min) * (height * 0.44));

      ctx.fillStyle = waveGrad;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, midY - topH, Math.max(1.2, barW - 0.6), topH + botH);

      const rmsH = Math.max(1, p.rms * (height * 0.34));
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.32;
      ctx.fillRect(x, midY - rmsH, Math.max(1, barW - 0.8), rmsH * 2);
    }
    ctx.globalAlpha = 1;

    // Trim In / Out neon bracket lines
    if (hasTrim) {
      const inX = timeToX(trimStartSec);
      const outX = timeToX(trimEndSec);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      if (inX >= 0 && inX <= width) {
        ctx.beginPath();
        ctx.moveTo(inX, 0);
        ctx.lineTo(inX, height);
        ctx.stroke();
      }
      ctx.strokeStyle = '#FB7185';
      if (outX >= 0 && outX <= width) {
        ctx.beginPath();
        ctx.moveTo(outX, 0);
        ctx.lineTo(outX, height);
        ctx.stroke();
      }
    }

    // Split / transient markers
    for (let idx = 0; idx < splitPoints.length; idx++) {
      const t = splitPoints[idx];
      if (t < viewStart || t > viewEnd) continue;
      const mx = timeToX(t);
      ctx.strokeStyle =
        activeTab === 'slicer' ? 'rgba(250, 204, 21, 0.88)' : 'rgba(250, 204, 21, 0.36)';
      ctx.lineWidth = activeTab === 'slicer' ? 1.5 : 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, height);
      ctx.stroke();
      ctx.setLineDash([]);

      if (activeTab === 'slicer') {
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(mx - 4, 0);
        ctx.lineTo(mx + 4, 0);
        ctx.lineTo(mx, 7);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Glowing playback needle
    if (playheadSec >= viewStart && playheadSec <= viewEnd) {
      const px = timeToX(playheadSec);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#22D3EE';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [
    analysis,
    audioBuffer,
    zoom,
    playheadSec,
    trimStartSec,
    trimEndSec,
    splitPoints,
    activeSliceId,
    slices,
    activeTab,
  ]);

  const handleWaveformClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!audioBuffer || !waveformCanvasRef.current) return;
    const rect = waveformCanvasRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const dur = audioBuffer.duration;
    const visibleDur = dur / zoom;
    const viewStart = Math.max(0, Math.min(dur - visibleDur, playheadSec - visibleDur * 0.35));
    const targetSec = Math.max(0, Math.min(dur, viewStart + ratio * visibleDur));
    setPlayheadSec(targetSec);
    if (isPlaying) {
      void startMainPlayback(targetSec);
    }
  };

  const anyStemSolo = Object.values(stemMix).some((s) => s.solo);
  const loadedSampleEntries = (Object.entries(customSampleLabels) as Array<[TrackId, string | undefined]>).filter(
    ([, label]) => Boolean(label)
  );
  const hasCustomTrim =
    Boolean(audioBuffer) && (trimStartSec > 0.02 || trimEndSec < (audioBuffer?.duration ?? 0) - 0.02);

  return (
    <div className="flex flex-col gap-5" data-testid="audio-lab-view">
      {/* Workspace Title Row */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-display text-2xl font-bold tracking-tight prism-chrome-text">
            Audio Lab
          </h1>
          <span className="text-xs text-slate-400">
            Import or record audio, analyze BPM/key/spectrum, edit &amp; normalize, split into 4 stems, or slice transients into Studio pads &amp; WAVs
          </span>
        </div>
        {audioBuffer && (
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {(audioBuffer.sampleRate / 1000).toFixed(1)} kHz ·{' '}
            {audioBuffer.numberOfChannels > 1 ? 'Stereo' : 'Mono'} ·{' '}
            {formatTimeSec(audioBuffer.duration)}
          </div>
        )}
      </div>

      {/* Loaded Custom Studio Sampler Slots Bar */}
      {loadedSampleEntries.length > 0 && (
        <div className="chrome-panel rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-emerald-300">Active Studio Sampler Pads:</span>
            {loadedSampleEntries.map(([tid, label]) => {
              const tName = STUDIO_TRACK_TARGETS.find((t) => t.id === tid)?.label ?? tid;
              return (
                <span
                  key={tid}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 font-mono text-[11px]"
                >
                  <span>
                    {tName}: {label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onClearTrackSample(tid)}
                    aria-label={`Remove custom sample from ${tName}`}
                    className="text-emerald-300/70 hover:text-rose-300 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Transient Status / Error Alerts */}
      {statusNotice && (
        <div
          role="status"
          className="px-4 py-2.5 chrome-panel text-cyan-100 text-xs font-medium rounded-lg"
        >
          {statusNotice}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 chrome-panel border border-rose-400/60 text-rose-200 text-xs font-medium rounded-lg"
        >
          {errorMsg}
        </div>
      )}

      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac,.webm"
        onChange={handleFileInputChange}
        aria-label="Import audio file"
        className="hidden"
      />

      {/* Importer Panel (Full Dropzone when empty) */}
      {!audioBuffer ? (
        <section
          aria-label="Audio file importer"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`chrome-panel rounded-xl p-8 sm:p-10 text-center transition-all ${
            isDragging ? 'ring-2 ring-cyan-400 brightness-110' : ''
          }`}
        >
          <div className="max-w-2xl mx-auto flex flex-col items-center gap-5">
            <div className="w-14 h-14 rounded-xl chrome-well flex items-center justify-center border border-cyan-400/40 shadow-[0_0_24px_rgba(34,211,238,0.22)]">
              {isLoading ? (
                <Loader2 className="w-7 h-7 text-cyan-300 animate-spin" aria-hidden="true" />
              ) : isRecording ? (
                <Mic className="w-7 h-7 text-rose-400 animate-pulse" aria-hidden="true" />
              ) : (
                <Upload className="w-7 h-7 text-cyan-300" aria-hidden="true" />
              )}
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-bold chrome-text">
                {isLoading
                  ? loadingLabel
                  : isRecording
                    ? `Recording Audio Input… ${formatTimeSec(recordSeconds)}`
                    : 'Drop an audio file here to analyze & split'}
              </h2>
              <p className="text-sm text-slate-400">
                Supports WAV, MP3, FLAC, OGG, M4A, AAC, and live Microphone / Line-In recording — processed 100% locally in your browser.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={isLoading || isRecording}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold text-white neon-shift-btn rounded-lg cursor-pointer disabled:opacity-50"
              >
                <FileAudio className="w-4 h-4" aria-hidden="true" />
                <span>Choose Audio File</span>
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handleToggleMicRecord()}
                className={`inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-lg cursor-pointer disabled:opacity-50 ${
                  isRecording
                    ? 'bg-rose-600/90 text-white border border-rose-300/60 shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                    : 'chrome-btn text-slate-100'
                }`}
              >
                {isRecording ? (
                  <>
                    <MicOff className="w-4 h-4" aria-hidden="true" />
                    <span>Stop Recording ({recordSeconds}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 text-rose-300" aria-hidden="true" />
                    <span>Record Mic</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isLoading || isRecording}
                onClick={() => void handleLoadCurrentStudioPattern()}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-slate-100 chrome-btn rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                <span>Analyze Current Studio Pattern</span>
              </button>

              <button
                type="button"
                disabled={isLoading || isRecording}
                onClick={() => void handleLoadDemoTrack()}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-slate-200 chrome-btn rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Music className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                <span>Load Demo Track</span>
              </button>
            </div>

            {/* Capability summary strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full pt-4 border-t border-slate-400/15 text-left">
              <div className="chrome-well rounded-lg p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300 mb-1">
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Spectral, BPM &amp; Key Analyzer</span>
                </div>
                <p className="text-xs text-slate-400">
                  Tempo &amp; key detection, 12-tone chromagram, Peak/RMS dBFS, stereo width, JSON report &amp; groove extraction.
                </p>
              </div>
              <div className="chrome-well rounded-lg p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300 mb-1">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>4-Stem Crossover &amp; M/S Splitter</span>
                </div>
                <p className="text-xs text-slate-400">
                  Adjustable Linkwitz-Riley crossovers, synced stem mixer, Studio pad routing &amp; 24-bit WAV stem export.
                </p>
              </div>
              <div className="chrome-well rounded-lg p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300 mb-1">
                  <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Transient Slicer &amp; DSP Editor</span>
                </div>
                <p className="text-xs text-slate-400">
                  Crop, normalize, reverse, auto-slice transients or bar grids, load chops to Studio tracks, or batch export WAVs.
                </p>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Waveform Stage + Live FFT + DSP Prep Toolbar */}
          <section
            aria-label="Audio waveform stage and transport"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`chrome-panel rounded-xl p-4 sm:p-5 flex flex-col gap-3.5 ${
              isDragging ? 'ring-2 ring-cyan-400' : ''
            }`}
          >
            {/* Top Bar: Loaded File + Live FFT + Quick Re-import */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg chrome-well flex items-center justify-center shrink-0">
                  <AudioWaveform className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 truncate" data-testid="audio-lab-filename">
                    {sourceName}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {formatTimeSec(playheadSec)} / {formatTimeSec(audioBuffer.duration)}
                    {' · '}
                    {slices.length} slices
                    {stems.length > 0 ? ' · 4 stems ready' : ''}
                    {hasEdits ? ' · edited' : ''}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Compact Live Real-Time FFT Spectrum Monitor */}
                <div className="hidden md:flex items-center gap-2 px-2.5 py-1 chrome-well rounded-md">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Live FFT</span>
                  <canvas
                    ref={liveFftCanvasRef}
                    data-testid="audio-lab-live-fft"
                    className="w-32 h-6 block"
                  />
                </div>

                <button
                  type="button"
                  disabled={isLoading || isRecording}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-100 chrome-btn rounded-md cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                  <span>Import</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleToggleMicRecord()}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md cursor-pointer ${
                    isRecording
                      ? 'bg-rose-600/90 text-white border border-rose-300/60'
                      : 'chrome-btn text-slate-200'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Stop ({recordSeconds}s)</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
                      <span>Mic</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isLoading || isRecording}
                  onClick={() => void handleLoadCurrentStudioPattern()}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Bounce Studio</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading || isRecording}
                  onClick={() => void handleLoadDemoTrack()}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5 text-fuchsia-300" aria-hidden="true" />
                  <span>Demo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopAllPlayback();
                    setAudioBuffer(null);
                    setOriginalBuffer(null);
                    setHasEdits(false);
                    setAnalysis(null);
                    setStems([]);
                    setSplitPoints([]);
                    setSourceName('');
                  }}
                  aria-label="Clear loaded audio"
                  title="Clear loaded audio"
                  className="inline-flex items-center justify-center w-8 h-8 text-slate-400 hover:text-rose-300 chrome-btn rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Interactive High-DPI Waveform Canvas */}
            <div className="relative rounded-lg overflow-hidden border border-slate-400/20">
              <canvas
                ref={waveformCanvasRef}
                data-testid="audio-lab-waveform"
                onClick={handleWaveformClick}
                className="w-full h-36 sm:h-40 block cursor-crosshair"
              />
            </div>

            {/* Transport & View Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlayMain}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white neon-shift-btn rounded-md cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Play Audio</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopAllPlayback();
                    setPlayheadSec(trimStartSec);
                  }}
                  aria-label="Stop and rewind to start"
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md cursor-pointer"
                >
                  <Square className="w-3 h-3" aria-hidden="true" />
                  <span>Stop</span>
                </button>

                <button
                  type="button"
                  aria-pressed={loopEnabled}
                  onClick={() => setLoopEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md cursor-pointer ${
                    loopEnabled ? 'neon-active-surface' : 'chrome-btn text-slate-300'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Loop</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddSplitAtPlayhead}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-amber-200 chrome-btn rounded-md cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  <span>Split at Playhead</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Zoom Selector */}
                <div className="inline-flex items-center p-0.5 chrome-well rounded-md" role="group" aria-label="Waveform zoom">
                  {([1, 2, 4] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      aria-pressed={zoom === z}
                      onClick={() => setZoom(z)}
                      className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                        zoom === z ? 'neon-active-surface font-semibold' : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {z}×
                    </button>
                  ))}
                </div>

                {/* WAV Export Bit Depth */}
                <div className="inline-flex items-center p-0.5 chrome-well rounded-md" role="group" aria-label="WAV export bit depth">
                  {([24, 16] as const).map((bd) => (
                    <button
                      key={bd}
                      type="button"
                      aria-pressed={exportBitDepth === bd}
                      onClick={() => setExportBitDepth(bd)}
                      className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                        exportBitDepth === bd
                          ? 'neon-active-surface font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {bd}-bit
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleExportMasterWav}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-emerald-200 chrome-btn rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Export WAV</span>
                </button>
              </div>
            </div>

            {/* Non-Destructive Audio Prep & Trim Bar */}
            <div className="pt-2.5 border-t border-slate-400/15 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400 mr-1">DSP Edit:</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextIn = Math.min(playheadSec, Math.max(0, trimEndSec - 0.1));
                    setTrimStartSec(nextIn);
                    showNotice(`Set loop/crop In marker at ${formatTimeSec(nextIn)}.`);
                  }}
                  className="h-7 px-2.5 text-[11px] font-mono text-emerald-200 chrome-btn rounded cursor-pointer"
                >
                  Set In ({trimStartSec.toFixed(1)}s)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextOut = Math.max(playheadSec, Math.min(audioBuffer.duration, trimStartSec + 0.1));
                    setTrimEndSec(nextOut);
                    showNotice(`Set loop/crop Out marker at ${formatTimeSec(nextOut)}.`);
                  }}
                  className="h-7 px-2.5 text-[11px] font-mono text-rose-200 chrome-btn rounded cursor-pointer"
                >
                  Set Out ({trimEndSec.toFixed(1)}s)
                </button>
                {hasCustomTrim && (
                  <button
                    type="button"
                    onClick={() => void handleCropToSelection()}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold neon-active-surface rounded cursor-pointer"
                  >
                    <Crop className="w-3 h-3" aria-hidden="true" />
                    <span>Crop Selection</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleNormalizeAudio()}
                  className="h-7 px-2.5 text-[11px] font-medium text-cyan-200 chrome-btn rounded cursor-pointer"
                >
                  Normalize -0.5 dB
                </button>
                <button
                  type="button"
                  onClick={() => void handleReverseAudio()}
                  className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-fuchsia-200 chrome-btn rounded cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                  <span>Reverse</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleFadeEdges()}
                  className="h-7 px-2.5 text-[11px] font-medium text-slate-200 chrome-btn rounded cursor-pointer"
                >
                  Fade In/Out
                </button>
                {hasEdits && originalBuffer && (
                  <button
                    type="button"
                    onClick={handleRestoreOriginal}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-amber-200 chrome-btn rounded cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Restore Original</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Audio Lab Tool Tabs */}
          <section className="chrome-panel rounded-xl overflow-hidden" aria-label="Audio Lab tools">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-400/15 bg-[#0A0D18]/55 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Audio Lab workspace mode"
                className="inline-flex items-center p-0.5 chrome-well rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'analyzer'}
                  onClick={() => setActiveTab('analyzer')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                    activeTab === 'analyzer'
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Spectral Analyzer</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'stems'}
                  onClick={() => setActiveTab('stems')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                    activeTab === 'stems'
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>4-Stem Splitter</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'slicer'}
                  onClick={() => setActiveTab('slicer')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                    activeTab === 'slicer'
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Transient Slicer ({slices.length})</span>
                </button>
              </div>

              {analysis && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportAnalysisReport}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    <span>Report JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSyncBpmAndKey(
                        analysis.estimatedBpm,
                        analysis.detectedKey,
                        mapScaleToStudioScale(analysis.detectedScale)
                      );
                      showNotice(
                        `Synced Studio to ${analysis.estimatedBpm} BPM · ${analysis.detectedKey} ${
                          analysis.detectedScale === 'major' ? 'Major' : 'Minor'
                        }.`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-cyan-200 chrome-btn rounded-md cursor-pointer"
                  >
                    <Music className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                    <span>Sync BPM &amp; Key to Studio</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExtractGrooveToStudio}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white neon-shift-btn rounded-md cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Extract Groove to Studio</span>
                  </button>
                </div>
              )}
            </div>

            {/* TAB 1: SPECTRAL ANALYZER */}
            {activeTab === 'analyzer' && analysis && (
              <div className="p-4 sm:p-5 flex flex-col gap-5" data-testid="audio-lab-analyzer-panel">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="chrome-well rounded-lg p-4">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">
                      Detected Tempo
                    </div>
                    <div
                      className="mt-1 font-display text-2xl font-bold text-cyan-300 tabular-nums"
                      data-testid="detected-bpm-value"
                    >
                      {analysis.estimatedBpm} BPM
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-400">
                      Confidence {analysis.bpmConfidence}% · {((60 / analysis.estimatedBpm) * 4).toFixed(2)}s / bar
                    </div>
                  </div>

                  <div className="chrome-well rounded-lg p-4">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">
                      Musical Key
                    </div>
                    <div
                      className="mt-1 font-display text-2xl font-bold text-fuchsia-300"
                      data-testid="detected-key-value"
                    >
                      {analysis.detectedKey} {analysis.detectedScale === 'major' ? 'Major' : 'Minor'}
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-400">
                      Chroma match {analysis.keyConfidence}%
                    </div>
                  </div>

                  <div className="chrome-well rounded-lg p-4">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">
                      Loudness &amp; Crest
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-emerald-300 tabular-nums">
                      {analysis.rmsDb.toFixed(1)} dBFS
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums">
                      Peak {analysis.peakDb.toFixed(1)} dB · Crest {analysis.crestFactorDb.toFixed(1)} dB
                    </div>
                  </div>

                  <div className="chrome-well rounded-lg p-4">
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">
                      Stereo &amp; Brightness
                    </div>
                    <div className="mt-1 font-display text-2xl font-bold text-amber-300 tabular-nums">
                      {analysis.stereoWidthPercent}% Width
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-slate-400 tabular-nums">
                      Corr {analysis.stereoCorrelation >= 0 ? '+' : ''}
                      {analysis.stereoCorrelation.toFixed(2)} · Centroid{' '}
                      {analysis.spectralCentroidHz >= 1000
                        ? `${(analysis.spectralCentroidHz / 1000).toFixed(1)} kHz`
                        : `${analysis.spectralCentroidHz} Hz`}
                    </div>
                  </div>
                </div>

                {/* Spectral Balance + 12-Tone Chromagram */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="chrome-well rounded-lg p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-100">
                        5-Band Spectral Energy Balance
                      </h3>
                      <span className="text-[11px] font-mono text-slate-400">
                        ZCR {analysis.zeroCrossingRate.toLocaleString()} /s
                      </span>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {analysis.bandEnergies.map((band) => (
                        <div key={band.id} className="grid grid-cols-[124px_1fr_68px] items-center gap-3">
                          <div className="text-xs whitespace-nowrap">
                            <span className="font-medium text-slate-200">{band.label}</span>{' '}
                            <span className="text-[10px] font-mono text-slate-500">
                              {band.rangeLabel}
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-slate-900/90 overflow-hidden border border-slate-700/50">
                            <div
                              className="h-full rounded-full neon-shift-bar transition-all duration-300"
                              style={{ width: `${band.percent}%` }}
                            />
                          </div>
                          <span className="text-right font-mono text-[11px] tabular-nums text-slate-300 whitespace-nowrap">
                            {band.db === 0 ? '0.0' : band.db.toFixed(1)} dB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="chrome-well rounded-lg p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-100">
                        12-Tone Chromagram Pitch Profile
                      </h3>
                      <span className="text-[11px] font-mono text-fuchsia-300">
                        Tonic: {analysis.detectedKey}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 gap-1.5 items-end h-32 pt-2">
                      {analysis.chromaProfile.map((bin) => {
                        const isRoot = bin.note === analysis.detectedKey;
                        const pct = Math.max(8, Math.round(bin.energy * 100));
                        return (
                          <div key={bin.note} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <div className="w-full flex-1 flex items-end">
                              <div
                                className={`w-full rounded-t transition-all duration-300 ${
                                  isRoot
                                    ? 'bg-gradient-to-t from-fuchsia-500 via-pink-400 to-amber-300 shadow-[0_0_12px_rgba(232,121,249,0.55)]'
                                    : 'bg-gradient-to-t from-cyan-600/80 to-emerald-400/90'
                                }`}
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                            <span
                              className={`font-mono text-[10px] ${
                                isRoot ? 'text-amber-300 font-bold' : 'text-slate-400'
                              }`}
                            >
                              {bin.note}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: 4-STEM SPLITTER */}
            {activeTab === 'stems' && (
              <div className="p-4 sm:p-5 flex flex-col gap-4" data-testid="audio-lab-stems-panel">
                {/* Crossover Tuning Strip */}
                <div className="chrome-well rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <Sliders className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                      <span>Crossovers:</span>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <span>Low Split</span>
                      <input
                        type="range"
                        min={120}
                        max={400}
                        step={10}
                        value={lowCrossHz}
                        onChange={(e) => setLowCrossHz(Number(e.target.value))}
                        className="studio-slider w-24 h-4"
                      />
                      <span className="font-mono text-[11px] tabular-nums text-cyan-300 w-12">
                        {lowCrossHz} Hz
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <span>Air Split</span>
                      <input
                        type="range"
                        min={2500}
                        max={8000}
                        step={100}
                        value={highCrossHz}
                        onChange={(e) => setHighCrossHz(Number(e.target.value))}
                        className="studio-slider w-24 h-4"
                      />
                      <span className="font-mono text-[11px] tabular-nums text-emerald-300 w-14">
                        {(highCrossHz / 1000).toFixed(1)} kHz
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-slate-400">
                      <span>Route to Pad:</span>
                      <select
                        value={targetTrackId}
                        onChange={(e) => setTargetTrackId(e.target.value as TrackId)}
                        aria-label="Target Studio track for stem routing"
                        className="h-7 px-2 text-xs font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 rounded"
                      >
                        {STUDIO_TRACK_TARGETS.map((t) => (
                          <option key={t.id} value={t.id} className="bg-[#0B0F1A]">
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={isSplittingStems}
                      onClick={() => void handleRunStemSplit()}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white neon-shift-btn rounded-md cursor-pointer disabled:opacity-60"
                    >
                      {isSplittingStems ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span>Separating…</span>
                        </>
                      ) : (
                        <>
                          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{stems.length > 0 ? 'Re-Split Stems' : 'Split into 4 Stems'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {stems.length === 0 ? (
                  <div className="chrome-well rounded-lg p-8 text-center flex flex-col items-center gap-3">
                    <Layers className="w-8 h-8 text-fuchsia-300" aria-hidden="true" />
                    <div className="max-w-lg space-y-1">
                      <h3 className="font-display text-lg font-semibold text-slate-100">
                        Ready to Separate 4 Isolated Stems
                      </h3>
                      <p className="text-xs text-slate-400">
                        Dial your Low and Air crossover frequencies above and click Split into 4 Stems to isolate Sub &amp; Bass, Center Drums &amp; Vocals, Stereo Synths &amp; Melodics, and Hats &amp; Air.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Synced Stem Mixer Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleTogglePlaySyncedStems()}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white neon-shift-btn rounded-md cursor-pointer"
                        >
                          {isPlayingStems ? (
                            <>
                              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Stop Synced Mix</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Play Synced Stem Mix</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStemMix(DEFAULT_STEM_MIX)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-200 chrome-btn rounded-md cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reset Mix</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleDownloadAllStems}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-emerald-200 chrome-btn rounded-md cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                        <span>Download All 4 Stems ({exportBitDepth}-bit WAV)</span>
                      </button>
                    </div>

                    {/* 4 Isolated Stem Strips */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {stems.map((stem) => {
                        const mix = stemMix[stem.id];
                        const isAudible = anyStemSolo ? mix.solo : !mix.muted;
                        const isAuditioning = auditioningStemId === stem.id;
                        return (
                          <div
                            key={stem.id}
                            data-testid={`stem-card-${stem.id}`}
                            className={`chrome-well rounded-lg p-4 flex flex-col gap-3 transition-opacity ${
                              isAudible ? 'opacity-100' : 'opacity-50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: stem.accentHex }}
                                  />
                                  <h4 className="text-sm font-semibold text-slate-100">
                                    {stem.name}
                                  </h4>
                                </div>
                                <p className="text-[11px] text-slate-400 mt-0.5">{stem.subtitle}</p>
                              </div>
                              <span className="text-[10px] font-mono text-slate-300 bg-slate-900/90 border border-slate-700/60 px-2 py-0.5 rounded shrink-0">
                                {stem.bandSpec}
                              </span>
                            </div>

                            <MiniStemWaveform
                              peaks={stem.peaks}
                              color={stem.accentHex}
                              dimmed={!isAudible}
                            />

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleAuditionSingleStem(stem)}
                                  aria-label={`${isAuditioning ? 'Stop' : 'Audition'} ${stem.name}`}
                                  className={`inline-flex items-center gap-1 h-7 px-2.5 text-xs font-medium rounded cursor-pointer ${
                                    isAuditioning
                                      ? 'neon-active-surface'
                                      : 'chrome-btn text-slate-200'
                                  }`}
                                >
                                  {isAuditioning ? (
                                    <Square className="w-3 h-3" aria-hidden="true" />
                                  ) : (
                                    <Play className="w-3 h-3" aria-hidden="true" />
                                  )}
                                  <span>{isAuditioning ? 'Stop' : 'Audition'}</span>
                                </button>

                                <button
                                  type="button"
                                  aria-pressed={mix.muted}
                                  aria-label={`Mute ${stem.name}`}
                                  onClick={() =>
                                    setStemMix((prev) => ({
                                      ...prev,
                                      [stem.id]: { ...prev[stem.id], muted: !prev[stem.id].muted },
                                    }))
                                  }
                                  className={`w-7 h-7 text-[11px] font-mono font-semibold rounded cursor-pointer ${
                                    mix.muted
                                      ? 'bg-rose-600 text-white'
                                      : 'chrome-btn text-slate-300'
                                  }`}
                                >
                                  M
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={mix.solo}
                                  aria-label={`Solo ${stem.name}`}
                                  onClick={() =>
                                    setStemMix((prev) => ({
                                      ...prev,
                                      [stem.id]: { ...prev[stem.id], solo: !prev[stem.id].solo },
                                    }))
                                  }
                                  className={`w-7 h-7 text-[11px] font-mono font-semibold rounded cursor-pointer ${
                                    mix.solo
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'chrome-btn text-slate-300'
                                  }`}
                                >
                                  S
                                </button>
                              </div>

                              <div className="flex items-center gap-2 flex-1 min-w-[90px] max-w-[140px]">
                                <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                <input
                                  type="range"
                                  min={0}
                                  max={125}
                                  value={Math.round(mix.volume * 100)}
                                  aria-label={`${stem.name} volume`}
                                  onChange={(e) =>
                                    setStemMix((prev) => ({
                                      ...prev,
                                      [stem.id]: {
                                        ...prev[stem.id],
                                        volume: Number(e.target.value) / 100,
                                      },
                                    }))
                                  }
                                  className="studio-slider w-full h-4"
                                />
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAssignSampleToTrack(targetTrackId, stem.buffer, stem.name);
                                    const tLabel =
                                      STUDIO_TRACK_TARGETS.find((t) => t.id === targetTrackId)?.label ??
                                      targetTrackId;
                                    showNotice(`Loaded "${stem.name}" stem onto Studio "${tLabel}" pad.`);
                                  }}
                                  title="Assign this stem to the selected Studio sequencer track"
                                  className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-emerald-200 chrome-btn rounded cursor-pointer"
                                >
                                  <Send className="w-3 h-3" aria-hidden="true" />
                                  <span>To Pad</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadStemWav(stem)}
                                  aria-label={`Export ${stem.name} WAV`}
                                  className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-cyan-200 chrome-btn rounded cursor-pointer"
                                >
                                  <Download className="w-3 h-3" aria-hidden="true" />
                                  <span>WAV</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 3: TRANSIENT & GRID SLICER */}
            {activeTab === 'slicer' && (
              <div className="p-4 sm:p-5 flex flex-col gap-4" data-testid="audio-lab-slicer-panel">
                {/* Slicer Mode Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 chrome-well rounded-lg p-3.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center p-0.5 bg-black/50 border border-slate-700/60 rounded-md">
                      <button
                        type="button"
                        aria-pressed={slicerMode === 'transients'}
                        onClick={() => applyTransientDetection(sensitivity, minGapMs)}
                        className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                          slicerMode === 'transients'
                            ? 'neon-active-surface'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        Auto Transients
                      </button>
                      <button
                        type="button"
                        aria-pressed={slicerMode === 'grid'}
                        onClick={() => applyEqualGrid(gridSliceCount)}
                        className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                          slicerMode === 'grid'
                            ? 'neon-active-surface'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        Equal Grid
                      </button>
                    </div>

                    {slicerMode === 'transients' ? (
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="flex items-center gap-2 text-xs text-slate-300">
                          <span>Sensitivity</span>
                          <input
                            type="range"
                            min={10}
                            max={95}
                            value={sensitivity}
                            onChange={(e) => applyTransientDetection(Number(e.target.value), minGapMs)}
                            className="studio-slider w-24 h-4"
                          />
                          <span className="font-mono text-[11px] tabular-nums w-8 text-cyan-300">
                            {sensitivity}%
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-300">
                          <span>Min Gap</span>
                          <input
                            type="range"
                            min={80}
                            max={400}
                            step={10}
                            value={minGapMs}
                            onChange={(e) => applyTransientDetection(sensitivity, Number(e.target.value))}
                            className="studio-slider w-24 h-4"
                          />
                          <span className="font-mono text-[11px] tabular-nums w-12 text-slate-300">
                            {minGapMs}ms
                          </span>
                        </label>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {([4, 8, 16, 32] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            aria-pressed={gridSliceCount === cnt}
                            onClick={() => applyEqualGrid(cnt)}
                            className={`h-7 px-2.5 text-xs font-mono rounded cursor-pointer ${
                              gridSliceCount === cnt
                                ? 'neon-active-surface font-semibold'
                                : 'chrome-btn text-slate-300'
                            }`}
                          >
                            {cnt} Slices
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-slate-400">
                      <span>Pad Target:</span>
                      <select
                        value={targetTrackId}
                        onChange={(e) => setTargetTrackId(e.target.value as TrackId)}
                        aria-label="Target Studio track for slice routing"
                        className="h-7 px-2 text-xs font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 rounded"
                      >
                        {STUDIO_TRACK_TARGETS.map((t) => (
                          <option key={t.id} value={t.id} className="bg-[#0B0F1A]">
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={handleDownloadAllSlices}
                      className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-medium text-emerald-200 chrome-btn rounded cursor-pointer"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>All WAVs</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitPoints([])}
                      className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-medium text-slate-300 chrome-btn rounded cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Clear Splits</span>
                    </button>
                  </div>
                </div>

                {/* Slices Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="audio-lab-slice-list">
                  {slices.map((slice) => {
                    const isPlayingThis = activeSliceId === slice.id;
                    const bandColor =
                      slice.dominantBand === 'low'
                        ? 'text-cyan-300 border-cyan-400/40 bg-cyan-500/10'
                        : slice.dominantBand === 'high'
                          ? 'text-emerald-300 border-emerald-400/40 bg-emerald-500/10'
                          : 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/10';
                    return (
                      <div
                        key={slice.id}
                        className={`chrome-well rounded-lg p-3 flex flex-col gap-2.5 transition-all ${
                          isPlayingThis ? 'ring-1 ring-cyan-400' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-100">
                            Slice {String(slice.index).padStart(2, '0')}
                          </span>
                          <span
                            className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${bandColor}`}
                          >
                            {slice.dominantBand}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                          <span>
                            {slice.startSec.toFixed(2)}s → {slice.endSec.toFixed(2)}s
                          </span>
                          <span className="text-slate-300">{Math.round(slice.durationSec * 1000)}ms</span>
                        </div>

                        <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className="h-full neon-shift-bar"
                            style={{ width: `${Math.max(8, Math.round(slice.peakLinear * 100))}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => void handleAuditionSlice(slice)}
                            aria-label={`Audition Slice ${slice.index}`}
                            className={`inline-flex items-center gap-1 h-7 px-2 text-xs font-medium rounded cursor-pointer flex-1 justify-center ${
                              isPlayingThis ? 'neon-active-surface' : 'chrome-btn text-slate-100'
                            }`}
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>Play</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSendSliceToStudioTrack(slice)}
                            aria-label={`Send Slice ${slice.index} to Studio pad`}
                            title="Load this slice onto the selected Studio sequencer track"
                            className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-emerald-200 chrome-btn rounded cursor-pointer"
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                            <span>Pad</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportSliceWav(slice)}
                            aria-label={`Download Slice ${slice.index} WAV`}
                            className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-cyan-200 chrome-btn rounded cursor-pointer"
                          >
                            <Download className="w-3 h-3" aria-hidden="true" />
                            <span>WAV</span>
                          </button>
                          {slice.index > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSliceBoundary(slice.startSec)}
                              aria-label={`Merge Slice ${slice.index} with previous`}
                              title="Remove split marker"
                              className="inline-flex items-center justify-center w-7 h-7 text-slate-400 hover:text-rose-300 chrome-btn rounded cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

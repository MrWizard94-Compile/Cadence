import { FormEvent, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileMusic,
  Radio,
  Upload,
} from 'lucide-react';
import { RhythmPattern, SunoVibeId, WavBitDepth, WavSampleRate } from '../engine/types';
import { KIT_LABEL_MAP } from '../engine/rhythmEngine';
import {
  DEFAULT_ARRANGEMENT,
  formatKeyScaleLabel,
  getArrangementTotalBars,
} from '../engine/musicTheory';
import {
  buildMidiFileBytes,
  buildSunoExport,
  decodePatternCode,
  encodePatternCode,
} from '../engine/exporters';
import { renderPatternToWav } from '../engine/audioEngine';

interface ExportViewProps {
  currentPattern: RhythmPattern;
  onImportPattern: (pattern: RhythmPattern) => void;
}

const SUNO_VIBES: Array<{ id: SunoVibeId; label: string }> = [
  { id: 'auto', label: 'Auto Match' },
  { id: 'cyberpunk', label: 'Cyberpunk Chrome' },
  { id: 'club', label: 'Club Anthem' },
  { id: 'lofi', label: 'Lo-Fi Chill' },
  { id: 'cinematic', label: 'Cinematic Score' },
  { id: 'afrofusion', label: 'Afro-Fusion' },
  { id: 'indie', label: 'Indie Groove' },
];

function triggerBinaryDownload(bytes: Uint8Array, filename: string, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportView({ currentPattern, onImportPattern }: ExportViewProps) {
  const [exportBars, setExportBars] = useState<1 | 2 | 4>(2);
  const [exportArrangement, setExportArrangement] = useState(false);
  const [wavQuality, setWavQuality] = useState<'studio24' | 'standard16'>('studio24');
  const [isRenderingWav, setIsRenderingWav] = useState(false);
  const [isRenderingSunoWav, setIsRenderingSunoWav] = useState(false);
  const [wavError, setWavError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const arrangementBars = getArrangementTotalBars(
    currentPattern.arrangement && currentPattern.arrangement.length > 0
      ? currentPattern.arrangement
      : DEFAULT_ARRANGEMENT
  );
  const bitDepth: WavBitDepth = wavQuality === 'studio24' ? 24 : 16;
  const sampleRate: WavSampleRate = wavQuality === 'studio24' ? 48000 : 44100;

  const [sunoInstrumental, setSunoInstrumental] = useState(true);
  const [sunoVibe, setSunoVibe] = useState<SunoVibeId>('auto');
  const [sunoTitle, setSunoTitle] = useState('');

  const [importInput, setImportInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const patternCode = encodePatternCode(currentPattern);
  const safeSlug =
    currentPattern.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cadence-rhythm';

  const sunoPackage = useMemo(
    () =>
      buildSunoExport(currentPattern, {
        instrumental: sunoInstrumental,
        vibe: sunoVibe,
        songTitle: sunoTitle || currentPattern.name,
      }),
    [currentPattern, sunoInstrumental, sunoVibe, sunoTitle]
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback gracefully when clipboard permissions are restricted
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleDownloadMidi = () => {
    const midiBytes = buildMidiFileBytes(currentPattern, exportBars);
    triggerBinaryDownload(
      midiBytes,
      `${safeSlug}-${currentPattern.bpm}bpm-${exportBars}bars.mid`,
      'audio/midi'
    );
  };

  const handleDownloadWav = async () => {
    setIsRenderingWav(true);
    setWavError(null);
    try {
      const wavBytes = await renderPatternToWav(currentPattern, {
        bars: exportBars,
        bitDepth,
        sampleRate,
        useArrangement: exportArrangement,
      });
      const qualityTag = wavQuality === 'studio24' ? '24bit-48k' : '16bit-44k';
      const scopeTag = exportArrangement
        ? `full-song-${arrangementBars}bars`
        : `${exportBars}bars`;
      triggerBinaryDownload(
        wavBytes,
        `${safeSlug}-${currentPattern.bpm}bpm-${scopeTag}-${qualityTag}.wav`,
        'audio/wav'
      );
    } catch {
      setWavError('Unable to render audio in this browser environment.');
    } finally {
      setIsRenderingWav(false);
    }
  };

  const handleDownloadSunoSeedWav = async () => {
    setIsRenderingSunoWav(true);
    setWavError(null);
    try {
      const bars = sunoPackage.recommendedWavBars;
      const wavBytes = await renderPatternToWav(currentPattern, {
        bars,
        bitDepth: 16,
        sampleRate: 44100,
      });
      triggerBinaryDownload(
        wavBytes,
        `${safeSlug}-suno-seed-${currentPattern.bpm}bpm-${bars}bars.wav`,
        'audio/wav'
      );
    } catch {
      setWavError('Unable to render Suno audio seed in this browser environment.');
    } finally {
      setIsRenderingSunoWav(false);
    }
  };

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);
    const result = decodePatternCode(importInput);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    onImportPattern(result.pattern);
    setImportSuccess(
      `Loaded "${result.pattern.name}" (${result.pattern.bpm} BPM, ${result.pattern.timeSignature}).`
    );
    setImportInput('');
  };

  const activeKitLabel = KIT_LABEL_MAP[currentPattern.kit] ?? currentPattern.kit;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight prism-chrome-text">
          Export &amp; Suno Studio Bridge
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Export "{currentPattern.name}" directly to Suno AI Custom Mode, DAW MIDI clips, stereo WAV loops, or shareable pattern codes.
        </p>
      </div>

      {/* Featured Export to Suno Suite */}
      <section
        aria-label="Export to Suno"
        data-testid="suno-export-section"
        className="chrome-panel rounded-xl overflow-hidden border border-cyan-400/35"
      >
        <div className="px-6 py-5 border-b border-slate-400/15 bg-[#0B0F1A]/85 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg neon-shift-btn flex items-center justify-center shrink-0 mt-0.5">
              <Radio className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold chrome-text">
                Export to Suno
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Auto-built Custom Mode Style Prompt, meta-tag song arrangement, and {sunoPackage.recommendedWavBars}-bar WAV audio seed for Suno Upload / Cover / Extend.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Suno vocal mode"
              className="inline-flex items-center p-0.5 chrome-well rounded-md"
            >
              <button
                type="button"
                aria-pressed={sunoInstrumental}
                onClick={() => setSunoInstrumental(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-all whitespace-nowrap ${
                  sunoInstrumental
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Instrumental
              </button>
              <button
                type="button"
                aria-pressed={!sunoInstrumental}
                onClick={() => setSunoInstrumental(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-all whitespace-nowrap ${
                  !sunoInstrumental
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                With Vocals
              </button>
            </div>

            <a
              href="https://suno.com/create"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-cyan-200 hover:text-white chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <span>Open Suno</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="p-6 flex flex-col gap-5">
          {/* Vibe Twist & Custom Title */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4 flex flex-col gap-1.5">
              <label htmlFor="suno-title-input" className="text-xs font-semibold text-slate-300">
                Suno Track Title
              </label>
              <input
                id="suno-title-input"
                type="text"
                maxLength={60}
                value={sunoTitle}
                onChange={(e) => setSunoTitle(e.target.value)}
                placeholder={currentPattern.name}
                className="h-9 px-3 text-xs bg-[#090C15] border border-slate-400/25 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
            </div>

            <div className="lg:col-span-8 flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-300">
                Production Vibe Direction
              </span>
              <div
                role="group"
                aria-label="Suno production vibe"
                className="flex flex-wrap gap-1.5"
              >
                {SUNO_VIBES.map((v) => {
                  const active = sunoVibe === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSunoVibe(v.id)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                        active
                          ? 'neon-active-surface'
                          : 'chrome-btn text-slate-300 hover:text-slate-100'
                      }`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Generated Style Prompt + Arrangement Meta-Tags */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="suno-style-prompt"
                  className="text-xs font-semibold text-slate-200"
                >
                  Style of Music Prompt
                </label>
                <span className="font-mono tabular-nums text-[11px] text-emerald-300">
                  {sunoPackage.stylePrompt.length} / 200 chars
                </span>
              </div>
              <textarea
                id="suno-style-prompt"
                data-testid="suno-style-prompt"
                readOnly
                rows={4}
                value={sunoPackage.stylePrompt}
                className="w-full p-3 font-mono text-xs chrome-well rounded-lg text-cyan-100 leading-relaxed resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 truncate">
                  Active voices: {sunoPackage.detectedInstruments.slice(0, 4).join(', ')}
                  {sunoPackage.detectedInstruments.length > 4
                    ? ` +${sunoPackage.detectedInstruments.length - 4}`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('suno-style', sunoPackage.stylePrompt)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-100 chrome-btn rounded-md whitespace-nowrap"
                >
                  {copiedKey === 'suno-style' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Copied Style</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                      <span>Copy Style</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="suno-structure-box"
                  className="text-xs font-semibold text-slate-200"
                >
                  Custom Mode Lyrics &amp; Arrangement Meta-Tags
                </label>
                <button
                  type="button"
                  onClick={() => copyText('suno-lyrics', sunoPackage.lyricsAndStructure)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-100"
                >
                  {copiedKey === 'suno-lyrics' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Copied Tags</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Meta-Tags</span>
                    </>
                  )}
                </button>
              </div>
              <textarea
                id="suno-structure-box"
                data-testid="suno-structure-box"
                readOnly
                rows={7}
                value={sunoPackage.lyricsAndStructure}
                className="w-full p-3 font-mono text-xs chrome-well rounded-lg text-slate-200 leading-relaxed resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
            </div>
          </div>

          {/* Primary Suno Action Bar */}
          <div className="pt-4 border-t border-slate-400/15 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              Tip: Upload the {sunoPackage.recommendedWavBars}-bar WAV seed into Suno Audio Upload / Cover, then paste the Style Prompt and Meta-Tags.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSunoSeedWav}
                disabled={isRenderingSunoWav}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-slate-100 chrome-btn disabled:opacity-50 rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Download className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                <span>
                  {isRenderingSunoWav
                    ? 'Rendering Suno Seed...'
                    : `Download Suno WAV Seed (${sunoPackage.recommendedWavBars} Bars)`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => copyText('suno-full', sunoPackage.fullBrief)}
                className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                {copiedKey === 'suno-full' ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Copied Full Suno Brief</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy Full Suno Brief</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Loop Length Selector + DAW File Exports */}
      <section
        aria-label="Audio and MIDI export"
        className="chrome-panel rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-400/15 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold chrome-text">
              DAW Mastering &amp; File Export (MIDI &amp; 24-bit WAV)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
              {currentPattern.bpm} BPM · {currentPattern.timeSignature} · {formatKeyScaleLabel(currentPattern.musicalKey, currentPattern.scale)} · {currentPattern.swing}% swing · {activeKitLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Export audio quality"
              className="flex items-center gap-1 p-1 chrome-well rounded-lg"
            >
              <button
                type="button"
                aria-pressed={wavQuality === 'studio24'}
                onClick={() => setWavQuality('studio24')}
                className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded transition-all whitespace-nowrap ${
                  wavQuality === 'studio24'
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                24-bit / 48 kHz
              </button>
              <button
                type="button"
                aria-pressed={wavQuality === 'standard16'}
                onClick={() => setWavQuality('standard16')}
                className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded transition-all whitespace-nowrap ${
                  wavQuality === 'standard16'
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                16-bit / 44.1 kHz
              </button>
            </div>

            <div
              role="group"
              aria-label="Export loop length or full arrangement"
              className="flex items-center gap-1 p-1 chrome-well rounded-lg"
            >
              {([1, 2, 4] as const).map((bars) => (
                <button
                  key={bars}
                  type="button"
                  aria-pressed={!exportArrangement && exportBars === bars}
                  onClick={() => {
                    setExportArrangement(false);
                    setExportBars(bars);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    !exportArrangement && exportBars === bars
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {bars} {bars === 1 ? 'Bar' : 'Bars'}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={exportArrangement}
                onClick={() => setExportArrangement(true)}
                className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  exportArrangement
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Full Song ({arrangementBars} Bars)
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-400/15">
          {/* MIDI Export Column */}
          <div className="p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 text-slate-100">
                <FileMusic className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold">Multi-Channel MIDI (.mid)</h3>
              </div>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                Drums routed to GM Channel 10 and pitched instruments mapped to melodic MIDI channels in {formatKeyScaleLabel(currentPattern.musicalKey, currentPattern.scale)}, with swing, polymeters, and ratchets.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadMidi}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-100 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Download className="w-4 h-4 text-cyan-300" aria-hidden="true" />
              <span>
                Download MIDI ({exportBars} {exportBars === 1 ? 'Bar' : 'Bars'})
              </span>
            </button>
          </div>

          {/* WAV Export Column */}
          <div className="p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 text-slate-100">
                <FileAudio className="w-4 h-4 text-fuchsia-300" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold">
                  Studio Master Audio ({bitDepth}-bit / {sampleRate === 48000 ? '48' : '44.1'} kHz WAV)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                Offline stereo mastering bounce including all channel mixer pan/tune/tone/send settings, 8-band EQ, stereo width, tape delay, and convolution reverb.
              </p>
              {wavError && (
                <p role="alert" className="text-xs text-rose-400 mt-2">
                  {wavError}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleDownloadWav}
              disabled={isRenderingWav}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-100 chrome-btn disabled:opacity-50 rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Download className="w-4 h-4 text-fuchsia-300" aria-hidden="true" />
              <span>
                {isRenderingWav
                  ? 'Rendering Studio Master...'
                  : exportArrangement
                    ? `Bounce Full Song (${arrangementBars} Bars · ${bitDepth}-bit)`
                    : `Download WAV (${exportBars} ${exportBars === 1 ? 'Bar' : 'Bars'} · ${bitDepth}-bit)`}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Portable Pattern Code Share & Import */}
      <section
        aria-label="Pattern code sharing and import"
        className="chrome-panel rounded-xl p-6 grid grid-cols-1 lg:grid-cols-2 gap-8"
      >
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="font-display text-base font-semibold chrome-text">
              Shareable Pattern Code
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Copy this compact string to share your exact rhythm, BPM, swing, custom instruments, FX, and drum kit.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={patternCode}
              aria-label="Current pattern code"
              data-testid="current-pattern-code"
              className="flex-1 h-10 px-3 font-mono text-xs chrome-well rounded-md text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
            <button
              type="button"
              onClick={() => copyText('cad1', patternCode)}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              {copiedKey === 'cad1' ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
        </div>

        <form onSubmit={handleImportSubmit} className="flex flex-col gap-3">
          <div>
            <label
              htmlFor="import-code-input"
              className="font-display text-base font-semibold chrome-text block"
            >
              Import Pattern Code
            </label>
            <p className="text-xs text-slate-400 mt-0.5">
              Paste a CAD1-... code below to load it directly into the sequencer.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="import-code-input"
              type="text"
              value={importInput}
              onChange={(e) => {
                setImportInput(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder="CAD1-eyJ2IjoxLC4uLn0"
              className="flex-1 h-10 px-3 font-mono text-xs bg-[#0B0F1A] border border-slate-400/25 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold text-slate-100 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              <span>Import Code</span>
            </button>
          </div>

          {importError && (
            <p role="alert" className="text-xs font-medium text-rose-400">
              {importError}
            </p>
          )}
          {importSuccess && (
            <p role="status" className="text-xs font-medium text-emerald-300">
              {importSuccess}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}

import { FormEvent, useMemo, useState } from 'react';
import {
  Cable,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Play,
  Radio,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ExternalMidiConfig,
  MidiOutputDeviceInfo,
  RhythmPattern,
  TrackId,
} from '../engine/types';
import {
  buildAiPlatformPrompts,
  buildExternalSessionManifest,
  buildSonicPiCode,
  buildStrudelCode,
  validateWebhookUrl,
} from '../engine/externalTools';
import { getTrackDisplayMeta } from '../engine/instrumentLibrary';
import { renderTrackStemToWav } from '../engine/audioEngine';
import { buildMidiFileBytes } from '../engine/exporters';

interface IntegrationsViewProps {
  currentPattern: RhythmPattern;
  midiSupported: boolean;
  midiConnected: boolean;
  midiOutputs: MidiOutputDeviceInfo[];
  midiConfig: ExternalMidiConfig;
  midiError: string | null;
  onConnectMidi: () => void;
  onMidiConfigChange: (next: ExternalMidiConfig) => void;
  onTestMidiNote: () => void;
  onOpenSunoExport: () => void;
}

function downloadBlob(bytes: Uint8Array | string, filename: string, mimeType: string) {
  let blobPart: BlobPart;
  if (typeof bytes === 'string') {
    blobPart = bytes;
  } else {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    blobPart = copy;
  }
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function IntegrationsView({
  currentPattern,
  midiSupported,
  midiConnected,
  midiOutputs,
  midiConfig,
  midiError,
  onConnectMidi,
  onMidiConfigChange,
  onTestMidiNote,
  onOpenSunoExport,
}: IntegrationsViewProps) {
  const [liveCodeTarget, setLiveCodeTarget] = useState<'strudel' | 'sonicpi'>('strudel');
  const [stemBars, setStemBars] = useState<2 | 4>(2);
  const [stemQuality, setStemQuality] = useState<'studio24' | 'standard16'>('studio24');
  const [renderingStemId, setRenderingStemId] = useState<TrackId | 'all' | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSending, setWebhookSending] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const safeSlug =
    currentPattern.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cadence-rhythm';

  const strudelCode = useMemo(() => buildStrudelCode(currentPattern), [currentPattern]);
  const sonicPiCode = useMemo(() => buildSonicPiCode(currentPattern), [currentPattern]);
  const aiPrompts = useMemo(() => buildAiPlatformPrompts(currentPattern), [currentPattern]);
  const sessionManifest = useMemo(
    () => buildExternalSessionManifest(currentPattern),
    [currentPattern]
  );

  const activeTracks = useMemo(
    () =>
      currentPattern.tracks.filter((tr) =>
        tr.steps.slice(0, tr.length || tr.steps.length).some((v) => v > 0)
      ),
    [currentPattern.tracks]
  );

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Ignore clipboard permission errors in sandboxed iframes
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleDownloadStem = async (trackId: TrackId, label: string) => {
    setRenderingStemId(trackId);
    try {
      const bitDepth = stemQuality === 'studio24' ? 24 : 16;
      const sampleRate = stemQuality === 'studio24' ? 48000 : 44100;
      const wav = await renderTrackStemToWav(currentPattern, trackId, {
        bars: stemBars,
        bitDepth,
        sampleRate,
      });
      const cleanLabel = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const qTag = stemQuality === 'studio24' ? '24bit-48k' : '16bit-44k';
      downloadBlob(
        wav,
        `${safeSlug}-stem-${cleanLabel}-${currentPattern.bpm}bpm-${stemBars}bars-${qTag}.wav`,
        'audio/wav'
      );
    } finally {
      setRenderingStemId(null);
    }
  };

  const handleDownloadAllStems = async () => {
    if (activeTracks.length === 0) return;
    setRenderingStemId('all');
    try {
      const bitDepth = stemQuality === 'studio24' ? 24 : 16;
      const sampleRate = stemQuality === 'studio24' ? 48000 : 44100;
      const qTag = stemQuality === 'studio24' ? '24bit-48k' : '16bit-44k';
      for (const tr of activeTracks) {
        const display = getTrackDisplayMeta(tr);
        const wav = await renderTrackStemToWav(currentPattern, tr.id, {
          bars: stemBars,
          bitDepth,
          sampleRate,
        });
        const cleanLabel = display.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        downloadBlob(
          wav,
          `${safeSlug}-stem-${cleanLabel}-${currentPattern.bpm}bpm-${stemBars}bars-${qTag}.wav`,
          'audio/wav'
        );
      }
    } finally {
      setRenderingStemId(null);
    }
  };

  const handleDownloadManifest = () => {
    downloadBlob(
      JSON.stringify(sessionManifest, null, 2),
      `${safeSlug}-daw-osc-session.json`,
      'application/json'
    );
  };

  const handleDownloadDawMidi = () => {
    const midi = buildMidiFileBytes(currentPattern, stemBars);
    downloadBlob(midi, `${safeSlug}-${currentPattern.bpm}bpm-${stemBars}bars.mid`, 'audio/midi');
  };

  const handleWebhookPush = async (e: FormEvent) => {
    e.preventDefault();
    setWebhookStatus(null);
    const check = validateWebhookUrl(webhookUrl);
    if (!check.ok) {
      setWebhookStatus({ ok: false, message: check.error });
      return;
    }

    setWebhookSending(true);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 7000);
      const res = await fetch(check.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sessionManifest),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) {
        setWebhookStatus({
          ok: false,
          message: `Endpoint responded with HTTP ${res.status}. Verify CORS and webhook listener.`,
        });
      } else {
        setWebhookStatus({
          ok: true,
          message: `Pushed "${currentPattern.name}" session payload (HTTP ${res.status}).`,
        });
      }
    } catch {
      setWebhookStatus({
        ok: false,
        message: 'Could not reach webhook endpoint (check CORS policy or local server availability).',
      });
    } finally {
      setWebhookSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight prism-chrome-text">
          External Tool Integrations
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Connect "{currentPattern.name}" to hardware synths via Web MIDI, export isolated DAW stems, live-code in Strudel or Sonic Pi, or sync with AI music and OSC tools.
        </p>
      </div>

      {/* 1. Live Web MIDI Out & Clock Sync */}
      <section
        aria-label="Live Web MIDI output"
        data-testid="web-midi-section"
        className="chrome-panel rounded-xl overflow-hidden border border-cyan-400/30"
      >
        <div className="px-6 py-4 border-b border-slate-400/15 bg-[#0B0F1A]/85 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg neon-shift-btn flex items-center justify-center shrink-0">
              <Cable className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold chrome-text">
                Live Web MIDI Out &amp; Clock Sync
              </h2>
              <p className="text-xs text-slate-400">
                Drive Ableton Live, FL Studio, Logic Pro, or external hardware drum machines directly from Cadence.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onConnectMidi}
            className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <Cable className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{midiConnected ? 'Rescan MIDI Ports' : 'Connect Web MIDI'}</span>
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5 flex flex-col gap-1.5">
              <label htmlFor="midi-output-select" className="text-xs font-semibold text-slate-300">
                Target MIDI Output Port
              </label>
              <select
                id="midi-output-select"
                value={midiConfig.outputId}
                disabled={midiOutputs.length === 0}
                onChange={(e) =>
                  onMidiConfigChange({
                    ...midiConfig,
                    outputId: e.target.value,
                    enabled: Boolean(e.target.value),
                  })
                }
                className="h-9 px-3 text-xs bg-[#090C15] border border-slate-400/25 rounded-md text-slate-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {midiOutputs.length === 0 ? (
                  <option value="">
                    {midiConnected
                      ? 'No MIDI outputs detected (enable IAC Driver or loopMIDI)'
                      : 'Click Connect Web MIDI to scan ports'}
                  </option>
                ) : (
                  midiOutputs.map((out) => (
                    <option key={out.id} value={out.id} className="bg-[#0B0F1A]">
                      {out.name} ({out.manufacturer})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="md:col-span-3 flex flex-col gap-1.5">
              <label htmlFor="midi-channel-select" className="text-xs font-semibold text-slate-300">
                MIDI Channel
              </label>
              <select
                id="midi-channel-select"
                value={midiConfig.channel}
                onChange={(e) =>
                  onMidiConfigChange({ ...midiConfig, channel: Number(e.target.value) })
                }
                className="h-9 px-3 text-xs bg-[#090C15] border border-slate-400/25 rounded-md text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                  <option key={ch} value={ch} className="bg-[#0B0F1A]">
                    Channel {ch}
                    {ch === 10 ? ' (GM Drums)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={midiConfig.enabled}
                disabled={!midiConfig.outputId}
                onClick={() =>
                  onMidiConfigChange({ ...midiConfig, enabled: !midiConfig.enabled })
                }
                className={`h-9 px-3 text-xs font-medium rounded-md transition-all whitespace-nowrap disabled:opacity-45 ${
                  midiConfig.enabled && midiConfig.outputId
                    ? 'neon-active-surface'
                    : 'chrome-btn text-slate-300'
                }`}
              >
                {midiConfig.enabled && midiConfig.outputId ? 'MIDI Out ON' : 'MIDI Out OFF'}
              </button>

              <button
                type="button"
                aria-pressed={midiConfig.sendClock}
                disabled={!midiConfig.outputId}
                onClick={() =>
                  onMidiConfigChange({ ...midiConfig, sendClock: !midiConfig.sendClock })
                }
                className={`h-9 px-3 text-xs font-medium rounded-md transition-all whitespace-nowrap disabled:opacity-45 ${
                  midiConfig.sendClock && midiConfig.outputId
                    ? 'neon-active-surface'
                    : 'chrome-btn text-slate-300'
                }`}
              >
                Clock Sync
              </button>

              <button
                type="button"
                disabled={!midiConfig.outputId}
                onClick={onTestMidiNote}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-cyan-200 chrome-btn disabled:opacity-45 rounded-md whitespace-nowrap"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>Test Note</span>
              </button>
            </div>
          </div>

          {midiError && (
            <p role="alert" className="text-xs text-amber-300">
              {midiError}
            </p>
          )}

          <p className="text-xs text-slate-400">
            {midiSupported
              ? 'Routing tip: On macOS enable IAC Driver in Audio MIDI Setup; on Windows run loopMIDI to route Cadence straight into Ableton Live, FL Studio, or Logic Pro.'
              : 'Web MIDI is not supported in this browser engine; use Standard MIDI (.mid) or DAW Stems below to import directly into your DAW.'}
          </p>
        </div>
      </section>

      {/* 2. DAW Track Stems + Live-Coding Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Isolated DAW Track Stem Exporter */}
        <section
          aria-label="DAW isolated track stems"
          data-testid="daw-stems-section"
          className="lg:col-span-6 chrome-panel rounded-xl p-6 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-display text-base font-semibold chrome-text">
                  DAW Isolated Stem Exporter
                </h2>
                <p className="text-xs text-slate-400">
                  Render per-track {stemQuality === 'studio24' ? '24-bit / 48 kHz' : '16-bit / 44.1 kHz'} stereo WAV stems with channel mix, EQ &amp; FX for Ableton, Logic, Pro Tools, or FL Studio.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Stem audio quality"
                className="flex items-center gap-0.5 p-0.5 chrome-well rounded-md"
              >
                <button
                  type="button"
                  aria-pressed={stemQuality === 'studio24'}
                  onClick={() => setStemQuality('studio24')}
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-all ${
                    stemQuality === 'studio24' ? 'neon-active-surface' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  24b/48k
                </button>
                <button
                  type="button"
                  aria-pressed={stemQuality === 'standard16'}
                  onClick={() => setStemQuality('standard16')}
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-all ${
                    stemQuality === 'standard16' ? 'neon-active-surface' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  16b/44k
                </button>
              </div>

              <div
                role="group"
                aria-label="Stem export length"
                className="flex items-center gap-1 p-0.5 chrome-well rounded-md"
              >
                {([2, 4] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={stemBars === b}
                    onClick={() => setStemBars(b)}
                    className={`px-2.5 py-1 text-xs font-mono rounded transition-all ${
                      stemBars === b ? 'neon-active-surface' : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {b} Bars
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeTracks.map((tr) => {
              const display = getTrackDisplayMeta(tr);
              const busy = renderingStemId === tr.id || renderingStemId === 'all';
              return (
                <button
                  key={tr.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleDownloadStem(tr.id, display.name)}
                  className="px-3 py-2.5 chrome-btn rounded-lg flex items-center justify-between gap-2 text-left disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-emerald-300">
                        {display.shortName}
                      </span>
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {display.name}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      MIDI {display.midiNote} · {tr.length} steps
                    </span>
                  </div>
                  <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-400/15 flex flex-wrap gap-2 mt-auto">
            <button
              type="button"
              disabled={renderingStemId !== null || activeTracks.length === 0}
              onClick={handleDownloadAllStems}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white neon-shift-btn disabled:opacity-50 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {renderingStemId === 'all'
                  ? 'Rendering Stems...'
                  : `Bounce All ${activeTracks.length} Stems`}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDawMidi}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-100 chrome-btn rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
              <span>Export DAW MIDI ({stemBars} Bars)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadManifest}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-100 chrome-btn rounded-md whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-fuchsia-300" aria-hidden="true" />
              <span>Session JSON</span>
            </button>
          </div>
        </section>

        {/* Live-Coding Bridge: Strudel & Sonic Pi */}
        <section
          aria-label="Live coding code export"
          data-testid="live-coding-section"
          className="lg:col-span-6 chrome-panel rounded-xl p-6 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-display text-base font-semibold chrome-text">
                  Live-Coding Bridge (Strudel &amp; Sonic Pi)
                </h2>
                <p className="text-xs text-slate-400">
                  Runnable rhythm notation synced to {currentPattern.bpm} BPM and polymetric lengths.
                </p>
              </div>
            </div>

            <div
              role="group"
              aria-label="Live coding target language"
              className="flex items-center gap-1 p-0.5 chrome-well rounded-md"
            >
              <button
                type="button"
                aria-pressed={liveCodeTarget === 'strudel'}
                onClick={() => setLiveCodeTarget('strudel')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-all ${
                  liveCodeTarget === 'strudel'
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Strudel
              </button>
              <button
                type="button"
                aria-pressed={liveCodeTarget === 'sonicpi'}
                onClick={() => setLiveCodeTarget('sonicpi')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-all ${
                  liveCodeTarget === 'sonicpi'
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Sonic Pi
              </button>
            </div>
          </div>

          <textarea
            readOnly
            rows={10}
            aria-label={liveCodeTarget === 'strudel' ? 'Strudel live-coding script' : 'Sonic Pi Ruby script'}
            data-testid="live-coding-textarea"
            value={liveCodeTarget === 'strudel' ? strudelCode : sonicPiCode}
            className="w-full flex-1 p-3 font-mono text-xs chrome-well rounded-lg text-cyan-100 leading-relaxed resize-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              href="https://strudel.cc"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-cyan-200 hover:text-white chrome-btn rounded-md whitespace-nowrap"
            >
              <span>Open Strudel</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() =>
                copyText(
                  'live-code',
                  liveCodeTarget === 'strudel' ? strudelCode : sonicPiCode
                )
              }
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap"
            >
              {copiedKey === 'live-code' ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copied Script</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Copy {liveCodeTarget === 'strudel' ? 'Strudel' : 'Sonic Pi'} Code
                  </span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* 3. AI Music Platforms + OSC / Webhook Push */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* AI Music Studios Bridge */}
        <section
          aria-label="AI music studio platforms"
          className="lg:col-span-6 chrome-panel rounded-xl p-6 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-fuchsia-300 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold chrome-text">
                AI Music Studio Bridges
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenSunoExport}
              className="px-3 py-1.5 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap"
            >
              Open Suno Bridge
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Udio Style Tags</span>
              <div className="flex items-center gap-2">
                <a
                  href="https://www.udio.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                >
                  <span>Udio</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => copyText('udio', aiPrompts.udioTags)}
                  className="text-[11px] font-medium text-slate-200 hover:text-cyan-200"
                >
                  {copiedKey === 'udio' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <p className="p-2.5 chrome-well rounded-md font-mono text-xs text-slate-200">
              {aiPrompts.udioTags}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Riffusion / BandLab Prompt</span>
              <div className="flex items-center gap-2">
                <a
                  href="https://www.riffusion.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                >
                  <span>Riffusion</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => copyText('riffusion', aiPrompts.riffusionPrompt)}
                  className="text-[11px] font-medium text-slate-200 hover:text-cyan-200"
                >
                  {copiedKey === 'riffusion' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <p className="p-2.5 chrome-well rounded-md font-mono text-xs text-slate-200">
              {aiPrompts.riffusionPrompt}
            </p>
          </div>
        </section>

        {/* OSC & Webhook API Push */}
        <section
          aria-label="OSC and webhook integration"
          className="lg:col-span-6 chrome-panel rounded-xl p-6 flex flex-col gap-4"
        >
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold chrome-text">
                OSC &amp; Webhook Sync (TouchDesigner / Max / API)
              </h2>
              <p className="text-xs text-slate-400">
                Push the live JSON session &amp; OSC address bundle directly to an external HTTP listener.
              </p>
            </div>
          </div>

          <form onSubmit={handleWebhookPush} className="flex flex-col gap-2.5">
            <label htmlFor="webhook-url-input" className="text-xs font-semibold text-slate-300">
              Target Webhook Endpoint URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="webhook-url-input"
                type="text"
                value={webhookUrl}
                onChange={(e) => {
                  setWebhookUrl(e.target.value);
                  if (webhookStatus) setWebhookStatus(null);
                }}
                placeholder="http://localhost:8080/cadence-osc"
                className="flex-1 h-9 px-3 font-mono text-xs bg-[#090C15] border border-slate-400/25 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
              <button
                type="submit"
                disabled={webhookSending}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-slate-100 chrome-btn disabled:opacity-50 rounded-md whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                <span>{webhookSending ? 'Sending...' : 'Push Payload'}</span>
              </button>
            </div>

            {webhookStatus && (
              <p
                role={webhookStatus.ok ? 'status' : 'alert'}
                className={`text-xs font-medium ${
                  webhookStatus.ok ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {webhookStatus.message}
              </p>
            )}
          </form>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                OSC Bundle Preview ({sessionManifest.oscMessages.length} addresses)
              </span>
              <button
                type="button"
                onClick={() => copyText('osc-json', JSON.stringify(sessionManifest, null, 2))}
                className="text-[11px] font-medium text-cyan-300 hover:text-cyan-100"
              >
                {copiedKey === 'osc-json' ? 'Copied JSON' : 'Copy JSON'}
              </button>
            </div>
            <pre className="p-2.5 chrome-well rounded-md font-mono text-[11px] text-slate-300 max-h-28 overflow-y-auto">
              {JSON.stringify(sessionManifest.oscMessages.slice(0, 4), null, 2)}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}

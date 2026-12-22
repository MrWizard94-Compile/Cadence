import {
  BookmarkPlus,
  Cpu,
  Dices,
  GitBranch,
  Loader2,
  Minus,
  Play,
  Plus,
  Radio,
  Repeat2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Volume1,
} from 'lucide-react';
import {
  DrumKitId,
  MusicalKeyRoot,
  MusicalScaleId,
  PhraseMode,
  TimeSignatureId,
  VariationBank,
} from '../engine/types';
import { DRUM_KITS } from '../engine/rhythmEngine';
import { MUSICAL_KEYS, MUSICAL_SCALES } from '../engine/musicTheory';

interface TransportBarProps {
  patternName: string;
  isPlaying: boolean;
  bpm: number;
  timeSignature: TimeSignatureId;
  kit: DrumKitId;
  musicalKey: MusicalKeyRoot;
  scale: MusicalScaleId;
  metronomeEnabled: boolean;
  autoFillEnabled: boolean;
  editingBank: VariationBank;
  playingBank: VariationBank;
  phraseMode: PhraseMode;
  canUndo: boolean;
  aiEnabled: boolean;
  aiBusyMode: 'generate' | 'surprise' | null;
  onTogglePlay: () => void;
  onBpmChange: (bpm: number) => void;
  onTapTempo: () => void;
  onTimeSignatureChange: (ts: TimeSignatureId) => void;
  onKitChange: (kit: DrumKitId) => void;
  onMusicalKeyChange: (key: MusicalKeyRoot) => void;
  onScaleChange: (scale: MusicalScaleId) => void;
  onToggleMetronome: () => void;
  onToggleAutoFill: () => void;
  onSelectBank: (bank: VariationBank) => void;
  onSpinBankB: () => void;
  onPhraseModeChange: (mode: PhraseMode) => void;
  onToggleAi: () => void;
  onRandomize: () => void;
  onSurpriseAll: () => void;
  onMutate: () => void;
  onUndo: () => void;
  onClearAll: () => void;
  onOpenSave: () => void;
  onOpenSunoExport: () => void;
}

const TIME_SIG_OPTIONS: TimeSignatureId[] = [
  '4/4',
  '3/4',
  '6/8',
  '5/4',
  '7/8',
  '9/8',
  '11/8',
  '12/8',
];

const PHRASE_OPTIONS: Array<{ id: PhraseMode; label: string }> = [
  { id: 'loopA', label: 'Loop A' },
  { id: 'loopB', label: 'Loop B' },
  { id: 'ab', label: 'A → B (2 Bars)' },
  { id: 'aaab', label: 'A·A·A·B (4 Bars)' },
  { id: 'song', label: 'Song Arranger' },
];

export function TransportBar({
  patternName,
  isPlaying,
  bpm,
  timeSignature,
  kit,
  musicalKey,
  scale,
  metronomeEnabled,
  autoFillEnabled,
  editingBank,
  playingBank,
  phraseMode,
  canUndo,
  aiEnabled,
  aiBusyMode,
  onTogglePlay,
  onBpmChange,
  onTapTempo,
  onTimeSignatureChange,
  onKitChange,
  onMusicalKeyChange,
  onScaleChange,
  onToggleMetronome,
  onToggleAutoFill,
  onSelectBank,
  onSpinBankB,
  onPhraseModeChange,
  onToggleAi,
  onRandomize,
  onSurpriseAll,
  onMutate,
  onUndo,
  onClearAll,
  onOpenSave,
  onOpenSunoExport,
}: TransportBarProps) {
  const isBusy = aiBusyMode !== null;
  return (
    <section
      aria-label="Transport and pattern controls"
      className="chrome-panel rounded-xl px-3.5 sm:px-5 py-3 flex flex-col gap-2.5"
    >
      {/* Row 1: Playback, Tempo, Meter, Kit, Click & Auto-Fill */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-pressed={isPlaying}
            className={`inline-flex items-center justify-center gap-2 min-w-[88px] sm:min-w-[96px] h-10 px-3.5 rounded-md text-sm font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
              isPlaying
                ? 'neon-shift-btn text-white'
                : 'chrome-btn text-slate-50 hover:text-cyan-200'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current text-cyan-300" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          {/* Tempo Readout & Stepper */}
          <div className="flex items-center gap-1 rounded-md px-1.5 h-10 chrome-well">
            <button
              type="button"
              onClick={() => onBpmChange(Math.max(50, bpm - 1))}
              aria-label="Decrease tempo by 1 BPM"
              className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-300 hover:bg-slate-700/60 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <div className="flex items-baseline gap-1 px-1 min-w-[64px] justify-center">
              <span
                data-testid="bpm-display"
                className="font-mono tabular-nums text-sm font-semibold text-cyan-200"
              >
                {bpm}
              </span>
              <span className="font-mono text-[11px] text-slate-400">BPM</span>
            </div>
            <button
              type="button"
              onClick={() => onBpmChange(Math.min(200, bpm + 1))}
              aria-label="Increase tempo by 1 BPM"
              className="w-7 h-7 inline-flex items-center justify-center rounded text-slate-300 hover:bg-slate-700/60 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <input
            type="range"
            min={50}
            max={200}
            value={bpm}
            aria-label="Tempo in BPM"
            onChange={(e) => onBpmChange(Number(e.target.value))}
            className="studio-slider w-20 xl:w-24 hidden xl:block"
          />

          <button
            type="button"
            onClick={onTapTempo}
            className="h-10 px-2.5 sm:px-3 text-xs font-medium text-slate-200 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            Tap
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="meter-select" className="text-xs font-medium text-slate-400">
              Meter
            </label>
            <select
              id="meter-select"
              value={timeSignature}
              onChange={(e) => onTimeSignatureChange(e.target.value as TimeSignatureId)}
              className="h-10 px-2.5 text-xs font-mono font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 hover:border-cyan-400/50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {TIME_SIG_OPTIONS.map((sig) => (
                <option key={sig} value={sig} className="bg-[#0B0F1A] text-slate-100">
                  {sig}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="kit-select" className="text-xs font-medium text-slate-400">
              Kit
            </label>
            <select
              id="kit-select"
              value={kit}
              onChange={(e) => onKitChange(e.target.value as DrumKitId)}
              className="h-10 px-2.5 text-xs font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 hover:border-cyan-400/50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {DRUM_KITS.map((k) => (
                <option key={k.id} value={k.id} className="bg-[#0B0F1A] text-slate-100">
                  {k.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="key-select" className="text-xs font-medium text-slate-400">
              Key
            </label>
            <select
              id="key-select"
              value={musicalKey}
              onChange={(e) => onMusicalKeyChange(e.target.value as MusicalKeyRoot)}
              className="h-10 px-2 text-xs font-mono font-medium text-emerald-200 bg-[#0B0F1A] border border-slate-400/25 hover:border-cyan-400/50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {MUSICAL_KEYS.map((k) => (
                <option key={k} value={k} className="bg-[#0B0F1A] text-slate-100">
                  {k}
                </option>
              ))}
            </select>
            <select
              id="scale-select"
              aria-label="Musical scale"
              value={scale}
              onChange={(e) => onScaleChange(e.target.value as MusicalScaleId)}
              className="h-10 px-2 text-xs font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 hover:border-cyan-400/50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {MUSICAL_SCALES.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#0B0F1A] text-slate-100">
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleMetronome}
            aria-pressed={metronomeEnabled}
            aria-label="Toggle metronome click"
            className={`inline-flex items-center gap-1.5 h-10 px-2.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              metronomeEnabled
                ? 'neon-active-surface'
                : 'chrome-btn text-slate-300 hover:text-slate-100'
            }`}
          >
            <Volume1 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Click</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoFill}
            aria-pressed={autoFillEnabled}
            aria-label="Toggle automatic turnaround fills every second bar"
            title="Adds subtle turnaround fills on every second bar"
            className={`inline-flex items-center gap-1.5 h-10 px-2.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              autoFillEnabled
                ? 'neon-active-surface'
                : 'chrome-btn text-slate-300 hover:text-slate-100'
            }`}
          >
            <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>2-Bar Fill</span>
          </button>
        </div>
      </div>

      {/* Row 2: A/B Variation Banks + Phrase Chain | Generative & Library Actions */}
      <div className="pt-2.5 border-t border-slate-400/15 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Variation bank selector"
            className="inline-flex items-center p-0.5 chrome-well rounded-md h-9"
          >
            {(['A', 'B'] as VariationBank[]).map((bank) => {
              const isEditing = editingBank === bank;
              const isSounding = isPlaying && playingBank === bank;
              return (
                <button
                  key={bank}
                  type="button"
                  onClick={() => onSelectBank(bank)}
                  aria-pressed={isEditing}
                  aria-label={`Edit variation Bank ${bank}`}
                  className={`h-8 px-3 text-xs font-semibold rounded transition-all whitespace-nowrap flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isEditing
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span>Bank {bank}</span>
                  {isSounding && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#22d3ee]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onSpinBankB}
            title="Create a fresh turnaround variation in Bank B from Bank A"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <GitBranch className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            <span>Spin B</span>
          </button>

          <div className="flex items-center gap-1.5">
            <label htmlFor="phrase-select" className="text-xs font-medium text-slate-400">
              Phrase
            </label>
            <select
              id="phrase-select"
              value={phraseMode}
              onChange={(e) => onPhraseModeChange(e.target.value as PhraseMode)}
              className="h-9 px-2.5 text-xs font-medium text-slate-100 bg-[#0B0F1A] border border-slate-400/25 hover:border-cyan-400/50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {PHRASE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#0B0F1A] text-slate-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="ai-mode-toggle"
            onClick={onToggleAi}
            aria-pressed={aiEnabled}
            title={
              aiEnabled
                ? 'Flash-Lite AI composer active for Randomize & Surprise All (click to switch to local algorithm)'
                : 'Local algorithmic mode active (click to enable Flash-Lite AI composer)'
            }
            className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
              aiEnabled
                ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                : 'chrome-btn text-slate-400 hover:text-slate-100'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{aiEnabled ? 'AI On' : 'AI Off'}</span>
          </button>

          <button
            type="button"
            onClick={onRandomize}
            disabled={isBusy}
            title={
              aiEnabled
                ? 'Generate a fresh AI rhythm across unlocked tracks (R)'
                : 'Generate a new random rhythm across unlocked tracks (R)'
            }
            className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 text-xs font-semibold text-white neon-shift-btn disabled:opacity-65 rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {aiBusyMode === 'generate' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{aiBusyMode === 'generate' ? 'Generating…' : 'Randomize'}</span>
          </button>

          <button
            type="button"
            onClick={onSurpriseAll}
            disabled={isBusy}
            title={
              aiEnabled
                ? 'Let Flash-Lite AI invent a complete new kit, meter, tempo, key, FX, and A/B groove'
                : 'Randomize kit, meter, tempo, algorithm, style, FX, and A/B patterns together'
            }
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-semibold neon-active-surface disabled:opacity-65 rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {aiBusyMode === 'surprise' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" aria-hidden="true" />
            ) : (
              <Dices className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            )}
            <span>{aiBusyMode === 'surprise' ? 'Surprising…' : 'Surprise All'}</span>
          </button>

          <button
            type="button"
            onClick={onMutate}
            title="Slightly evolve unlocked steps"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-medium text-slate-100 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" aria-hidden="true" />
            <span>Mutate</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo last pattern change"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-200 chrome-btn disabled:opacity-35 disabled:pointer-events-none rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            aria-label="Clear unlocked tracks"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-300 hover:text-rose-300 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={onOpenSave}
            aria-label={`Save pattern ${patternName}`}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-50 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={onOpenSunoExport}
            title="Generate Suno Custom Mode prompts, meta-tags, and audio seed WAV"
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export to Suno</span>
          </button>
        </div>
      </div>
    </section>
  );
}

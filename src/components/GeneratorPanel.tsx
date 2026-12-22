import { Cpu, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import {
  GenerationAlgorithm,
  GeneratorConfig,
  RhythmStyle,
  SoundFxConfig,
} from '../engine/types';
import { DEFAULT_SOUND_FX } from '../engine/rhythmEngine';

interface GeneratorPanelProps {
  config: GeneratorConfig;
  swing: number;
  fx: SoundFxConfig;
  aiEnabled: boolean;
  isAiGenerating: boolean;
  aiPrompt: string;
  aiLastNote: string | null;
  onConfigChange: (next: GeneratorConfig) => void;
  onSwingChange: (swing: number) => void;
  onFxChange: (next: SoundFxConfig) => void;
  onApplyAndRandomize: (next: GeneratorConfig) => void;
  onAiPromptChange: (value: string) => void;
  onAiGenerate: (promptOverride?: string) => void;
}

const AI_QUICK_PROMPTS = [
  { label: 'Hypnotic Acid', prompt: 'Hypnotic Detroit acid techno pulse with tight ghost hats and crisp snare pocket' },
  { label: 'Ghost Breakbeat', prompt: 'Funky syncopated UK breakbeat with busy ghost snares and off-beat kick bounce' },
  { label: 'Afro Polymeter', prompt: 'Interlocking Afro-Latin polymetric percussion with clave accent and rolling shakers' },
  { label: 'Midnight Lo-Fi', prompt: 'Swung dusty boom-bap pocket with lazy ghost hits and minimal open hat shimmer' },
];

const ALGORITHMS: Array<{ id: GenerationAlgorithm; label: string; hint: string }> = [
  { id: 'groove', label: 'Groove', hint: 'Beat-weighted probabilities for natural pocket' },
  { id: 'euclidean', label: 'Euclidean', hint: 'Bjorklund even pulse distribution with rotation' },
  { id: 'polyrhythm', label: 'Polyrhythm', hint: 'Overlapping prime step cycles & polymetric lengths' },
  { id: 'callResponse', label: 'Call & Response', hint: 'Question-and-answer phrasing with bar turnarounds' },
  { id: 'syncopatedBreak', label: 'Syncopated Break', hint: 'Interlocking off-beat kicks and ghost snare chains' },
  { id: 'cellular', label: 'Cellular', hint: 'Elementary cellular automata (Rules 30, 90, 110)' },
  { id: 'chaos', label: 'Chaos', hint: 'Unconstrained stochastic triggers across all voices' },
];

const STYLES: Array<{ id: RhythmStyle; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'house', label: 'House / Techno' },
  { id: 'breakbeat', label: 'Breakbeat' },
  { id: 'dnb', label: 'Jungle / DnB' },
  { id: 'hiphop', label: 'Hip-Hop' },
  { id: 'trap', label: 'Trap / Half-Time' },
  { id: 'ukg', label: 'UK Garage' },
  { id: 'dub', label: 'Dub / Reggae' },
  { id: 'afrolatin', label: 'Afro-Latin' },
  { id: 'funk', label: 'Funk Pocket' },
  { id: 'reggaeton', label: 'Reggaeton' },
  { id: 'bossa', label: 'Bossa / Samba' },
  { id: 'jazz', label: 'Jazz Swing' },
  { id: 'idm', label: 'IDM / Glitch' },
  { id: 'oddmeter', label: 'Odd Meter' },
  { id: 'minimal', label: 'Minimal' },
];

export function GeneratorPanel({
  config,
  swing,
  fx,
  aiEnabled,
  isAiGenerating,
  aiPrompt,
  aiLastNote,
  onConfigChange,
  onSwingChange,
  onFxChange,
  onApplyAndRandomize,
  onAiPromptChange,
  onAiGenerate,
}: GeneratorPanelProps) {
  const activeAlgorithm = ALGORITHMS.find((a) => a.id === config.algorithm) ?? ALGORITHMS[0];
  const hasCustomFx =
    fx.pitchSemitones !== 0 ||
    fx.filterCutoff !== 100 ||
    fx.delaySend !== 0 ||
    fx.drive !== 0;

  const updateField = <K extends keyof GeneratorConfig>(key: K, value: GeneratorConfig[K]) => {
    onConfigChange({ ...config, [key]: value });
  };

  const updateFx = <K extends keyof SoundFxConfig>(key: K, value: SoundFxConfig[K]) => {
    onFxChange({ ...fx, [key]: value });
  };

  return (
    <section
      aria-label="Generator parameters"
      className="h-full chrome-panel rounded-xl p-5 flex flex-col justify-between gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold chrome-text">
            Generator &amp; Sound Sculpt
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Direct the Flash-Lite AI composer or blend 7 rhythm engines, 16 styles, and live kit FX.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded border ${
            aiEnabled
              ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
              : 'border-slate-500/30 bg-slate-800/40 text-slate-400'
          }`}
        >
          <Cpu className="w-3 h-3" aria-hidden="true" />
          <span>{aiEnabled ? 'Flash-Lite AI' : 'Local Engine'}</span>
        </span>
      </div>

      {/* Compact AI Rhythm Director */}
      <div className="chrome-well rounded-lg p-2.5 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="ai-prompt-input"
            value={aiPrompt}
            onChange={(e) => onAiPromptChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isAiGenerating) {
                e.preventDefault();
                onAiGenerate();
              }
            }}
            placeholder="Describe a groove (e.g., driving Berlin 909 pocket with ghost snares)…"
            aria-label="AI rhythm vibe prompt"
            className="flex-1 min-w-0 h-8 px-2.5 text-xs text-slate-100 placeholder:text-slate-500 bg-[#070A12] border border-slate-500/25 focus:border-cyan-400/70 rounded focus:outline-none"
          />
          <button
            type="button"
            data-testid="ai-prompt-submit"
            disabled={isAiGenerating}
            onClick={() => onAiGenerate()}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white neon-shift-btn disabled:opacity-65 rounded whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {isAiGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isAiGenerating ? 'Composing…' : 'AI Compose'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {AI_QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={isAiGenerating}
                onClick={() => {
                  onAiPromptChange(item.prompt);
                  onAiGenerate(item.prompt);
                }}
                className="px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:text-cyan-200 bg-slate-800/50 hover:bg-slate-800 border border-slate-600/30 rounded transition-colors disabled:opacity-50 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
          {aiLastNote && (
            <span
              data-testid="ai-producer-note"
              className="text-[11px] text-emerald-300/90 truncate max-w-full"
              title={aiLastNote}
            >
              {aiLastNote}
            </span>
          )}
        </div>
      </div>

      {/* Algorithm Selector */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">Algorithm</span>
          <span className="text-xs text-slate-400">{activeAlgorithm.hint}</span>
        </div>
        <div
          role="group"
          aria-label="Generation algorithm"
          className="flex flex-wrap gap-1 p-1 chrome-well rounded-lg"
        >
          {ALGORITHMS.map((alg) => {
            const active = config.algorithm === alg.id;
            return (
              <button
                key={alg.id}
                type="button"
                aria-pressed={active}
                onClick={() => onApplyAndRandomize({ ...config, algorithm: alg.id })}
                className={`flex-auto px-3 py-2 text-xs font-medium rounded-md transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {alg.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 16 Style Biases (clean 4x4 grid on desktop) */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-slate-200">Style &amp; Groove Bias</span>
        <div
          role="group"
          aria-label="Rhythm style bias"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {STYLES.map((st) => {
            const active = config.style === st.id;
            return (
              <button
                key={st.id}
                type="button"
                aria-pressed={active}
                onClick={() => onApplyAndRandomize({ ...config, style: st.id })}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md text-left transition-all whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'neon-active-surface'
                    : 'chrome-btn text-slate-300 hover:text-slate-50'
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Continuous Musicality Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-3.5 pt-1">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="slider-density" className="font-medium text-slate-300">
              Density
            </label>
            <span className="font-mono tabular-nums text-cyan-200 font-medium">
              {config.density}%
            </span>
          </div>
          <input
            id="slider-density"
            type="range"
            min={15}
            max={95}
            value={config.density}
            onChange={(e) => updateField('density', Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="slider-syncopation" className="font-medium text-slate-300">
              Syncopation
            </label>
            <span className="font-mono tabular-nums text-cyan-200 font-medium">
              {config.syncopation}%
            </span>
          </div>
          <input
            id="slider-syncopation"
            type="range"
            min={0}
            max={100}
            value={config.syncopation}
            onChange={(e) => updateField('syncopation', Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="slider-complexity" className="font-medium text-slate-300">
              Dynamics &amp; Rolls
            </label>
            <span className="font-mono tabular-nums text-cyan-200 font-medium">
              {config.complexity}%
            </span>
          </div>
          <input
            id="slider-complexity"
            type="range"
            min={0}
            max={100}
            value={config.complexity}
            onChange={(e) => updateField('complexity', Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="slider-swing" className="font-medium text-slate-300">
              Swing Pocket
            </label>
            <span className="font-mono tabular-nums text-cyan-200 font-medium">{swing}%</span>
          </div>
          <input
            id="slider-swing"
            type="range"
            min={0}
            max={65}
            value={swing}
            onChange={(e) => onSwingChange(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="slider-humanize" className="font-medium text-slate-300">
              Humanize
            </label>
            <span className="font-mono tabular-nums text-cyan-200 font-medium">
              {config.humanize}%
            </span>
          </div>
          <input
            id="slider-humanize"
            type="range"
            min={0}
            max={100}
            value={config.humanize}
            onChange={(e) => updateField('humanize', Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>
      </div>

      {/* Live Master Kit Tone & Space FX Strip */}
      <div className="pt-3.5 border-t border-slate-400/15 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">Kit Tone &amp; Space FX</span>
          {hasCustomFx && (
            <button
              type="button"
              onClick={() => onFxChange({ ...DEFAULT_SOUND_FX })}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-cyan-300 transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset FX</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-fx-pitch" className="font-medium text-slate-300">
                Tune
              </label>
              <span className="font-mono tabular-nums text-fuchsia-300 font-medium">
                {fx.pitchSemitones > 0 ? `+${fx.pitchSemitones}` : fx.pitchSemitones} st
              </span>
            </div>
            <input
              id="slider-fx-pitch"
              type="range"
              min={-12}
              max={12}
              value={fx.pitchSemitones}
              onChange={(e) => updateFx('pitchSemitones', Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-fx-filter" className="font-medium text-slate-300">
                Filter
              </label>
              <span className="font-mono tabular-nums text-fuchsia-300 font-medium">
                {fx.filterCutoff}%
              </span>
            </div>
            <input
              id="slider-fx-filter"
              type="range"
              min={15}
              max={100}
              value={fx.filterCutoff}
              onChange={(e) => updateFx('filterCutoff', Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-fx-delay" className="font-medium text-slate-300">
                Dub Space
              </label>
              <span className="font-mono tabular-nums text-fuchsia-300 font-medium">
                {fx.delaySend}%
              </span>
            </div>
            <input
              id="slider-fx-delay"
              type="range"
              min={0}
              max={75}
              value={fx.delaySend}
              onChange={(e) => updateFx('delaySend', Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="slider-fx-drive" className="font-medium text-slate-300">
                Drive
              </label>
              <span className="font-mono tabular-nums text-fuchsia-300 font-medium">
                {fx.drive}%
              </span>
            </div>
            <input
              id="slider-fx-drive"
              type="range"
              min={0}
              max={100}
              value={fx.drive}
              onChange={(e) => updateFx('drive', Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

import { ArrowLeft, ArrowRight, Play, Plus, RotateCcw, Square, Trash2 } from 'lucide-react';
import {
  ArrangementSection,
  ArrangementSectionFocus,
  PhraseMode,
  TimeSignatureId,
} from '../engine/types';
import { TIME_SIGNATURES, getStepDurationSeconds } from '../engine/rhythmEngine';
import { getArrangementTotalBars } from '../engine/musicTheory';

interface SongArrangerProps {
  sections: ArrangementSection[];
  bpm: number;
  timeSignature: TimeSignatureId;
  isPlaying: boolean;
  phraseMode: PhraseMode;
  activeSectionIndex: number;
  onSectionsChange: (next: ArrangementSection[]) => void;
  onPlaySongMode: () => void;
  onResetArrangement: () => void;
}

const SECTION_PRESETS: Array<{ label: string; bank: 'A' | 'B' | 'AB'; bars: 1 | 2 | 4 | 8; focus: ArrangementSectionFocus }> = [
  { label: 'Intro', bank: 'A', bars: 2, focus: 'filtered' },
  { label: 'Verse', bank: 'A', bars: 4, focus: 'full' },
  { label: 'Pre-Drop', bank: 'B', bars: 2, focus: 'noKick' },
  { label: 'Chorus / Drop', bank: 'AB', bars: 4, focus: 'full' },
  { label: 'Breakdown', bank: 'A', bars: 2, focus: 'melodicOnly' },
  { label: 'Drum Solo', bank: 'B', bars: 2, focus: 'drumsOnly' },
  { label: 'Outro', bank: 'B', bars: 2, focus: 'filtered' },
];

const FOCUS_LABELS: Record<ArrangementSectionFocus, string> = {
  full: 'Full Mix',
  noKick: 'No Kick (Build)',
  drumsOnly: 'Drums Only',
  melodicOnly: 'Melodic Only',
  filtered: 'Filtered Sweep',
};

export function SongArranger({
  sections,
  bpm,
  timeSignature,
  isPlaying,
  phraseMode,
  activeSectionIndex,
  onSectionsChange,
  onPlaySongMode,
  onResetArrangement,
}: SongArrangerProps) {
  const totalBars = getArrangementTotalBars(sections);
  const spec = TIME_SIGNATURES[timeSignature];
  const barSec = spec.steps * getStepDurationSeconds(bpm, timeSignature);
  const totalSec = totalBars * barSec;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  const isSongPlaying = isPlaying && phraseMode === 'song';

  const handleUpdate = (idx: number, patch: Partial<ArrangementSection>) => {
    onSectionsChange(sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleAddSection = () => {
    const template = SECTION_PRESETS[sections.length % SECTION_PRESETS.length];
    onSectionsChange([
      ...sections,
      {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...template,
      },
    ]);
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onSectionsChange(copy);
  };

  const handleRemove = (idx: number) => {
    if (sections.length <= 1) return;
    onSectionsChange(sections.filter((_, i) => i !== idx));
  };

  return (
    <div data-testid="song-arranger-timeline" className="p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">Studio Song Arranger</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-cyan-300">
            {sections.length} sections · {totalBars} bars · {mins}:{secs.toString().padStart(2, '0')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPlaySongMode}
            className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
              isSongPlaying ? 'neon-shift-btn text-white' : 'neon-active-surface'
            }`}
          >
            {isSongPlaying ? (
              <>
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Stop Song</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current text-cyan-300" aria-hidden="true" />
                <span>Play Full Song</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleAddSection}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-100 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>Add Section</span>
          </button>

          <button
            type="button"
            onClick={onResetArrangement}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-300 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Default Structure</span>
          </button>
        </div>
      </div>

      {/* Horizontal Arrangement Blocks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {sections.map((sec, idx) => {
          const isCurrent = isSongPlaying && activeSectionIndex === idx;
          return (
            <div
              key={sec.id}
              data-testid={`arrangement-section-${idx}`}
              className={`rounded-lg p-3 flex flex-col gap-2.5 transition-all ${
                isCurrent ? 'neon-active-surface ring-1 ring-cyan-300/70' : 'chrome-well'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={sec.label}
                    aria-label={`Section ${idx + 1} label`}
                    onChange={(e) => handleUpdate(idx, { label: e.target.value })}
                    className="w-full min-w-0 bg-transparent text-xs font-semibold text-slate-100 border-b border-transparent hover:border-slate-500/40 focus:border-cyan-400 focus:outline-none py-0.5"
                  />
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label={`Move ${sec.label} left`}
                    className="w-5 h-5 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-100 disabled:opacity-30"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sections.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label={`Move ${sec.label} right`}
                    className="w-5 h-5 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-100 disabled:opacity-30"
                  >
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={sections.length <= 1}
                    onClick={() => handleRemove(idx)}
                    aria-label={`Remove ${sec.label} section`}
                    className="w-5 h-5 inline-flex items-center justify-center rounded text-slate-500 hover:text-rose-300 disabled:opacity-30"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-mono text-slate-400">Bank</label>
                  <select
                    value={sec.bank}
                    aria-label={`${sec.label} bank`}
                    onChange={(e) =>
                      handleUpdate(idx, { bank: e.target.value as 'A' | 'B' | 'AB' })
                    }
                    className="h-7 px-1.5 text-[11px] font-mono text-slate-100 bg-[#090D16] border border-slate-500/25 rounded"
                  >
                    <option value="A">Bank A</option>
                    <option value="B">Bank B</option>
                    <option value="AB">A → B</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-mono text-slate-400">Bars</label>
                  <select
                    value={sec.bars}
                    aria-label={`${sec.label} bar length`}
                    onChange={(e) =>
                      handleUpdate(idx, { bars: Number(e.target.value) as 1 | 2 | 4 | 8 })
                    }
                    className="h-7 px-1.5 text-[11px] font-mono text-slate-100 bg-[#090D16] border border-slate-500/25 rounded"
                  >
                    <option value={1}>1 Bar</option>
                    <option value={2}>2 Bars</option>
                    <option value={4}>4 Bars</option>
                    <option value={8}>8 Bars</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-mono text-slate-400">Mix Focus</label>
                <select
                  value={sec.focus}
                  aria-label={`${sec.label} mix focus`}
                  onChange={(e) =>
                    handleUpdate(idx, { focus: e.target.value as ArrangementSectionFocus })
                  }
                  className="h-7 px-1.5 text-[11px] text-slate-100 bg-[#090D16] border border-slate-500/25 rounded"
                >
                  {(Object.keys(FOCUS_LABELS) as ArrangementSectionFocus[]).map((f) => (
                    <option key={f} value={f}>
                      {FOCUS_LABELS[f]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-slate-400">
        Export your complete multi-section arrangement as a 24-bit / 48 kHz studio WAV master in the Export view, or switch Transport Phrase to &ldquo;Song Arranger&rdquo; for continuous live playback.
      </p>
    </div>
  );
}

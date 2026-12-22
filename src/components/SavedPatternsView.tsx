import { useState } from 'react';
import { Copy, Play, Search, Trash2 } from 'lucide-react';
import { RhythmPattern, TimeSignatureId } from '../engine/types';
import { KIT_LABEL_MAP, TIME_SIGNATURES, computePatternMetrics } from '../engine/rhythmEngine';

interface SavedPatternsViewProps {
  patterns: RhythmPattern[];
  activePatternId: string;
  onLoadPattern: (pattern: RhythmPattern) => void;
  onDuplicatePattern: (pattern: RhythmPattern) => void;
  onDeletePattern: (id: string) => void;
  onReturnToStudio: () => void;
}

export function SavedPatternsView({
  patterns,
  activePatternId,
  onLoadPattern,
  onDuplicatePattern,
  onDeletePattern,
  onReturnToStudio,
}: SavedPatternsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [meterFilter, setMeterFilter] = useState<'all' | TimeSignatureId>('all');

  const filtered = patterns.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
    const matchesMeter = meterFilter === 'all' || p.timeSignature === meterFilter;
    return matchesSearch && matchesMeter;
  });

  const meters: Array<'all' | TimeSignatureId> = [
    'all',
    '4/4',
    '3/4',
    '6/8',
    '5/4',
    '7/8',
    '9/8',
    '11/8',
    '12/8',
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight chrome-text">
            Saved Patterns
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Stored locally in your browser. Load any groove back into the sequencer to edit or evolve it.
          </p>
        </div>

        {/* Search & Meter Filter Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patterns..."
              aria-label="Search saved patterns"
              className="h-10 pl-9 pr-3 w-52 text-sm bg-[#0B0F1A] border border-slate-400/25 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
          </div>

          <div
            role="group"
            aria-label="Filter saved patterns by meter"
            className="flex flex-wrap items-center gap-1 p-1 chrome-well rounded-lg"
          >
            {meters.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={meterFilter === m}
                onClick={() => setMeterFilter(m)}
                className={`px-2 py-1.5 text-xs font-mono font-medium rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  meterFilter === m
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {m === 'all' ? 'All' : m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty States */}
      {patterns.length === 0 ? (
        <div className="chrome-panel rounded-xl p-12 text-center flex flex-col items-center gap-3">
          <h2 className="font-display text-lg font-semibold chrome-text">
            No saved patterns yet
          </h2>
          <p className="text-sm text-slate-400 max-w-md">
            Generate a rhythm in the Studio and click Save to build your personal percussion library.
          </p>
          <button
            type="button"
            onClick={onReturnToStudio}
            className="mt-2 px-4 py-2 text-sm font-semibold text-white neon-shift-btn rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            Open Studio
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="chrome-panel rounded-xl p-10 text-center flex flex-col items-center gap-2">
          <p className="text-sm font-medium text-slate-200">
            No saved patterns match your filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setMeterFilter('all');
            }}
            className="text-xs font-medium text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div
          data-testid="saved-patterns-list"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {filtered.map((pattern) => {
            const spec = TIME_SIGNATURES[pattern.timeSignature];
            const metrics = computePatternMetrics(
              pattern.tracks,
              pattern.bpm,
              pattern.timeSignature
            );
            const isActive = pattern.id === activePatternId;

            return (
              <article
                key={pattern.id}
                className={`chrome-panel rounded-xl p-5 flex flex-col gap-4 transition-all ${
                  isActive
                    ? 'ring-1 ring-cyan-400/70 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-slate-100 truncate">
                      {pattern.name}
                    </h2>
                    {/* Zero-pill clean inline metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums mt-1">
                      <span className="text-cyan-300/90">{pattern.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{pattern.timeSignature}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans text-slate-300">
                        {KIT_LABEL_MAP[pattern.kit] ?? pattern.kit}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{metrics.activeHits} hits</span>
                      {isActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-fuchsia-300 font-sans font-medium">Loaded</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadPattern(pattern)}
                      aria-label={`Load ${pattern.name}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    >
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicatePattern(pattern)}
                      aria-label={`Duplicate ${pattern.name}`}
                      title="Duplicate pattern"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md chrome-btn text-slate-300 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePattern(pattern.id)}
                      aria-label={`Delete ${pattern.name}`}
                      title="Delete pattern"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-md chrome-btn text-slate-400 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Compact Neon Step Grid Preview */}
                <div
                  aria-hidden="true"
                  className="chrome-well rounded-lg p-2.5 flex flex-col gap-1"
                >
                  {pattern.tracks.map((tr) => (
                    <div
                      key={tr.id}
                      className="grid gap-1"
                      style={{
                        gridTemplateColumns: `repeat(${spec.steps}, minmax(0, 1fr))`,
                      }}
                    >
                      {tr.steps.slice(0, spec.steps).map((vel, idx) => (
                        <div
                          key={idx}
                          className={`h-2 rounded-[2px] ${
                            vel === 3
                              ? 'bg-gradient-to-r from-fuchsia-400 to-amber-400 shadow-[0_0_6px_rgba(232,121,249,0.55)]'
                              : vel === 2
                                ? 'bg-gradient-to-r from-cyan-400 to-indigo-400 shadow-[0_0_5px_rgba(34,211,238,0.45)]'
                                : vel === 1
                                  ? 'bg-cyan-500/40'
                                  : 'bg-slate-800/70'
                          }`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

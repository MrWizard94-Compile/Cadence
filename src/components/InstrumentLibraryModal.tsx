import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Music2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import {
  EnsemblePreset,
  InstrumentCategory,
  InstrumentId,
  MusicalKeyRoot,
  MusicalScaleId,
  TrackId,
  TrackState,
} from '../engine/types';
import {
  ENSEMBLE_PRESETS,
  INSTRUMENT_CATEGORIES,
  INSTRUMENT_LIBRARY,
  getTrackDisplayMeta,
} from '../engine/instrumentLibrary';
import { formatKeyScaleLabel } from '../engine/musicTheory';

const FAVORITES_KEY = 'cadence_favorite_instruments_v1';

function loadFavoriteIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface InstrumentLibraryModalProps {
  isOpen: boolean;
  initialTrackId: TrackId;
  tracks: TrackState[];
  musicalKey: MusicalKeyRoot;
  scale: MusicalScaleId;
  onClose: () => void;
  onAssignInstrument: (trackId: TrackId, instrumentId: InstrumentId | undefined) => void;
  onApplyEnsemble: (preset: EnsemblePreset, syncSessionTempoAndKey?: boolean) => void;
  onResetAllInstruments: () => void;
  onAuditionInstrument: (instrumentId: InstrumentId, playRiffPreview?: boolean) => void;
}

type VoiceTypeFilter = 'all' | 'pitched' | 'percussion' | 'favorites';

export function InstrumentLibraryModal({
  isOpen,
  initialTrackId,
  tracks,
  musicalKey,
  scale,
  onClose,
  onAssignInstrument,
  onApplyEnsemble,
  onResetAllInstruments,
  onAuditionInstrument,
}: InstrumentLibraryModalProps) {
  const [selectedTrackId, setSelectedTrackId] = useState<TrackId>(initialTrackId);
  const [activeCategory, setActiveCategory] = useState<'all' | InstrumentCategory>('all');
  const [voiceFilter, setVoiceFilter] = useState<VoiceTypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoriteIds());
  const [syncRigKeyBpm, setSyncRigKeyBpm] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setSelectedTrackId(initialTrackId);
    }
  }, [isOpen, initialTrackId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const toggleFavorite = (id: InstrumentId) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const selectedTrack = useMemo(
    () => tracks.find((t) => t.id === selectedTrackId) ?? tracks[0],
    [tracks, selectedTrackId]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: INSTRUMENT_LIBRARY.length };
    for (const inst of INSTRUMENT_LIBRARY) {
      counts[inst.category] = (counts[inst.category] ?? 0) + 1;
    }
    return counts;
  }, []);

  const filteredInstruments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return INSTRUMENT_LIBRARY.filter((inst) => {
      if (activeCategory !== 'all' && inst.category !== activeCategory) return false;
      if (voiceFilter === 'pitched' && !inst.isPitched) return false;
      if (voiceFilter === 'percussion' && inst.isPitched) return false;
      if (voiceFilter === 'favorites' && !favorites.includes(inst.id)) return false;

      if (!q) return true;
      return (
        inst.name.toLowerCase().includes(q) ||
        inst.description.toLowerCase().includes(q) ||
        inst.category.toLowerCase().includes(q) ||
        inst.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, voiceFilter, searchQuery, favorites]);

  if (!isOpen || !selectedTrack) return null;

  const hasAnyCustom = tracks.some((t) => Boolean(t.instrumentId));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="instrument-library-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div className="chrome-panel rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-400/15 flex items-center justify-between gap-4 bg-[#0B0F1A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Music2 className="w-5 h-5 text-cyan-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="instrument-library-title"
                className="font-display text-lg font-bold prism-chrome-text truncate"
              >
                Studio Instrument Library ({INSTRUMENT_LIBRARY.length})
              </h2>
              <p className="text-xs text-slate-400 truncate">
                10 studio categories · Active Key: {formatKeyScaleLabel(musicalKey, scale)} · Click any instrument to assign &amp; audition
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasAnyCustom && (
              <button
                type="button"
                onClick={onResetAllInstruments}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-300 hover:text-cyan-200 chrome-btn rounded-md whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset All</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close instrument library"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Target Track Slot Strip */}
        <div className="px-5 py-3 border-b border-slate-400/15 bg-[#090D16] flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              Assigning to Sequencer Lane:
            </span>
            {selectedTrack.instrumentId && (
              <button
                type="button"
                onClick={() => onAssignInstrument(selectedTrack.id, undefined)}
                className="text-xs font-medium text-cyan-300 hover:underline"
              >
                Restore {selectedTrack.name} Kit Default
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="Select sequencer track lane to assign"
            className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5"
          >
            {tracks.map((tr) => {
              const display = getTrackDisplayMeta(tr);
              const isSelected = tr.id === selectedTrackId;
              return (
                <button
                  key={tr.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedTrackId(tr.id)}
                  className={`px-2.5 py-1.5 rounded-md text-left transition-all flex flex-col gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isSelected
                      ? 'neon-active-surface'
                      : 'chrome-well text-slate-300 hover:border-slate-400/40'
                  }`}
                >
                  <span className="font-mono text-[10px] text-cyan-300/90 uppercase">
                    {tr.name}
                  </span>
                  <span className="text-xs font-medium truncate text-slate-100">
                    {display.isCustom ? display.name : 'Kit Default'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 12 Instant Studio Ensemble Rigs */}
        <div className="px-5 py-2.5 border-b border-slate-400/15 bg-[#0A0E18] flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Studio Ensemble Rigs ({ENSEMBLE_PRESETS.length})</span>
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncRigKeyBpm}
                onChange={(e) => setSyncRigKeyBpm(e.target.checked)}
                className="accent-cyan-400 rounded"
              />
              <span>Sync Rig BPM &amp; Key</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ENSEMBLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={`${preset.description} (${preset.suggestedBpm} BPM · ${preset.suggestedKey} ${preset.suggestedScale})`}
                onClick={() => onApplyEnsemble(preset, syncRigKeyBpm)}
                className="px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-cyan-200 chrome-btn rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        {/* Search, Type Filter & 10-Category Selector */}
        <div className="px-5 py-3 border-b border-slate-400/15 flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative w-full sm:w-72 shrink-0">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${INSTRUMENT_LIBRARY.length} instruments, genres, or tags...`}
                aria-label="Search instruments"
                className="h-9 w-full pl-9 pr-3 text-xs bg-[#090C15] border border-slate-400/25 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter by instrument type"
                className="inline-flex items-center p-0.5 chrome-well rounded-md"
              >
                {(
                  [
                    { id: 'all', label: 'All Types' },
                    { id: 'pitched', label: 'Pitched' },
                    { id: 'percussion', label: 'Percussive' },
                    { id: 'favorites', label: `Favorites (${favorites.length})` },
                  ] as Array<{ id: VoiceTypeFilter; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={voiceFilter === item.id}
                    onClick={() => setVoiceFilter(item.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-all whitespace-nowrap ${
                      voiceFilter === item.id
                        ? 'neon-active-surface'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                Showing {filteredInstruments.length}
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter instruments by category"
            className="flex flex-wrap items-center gap-1 p-1 chrome-well rounded-lg"
          >
            <button
              type="button"
              aria-pressed={activeCategory === 'all'}
              onClick={() => setActiveCategory('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-all whitespace-nowrap shrink-0 ${
                activeCategory === 'all'
                  ? 'neon-active-surface'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              All ({INSTRUMENT_LIBRARY.length})
            </button>
            {INSTRUMENT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={activeCategory === cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-all whitespace-nowrap shrink-0 ${
                  activeCategory === cat.id
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat.label} ({categoryCounts[cat.id] ?? 0})
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Instrument Cards Grid */}
        <div
          data-testid="instrument-library-grid"
          className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
        >
          {filteredInstruments.length === 0 ? (
            <div className="col-span-full py-10 text-center text-sm text-slate-400">
              {voiceFilter === 'favorites' && favorites.length === 0
                ? 'Star any instrument to save it to your studio favorites.'
                : `No instruments match "${searchQuery}".`}
            </div>
          ) : (
            filteredInstruments.map((inst) => {
              const isAssigned = selectedTrack.instrumentId === inst.id;
              const isFav = favorites.includes(inst.id);
              return (
                <div
                  key={inst.id}
                  className={`rounded-lg p-3 flex items-start justify-between gap-2 transition-all ${
                    isAssigned
                      ? 'neon-active-surface'
                      : 'chrome-well hover:border-cyan-400/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onAssignInstrument(selectedTrack.id, inst.id);
                      onAuditionInstrument(inst.id, false);
                    }}
                    aria-label={`Assign ${inst.name} to ${selectedTrack.name}`}
                    className="flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-emerald-300 w-7 shrink-0">
                        {inst.shortName}
                      </span>
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {inst.name}
                      </span>
                      {isAssigned && (
                        <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                      {inst.description}
                    </p>
                    <div className="mt-1.5 text-[10px] font-mono text-slate-500 flex items-center gap-1.5 truncate">
                      <span>{inst.isPitched ? 'Pitched' : 'Percussive'}</span>
                      <span aria-hidden="true">·</span>
                      <span>MIDI {inst.midiNote}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{inst.tags.slice(0, 2).join(', ')}</span>
                    </div>
                  </button>

                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAuditionInstrument(inst.id, false)}
                      aria-label={`Preview ${inst.name}`}
                      title={`Preview ${inst.name}`}
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md chrome-btn text-cyan-300 hover:text-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {inst.isPitched ? (
                      <button
                        type="button"
                        onClick={() => onAuditionInstrument(inst.id, true)}
                        aria-label={`Preview ${inst.name} scale motif`}
                        title={`Play 3-note ${formatKeyScaleLabel(musicalKey, scale)} motif`}
                        className="w-7 h-7 inline-flex items-center justify-center rounded-md chrome-btn text-emerald-300 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => toggleFavorite(inst.id)}
                      aria-pressed={isFav}
                      aria-label={`${isFav ? 'Remove' : 'Add'} ${inst.name} favorite`}
                      title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
                      className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        isFav
                          ? 'text-amber-300 bg-amber-500/15 border border-amber-400/40'
                          : 'text-slate-500 hover:text-amber-300 chrome-btn'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-400/15 bg-[#0B0F1A] flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Pitched instruments lock to {formatKeyScaleLabel(musicalKey, scale)} — edit individual step notes via Pitch mode in the Step Matrix.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white neon-shift-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

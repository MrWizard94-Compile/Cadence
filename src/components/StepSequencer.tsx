import { ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dice5,
  Layers,
  ListMusic,
  Lock,
  Minus,
  Music2,
  Plus,
  RotateCcw,
  Sliders,
  Unlock,
  Volume2,
  X,
} from 'lucide-react';
import {
  MusicalKeyRoot,
  MusicalScaleId,
  PadEditMode,
  StepVelocity,
  StudioRackTab,
  TimeSignatureId,
  TrackId,
  TrackState,
  VariationBank,
} from '../engine/types';
import { TIME_SIGNATURES } from '../engine/rhythmEngine';
import { INSTRUMENT_LIBRARY, getTrackDisplayMeta } from '../engine/instrumentLibrary';
import { midiNoteToLabel, resolvePitchedMidiNote } from '../engine/musicTheory';

interface StepSequencerProps {
  tracks: TrackState[];
  timeSignature: TimeSignatureId;
  musicalKey: MusicalKeyRoot;
  scale: MusicalScaleId;
  currentStep: number;
  globalStep: number;
  isPlaying: boolean;
  editingBank: VariationBank;
  padEditMode: PadEditMode;
  studioRackTab: StudioRackTab;
  mixerSlot?: ReactNode;
  arrangerSlot?: ReactNode;
  onStudioRackTabChange: (tab: StudioRackTab) => void;
  onPadEditModeChange: (mode: PadEditMode) => void;
  onStepInteract: (trackId: TrackId, stepIndex: number) => void;
  onTrackLengthChange: (trackId: TrackId, nextLength: number) => void;
  onRandomizePolymeters: () => void;
  onSyncLengths: () => void;
  onToggleMute: (trackId: TrackId) => void;
  onToggleSolo: (trackId: TrackId) => void;
  onToggleLock: (trackId: TrackId) => void;
  onRandomizeTrack: (trackId: TrackId) => void;
  onRotateTrack: (trackId: TrackId, direction: -1 | 1) => void;
  onClearTrack: (trackId: TrackId) => void;
  onVolumeChange: (trackId: TrackId, volume: number) => void;
  onAuditionTrack: (trackId: TrackId) => void;
  onOpenInstrumentLibrary: (trackId?: TrackId) => void;
  customSampleLabels?: Partial<Record<TrackId, string>>;
  onClearTrackSample?: (trackId: TrackId) => void;
}

const VELOCITY_LABEL: Record<StepVelocity, string> = {
  0: 'rest',
  1: 'ghost note',
  2: 'normal hit',
  3: 'accent hit',
};

const PAD_MODES: Array<{ id: PadEditMode; label: string; hint: string }> = [
  { id: 'velocity', label: 'Velocity', hint: 'Cycle hit / accent / ghost / rest' },
  { id: 'ratchet', label: 'Ratchet', hint: 'Cycle 1x / 2x / 3x stutter rolls' },
  { id: 'probability', label: 'Prob %', hint: 'Cycle 100% / 75% / 50% / 25% trigger chance' },
  { id: 'pitch', label: 'Pitch', hint: 'Program exact scale degree note per step on pitched voices' },
];

const RACK_TABS: Array<{ id: StudioRackTab; label: string }> = [
  { id: 'matrix', label: 'Step Matrix' },
  { id: 'mixer', label: 'Channel Mixer' },
  { id: 'arranger', label: 'Song Arranger' },
];

export function StepSequencer({
  tracks,
  timeSignature,
  musicalKey,
  scale,
  currentStep,
  globalStep,
  isPlaying,
  editingBank,
  padEditMode,
  studioRackTab,
  mixerSlot,
  arrangerSlot,
  onStudioRackTabChange,
  onPadEditModeChange,
  onStepInteract,
  onTrackLengthChange,
  onRandomizePolymeters,
  onSyncLengths,
  onToggleMute,
  onToggleSolo,
  onToggleLock,
  onRandomizeTrack,
  onRotateTrack,
  onClearTrack,
  onVolumeChange,
  onAuditionTrack,
  onOpenInstrumentLibrary,
  customSampleLabels,
  onClearTrackSample,
}: StepSequencerProps) {
  const spec = TIME_SIGNATURES[timeSignature];
  const anySolo = tracks.some((t) => t.solo);
  const isPolymetric = tracks.some((t) => (t.length || spec.steps) !== spec.steps);

  return (
    <section
      aria-label="Studio production rack"
      className="chrome-panel rounded-xl overflow-hidden"
    >
      {/* Unified Studio Rack Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-400/15 flex flex-wrap items-center justify-between gap-3 bg-[#0A0D18]/55">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          {/* Studio Rack Mode Tabs */}
          <div
            role="tablist"
            aria-label="Studio workspace mode"
            className="inline-flex items-center p-0.5 chrome-well rounded-md"
          >
            {RACK_TABS.map((tab) => {
              const active = studioRackTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onStudioRackTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? 'neon-active-surface'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.id === 'mixer' && <Sliders className="w-3 h-3" aria-hidden="true" />}
                  {tab.id === 'arranger' && <ListMusic className="w-3 h-3" aria-hidden="true" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-400 font-mono tabular-nums hidden sm:inline">
            Bank {editingBank} · {spec.label} ({spec.steps} steps, {spec.subdivisionLabel})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {studioRackTab === 'matrix' && (
            <div
              role="group"
              aria-label="Step pad edit mode"
              className="inline-flex items-center p-0.5 chrome-well rounded-md"
            >
              {PAD_MODES.map((mode) => {
                const active = padEditMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={active}
                    title={mode.hint}
                    onClick={() => onPadEditModeChange(mode.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      active
                        ? 'neon-active-surface'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenInstrumentLibrary()}
              title={`Browse the ${INSTRUMENT_LIBRARY.length}-instrument studio library and 12 ensemble rigs`}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-semibold neon-active-surface rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Music2 className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              <span>Instruments ({INSTRUMENT_LIBRARY.length})</span>
            </button>
            {studioRackTab === 'matrix' && (
              <>
                <button
                  type="button"
                  onClick={onRandomizePolymeters}
                  title="Assign independent polymetric loop lengths across unlocked tracks"
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <Layers className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                  <span>Polymeter</span>
                </button>
                {isPolymetric && (
                  <button
                    type="button"
                    onClick={onSyncLengths}
                    title="Reset all voices back to the full bar length"
                    className="inline-flex items-center gap-1 h-7 px-2 text-xs font-medium text-slate-300 hover:text-slate-50 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Sync</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {studioRackTab === 'mixer' && mixerSlot}
      {studioRackTab === 'arranger' && arrangerSlot}

      {/* Scrollable Matrix Wrapper for small screens */}
      {studioRackTab === 'matrix' && (
      <div className="overflow-x-auto">
        <div className="min-w-[860px] p-4 sm:p-5">
          {/* Beat Number Ruler */}
          <div className="grid grid-cols-[278px_1fr] gap-3 mb-2 items-end">
            <div className="text-xs font-medium text-slate-400 pl-1 flex items-center justify-between pr-1">
              <span>Voice &amp; Channel Controls</span>
              <span className="font-mono text-[10px] text-slate-500">LEN</span>
            </div>
            <div
              className="grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(${spec.steps}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: spec.steps }, (_, idx) => {
                const isBeatStart = idx % spec.stepsPerBeat === 0;
                const beatNum = Math.floor(idx / spec.stepsPerBeat) + 1;
                const isCurrent = isPlaying && currentStep === idx;
                return (
                  <div
                    key={idx}
                    className={`text-center font-mono tabular-nums text-[11px] leading-none py-1 rounded transition-colors ${
                      isCurrent
                        ? 'neon-shift-btn text-white font-semibold'
                        : isBeatStart
                          ? 'text-slate-200 font-semibold'
                          : 'text-slate-600'
                    }`}
                  >
                    {isBeatStart ? beatNum : '·'}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Percussion Track Rows */}
          <div className="divide-y divide-slate-400/10" data-testid="sequencer-tracks">
            {tracks.map((track) => {
              const display = getTrackDisplayMeta(track);
              const customSampleLabel = customSampleLabels?.[track.id];
              const isAudible = anySolo ? track.solo : !track.muted;
              const trackLen = Math.max(2, Math.min(spec.steps, track.length || spec.steps));
              const isTrackPolymetric = trackLen !== spec.steps;
              const activePlayStep = isPlaying ? globalStep % trackLen : -1;

              return (
                <div
                  key={track.id}
                  data-testid={`track-row-${track.id}`}
                  className={`grid grid-cols-[278px_1fr] gap-3 py-1.5 items-center transition-opacity ${
                    isAudible ? 'opacity-100' : 'opacity-40'
                  }`}
                >
                  {/* Left Track Header */}
                  <div className="flex flex-col gap-1 pr-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onAuditionTrack(track.id)}
                          aria-label={`Audition ${customSampleLabel ? `${customSampleLabel} custom sample` : display.name}`}
                          className="inline-flex items-center gap-1.5 text-left text-sm font-medium text-slate-100 hover:text-cyan-300 transition-colors truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
                        >
                          <span
                            className={`font-mono text-[11px] w-5 shrink-0 ${
                              customSampleLabel
                                ? 'text-emerald-300'
                                : display.isCustom
                                  ? 'text-emerald-300'
                                  : 'text-cyan-400/80'
                            }`}
                          >
                            {customSampleLabel ? 'SMP' : display.shortName}
                          </span>
                          <span
                            className={`truncate ${customSampleLabel ? 'text-emerald-200' : ''}`}
                            title={customSampleLabel ? `Audio Lab sample: ${customSampleLabel}` : display.name}
                          >
                            {customSampleLabel ?? display.name}
                          </span>
                        </button>
                        {customSampleLabel && onClearTrackSample ? (
                          <button
                            type="button"
                            data-testid={`custom-sample-badge-${track.id}`}
                            onClick={() => onClearTrackSample(track.id)}
                            aria-label={`Clear custom sample on ${track.name}`}
                            title={`Clear sample "${customSampleLabel}" and restore ${display.name}`}
                            className="w-5 h-5 inline-flex items-center justify-center rounded shrink-0 text-emerald-300 hover:text-rose-300 hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenInstrumentLibrary(track.id)}
                            aria-label={`Swap instrument for ${track.name}`}
                            title={`Swap instrument (currently ${display.name})`}
                            className={`w-5 h-5 inline-flex items-center justify-center rounded shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                              display.isCustom
                                ? 'text-emerald-300 hover:bg-slate-800'
                                : 'text-slate-500 hover:text-cyan-300 hover:bg-slate-800'
                            }`}
                          >
                            <Music2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleLock(track.id)}
                          aria-label={`${track.locked ? 'Unlock' : 'Lock'} ${track.name} track`}
                          aria-pressed={track.locked}
                          title={
                            track.locked
                              ? 'Locked (preserved on randomize)'
                              : 'Lock track to keep during randomize'
                          }
                          className={`w-6 h-6 inline-flex items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            track.locked
                              ? 'bg-cyan-500/25 border border-cyan-400/70 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.3)]'
                              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          {track.locked ? (
                            <Lock className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Unlock className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleMute(track.id)}
                          aria-label={`${track.muted ? 'Unmute' : 'Mute'} ${track.name}`}
                          aria-pressed={track.muted}
                          className={`w-6 h-6 text-[11px] font-mono font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            track.muted
                              ? 'bg-rose-600/90 text-white shadow-[0_0_10px_rgba(244,63,94,0.45)]'
                              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleSolo(track.id)}
                          aria-label={`${track.solo ? 'Unsolo' : 'Solo'} ${track.name}`}
                          aria-pressed={track.solo}
                          className={`w-6 h-6 text-[11px] font-mono font-semibold rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            track.solo
                              ? 'bg-amber-500/90 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.45)]'
                              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                          }`}
                        >
                          S
                        </button>

                        {/* Polymetric Track Step Length Stepper */}
                        <div className="inline-flex items-center ml-1 chrome-well rounded h-6">
                          <button
                            type="button"
                            onClick={() =>
                              onTrackLengthChange(track.id, Math.max(2, trackLen - 1))
                            }
                            aria-label={`Decrease ${track.name} loop length`}
                            className="w-4 h-full inline-flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-l"
                          >
                            <Minus className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                          <span
                            data-testid={`track-length-${track.id}`}
                            className={`font-mono tabular-nums text-[10px] font-semibold w-5 text-center ${
                              isTrackPolymetric ? 'text-cyan-300' : 'text-slate-300'
                            }`}
                          >
                            {trackLen}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onTrackLengthChange(track.id, Math.min(spec.steps, trackLen + 1))
                            }
                            aria-label={`Increase ${track.name} loop length`}
                            className="w-4 h-full inline-flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded-r"
                          >
                            <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Track Utility Strip: Volume + Rotate + Single Re-roll + Clear */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <Volume2 className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(track.volume * 100)}
                          aria-label={`${track.name} volume`}
                          onChange={(e) => onVolumeChange(track.id, Number(e.target.value) / 100)}
                          className="studio-slider w-full h-4"
                        />
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRotateTrack(track.id, -1)}
                          aria-label={`Shift ${track.name} left`}
                          title="Rotate pattern left"
                          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRotateTrack(track.id, 1)}
                          aria-label={`Shift ${track.name} right`}
                          title="Rotate pattern right"
                          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRandomizeTrack(track.id)}
                          aria-label={`Randomize ${track.name} track`}
                          title="Randomize this track"
                          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          <Dice5 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onClearTrack(track.id)}
                          aria-label={`Clear ${track.name} track`}
                          title="Clear this track"
                          className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-500 hover:bg-rose-950/70 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 3D Beveled Chrome & Neon Step Pads */}
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${spec.steps}, minmax(0, 1fr))`,
                    }}
                  >
                    {track.steps.slice(0, spec.steps).map((velocity, stepIdx) => {
                      const isBeyondLength = stepIdx >= trackLen;
                      const isLoopEdge = isTrackPolymetric && stepIdx === trackLen - 1;
                      const beatGroup = Math.floor(stepIdx / Math.max(1, spec.stepsPerBeat));
                      const isAlternateBeat = beatGroup % 2 === 1;
                      const isCurrent = isPlaying && !isBeyondLength && activePlayStep === stepIdx;
                      const ratchet = track.ratchets?.[stepIdx] ?? 1;
                      const prob = track.probabilities?.[stepIdx] ?? 100;
                      const stepNoteDegree = track.stepNotes?.[stepIdx] ?? -1;
                      const showNoteLabel =
                        display.isPitched &&
                        velocity > 0 &&
                        (padEditMode === 'pitch' || stepNoteDegree >= 0);
                      const noteLabel = showNoteLabel
                        ? midiNoteToLabel(
                            resolvePitchedMidiNote(
                              display.midiNote,
                              musicalKey,
                              scale,
                              stepIdx,
                              stepNoteDegree,
                              track.tuneSemitones ?? 0
                            )
                          )
                        : null;

                      let cellStyle = isBeyondLength
                        ? 'bg-[#070911] border border-dashed border-slate-700/40 opacity-30'
                        : isAlternateBeat
                          ? 'pad-rest-alt hover:border-cyan-400/45'
                          : 'pad-rest hover:border-cyan-400/45';

                      if (!isBeyondLength) {
                        if (velocity === 1) {
                          cellStyle = 'pad-neon-ghost hover:brightness-110';
                        } else if (velocity === 2) {
                          cellStyle = 'pad-neon-hit hover:brightness-110';
                        } else if (velocity === 3) {
                          cellStyle = 'pad-neon-accent hover:brightness-110';
                        }
                      }

                      const detailSuffix =
                        velocity > 0
                          ? `${noteLabel ? `, note ${noteLabel}` : ''}${ratchet > 1 ? `, ${ratchet}x ratchet` : ''}${prob < 100 ? `, ${prob}% chance` : ''}`
                          : '';

                      return (
                        <button
                          key={stepIdx}
                          type="button"
                          disabled={isBeyondLength}
                          data-step-velocity={velocity}
                          data-step-ratchet={ratchet}
                          data-step-prob={prob}
                          data-step-note={noteLabel ?? ''}
                          aria-label={`${track.name} step ${stepIdx + 1}: ${VELOCITY_LABEL[velocity]}${detailSuffix}`}
                          aria-pressed={velocity > 0}
                          onClick={() => onStepInteract(track.id, stepIdx)}
                          className={`relative h-10 rounded-[6px] transition-transform duration-100 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${cellStyle} ${
                            isCurrent
                              ? 'ring-2 ring-white shadow-[0_0_18px_rgba(34,211,238,0.85)] scale-[1.06] z-10'
                              : ''
                          } ${isLoopEdge ? 'border-r-2 border-r-cyan-300' : ''}`}
                        >
                          {/* Velocity glyph indicators */}
                          {!isBeyondLength && velocity === 1 && ratchet === 1 && prob === 100 && !noteLabel && (
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full bg-white/80 shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
                            />
                          )}
                          {!isBeyondLength && velocity === 2 && ratchet === 1 && prob === 100 && !noteLabel && (
                            <span
                              aria-hidden="true"
                              className="w-3.5 h-1 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                            />
                          )}
                          {!isBeyondLength && velocity === 3 && ratchet === 1 && prob === 100 && !noteLabel && (
                            <span aria-hidden="true" className="flex flex-col items-center gap-[3px]">
                              <span className="w-4 h-[2.5px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.95)]" />
                              <span className="w-2.5 h-[2px] rounded-full bg-white/95 shadow-[0_1px_3px_rgba(0,0,0,0.95)]" />
                            </span>
                          )}

                          {/* Melodic note label or articulation markers */}
                          {!isBeyondLength && velocity > 0 && (noteLabel || ratchet > 1 || prob < 100) && (
                            <span
                              aria-hidden="true"
                              className={`flex flex-col items-center justify-center leading-none font-mono font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${
                                velocity === 1 ? 'text-slate-100' : 'text-white'
                              }`}
                            >
                              {noteLabel && (
                                <span
                                  className={`text-[10px] ${
                                    stepNoteDegree >= 0 ? 'text-emerald-200' : 'text-white'
                                  }`}
                                >
                                  {noteLabel}
                                </span>
                              )}
                              {ratchet > 1 && <span className="text-[9px]">{ratchet}×</span>}
                              {prob < 100 && (
                                <span className="text-[8px] opacity-95">{prob}%</span>
                              )}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}
    </section>
  );
}

import { Music2, RotateCcw, Volume2 } from 'lucide-react';
import { TrackId, TrackState } from '../engine/types';
import { getTrackDisplayMeta } from '../engine/instrumentLibrary';

interface ChannelMixerProps {
  tracks: TrackState[];
  isPlaying: boolean;
  globalStep: number;
  stereoWidth: number;
  onUpdateTrackMix: (
    trackId: TrackId,
    patch: Partial<
      Pick<TrackState, 'volume' | 'pan' | 'tuneSemitones' | 'tone' | 'reverbSend' | 'delaySend'>
    >
  ) => void;
  onToggleMute: (trackId: TrackId) => void;
  onToggleSolo: (trackId: TrackId) => void;
  onAuditionTrack: (trackId: TrackId) => void;
  onOpenInstrumentLibrary: (trackId: TrackId) => void;
  onStereoWidthChange: (width: number) => void;
  onResetMix: () => void;
}

function volumeToDb(vol: number): string {
  if (vol <= 0.005) return '-∞';
  const db = 20 * Math.log10(vol);
  return `${db > -0.05 ? '0.0' : db.toFixed(1)}`;
}

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.03) return 'C';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L${pct}` : `R${pct}`;
}

export function ChannelMixer({
  tracks,
  isPlaying,
  globalStep,
  stereoWidth,
  onUpdateTrackMix,
  onToggleMute,
  onToggleSolo,
  onAuditionTrack,
  onOpenInstrumentLibrary,
  onStereoWidthChange,
  onResetMix,
}: ChannelMixerProps) {
  const anySolo = tracks.some((t) => t.solo);

  return (
    <div data-testid="channel-mixer-console" className="p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-200">8-Channel Studio Console</span>
          <span aria-hidden="true">·</span>
          <span>Per-voice gain, stereo pan, tuning, tone shaping, and FX sends</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 chrome-well rounded-md px-2.5 py-1.5">
            <label
              htmlFor="master-stereo-width"
              className="text-[11px] font-medium text-slate-300 whitespace-nowrap"
            >
              Stereo Width
            </label>
            <input
              id="master-stereo-width"
              type="range"
              min={0}
              max={150}
              value={stereoWidth}
              onChange={(e) => onStereoWidthChange(Number(e.target.value))}
              className="studio-slider w-20 h-4"
            />
            <span className="font-mono tabular-nums text-[11px] text-cyan-300 w-9 text-right">
              {stereoWidth}%
            </span>
          </div>

          <button
            type="button"
            onClick={onResetMix}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-200 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
            <span>Reset Console</span>
          </button>
        </div>
      </div>

      {/* 8 Studio Channel Strips */}
      <div className="overflow-x-auto pb-1">
        <div className="grid grid-cols-4 lg:grid-cols-8 gap-2.5 min-w-[760px]">
          {tracks.map((track) => {
            const display = getTrackDisplayMeta(track);
            const isAudible = anySolo ? track.solo : !track.muted;
            const pan = track.pan ?? 0;
            const tune = track.tuneSemitones ?? 0;
            const tone = track.tone ?? 0;
            const revSend = track.reverbSend ?? (track.id === 'kick' ? 12 : 65);
            const dlySend = track.delaySend ?? (track.id === 'kick' ? 0 : 45);
            const trackLen = Math.max(2, track.length || track.steps.length);
            const localStep = globalStep % trackLen;
            const currentVel = isPlaying && isAudible ? (track.steps[localStep] ?? 0) : 0;
            const meterPct =
              currentVel === 3
                ? Math.round(track.volume * 96)
                : currentVel === 2
                  ? Math.round(track.volume * 72)
                  : currentVel === 1
                    ? Math.round(track.volume * 38)
                    : 0;

            return (
              <div
                key={track.id}
                data-testid={`mixer-strip-${track.id}`}
                className={`chrome-well rounded-lg p-2.5 flex flex-col gap-2.5 transition-opacity ${
                  isAudible ? 'opacity-100' : 'opacity-45'
                }`}
              >
                {/* Channel Header & Swap */}
                <div className="flex items-start justify-between gap-1 border-b border-slate-400/15 pb-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] text-cyan-300/90 uppercase">
                      {display.shortName} · {track.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenInstrumentLibrary(track.id)}
                      title={`Swap instrument (${display.name})`}
                      className="text-xs font-semibold text-slate-100 hover:text-cyan-300 truncate block w-full text-left mt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
                    >
                      {display.name}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenInstrumentLibrary(track.id)}
                    aria-label={`Change instrument for ${track.name}`}
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800 shrink-0"
                  >
                    <Music2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                {/* Pan */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-400">PAN</span>
                    <span className="text-slate-200 tabular-nums">{formatPan(pan)}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={Math.round(pan * 100)}
                    aria-label={`${track.name} stereo pan`}
                    onChange={(e) =>
                      onUpdateTrackMix(track.id, { pan: Number(e.target.value) / 100 })
                    }
                    className="studio-slider w-full h-3.5"
                  />
                </div>

                {/* Pitch Tune */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-400">TUNE</span>
                    <span className="text-cyan-200 tabular-nums">
                      {tune > 0 ? `+${tune}` : tune} st
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    value={tune}
                    aria-label={`${track.name} pitch tuning in semitones`}
                    onChange={(e) =>
                      onUpdateTrackMix(track.id, { tuneSemitones: Number(e.target.value) })
                    }
                    className="studio-slider w-full h-3.5"
                  />
                </div>

                {/* Tone Filter */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-400">TONE</span>
                    <span className="text-slate-200 tabular-nums">
                      {tone > 0 ? `+${tone}` : tone}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={tone}
                    aria-label={`${track.name} tone filter`}
                    onChange={(e) =>
                      onUpdateTrackMix(track.id, { tone: Number(e.target.value) })
                    }
                    className="studio-slider w-full h-3.5"
                  />
                </div>

                {/* FX Sends (Reverb & Delay) */}
                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-400/10">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] font-mono text-slate-400 flex justify-between">
                      <span>REV</span>
                      <span className="tabular-nums text-emerald-300">{revSend}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={revSend}
                      aria-label={`${track.name} reverb send`}
                      onChange={(e) =>
                        onUpdateTrackMix(track.id, { reverbSend: Number(e.target.value) })
                      }
                      className="studio-slider w-full h-3"
                    />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] font-mono text-slate-400 flex justify-between">
                      <span>DLY</span>
                      <span className="tabular-nums text-fuchsia-300">{dlySend}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={dlySend}
                      aria-label={`${track.name} delay send`}
                      onChange={(e) =>
                        onUpdateTrackMix(track.id, { delaySend: Number(e.target.value) })
                      }
                      className="studio-slider w-full h-3"
                    />
                  </div>
                </div>

                {/* Gain Fader + Live Channel Signal Meter */}
                <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-400/15">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-400">GAIN</span>
                    <span className="text-slate-100 font-semibold tabular-nums">
                      {volumeToDb(track.volume)} dB
                    </span>
                  </div>

                  {/* Signal Activity Bar */}
                  <div
                    aria-hidden="true"
                    className="h-1.5 w-full bg-[#060912] rounded-full overflow-hidden border border-slate-500/20"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-100"
                      style={{
                        width: `${meterPct}%`,
                        background:
                          meterPct > 84
                            ? '#fb7185'
                            : meterPct > 55
                              ? '#22d3ee'
                              : '#34d399',
                      }}
                    />
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(track.volume * 100)}
                    aria-label={`${track.name} mixer gain`}
                    onChange={(e) =>
                      onUpdateTrackMix(track.id, { volume: Number(e.target.value) / 100 })
                    }
                    className="studio-slider w-full h-4"
                  />
                </div>

                {/* Mute / Solo / Audition Strip */}
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onToggleMute(track.id)}
                    aria-pressed={track.muted}
                    aria-label={`Mute ${track.name} in mixer`}
                    className={`h-7 text-[11px] font-mono font-semibold rounded transition-colors ${
                      track.muted
                        ? 'bg-rose-600 text-white'
                        : 'chrome-btn text-slate-300 hover:text-white'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSolo(track.id)}
                    aria-pressed={track.solo}
                    aria-label={`Solo ${track.name} in mixer`}
                    className={`h-7 text-[11px] font-mono font-semibold rounded transition-colors ${
                      track.solo
                        ? 'bg-amber-500 text-slate-950'
                        : 'chrome-btn text-slate-300 hover:text-white'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={() => onAuditionTrack(track.id)}
                    aria-label={`Audition ${track.name} from mixer`}
                    title={`Audition ${display.name}`}
                    className="h-7 inline-flex items-center justify-center rounded chrome-btn text-cyan-300 hover:text-amber-300"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

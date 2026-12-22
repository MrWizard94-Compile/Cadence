import { useMemo } from 'react';
import { Power, RotateCcw, Sliders } from 'lucide-react';
import { EqConfig, EqPresetId } from '../engine/types';
import {
  EQ_BANDS,
  EQ_PRESETS,
  applyEqPreset,
  clampEqGainDb,
  sampleEqCurve,
} from '../engine/equalizer';

interface EqualizerPanelProps {
  eq: EqConfig;
  reverbSend: number;
  onEqChange: (next: EqConfig) => void;
  onReverbSendChange: (value: number) => void;
}

const SVG_WIDTH = 560;
const SVG_HEIGHT = 124;
const PAD_X = 14;
const PAD_Y = 12;

function dbToY(db: number): number {
  const clamped = Math.max(-14, Math.min(14, db));
  const norm = (14 - clamped) / 28;
  return PAD_Y + norm * (SVG_HEIGHT - PAD_Y * 2);
}

function freqToX(freqHz: number): number {
  const minLog = Math.log2(30);
  const maxLog = Math.log2(20000);
  const norm = (Math.log2(Math.max(30, Math.min(20000, freqHz))) - minLog) / (maxLog - minLog);
  return PAD_X + norm * (SVG_WIDTH - PAD_X * 2);
}

export function EqualizerPanel({
  eq,
  reverbSend,
  onEqChange,
  onReverbSendChange,
}: EqualizerPanelProps) {
  const curveData = useMemo(() => {
    const pts = sampleEqCurve(eq, 72);
    const coords = pts.map((p) => ({
      x: PAD_X + p.normX * (SVG_WIDTH - PAD_X * 2),
      y: dbToY(p.db),
    }));
    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const zeroY = dbToY(0);
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;
    return { linePath, areaPath, zeroY };
  }, [eq]);

  const handleBandChange = (index: number, nextDb: number) => {
    const nextGains = [...eq.gains];
    nextGains[index] = clampEqGainDb(nextDb);
    onEqChange({
      enabled: true,
      presetId: 'custom',
      gains: nextGains,
    });
  };

  const handlePresetSelect = (presetId: Exclude<EqPresetId, 'custom'>) => {
    onEqChange(applyEqPreset(presetId));
  };

  return (
    <section
      aria-label="Master 8-band equalizer"
      data-testid="equalizer-panel"
      className="chrome-panel rounded-xl p-5 flex flex-col gap-4 h-full"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sliders className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold chrome-text">
              Master 8-Band Equalizer
            </h2>
            <p className="text-xs text-slate-400">
              Parametric mastering EQ and stereo studio room reverb
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={eq.enabled}
            onClick={() => onEqChange({ ...eq, enabled: !eq.enabled })}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              eq.enabled
                ? 'neon-active-surface'
                : 'chrome-btn text-slate-400 hover:text-slate-100'
            }`}
          >
            <Power className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{eq.enabled ? 'EQ Active' : 'Bypassed'}</span>
          </button>

          <button
            type="button"
            onClick={() => handlePresetSelect('flat')}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-300 hover:text-cyan-200 chrome-btn rounded-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Flat</span>
          </button>
        </div>
      </div>

      {/* Presets + Room Reverb Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Equalizer presets"
          className="flex flex-wrap items-center gap-1.5"
        >
          {EQ_PRESETS.map((preset) => {
            const active = eq.enabled && eq.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                aria-pressed={active}
                onClick={() => handlePresetSelect(preset.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'neon-active-surface'
                    : 'chrome-btn text-slate-300 hover:text-slate-100'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 min-w-[175px]">
          <label htmlFor="studio-reverb-slider" className="text-xs font-medium text-slate-300 whitespace-nowrap">
            Room Reverb
          </label>
          <input
            id="studio-reverb-slider"
            type="range"
            min={0}
            max={75}
            value={reverbSend}
            onChange={(e) => onReverbSendChange(Number(e.target.value))}
            className="w-24 cursor-pointer"
          />
          <span className="font-mono tabular-nums text-xs text-cyan-300 w-8 text-right">
            {reverbSend}%
          </span>
        </div>
      </div>

      {/* Live Frequency Response Curve SVG */}
      <div className="chrome-well rounded-lg px-2 py-1.5 overflow-hidden">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full h-[112px] block"
          role="img"
          aria-label={`Master equalizer frequency curve (${eq.enabled ? eq.presetId : 'bypassed'})`}
        >
          <defs>
            <linearGradient id="eqPrismStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00E5FF" />
              <stop offset="25%" stopColor="#10B981" />
              <stop offset="50%" stopColor="#FACC15" />
              <stop offset="75%" stopColor="#FF3D7F" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
            <linearGradient id="eqPrismFill" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.22" />
              <stop offset="35%" stopColor="#10B981" stopOpacity="0.16" />
              <stop offset="68%" stopColor="#FF3D7F" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#A855F7" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Horizontal dB grid lines (+6, 0, -6 dB) */}
          {([-6, 0, 6] as const).map((db) => {
            const y = dbToY(db);
            return (
              <line
                key={db}
                x1={PAD_X}
                y1={y}
                x2={SVG_WIDTH - PAD_X}
                y2={y}
                stroke={db === 0 ? 'rgba(203,213,225,0.28)' : 'rgba(148,163,184,0.12)'}
                strokeDasharray={db === 0 ? undefined : '3 4'}
                strokeWidth={1}
              />
            );
          })}

          {/* Vertical frequency guides */}
          {EQ_BANDS.map((band) => {
            const x = freqToX(band.freqHz);
            return (
              <line
                key={band.id}
                x1={x}
                y1={PAD_Y}
                x2={x}
                y2={SVG_HEIGHT - PAD_Y}
                stroke="rgba(148,163,184,0.10)"
                strokeWidth={1}
              />
            );
          })}

          {/* Response Curve Area & Line */}
          <path
            d={curveData.areaPath}
            fill="url(#eqPrismFill)"
            opacity={eq.enabled ? 1 : 0.2}
          />
          <path
            d={curveData.linePath}
            fill="none"
            stroke="url(#eqPrismStroke)"
            strokeWidth={eq.enabled ? 2.5 : 1.5}
            strokeLinecap="round"
            opacity={eq.enabled ? 1 : 0.35}
          />

          {/* Interactive Band Nodes */}
          {EQ_BANDS.map((band, idx) => {
            const x = freqToX(band.freqHz);
            const gain = eq.enabled ? (eq.gains[idx] ?? 0) : 0;
            const y = dbToY(gain);
            return (
              <circle
                key={band.id}
                cx={x}
                cy={y}
                r={3.5}
                fill="#0A0E18"
                stroke="#E2E8F0"
                strokeWidth={1.6}
                opacity={eq.enabled ? 1 : 0.4}
              />
            );
          })}
        </svg>
      </div>

      {/* 8-Band Precision Fader Grid */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
        {EQ_BANDS.map((band, idx) => {
          const gain = eq.gains[idx] ?? 0;
          const formatted = gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1);
          const percentFill = ((gain + 12) / 24) * 100;
          return (
            <div
              key={band.id}
              className="chrome-well rounded-lg px-2 py-2.5 flex flex-col items-center gap-2"
            >
              <span
                className={`font-mono tabular-nums text-[11px] font-semibold ${
                  !eq.enabled
                    ? 'text-slate-500'
                    : gain > 0
                      ? 'text-cyan-300'
                      : gain < 0
                        ? 'text-fuchsia-300'
                        : 'text-slate-300'
                }`}
              >
                {formatted}
              </span>

              {/* Visual vertical bar + accessible native range slider */}
              <div className="relative h-20 w-7 flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="w-1.5 h-full rounded-full bg-slate-800/90 overflow-hidden relative"
                >
                  <div
                    className="absolute bottom-0 left-0 right-0 rounded-full transition-all duration-75"
                    style={{
                      height: `${percentFill}%`,
                      background: eq.enabled
                        ? 'linear-gradient(180deg, #00E5FF 0%, #A855F7 100%)'
                        : '#475569',
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={gain}
                  aria-label={`${band.label} Hz band gain in dB`}
                  onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                  onDoubleClick={() => handleBandChange(idx, 0)}
                  className="absolute w-20 h-7 -rotate-90 opacity-0 cursor-pointer focus-visible:opacity-100"
                />
              </div>

              <span className="font-mono text-[10px] font-medium text-slate-400">
                {band.label}Hz
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

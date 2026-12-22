import { useEffect, useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { VisualizerMode } from '../engine/types';
import { AudioVisualizerSnapshot } from '../engine/audioEngine';

interface AudioVisualizerProps {
  isPlaying: boolean;
  bpm: number;
  getSnapshot: () => AudioVisualizerSnapshot;
}

const VISUALIZER_MODES: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'oscilloscope', label: 'Oscilloscope' },
  { id: 'radial', label: 'Radial' },
  { id: 'mirror', label: 'Mirror' },
];

export function AudioVisualizer({
  isPlaying,
  bpm,
  getSnapshot,
}: AudioVisualizerProps) {
  const [mode, setMode] = useState<VisualizerMode>('spectrum');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<VisualizerMode>(mode);
  const playingRef = useRef<boolean>(isPlaying);
  const bpmRef = useRef<number>(bpm);
  const getSnapshotRef = useRef(getSnapshot);
  const peakHoldRef = useRef<Float32Array>(new Float32Array(48));
  const meterSmoothRef = useRef({ left: 0, right: 0 });

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    getSnapshotRef.current = getSnapshot;
  }, [getSnapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startTs = performance.now();

    const draw = (nowTs: number) => {
      rafId = window.requestAnimationFrame(draw);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(150, Math.floor(rect.height));

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep obsidian studio backdrop
      ctx.fillStyle = '#070A12';
      ctx.fillRect(0, 0, width, height);

      // Subtle chrome horizontal grid hairlines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 1;
      for (let g = 1; g <= 3; g++) {
        const gy = Math.round((height / 4) * g) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width - 34, gy);
        ctx.stroke();
      }

      const snap = getSnapshotRef.current();
      const elapsed = (nowTs - startTs) * 0.001;
      const hueBase = (elapsed * 32) % 360;
      const plotW = width - 40; // Reserve right strip for stereo L/R level meters
      const plotH = height - 18;
      const activeMode = modeRef.current;
      const beatPhase = elapsed * (bpmRef.current / 60) * Math.PI * 2;

      // Smooth stereo meters
      const targetL = snap.isActive ? snap.peakLeft : playingRef.current ? 0.08 : 0.02;
      const targetR = snap.isActive ? snap.peakRight : playingRef.current ? 0.08 : 0.02;
      meterSmoothRef.current.left =
        targetL > meterSmoothRef.current.left
          ? targetL
          : meterSmoothRef.current.left * 0.88 + targetL * 0.12;
      meterSmoothRef.current.right =
        targetR > meterSmoothRef.current.right
          ? targetR
          : meterSmoothRef.current.right * 0.88 + targetR * 0.12;

      if (activeMode === 'spectrum' || activeMode === 'mirror') {
        const barCount = 44;
        const gap = 2.5;
        const barW = Math.max(2, (plotW - 16 - gap * (barCount - 1)) / barCount);
        const freqData = snap.frequencyData;
        const peakHold = peakHoldRef.current;

        for (let i = 0; i < barCount; i++) {
          // Logarithmic bin mapping for natural musical spectrum spacing
          const binIdx = Math.min(
            freqData.length - 1,
            Math.floor(Math.pow(i / barCount, 1.35) * (freqData.length * 0.82))
          );
          let mag = snap.isActive ? freqData[binIdx] / 255 : 0;
          if (!snap.isActive) {
            // Subtle breathing obsidian-chrome idle shimmer
            mag =
              0.055 +
              0.045 * Math.sin(elapsed * 2.2 + i * 0.28) +
              0.025 * Math.cos(beatPhase * 0.5 - i * 0.14);
          }

          peakHold[i] = Math.max(mag, peakHold[i] - 0.012);
          const x = 10 + i * (barW + gap);
          const hue = (hueBase + (i / barCount) * 260) % 360;

          if (activeMode === 'spectrum') {
            const barH = Math.max(3, mag * (plotH - 12));
            const y = plotH - barH;
            const grad = ctx.createLinearGradient(0, y, 0, plotH);
            grad.addColorStop(0, `hsla(${hue}, 95%, 64%, 0.96)`);
            grad.addColorStop(1, `hsla(${(hue + 38) % 360}, 90%, 42%, 0.42)`);
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, barW, barH);

            // Chrome peak-hold cap
            const capY = plotH - Math.max(3, peakHold[i] * (plotH - 12)) - 3;
            ctx.fillStyle = '#E2E8F0';
            ctx.fillRect(x, capY, barW, 2);
          } else {
            // Dual Mirror Mode
            const midY = plotH / 2 + 4;
            const halfH = Math.max(2, mag * (plotH * 0.45));
            const grad = ctx.createLinearGradient(0, midY - halfH, 0, midY + halfH);
            grad.addColorStop(0, `hsla(${hue}, 96%, 66%, 0.95)`);
            grad.addColorStop(0.5, '#E2E8F0');
            grad.addColorStop(1, `hsla(${(hue + 60) % 360}, 92%, 56%, 0.9)`);
            ctx.fillStyle = grad;
            ctx.fillRect(x, midY - halfH, barW, halfH * 2);
          }
        }

        // Frequency footer labels
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.font = '10px "JetBrains Mono", monospace';
        const labels = ['60Hz', '250Hz', '1kHz', '4kHz', '12kHz'];
        labels.forEach((lbl, idx) => {
          const lx = 10 + (idx / (labels.length - 1)) * (plotW - 44);
          ctx.fillText(lbl, lx, height - 4);
        });
      } else if (activeMode === 'oscilloscope') {
        const wave = snap.waveformData;
        const midY = height / 2;
        const grad = ctx.createLinearGradient(10, 0, plotW, 0);
        grad.addColorStop(0, `hsl(${hueBase}, 95%, 62%)`);
        grad.addColorStop(0.35, `hsl(${(hueBase + 110) % 360}, 95%, 60%)`);
        grad.addColorStop(0.7, `hsl(${(hueBase + 220) % 360}, 95%, 62%)`);
        grad.addColorStop(1, `hsl(${(hueBase + 310) % 360}, 95%, 65%)`);

        ctx.beginPath();
        const samples = Math.min(wave.length, 180);
        for (let i = 0; i < samples; i++) {
          const x = 10 + (i / (samples - 1)) * (plotW - 14);
          let norm = snap.isActive ? (wave[i] - 128) / 128 : 0;
          if (!snap.isActive) {
            norm = 0.08 * Math.sin(i * 0.14 + elapsed * 3.2) * Math.sin((i / samples) * Math.PI);
          }
          const y = midY + norm * (height * 0.4);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // Subtle chrome center trace
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(10, midY);
        ctx.lineTo(plotW - 4, midY);
        ctx.stroke();
      } else {
        // Radial 360° Prismatic Spectrum Ring
        const cx = plotW / 2;
        const cy = height / 2;
        const baseR = Math.min(plotW, height) * 0.25;
        const spokeCount = 64;
        const freqData = snap.frequencyData;

        // Brushed chrome inner core ring
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        for (let i = 0; i < spokeCount; i++) {
          const angle = (i / spokeCount) * Math.PI * 2 - Math.PI / 2;
          const bin = Math.min(freqData.length - 1, Math.floor((i / spokeCount) * (freqData.length * 0.72)));
          let mag = snap.isActive ? freqData[bin] / 255 : 0;
          if (!snap.isActive) {
            mag = 0.14 + 0.08 * Math.sin(elapsed * 2.5 + i * 0.35);
          }
          const len = 6 + mag * (Math.min(plotW, height) * 0.22);
          const x1 = cx + Math.cos(angle) * (baseR + 3);
          const y1 = cy + Math.sin(angle) * (baseR + 3);
          const x2 = cx + Math.cos(angle) * (baseR + 3 + len);
          const y2 = cy + Math.sin(angle) * (baseR + 3 + len);
          const hue = (hueBase + (i / spokeCount) * 360) % 360;
          ctx.strokeStyle = `hsla(${hue}, 95%, 64%, 0.92)`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      // Stereo L/R Peak Level Meters on right edge
      const meterX = width - 28;
      const meterTop = 10;
      const meterH = height - 28;
      const meterW = 8;

      const drawMeter = (mx: number, level: number, label: string) => {
        ctx.fillStyle = '#0F1523';
        ctx.fillRect(mx, meterTop, meterW, meterH);
        const fillH = Math.max(2, Math.min(1, level) * meterH);
        const mGrad = ctx.createLinearGradient(0, meterTop, 0, meterTop + meterH);
        mGrad.addColorStop(0, '#FF3D7F');
        mGrad.addColorStop(0.28, '#FACC15');
        mGrad.addColorStop(0.65, '#10B981');
        mGrad.addColorStop(1, '#00E5FF');
        ctx.fillStyle = mGrad;
        ctx.fillRect(mx, meterTop + (meterH - fillH), meterW, fillH);

        ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText(label, mx + 1, height - 5);
      };

      drawMeter(meterX, meterSmoothRef.current.left, 'L');
      drawMeter(meterX + 12, meterSmoothRef.current.right, 'R');

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <section
      aria-label="Live audio visualizer"
      data-testid="audio-visualizer"
      className="chrome-panel rounded-xl p-5 flex flex-col gap-3.5 h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-fuchsia-300 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold chrome-text">
              Live Audio Visualizer
            </h2>
            <p className="text-xs text-slate-400">
              Real-time FFT spectrum, oscilloscope, and stereo L/R meters
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Audio visualizer display mode"
          className="flex items-center gap-1 p-0.5 chrome-well rounded-md"
        >
          {VISUALIZER_MODES.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(m.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  active
                    ? 'neon-active-surface'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-[210px] rounded-lg overflow-hidden border border-slate-400/20 bg-[#070A12]">
        <canvas
          ref={canvasRef}
          data-testid="audio-visualizer-canvas"
          aria-label={`Live audio ${mode} analyzer canvas`}
          className="w-full h-full block min-h-[210px]"
        />
      </div>
    </section>
  );
}

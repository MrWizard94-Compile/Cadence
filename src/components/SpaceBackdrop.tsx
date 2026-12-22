import { useEffect, useRef } from 'react';

interface SpaceBackdropProps {
  isPlaying: boolean;
  bpm: number;
}

interface Star {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: string;
  isHero: boolean;
  spikeScale: number;
  driftX: number;
  driftY: number;
}

interface NebulaCloud {
  x: number;
  y: number;
  radius: number;
  hue: number;
  hueSpeed: number;
  alpha: number;
  driftPhase: number;
  aspect: number;
  rotation: number;
}

interface PersistentNova {
  x: number;
  y: number;
  coreRadius: number;
  haloRadius: number;
  hue: number;
  secondaryHue: number;
  pulseSpeed: number;
  pulsePhase: number;
  rotationSpeed: number;
}

interface NovaFlash {
  x: number;
  y: number;
  bornAt: number;
  duration: number;
  maxRadius: number;
  hue: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  bornAt: number;
  duration: number;
  hue: number;
}

const STAR_COLORS = [
  '#FFFFFF',
  '#E0F2FE',
  '#BAE6FD',
  '#F5D0FE',
  '#FEF08A',
  '#A7F3D0',
  '#C7D2FE',
  '#FDE68A',
];

function createSeededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function SpaceBackdrop({ isPlaying, bpm }: SpaceBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef({ isPlaying, bpm });

  useEffect(() => {
    liveRef.current = { isPlaying, bpm };
  }, [isPlaying, bpm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const rng = createSeededRng(0x5a9e41d7);

    // Build 3-layer starfield + diagonal Milky Way stardust cluster + sparkling diffraction hero stars
    const stars: Star[] = [];
    const totalStars = 380;
    for (let i = 0; i < totalStars; i++) {
      const inMilkyWayBand = i >= 300;
      const tier = rng();
      const isHero = !inMilkyWayBand && tier > 0.85;
      const isMid = !isHero && tier > 0.5;
      let sx = rng();
      let sy = rng();
      if (inMilkyWayBand) {
        // Diagonal sparkling stardust ribbon from bottom-left to top-right
        const along = rng();
        const spread = (rng() - 0.5 + (rng() - 0.5)) * 0.22;
        sx = (along + spread + 1) % 1;
        sy = (1 - along * 0.85 + spread * 0.75 + 1) % 1;
      }
      stars.push({
        x: sx,
        y: sy,
        radius: isHero
          ? 1.7 + rng() * 1.5
          : isMid
            ? 0.95 + rng() * 0.85
            : 0.45 + rng() * 0.6,
        baseAlpha: isHero ? 0.84 + rng() * 0.16 : isMid ? 0.52 + rng() * 0.42 : 0.28 + rng() * 0.45,
        twinkleSpeed: isHero ? 1.8 + rng() * 2.6 : 0.8 + rng() * 2.0,
        twinklePhase: rng() * Math.PI * 2,
        color: STAR_COLORS[Math.floor(rng() * STAR_COLORS.length)],
        isHero,
        spikeScale: isHero ? 6.5 + rng() * 7.5 : 0,
        driftX: (rng() - 0.5) * 0.000018,
        driftY: (rng() - 0.5) * 0.000014,
      });
    }

    // Compact, distant deep-space nebula wisps so the surrounding cosmos stays pure void black
    const nebulae: NebulaCloud[] = [
      { x: 0.08, y: 0.15, radius: 0.17, hue: 192, hueSpeed: 2.2, alpha: 0.08, driftPhase: 0.4, aspect: 1.4, rotation: -0.35 },
      { x: 0.92, y: 0.16, radius: 0.18, hue: 298, hueSpeed: 2.6, alpha: 0.08, driftPhase: 1.9, aspect: 1.35, rotation: 0.42 },
      { x: 0.12, y: 0.84, radius: 0.16, hue: 332, hueSpeed: 2.4, alpha: 0.06, driftPhase: 4.5, aspect: 1.3, rotation: 0.28 },
      { x: 0.89, y: 0.82, radius: 0.17, hue: 162, hueSpeed: 2.0, alpha: 0.06, driftPhase: 5.7, aspect: 1.25, rotation: -0.48 },
    ];

    // Persistent radiant novae framing both the upper sky corridor and outer margins
    const persistentNovae: PersistentNova[] = [
      { x: 0.025, y: 0.24, coreRadius: 4.4, haloRadius: 88, hue: 192, secondaryHue: 295, pulseSpeed: 1.15, pulsePhase: 0.2, rotationSpeed: 0.08 },
      { x: 0.975, y: 0.24, coreRadius: 5.0, haloRadius: 96, hue: 318, secondaryHue: 42, pulseSpeed: 0.92, pulsePhase: 2.1, rotationSpeed: -0.06 },
      { x: 0.40, y: 0.095, coreRadius: 3.2, haloRadius: 56, hue: 185, secondaryHue: 265, pulseSpeed: 1.35, pulsePhase: 1.3, rotationSpeed: 0.11 },
      { x: 0.68, y: 0.092, coreRadius: 3.5, haloRadius: 62, hue: 38, secondaryHue: 328, pulseSpeed: 1.12, pulsePhase: 3.4, rotationSpeed: -0.09 },
      { x: 0.972, y: 0.76, coreRadius: 4.2, haloRadius: 84, hue: 165, secondaryHue: 215, pulseSpeed: 1.28, pulsePhase: 4.0, rotationSpeed: 0.09 },
      { x: 0.028, y: 0.78, coreRadius: 4.5, haloRadius: 88, hue: 38, secondaryHue: 335, pulseSpeed: 1.05, pulsePhase: 5.3, rotationSpeed: -0.07 },
    ];

    let novaFlashes: NovaFlash[] = [];
    let shootingStars: ShootingStar[] = [];
    let nextNovaAt = 0.9;
    let nextMeteorAt = 1.6;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const drawDiffractionStar = (
      cx: number,
      cy: number,
      coreR: number,
      spikeLen: number,
      angle: number,
      alpha: number,
      tintCss: string,
      sixPoint = false
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';

      // Primary & secondary diffraction spikes
      const arms = sixPoint ? [0, Math.PI / 3, (2 * Math.PI) / 3] : [0, Math.PI / 2];
      for (let i = 0; i < arms.length; i++) {
        ctx.save();
        ctx.rotate(arms[i]);
        const len = i === 0 ? spikeLen : spikeLen * (sixPoint ? 0.78 : 0.85);
        const grad = ctx.createLinearGradient(-len, 0, len, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.38, tintCss);
        grad.addColorStop(0.5, `rgba(255,255,255,${Math.min(1, alpha * 1.15)})`);
        grad.addColorStop(0.62, tintCss);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.quadraticCurveTo(0, -Math.max(0.7, coreR * 0.48), len, 0);
        ctx.quadraticCurveTo(0, Math.max(0.7, coreR * 0.48), -len, 0);
        ctx.fill();
        ctx.restore();
      }

      // Incandescent stellar core
      const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 3.4);
      coreGrad.addColorStop(0, `rgba(255,255,255,${Math.min(1, alpha * 1.1)})`);
      coreGrad.addColorStop(0.32, tintCss);
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const startTime = performance.now();
    let rafId = 0;

    const render = (nowMs: number) => {
      const t = prefersReducedMotion ? 12.5 : (nowMs - startTime) / 1000;
      const { isPlaying: playing, bpm: activeBpm } = liveRef.current;
      const beatPulse =
        playing && !prefersReducedMotion
          ? Math.pow(0.5 + 0.5 * Math.cos((t * activeBpm * Math.PI) / 30), 3)
          : 0;

      // 1. Pure obsidian void-black far space background
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle localized cosmic dust wisps (tightly bounded so surrounding space remains pitch black)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const maxDim = Math.max(width, height);
      for (const neb of nebulae) {
        const nx = (neb.x + Math.sin(t * 0.08 + neb.driftPhase) * 0.02) * width;
        const ny = (neb.y + Math.cos(t * 0.065 + neb.driftPhase) * 0.015) * height;
        const rad = neb.radius * maxDim;
        const hue = (neb.hue + t * neb.hueSpeed) % 360;
        const breathe = 0.88 + 0.12 * Math.sin(t * 0.45 + neb.driftPhase) + beatPulse * 0.08;

        ctx.save();
        ctx.translate(nx, ny);
        ctx.rotate(neb.rotation + Math.sin(t * 0.05 + neb.driftPhase) * 0.06);
        ctx.scale(neb.aspect, 1);

        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, `hsla(${hue}, 88%, 58%, ${neb.alpha * breathe})`);
        g.addColorStop(0.32, `hsla(${(hue + 28) % 360}, 82%, 44%, ${neb.alpha * 0.36 * breathe})`);
        g.addColorStop(0.65, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 3. Persistent Radiant Novae (crisp glowing stellar nurseries suspended in void black)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const nova of persistentNovae) {
        const cx = nova.x * width;
        const cy = nova.y * height;
        const pulse =
          0.84 + 0.16 * Math.sin(t * nova.pulseSpeed + nova.pulsePhase) + beatPulse * 0.16;
        const hue = (nova.hue + t * 5.5) % 360;
        const secHue = (nova.secondaryHue + t * 4.2) % 360;
        const haloR = nova.haloRadius * pulse;

        // Compact nova gas shell with sharp falloff into void black
        const shell = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
        shell.addColorStop(0, `hsla(${hue}, 100%, 92%, ${0.44 * pulse})`);
        shell.addColorStop(0.16, `hsla(${hue}, 95%, 65%, ${0.24 * pulse})`);
        shell.addColorStop(0.42, `hsla(${secHue}, 90%, 50%, ${0.08 * pulse})`);
        shell.addColorStop(0.78, 'rgba(0,0,0,0)');
        shell.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = shell;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate concentric nova shockwave ring
        const ringPhase = (t * 0.18 + nova.pulsePhase) % 1;
        const ringR = 14 + ringPhase * haloR * 0.82;
        const ringAlpha = Math.sin(ringPhase * Math.PI) * 0.24;
        ctx.strokeStyle = `hsla(${hue}, 95%, 78%, ${ringAlpha})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        drawDiffractionStar(
          cx,
          cy,
          nova.coreRadius * (0.92 + beatPulse * 0.2),
          nova.haloRadius * 0.44 * pulse,
          t * nova.rotationSpeed + nova.pulsePhase,
          0.95,
          `hsla(${hue}, 95%, 78%, 0.58)`,
          true
        );
      }
      ctx.restore();

      // 4. Sparkling 3-Depth Starfield
      for (const s of stars) {
        const sx = ((s.x + t * s.driftX) % 1 + 1) % 1 * width;
        const sy = ((s.y + t * s.driftY) % 1 + 1) % 1 * height;
        const twinkleWave = 0.5 + 0.5 * Math.sin(t * s.twinkleSpeed + s.twinklePhase);
        const glint = Math.pow(twinkleWave, s.isHero ? 2.4 : 1.6);
        const alpha = Math.min(1, s.baseAlpha * (0.35 + 0.65 * glint) + (s.isHero ? beatPulse * 0.18 : 0));

        if (s.isHero) {
          const spikeLen = s.spikeScale * (0.68 + 0.62 * glint + beatPulse * 0.25);
          drawDiffractionStar(
            sx,
            sy,
            s.radius * 0.72,
            spikeLen,
            s.twinklePhase * 0.35,
            alpha,
            s.color,
            false
          );
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 5. Spontaneous Supernova Bursts & Shooting Stars (Comets)
      if (!prefersReducedMotion) {
        if (t >= nextNovaAt) {
          // Bias nova flashes toward scenic edges & upper/lower sky so they sparkle visibly around panels
          const edgeBand = Math.random();
          const fx =
            edgeBand < 0.38
              ? 0.03 + Math.random() * 0.14
              : edgeBand < 0.76
                ? 0.83 + Math.random() * 0.14
                : 0.15 + Math.random() * 0.7;
          const fy =
            edgeBand >= 0.76
              ? Math.random() < 0.5
                ? 0.04 + Math.random() * 0.12
                : 0.86 + Math.random() * 0.11
              : 0.08 + Math.random() * 0.84;

          novaFlashes.push({
            x: fx,
            y: fy,
            bornAt: t,
            duration: 3.2 + Math.random() * 2.0,
            maxRadius: 58 + Math.random() * 75,
            hue: [188, 295, 42, 338, 162, 225][Math.floor(Math.random() * 6)],
          });
          nextNovaAt = t + 2.8 + Math.random() * 3.4;
        }

        if (t >= nextMeteorAt) {
          const fromLeft = Math.random() < 0.55;
          const startX = fromLeft ? Math.random() * width * 0.65 : width * (0.35 + Math.random() * 0.65);
          const startY = Math.random() * height * 0.42;
          const speed = 420 + Math.random() * 320;
          const angle = fromLeft
            ? 0.38 + Math.random() * 0.32
            : Math.PI - (0.38 + Math.random() * 0.32);

          shootingStars.push({
            x: startX,
            y: startY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            length: 95 + Math.random() * 110,
            bornAt: t,
            duration: 0.85 + Math.random() * 0.65,
            hue: [192, 48, 305, 165][Math.floor(Math.random() * 4)],
          });
          nextMeteorAt = t + 3.4 + Math.random() * 4.5;
        }

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Render active supernova flashes
        novaFlashes = novaFlashes.filter((nf) => t - nf.bornAt < nf.duration);
        for (const nf of novaFlashes) {
          const p = (t - nf.bornAt) / nf.duration;
          const flashPeak = p < 0.2 ? p / 0.2 : Math.pow(1 - (p - 0.2) / 0.8, 1.8);
          const cx = nf.x * width;
          const cy = nf.y * height;
          const ringR = nf.maxRadius * Math.pow(p, 0.55);

          // Expanding luminous shockwave ring
          ctx.strokeStyle = `hsla(${nf.hue}, 96%, 80%, ${flashPeak * 0.52})`;
          ctx.lineWidth = 1.6 * (1 - p * 0.6);
          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // Chromatic plasma bloom
          const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, ringR * 0.85 + 12);
          bloom.addColorStop(0, `rgba(255,255,255,${flashPeak * 0.85})`);
          bloom.addColorStop(0.28, `hsla(${nf.hue}, 96%, 72%, ${flashPeak * 0.45})`);
          bloom.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = bloom;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR * 0.85 + 12, 0, Math.PI * 2);
          ctx.fill();

          drawDiffractionStar(
            cx,
            cy,
            2.4 * flashPeak + 0.6,
            (22 + nf.maxRadius * 0.36) * flashPeak,
            p * 0.8,
            flashPeak,
            `hsla(${nf.hue}, 100%, 82%, ${flashPeak * 0.72})`,
            true
          );
        }

        // Render active shooting stars / comets
        shootingStars = shootingStars.filter((m) => t - m.bornAt < m.duration);
        for (const m of shootingStars) {
          const dt = t - m.bornAt;
          const p = dt / m.duration;
          const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
          const headX = m.x + m.vx * dt;
          const headY = m.y + m.vy * dt;
          const speedMag = Math.hypot(m.vx, m.vy) || 1;
          const tailX = headX - (m.vx / speedMag) * m.length;
          const tailY = headY - (m.vy / speedMag) * m.length;

          const grad = ctx.createLinearGradient(headX, headY, tailX, tailY);
          grad.addColorStop(0, `rgba(255, 255, 255, ${fade})`);
          grad.addColorStop(0.22, `hsla(${m.hue}, 95%, 76%, ${fade * 0.75})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(headX, headY);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          // Bright meteor head spark
          ctx.fillStyle = `rgba(255, 255, 255, ${fade})`;
          ctx.beginPath();
          ctx.arc(headX, headY, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="space-backdrop-canvas"
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
}

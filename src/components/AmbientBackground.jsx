import React, { useEffect, useRef } from 'react';

/**
 * AmbientBackground
 * Lightweight, non-intrusive animated background rendered behind the dashboard.
 * Combines a crisp CSS micro-dot grid with a 60fps Canvas layer of flowing
 * aurora-silk waves and subtle drifting constellation nodes.
 */
export default function AmbientBackground({ theme = 'light', showWaves = true, waveVariant = 'default' }) {
  const canvasRef = useRef(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let animationFrameId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // Drifting constellation nodes (forms crisp geometric triangles across viewport)
    const nodeCount = width < 640 ? 28 : 58;
    const nodes = Array.from({ length: nodeCount }, (_, i) => ({
      x: ((i * 137.5) % 100) * 0.01 * width,
      y: ((i * 73.1) % 100) * 0.01 * height,
      vx: (Math.sin(i * 1.7) * 0.22) + (i % 2 === 0 ? 0.08 : -0.08),
      vy: (Math.cos(i * 2.3) * 0.18) + (i % 3 === 0 ? 0.06 : -0.06),
      r: 1.4 + (i % 3) * 0.55,
      phase: i * 0.6,
    }));

    const defaultWaves = [
      {
        amp: 38,
        freq: 0.0022,
        speed: 0.00055,
        yOffset: 0.24,
        slope: 0,
        lightColor: 'rgba(59, 130, 246, 0.075)',
        darkColor: 'rgba(59, 130, 246, 0.11)',
        strokeLight: 'rgba(59, 130, 246, 0.16)',
        strokeDark: 'rgba(96, 165, 250, 0.22)',
      },
      {
        amp: 48,
        freq: 0.0017,
        speed: -0.00042,
        yOffset: 0.52,
        slope: 0,
        lightColor: 'rgba(99, 102, 241, 0.065)',
        darkColor: 'rgba(99, 102, 241, 0.10)',
        strokeLight: 'rgba(99, 102, 241, 0.14)',
        strokeDark: 'rgba(129, 140, 248, 0.20)',
      },
      {
        amp: 32,
        freq: 0.0028,
        speed: 0.00068,
        yOffset: 0.78,
        slope: 0,
        lightColor: 'rgba(14, 165, 233, 0.06)',
        darkColor: 'rgba(14, 165, 233, 0.09)',
        strokeLight: 'rgba(14, 165, 233, 0.14)',
        strokeDark: 'rgba(56, 189, 248, 0.18)',
      },
    ];

    const loginWaves = [
      {
        amp: 52,
        freq: 0.0014,
        speed: 0.00045,
        yOffset: 0.80,
        slope: -0.08,
        lightColor: 'rgba(79, 70, 229, 0.085)',
        darkColor: 'rgba(99, 102, 241, 0.13)',
        strokeLight: 'rgba(79, 70, 229, 0.22)',
        strokeDark: 'rgba(129, 140, 248, 0.28)',
      },
      {
        amp: 38,
        freq: 0.0021,
        speed: -0.00058,
        yOffset: 0.88,
        slope: 0.05,
        lightColor: 'rgba(14, 165, 233, 0.08)',
        darkColor: 'rgba(56, 189, 248, 0.11)',
        strokeLight: 'rgba(14, 165, 233, 0.20)',
        strokeDark: 'rgba(56, 189, 248, 0.25)',
      },
    ];

    const waves = waveVariant === 'login' ? loginWaves : defaultWaves;

    let startTime = performance.now();

    const draw = (now) => {
      const elapsed = prefersReducedMotion ? 0 : now - startTime;
      ctx.clearRect(0, 0, width, height);

      // 1. Flowing Aurora Silk Waves
      if (showWaves && waveVariant !== 'none') {
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w];
          const baseY = height * wave.yOffset;
          const phase = elapsed * wave.speed + w * 2.1;
          const slope = wave.slope || 0;

          ctx.beginPath();
          ctx.moveTo(0, height);
          const step = width < 640 ? 24 : 18;
          for (let x = 0; x <= width + step; x += step) {
            const tilt = (x / Math.max(width, 1) - 0.5) * height * slope;
            const y =
              baseY +
              tilt +
              Math.sin(x * wave.freq + phase) * wave.amp +
              Math.cos(x * wave.freq * 0.55 - phase * 0.8) * (wave.amp * 0.45);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, baseY - wave.amp * 1.5, 0, height);
          grad.addColorStop(0, isDark ? wave.darkColor : wave.lightColor);
          grad.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.fill();

          // Crisp subtle top ribbon line
          ctx.beginPath();
          for (let x = 0; x <= width + step; x += step) {
            const tilt = (x / Math.max(width, 1) - 0.5) * height * slope;
            const y =
              baseY +
              tilt +
              Math.sin(x * wave.freq + phase) * wave.amp +
              Math.cos(x * wave.freq * 0.55 - phase * 0.8) * (wave.amp * 0.45);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = isDark ? wave.strokeDark : wave.strokeLight;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }

      // 2. Drifting AI Constellation Nodes + Links
      const maxDist = width < 640 ? 135 : 195;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!prefersReducedMotion) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < -20) n.x = width + 20;
          if (n.x > width + 20) n.x = -20;
          if (n.y < -20) n.y = height + 20;
          if (n.y > height + 20) n.y = -20;
        }

        // Draw links to nearby nodes
        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const dx = n.x - m.x;
          const dy = n.y - m.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * (isDark ? 0.28 : 0.22);
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.strokeStyle = isDark
              ? `rgba(129, 140, 248, ${alpha})`
              : `rgba(59, 130, 246, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Draw node dot with soft pulse
        const pulse = prefersReducedMotion
          ? 1
          : 0.75 + 0.25 * Math.sin(elapsed * 0.002 + n.phase);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(147, 197, 253, ${0.42 * pulse})`
          : `rgba(37, 99, 235, ${0.28 * pulse})`;
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(draw);
      }
    };

    animationFrameId = requestAnimationFrame(draw);

    return () => {
      window.removeEventListener('resize', resize);
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [isDark, showWaves, waveVariant]);

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      aria-hidden="true"
    >
      {/* Crisp Micro-Dot Grid */}
      <div
        className="absolute inset-0 opacity-[0.45] dark:opacity-[0.25]"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px)'
            : 'radial-gradient(rgba(100, 116, 139, 0.22) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      {/* Flowing Aurora Waves & AI Constellation Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />
    </div>
  );
}

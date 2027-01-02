'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyWarmupInput,
  buildSessionSummary,
  createWarmupEngineState,
  stepWarmupEngine,
} from '@/engine/warmup/engine';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  CENTRAL_WALL,
  FIXED_DT_MS,
  type GhostFrame,
  type WarmupEngineState,
  type WarmupForm,
  type WarmupPhase,
  type WarmupSessionSummary,
} from '@/engine/warmup/types';
import {
  matchesKeybind,
  sampleGhostAtTime,
} from '@/components/warmup/ghostInterpolation';
import { playWarmupCue } from '@/components/warmup/warmupAudio';
import type { WarmupLcuDirective } from '@/lib/warmupLcuBridge';
import type { WarmupKeybinds } from '@/lib/warmupStore';

interface ArenaCanvasProps {
  phase: WarmupPhase;
  form: WarmupForm;
  seed: number;
  dailyDateKey: string | null;
  runNonce: number;
  keybinds: WarmupKeybinds;
  ghostEnabled: boolean;
  ghostFrames: readonly GhostFrame[];
  soundEnabled: boolean;
  lcuDirective: WarmupLcuDirective;
  manualPaused: boolean;
  onManualPauseChange: (paused: boolean) => void;
  onSnapshot: (state: WarmupEngineState, summary: WarmupSessionSummary) => void;
  onGameOver: (summary: WarmupSessionSummary) => void;
  onRestartRequested: () => void;
}

interface Palette {
  canvas: string;
  panel: string;
  border: string;
  text: string;
  muted: string;
  blue: string;
  red: string;
  purple: string;
  warning: string;
  success: string;
}

function readPalette(el: HTMLElement | null): Palette {
  const cs = el ? getComputedStyle(el) : null;
  const get = (name: string, fallback: string) =>
    cs?.getPropertyValue(name).trim() || fallback;
  return {
    canvas: get('--bg-canvas', '#0b0d12'),
    panel: get('--bg-elevated', '#171d29'),
    border: get('--border-strong', '#334056'),
    text: get('--text-primary', '#f1f5f9'),
    muted: get('--text-muted', '#8496b0'),
    blue: get('--form-blue-accent', '#38bdf8'),
    red: get('--form-red-accent', '#fb7185'),
    purple: get('--form-purple-accent', '#c084fc'),
    warning: get('--status-warning-text', '#fde68a'),
    success: get('--status-success-text', '#a7f3d0'),
  };
}

export function ArenaCanvas({
  phase,
  form,
  seed,
  dailyDateKey,
  runNonce,
  keybinds,
  ghostEnabled,
  ghostFrames,
  soundEnabled,
  lcuDirective,
  manualPaused,
  onManualPauseChange,
  onSnapshot,
  onGameOver,
  onRestartRequested,
}: ArenaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({
    x: ARENA_WIDTH / 2,
    y: ARENA_HEIGHT / 2,
  });
  const engineRef = useRef<WarmupEngineState>(
    createWarmupEngineState({ phase, form, seed, dailyDateKey })
  );
  const paletteRef = useRef<Palette>(readPalette(null));
  const gameOverFiredRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const [hasFocus, setHasFocus] = useState(false);

  const keybindsRef = useRef(keybinds);
  const ghostEnabledRef = useRef(ghostEnabled);
  const ghostFramesRef = useRef(ghostFrames);
  const soundEnabledRef = useRef(soundEnabled);
  const lcuRef = useRef(lcuDirective);
  const manualPausedRef = useRef(manualPaused);
  const onSnapshotRef = useRef(onSnapshot);
  const onGameOverRef = useRef(onGameOver);

  keybindsRef.current = keybinds;
  ghostEnabledRef.current = ghostEnabled;
  ghostFramesRef.current = ghostFrames;
  soundEnabledRef.current = soundEnabled;
  lcuRef.current = lcuDirective;
  manualPausedRef.current = manualPaused;
  onSnapshotRef.current = onSnapshot;
  onGameOverRef.current = onGameOver;

  // Detect prefers-reduced-motion matching globals.css
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const listener = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
      engineRef.current = { ...engineRef.current, reducedMotion: e.matches };
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  // Re-initialize engine cleanly on phase/form/seed/restart changes
  useEffect(() => {
    gameOverFiredRef.current = false;
    paletteRef.current = readPalette(canvasRef.current);
    const fresh = createWarmupEngineState({
      phase,
      form,
      seed,
      dailyDateKey,
      reducedMotion: reducedMotionRef.current,
    });
    engineRef.current = fresh;
    onSnapshotRef.current(fresh, buildSessionSummary(fresh));
  }, [phase, form, seed, dailyDateKey, runNonce]);

  // Reflect LCU pause/freeze directive into engine state
  useEffect(() => {
    const pauseReason =
      lcuDirective.mode === 'FROZEN_IN_PROGRESS'
        ? 'IN_PROGRESS'
        : lcuDirective.mode === 'FROZEN_CHAMP_SELECT'
          ? 'CHAMP_SELECT'
          : lcuDirective.mode === 'PAUSED_READY_CHECK'
            ? 'READY_CHECK'
            : manualPaused
              ? 'MANUAL'
              : null;
    const shouldPause = Boolean(pauseReason);
    engineRef.current = applyWarmupInput(engineRef.current, {
      type: 'SET_PAUSED',
      paused: shouldPause,
      reason: pauseReason,
    });
  }, [lcuDirective.mode, manualPaused]);

  // Auto-pause when tab becomes hidden so keyboard/rAF never runs in background
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && !engineRef.current.gameOver) {
        onManualPauseChange(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [onManualPauseChange]);

  const toArenaCoords = useCallback((clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };
    const rect = el.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * ARENA_WIDTH;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * ARENA_HEIGHT;
    return { x, y };
  }, []);

  const drawFrame = useCallback((ctx: CanvasRenderingContext2D, state: WarmupEngineState) => {
    const p = paletteRef.current;
    ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Arena base & subtle grid
    ctx.fillStyle = p.canvas;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.strokeStyle = 'rgba(36, 45, 61, 0.45)';
    ctx.lineWidth = 1;
    for (let x = 80; x < ARENA_WIDTH; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_HEIGHT);
      ctx.stroke();
    }
    for (let y = 90; y < ARENA_HEIGHT; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_WIDTH, y);
      ctx.stroke();
    }

    // Subtle flash tint on hit (respects reducedMotion)
    if (state.flashEffectRemainingMs > 0) {
      ctx.fillStyle = `rgba(251, 113, 133, ${Math.min(0.22, state.flashEffectRemainingMs / 900)})`;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    }

    // Central wall (passable only with E)
    ctx.save();
    ctx.fillStyle = p.panel;
    ctx.strokeStyle = state.player.eRemainingMs > 0 ? p.purple : p.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(CENTRAL_WALL.x, CENTRAL_WALL.y, CENTRAL_WALL.width, CENTRAL_WALL.height, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = state.player.eRemainingMs > 0 ? p.purple : p.muted;
    ctx.font = '600 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MURO', CENTRAL_WALL.x + CENTRAL_WALL.width / 2, CENTRAL_WALL.y + CENTRAL_WALL.height / 2 - 4);
    ctx.font = '500 10px "IBM Plex Sans", sans-serif';
    ctx.fillText('E para cruzar', CENTRAL_WALL.x + CENTRAL_WALL.width / 2, CENTRAL_WALL.y + CENTRAL_WALL.height / 2 + 12);
    ctx.restore();

    // Ghost Replay silhouette (non-blocking, optional)
    if (ghostEnabledRef.current && ghostFramesRef.current.length > 0) {
      const ghost = sampleGhostAtTime(ghostFramesRef.current, state.elapsedMs);
      if (ghost) {
        ctx.save();
        ctx.globalAlpha = 0.32;
        ctx.strokeStyle = ghost.e ? p.purple : p.blue;
        ctx.fillStyle = ghost.e ? p.purple : p.blue;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y, state.player.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '600 9px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('GHOST', ghost.x, ghost.y - 21);
        ctx.restore();
      }
    }

    // Threats (always clear telegraph even under reducedMotion)
    for (const threat of state.threats) {
      const isActive = threat.elapsedMs >= threat.telegraphMs;
      const charge = Math.min(1, threat.elapsedMs / Math.max(1, threat.telegraphMs));
      ctx.save();
      if (threat.kind === 'LINEAR') {
        ctx.strokeStyle = isActive ? p.red : 'rgba(251, 113, 133, 0.75)';
        ctx.lineWidth = isActive ? threat.radius * 1.9 : threat.radius * 1.2;
        ctx.lineCap = 'round';
        if (!isActive) ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(threat.x, threat.y);
        ctx.lineTo(threat.endX, threat.endY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isActive) {
          const prog = Math.min(1, (threat.elapsedMs - threat.telegraphMs) / Math.max(1, threat.activeMs));
          const px = threat.x + (threat.endX - threat.x) * prog;
          const py = threat.y + (threat.endY - threat.y) * prog;
          ctx.fillStyle = '#fff1f2';
          ctx.strokeStyle = p.red;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(px, py, threat.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (threat.kind === 'AOE_CIRCLE') {
        ctx.fillStyle = isActive ? 'rgba(251, 113, 133, 0.42)' : 'rgba(251, 113, 133, 0.1)';
        ctx.strokeStyle = p.red;
        ctx.lineWidth = isActive ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.arc(threat.x, threat.y, threat.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (!isActive) {
          ctx.fillStyle = 'rgba(251, 113, 133, 0.2)';
          ctx.beginPath();
          ctx.arc(threat.x, threat.y, threat.radius * charge, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = isActive ? 'rgba(251, 113, 133, 0.38)' : 'rgba(251, 113, 133, 0.12)';
        ctx.strokeStyle = p.red;
        ctx.lineWidth = isActive ? 2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(threat.x, threat.y);
        ctx.arc(
          threat.x,
          threat.y,
          threat.range,
          threat.angle - threat.halfSpread,
          threat.angle + threat.halfSpread
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Mobile combo dummies (Phase 3 & 4)
    for (const d of state.dummies) {
      const wMarked = d.wHitAtMs !== null && state.elapsedMs - d.wHitAtMs <= 3_500;
      ctx.save();
      ctx.fillStyle = p.panel;
      ctx.strokeStyle = wMarked ? p.blue : p.warning;
      ctx.lineWidth = wMarked ? 3 : 2;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = wMarked ? p.blue : p.warning;
      ctx.font = '700 10px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(wMarked ? 'Q!' : 'W→Q', d.x, d.y + 4);
      ctx.restore();
    }

    // Active W cast indicator
    if (state.player.wCast) {
      const w = state.player.wCast;
      const wx2 = w.originX + Math.cos(w.angle) * w.range;
      const wy2 = w.originY + Math.sin(w.angle) * w.range;
      ctx.save();
      ctx.strokeStyle = state.form === 'SHADOW_ASSASSIN' ? p.blue : p.red;
      ctx.lineWidth = 34;
      ctx.globalAlpha = 0.28;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w.originX, w.originY);
      ctx.lineTo(wx2, wy2);
      ctx.stroke();
      ctx.restore();
    }

    // Move target marker
    const tdist = Math.hypot(state.player.targetX - state.player.x, state.player.targetY - state.player.y);
    if (tdist > 8) {
      ctx.save();
      ctx.strokeStyle = p.success;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(state.player.targetX, state.player.targetY, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Player (Kayn) with exact hitbox ring
    const accent = state.player.eRemainingMs > 0
      ? p.purple
      : state.form === 'SHADOW_ASSASSIN'
        ? p.blue
        : p.red;
    ctx.save();
    if (state.nearMissFlashRemainingMs > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(state.player.x, state.player.y, state.player.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = state.player.invulnRemainingMs > 0 ? 'rgba(255,255,255,0.22)' : 'rgba(56,189,248,0.16)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, state.player.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.canvas;
    ctx.font = '700 10px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('K', state.player.x, state.player.y + 3.5);
    ctx.restore();

    // Floating Smite Race bar
    if (state.smiteRace) {
      const race = state.smiteRace;
      const bw = 276;
      const bh = 44;
      const bx = (ARENA_WIDTH - bw) / 2;
      const by = 16;
      ctx.save();
      ctx.fillStyle = 'rgba(17, 21, 30, 0.94)';
      ctx.strokeStyle = race.resolved
        ? race.thiefSmited
          ? p.red
          : p.success
        : p.warning;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = race.thiefActive && !race.resolved ? p.red : p.warning;
      ctx.font = '700 11px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'left';
      const label = race.resolved
        ? race.thiefSmited
          ? '¡ROBO DEL LADRÓN!'
          : 'OBJETIVO RESUELTO'
        : race.thiefActive
          ? `SMITE RACE (${keybindsRef.current.smite}) · LADRÓN CERCA`
          : `SMITE RACE (${keybindsRef.current.smite})`;
      ctx.fillText(label, bx + 10, by + 16);

      ctx.fillStyle = p.text;
      ctx.textAlign = 'right';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(`${Math.round(race.hp)} / ${race.lethalHp}`, bx + bw - 10, by + 16);

      const barX = bx + 10;
      const barY = by + 23;
      const barW = bw - 20;
      const barH = 12;
      ctx.fillStyle = p.canvas;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 4);
      ctx.fill();

      const hpRatio = Math.max(0, Math.min(1, race.hp / race.maxHp));
      ctx.fillStyle = race.hp <= race.lethalHp ? p.warning : p.red;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * hpRatio, barH, 4);
      ctx.fill();

      // Exact lethal tick line
      const lethalX = barX + barW * (race.lethalHp / race.maxHp);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lethalX, barY - 2);
      ctx.lineTo(lethalX, barY + barH + 2);
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  // Main fixed-timestep rAF loop — COMPLETELY STOPPED when LCU freezes the Arena
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = ARENA_WIDTH * dpr;
    canvas.height = ARENA_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Draw once immediately even if frozen
    drawFrame(ctx, engineRef.current);

    if (lcuDirective.shouldFreezeLoop) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastUiEmit = 0;

    const tick = (now: number) => {
      const frameDt = Math.min(50, now - lastTime);
      lastTime = now;
      accumulator += frameDt;

      const prevState = engineRef.current;
      let nextState = prevState;

      while (accumulator >= FIXED_DT_MS) {
        nextState = stepWarmupEngine(nextState, FIXED_DT_MS);
        accumulator -= FIXED_DT_MS;
      }

      if (nextState !== prevState) {
        if (nextState.lives < prevState.lives) {
          playWarmupCue('hit', soundEnabledRef.current);
        } else if (nextState.telemetry.nearMisses > prevState.telemetry.nearMisses) {
          playWarmupCue('near_miss', soundEnabledRef.current);
        } else if (nextState.telemetry.wqCombos > prevState.telemetry.wqCombos) {
          playWarmupCue('wq_combo', soundEnabledRef.current);
        }
        engineRef.current = nextState;
      }

      drawFrame(ctx, nextState);

      if (now - lastUiEmit >= 120) {
        lastUiEmit = now;
        onSnapshotRef.current(nextState, buildSessionSummary(nextState));
      }

      if (nextState.gameOver && !gameOverFiredRef.current) {
        gameOverFiredRef.current = true;
        const summary = buildSessionSummary(nextState);
        onSnapshotRef.current(nextState, summary);
        onGameOverRef.current(summary);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [drawFrame, lcuDirective.shouldFreezeLoop]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const key = e.key;
    const kb = keybindsRef.current;

    if (matchesKeybind(key, 'r')) {
      e.preventDefault();
      onRestartRequested();
      return;
    }

    if (lcuRef.current.shouldFreezeLoop || manualPausedRef.current) {
      return;
    }

    const pt = pointerRef.current;
    const prev = engineRef.current;
    let next = prev;

    if (matchesKeybind(key, kb.q)) {
      e.preventDefault();
      next = applyWarmupInput(prev, { type: 'CAST_Q', targetX: pt.x, targetY: pt.y });
      if (next !== prev) playWarmupCue('dash', soundEnabledRef.current);
    } else if (matchesKeybind(key, kb.w)) {
      e.preventDefault();
      next = applyWarmupInput(prev, { type: 'CAST_W', targetX: pt.x, targetY: pt.y });
    } else if (matchesKeybind(key, kb.e)) {
      e.preventDefault();
      next = applyWarmupInput(prev, { type: 'CAST_E' });
      if (next !== prev) playWarmupCue('dash', soundEnabledRef.current);
    } else if (matchesKeybind(key, kb.flash)) {
      e.preventDefault();
      next = applyWarmupInput(prev, { type: 'CAST_FLASH', targetX: pt.x, targetY: pt.y });
      if (next !== prev) playWarmupCue('dash', soundEnabledRef.current);
    } else if (matchesKeybind(key, kb.smite)) {
      e.preventDefault();
      const beforeAttempts = prev.telemetry.smiteAttempts.length;
      next = applyWarmupInput(prev, { type: 'CAST_SMITE' });
      if (next.telemetry.smiteAttempts.length > beforeAttempts) {
        const last = next.telemetry.smiteAttempts[next.telemetry.smiteAttempts.length - 1]!;
        playWarmupCue(
          last.outcome === 'EXACT_KILL' || last.outcome === 'PREEMPTIVE_BEAT_THIEF'
            ? 'smite_good'
            : 'smite_miss',
          soundEnabledRef.current
        );
      }
    }

    if (next !== prev) {
      engineRef.current = next;
      onSnapshotRef.current(next, buildSessionSummary(next));
    }
  };

  const showOverlay =
    Boolean(lcuDirective.overlayMessage) || (!hasFocus && !manualPaused && !engineRef.current.gameOver);

  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        data-testid="warmup-arena-canvas"
        aria-label="Arena de Calentamiento de Kayn"
        onFocus={() => setHasFocus(true)}
        onBlur={() => {
          setHasFocus(false);
          if (!engineRef.current.gameOver && !lcuRef.current.shouldFreezeLoop) {
            onManualPauseChange(true);
          }
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={(e) => {
          e.stopPropagation();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const pt = toArenaCoords(e.clientX, e.clientY);
          pointerRef.current = pt;
          if (!lcuRef.current.shouldFreezeLoop && !manualPausedRef.current) {
            engineRef.current = applyWarmupInput(engineRef.current, {
              type: 'MOVE_TO',
              x: pt.x,
              y: pt.y,
            });
          }
        }}
        onMouseDown={(e) => {
          canvasRef.current?.focus();
          const pt = toArenaCoords(e.clientX, e.clientY);
          pointerRef.current = pt;
          if (e.button === 2 && !lcuRef.current.shouldFreezeLoop && !manualPausedRef.current) {
            engineRef.current = applyWarmupInput(engineRef.current, {
              type: 'MOVE_TO',
              x: pt.x,
              y: pt.y,
            });
          }
        }}
        onMouseMove={(e) => {
          const pt = toArenaCoords(e.clientX, e.clientY);
          pointerRef.current = pt;
          if (
            keybindsRef.current.moveMode === 'FOLLOW_CURSOR' &&
            !lcuRef.current.shouldFreezeLoop &&
            !manualPausedRef.current
          ) {
            engineRef.current = applyWarmupInput(engineRef.current, {
              type: 'MOVE_TO',
              x: pt.x,
              y: pt.y,
            });
          }
        }}
        className={`block aspect-[16/9] w-full cursor-crosshair select-none outline-none ${
          hasFocus ? 'ring-1 ring-inset ring-[var(--focus-ring)]/60' : ''
        }`}
      />

      {showOverlay ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--bg-canvas)]/70 p-4 text-center">
          <div className="max-w-sm rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-4 py-3 text-xs text-[var(--text-primary)]">
            {lcuDirective.overlayMessage ?? (
              <>
                <p className="font-semibold">Hacé clic en la Arena para activar controles</p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  El teclado solo escucha dentro del canvas para no robarle teclas a Discord ni al navegador.
                </p>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

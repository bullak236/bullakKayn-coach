'use client';

import type {
  WarmupCooldowns,
  WarmupForm,
  WarmupPhase,
} from '@/engine/warmup/types';
import type { WarmupLcuDirective } from '@/lib/warmupLcuBridge';
import type { WarmupKeybinds } from '@/lib/warmupStore';

interface WarmupTopBarProps {
  phase: WarmupPhase;
  dailyMode: boolean;
  dailyDateKey: string;
  form: WarmupForm;
  elapsedSec: number;
  lives: number;
  maxLives: number;
  score: number;
  bestScore: number | null;
  adaptiveMult: number;
  ghostEnabled: boolean;
  hasGhost: boolean;
  soundEnabled: boolean;
  paused: boolean;
  gameOver: boolean;
  lcuDirective: WarmupLcuDirective;
  keybinds: WarmupKeybinds;
  onSelectPhase: (phase: WarmupPhase) => void;
  onToggleDailyMode: () => void;
  onSelectForm: (form: WarmupForm) => void;
  onToggleGhost: () => void;
  onToggleSound: () => void;
  onToggleMoveMode: () => void;
  onSwapSummoners: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

const PHASE_OPTIONS: ReadonlyArray<{ key: WarmupPhase; short: string; title: string }> = [
  { key: 'PHASE_1', short: 'Fase 1', title: 'Solo Esquive' },
  { key: 'PHASE_2', short: 'Fase 2', title: 'Q + E + Flash' },
  { key: 'PHASE_3', short: 'Fase 3', title: 'W→Q + Smite' },
  { key: 'PHASE_4', short: 'Fase 4', title: 'Desafío Récord' },
];

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function WarmupTopBar({
  phase,
  dailyMode,
  dailyDateKey,
  form,
  elapsedSec,
  lives,
  maxLives,
  score,
  bestScore,
  adaptiveMult,
  ghostEnabled,
  hasGhost,
  soundEnabled,
  paused,
  gameOver,
  lcuDirective,
  keybinds,
  onSelectPhase,
  onToggleDailyMode,
  onSelectForm,
  onToggleGhost,
  onToggleSound,
  onToggleMoveMode,
  onSwapSummoners,
  onTogglePause,
  onRestart,
}: WarmupTopBarProps) {
  const lcuPillClass =
    lcuDirective.mode === 'FROZEN_IN_PROGRESS'
      ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
      : lcuDirective.mode === 'FROZEN_CHAMP_SELECT' ||
          lcuDirective.mode === 'PAUSED_READY_CHECK'
        ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
        : 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {PHASE_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            title={opt.title}
            data-testid={`warmup-phase-${opt.key}`}
            onClick={() => onSelectPhase(opt.key)}
            className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
              !dailyMode && phase === opt.key
                ? 'border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] text-[var(--form-blue-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.short}
          </button>
        ))}

        <button
          type="button"
          data-testid="warmup-daily-toggle"
          aria-pressed={dailyMode}
          title={`Semilla fija local del día (${dailyDateKey}) en Fase 4`}
          onClick={onToggleDailyMode}
          className={`rounded-md border px-2.5 py-1 font-semibold transition-colors ${
            dailyMode
              ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {dailyMode ? `Duelo ${dailyDateKey}` : 'Duelo del día'}
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

        <button
          type="button"
          data-testid="warmup-form-toggle"
          onClick={() =>
            onSelectForm(form === 'SHADOW_ASSASSIN' ? 'RHAAST' : 'SHADOW_ASSASSIN')
          }
          className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
            form === 'SHADOW_ASSASSIN'
              ? 'border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] text-[var(--form-blue-text)]'
              : 'border-[var(--form-red-border)] bg-[var(--form-red-surface)] text-[var(--form-red-text)]'
          }`}
        >
          {form === 'SHADOW_ASSASSIN' ? 'Azul (W móvil)' : 'Rhaast (W cast)'}
        </button>

        <button
          type="button"
          data-testid="warmup-move-toggle"
          onClick={onToggleMoveMode}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {keybinds.moveMode === 'RIGHT_CLICK' ? 'Clic der.' : 'Seguir cursor'}
        </button>

        <button
          type="button"
          onClick={onSwapSummoners}
          title="Intercambiar teclas de Flash y Smite"
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {keybinds.flash}=F / {keybinds.smite}=Sm
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid="warmup-lcu-status"
          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${lcuPillClass}`}
        >
          {lcuDirective.label}
        </span>

        <button
          type="button"
          data-testid="warmup-ghost-toggle"
          aria-pressed={ghostEnabled}
          onClick={onToggleGhost}
          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
            ghostEnabled
              ? 'border-[var(--form-purple-border)] bg-[var(--form-purple-surface)] text-[var(--form-purple-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
          }`}
        >
          Ghost: {ghostEnabled ? (hasGhost ? 'ON' : 'ON (vacío)') : 'OFF'}
        </button>

        <button
          type="button"
          aria-label={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
          aria-pressed={soundEnabled}
          onClick={onToggleSound}
          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
            soundEnabled
              ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
          }`}
        >
          {soundEnabled ? 'Audio ON' : 'Mute'}
        </button>

        <div
          className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 tabular-nums"
          style={{ fontFamily: 'var(--font-mono), monospace' }}
        >
          <span className="text-[var(--text-primary)]">{formatClock(elapsedSec)}</span>
          <span className="text-[var(--status-warning-text)]">{Math.round(score)} pts</span>
          <span className="text-[11px] text-[var(--text-muted)]" title="Dificultad adaptativa">
            x{adaptiveMult.toFixed(2)}
          </span>
          {bestScore !== null ? (
            <span className="text-[11px] text-[var(--text-muted)]">PB {Math.round(bestScore)}</span>
          ) : null}
          <span className="inline-flex items-center gap-1" aria-label={`Vidas: ${lives} de ${maxLives}`}>
            {Array.from({ length: maxLives }, (_, idx) => (
              <span
                key={idx}
                className={`h-2 w-2 rounded-full ${
                  idx < lives ? 'bg-[var(--form-red-accent)]' : 'bg-[var(--border-strong)]'
                }`}
              />
            ))}
          </span>
        </div>

        <button
          type="button"
          data-testid="warmup-pause-btn"
          disabled={gameOver || lcuDirective.shouldFreezeLoop}
          onClick={onTogglePause}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40"
        >
          {paused ? 'Reanudar' : 'Pausa'}
        </button>

        <button
          type="button"
          data-testid="warmup-restart-btn"
          onClick={onRestart}
          className="rounded-md border border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] px-2.5 py-1 font-semibold text-[var(--form-blue-text)] hover:brightness-110"
        >
          Reiniciar (R)
        </button>
      </div>
    </div>
  );
}

interface WarmupAbilityBarProps {
  phase: WarmupPhase;
  cooldownsMs: WarmupCooldowns;
  eActive: boolean;
  smiteActive: boolean;
  keybinds: WarmupKeybinds;
}

export function WarmupAbilityBar({
  phase,
  cooldownsMs,
  eActive,
  smiteActive,
  keybinds,
}: WarmupAbilityBarProps) {
  const slots: Array<{
    id: string;
    keyLabel: string;
    name: string;
    cdMs: number;
    enabled: boolean;
    activeClass: string;
    highlight?: boolean;
  }> = [
    {
      id: 'q',
      keyLabel: keybinds.q,
      name: 'Dash Q',
      cdMs: cooldownsMs.q,
      enabled: phase !== 'PHASE_1',
      activeClass: 'border-[var(--form-blue-border)] bg-[var(--form-blue-surface)] text-[var(--form-blue-text)]',
    },
    {
      id: 'w',
      keyLabel: keybinds.w,
      name: 'Hoja W',
      cdMs: cooldownsMs.w,
      enabled: phase === 'PHASE_3' || phase === 'PHASE_4',
      activeClass: 'border-[var(--form-purple-border)] bg-[var(--form-purple-surface)] text-[var(--form-purple-text)]',
    },
    {
      id: 'e',
      keyLabel: keybinds.e,
      name: eActive ? 'Muro ON' : 'Sombra E',
      cdMs: cooldownsMs.e,
      enabled: phase !== 'PHASE_1',
      activeClass: 'border-[var(--form-purple-border)] bg-[var(--form-purple-surface)] text-[var(--form-purple-text)]',
      highlight: eActive,
    },
    {
      id: 'flash',
      keyLabel: keybinds.flash,
      name: 'Flash',
      cdMs: cooldownsMs.flash,
      enabled: phase !== 'PHASE_1',
      activeClass: 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
    },
    {
      id: 'smite',
      keyLabel: keybinds.smite,
      name: smiteActive ? 'SMITE!' : 'Smite',
      cdMs: cooldownsMs.smite,
      enabled: phase === 'PHASE_3' || phase === 'PHASE_4',
      activeClass: 'border-[var(--form-red-border)] bg-[var(--form-red-surface)] text-[var(--form-red-text)]',
      highlight: smiteActive && cooldownsMs.smite <= 0,
    },
  ];

  return (
    <div
      data-testid="warmup-ability-bar"
      className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-2"
    >
      {slots.map((slot, idx) => {
        const onCd = slot.cdMs > 0;
        return (
          <div key={slot.id} className="flex items-center gap-2">
            {idx === 3 ? <div className="h-8 w-px bg-[var(--border-subtle)]" /> : null}
            <div
              data-testid={`warmup-slot-${slot.id}`}
              data-cooldown-ms={Math.round(slot.cdMs)}
              className={`flex h-12 w-16 flex-col items-center justify-center rounded-lg border text-center tabular-nums transition-opacity ${
                !slot.enabled
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] opacity-45'
                  : onCd
                    ? 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    : slot.highlight
                      ? `${slot.activeClass} ring-1 ring-[var(--status-warning-text)]`
                      : slot.activeClass
              }`}
            >
              <span
                className="text-sm font-bold leading-none"
                style={{ fontFamily: 'var(--font-mono), monospace' }}
              >
                {slot.keyLabel}
              </span>
              <span className="mt-1 text-[10px] leading-none">
                {!slot.enabled
                  ? 'Bloq.'
                  : onCd
                    ? `${(slot.cdMs / 1000).toFixed(1)}s`
                    : slot.name}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

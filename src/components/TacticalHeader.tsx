import type { AnalysisMode, DataFreshness } from '@/engine/types';
import type { LcuConnectionStatus } from '@/lib/lcuWatcher';

export type PresetDraftKey = 'RANGED_SHIELDS' | 'TANKS_HEALING' | 'GRAY_ZONE';

interface TacticalHeaderProps {
  patchVersion: string;
  dataFreshness: DataFreshness;
  analysisMode: AnalysisMode;
  lcuStatus: LcuConnectionStatus;
  lcuAutoSync: boolean;
  hasAnySelection: boolean;
  onChangeAnalysisMode: (mode: AnalysisMode) => void;
  onToggleLcuAutoSync: () => void;
  onLoadPreset: (preset: PresetDraftKey) => void;
  onClearDraft: () => void;
}

const LCU_STATUS_DISPLAY: Readonly<
  Record<
    LcuConnectionStatus,
    { label: string; dotClass: string; pillClass: string }
  >
> = {
  DISCONNECTED: {
    label: 'LCU Desconectado · Manual',
    dotClass: 'bg-slate-500',
    pillClass: 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]',
  },
  CONNECTED_IDLE: {
    label: 'LoL Conectado',
    dotClass: 'bg-sky-400',
    pillClass: 'border-sky-400/40 bg-sky-500/10 text-sky-200',
  },
  CHAMP_SELECT: {
    label: 'Champ Select en Vivo',
    dotClass: 'bg-emerald-400',
    pillClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
  },
  IN_PROGRESS_SILENT: {
    label: 'En Partida · Modo Silencio',
    dotClass: 'bg-amber-400',
    pillClass: 'border-amber-400/40 bg-amber-500/10 text-amber-200',
  },
};

export function TacticalHeader({
  patchVersion,
  dataFreshness,
  analysisMode,
  lcuStatus,
  lcuAutoSync,
  hasAnySelection,
  onChangeAnalysisMode,
  onToggleLcuAutoSync,
  onLoadPreset,
  onClearDraft,
}: TacticalHeaderProps) {
  const statusMeta = LCU_STATUS_DISPLAY[lcuStatus];

  return (
    <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1
            translate="no"
            className="text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            BullakKayn Coach
          </h1>

          <span
            data-testid="patch-version-badge"
            style={{ fontFamily: 'var(--font-mono), monospace' }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium tabular-nums text-[var(--text-secondary)]"
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                dataFreshness === 'SYNCED' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            Parche {patchVersion}
          </span>

          {dataFreshness === 'PARTIAL_MERAKI_FALLBACK' ? (
            <span className="rounded-md border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-warning-text)]">
              Meraki en respaldo local
            </span>
          ) : null}

          <span
            data-testid="lcu-status-pill"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${statusMeta.pillClass}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
            />
            {statusMeta.label}
          </span>

          <button
            type="button"
            data-testid="toggle-lcu-autosync"
            aria-pressed={lcuAutoSync}
            onClick={onToggleLcuAutoSync}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
              lcuAutoSync
                ? 'border-sky-400/40 bg-[var(--bg-elevated)] text-sky-200 hover:border-sky-400/70'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            {lcuAutoSync ? 'Sync Auto: ON' : 'Sync Auto: Pausado'}
          </button>

          <div
            role="group"
            aria-label="Modo de análisis"
            className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
          >
            <button
              type="button"
              data-testid="mode-auto-button"
              aria-pressed={analysisMode === 'AUTO'}
              onClick={() => onChangeAnalysisMode('AUTO')}
              className={`rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                analysisMode === 'AUTO'
                  ? 'bg-sky-500/20 text-sky-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Modo Automático
            </button>
            <button
              type="button"
              data-testid="mode-purple-otp-button"
              aria-pressed={analysisMode === 'PURPLE_OTP'}
              onClick={() => onChangeAnalysisMode('PURPLE_OTP')}
              className={`rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                analysisMode === 'PURPLE_OTP'
                  ? 'bg-purple-500/25 text-purple-100'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Build Kayn Morado (OTP)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Drafts de prueba:
          </span>
          <button
            type="button"
            data-testid="preset-ranged-shields"
            onClick={() => onLoadPreset('RANGED_SHIELDS')}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            vs Rango/Escudos
          </button>
          <button
            type="button"
            data-testid="preset-tanks-healing"
            onClick={() => onLoadPreset('TANKS_HEALING')}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            vs Tanques/Curación
          </button>
          <button
            type="button"
            data-testid="preset-gray-zone"
            onClick={() => onLoadPreset('GRAY_ZONE')}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            vs Zona Gris
          </button>

          <button
            type="button"
            data-testid="clear-draft-button"
            disabled={!hasAnySelection}
            onClick={onClearDraft}
            className="rounded-md border border-[var(--border-subtle)] bg-transparent px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-rose-500/50 hover:bg-rose-950/40 hover:text-rose-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Limpiar draft
          </button>
        </div>
      </div>
    </header>
  );
}

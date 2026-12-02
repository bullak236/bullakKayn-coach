'use client';

import { useState } from 'react';
import type { KaynForm, OtpMetaStats } from '@/engine/types';

interface OtpMetaPanelProps {
  patchVersion: string;
  hasRiotApiKey: boolean;
  otpStats: OtpMetaStats | null;
  recommendedForm: KaynForm | null;
  onOtpStatsSynced: (stats: OtpMetaStats) => void;
}

const FORM_DISPLAY_ORDER: ReadonlyArray<{
  form: KaynForm;
  label: string;
  dotClass: string;
  activeBorderClass: string;
}> = [
  {
    form: 'BLUE',
    label: 'Azul',
    dotClass: 'bg-sky-400',
    activeBorderClass: 'border-sky-400/50 bg-sky-500/10',
  },
  {
    form: 'PURPLE',
    label: 'Morado',
    dotClass: 'bg-purple-400',
    activeBorderClass: 'border-purple-400/50 bg-purple-500/10',
  },
  {
    form: 'RED',
    label: 'Rojo',
    dotClass: 'bg-rose-400',
    activeBorderClass: 'border-rose-400/50 bg-rose-500/10',
  },
];

function shortPatchLabel(patchVersion: string): string {
  const parts = patchVersion.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : patchVersion;
}

export function OtpMetaPanel({
  patchVersion,
  hasRiotApiKey,
  otpStats,
  recommendedForm,
  onOtpStatsSynced,
}: OtpMetaPanelProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const handleSyncClick = async () => {
    if (!hasRiotApiKey || isSyncing) return;
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/otp-stats/sync', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        stats?: OtpMetaStats;
        error?: string;
      };
      if (!res.ok || !data.stats) {
        setSyncMessage(
          data.error ?? `No se pudo sincronizar (HTTP ${res.status}).`
        );
      } else {
        onOtpStatsSynced(data.stats);
        setSyncMessage(
          `Actualizado (${data.stats.totalAnalyzedMatches} partidas SoloQ).`
        );
      }
    } catch {
      setSyncMessage('Error de red al sincronizar OTPs.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <section
      data-testid="otp-meta-panel"
      aria-label={`Meta OTPs Parche ${shortPatchLabel(patchVersion)}`}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xs font-semibold tracking-wide uppercase text-[var(--text-secondary)]">
            Meta OTPs (Parche {shortPatchLabel(patchVersion)})
          </h2>
          {otpStats ? (
            <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
              {otpStats.totalAnalyzedMatches} PJ alto elo · {otpStats.scannedOtpsCount} OTPs
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              Sin snapshot local sincronizado · Motor determinístico activo al 100%
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {otpStats && otpStats.totalAnalyzedMatches > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {FORM_DISPLAY_ORDER.map(({ form, label, dotClass, activeBorderClass }) => {
                const stat = otpStats.forms[form];
                const isActive = recommendedForm === form;
                return (
                  <div
                    key={form}
                    data-testid={`otp-form-pill-${form}`}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs tabular-nums ${
                      isActive
                        ? activeBorderClass
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
                    />
                    <span className="font-semibold text-[var(--text-primary)]">
                      {label}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {stat.winrate}% WR
                    </span>
                    <span className="text-[var(--text-muted)]">
                      · {stat.pickShare}% pick
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {hasRiotApiKey ? (
            <button
              type="button"
              data-testid="sync-otps-button"
              disabled={isSyncing}
              onClick={handleSyncClick}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-wait disabled:opacity-60"
            >
              {isSyncing ? 'Sincronizando OTPs...' : 'Sincronizar OTPs'}
            </button>
          ) : (
            <span
              data-testid="sync-otps-disabled-hint"
              title="Opcional: configurá RIOT_API_KEY en .env.local o corré `npm run sync:otp` para traer partidas SoloQ reales de OTPs."
              className="cursor-help rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]"
            >
              Sync OTPs offline (.env.local)
            </span>
          )}
        </div>
      </div>

      {syncMessage ? (
        <p className="mt-2 text-xs text-[var(--text-secondary)]">{syncMessage}</p>
      ) : null}
    </section>
  );
}

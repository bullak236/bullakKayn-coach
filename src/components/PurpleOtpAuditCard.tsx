import type { OtpBuildVerdict } from '@/engine/types';

interface PurpleOtpAuditCardProps {
  verdict: OtpBuildVerdict;
  enemyCount: number;
}

const RATING_STYLE: Readonly<
  Record<
    OtpBuildVerdict['fitRating'],
    { label: string; badgeClass: string; borderClass: string; bgClass: string }
  >
> = {
  IDEAL: {
    label: 'IDEAL',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
    borderClass: 'border-emerald-500/35',
    bgClass: 'bg-emerald-950/15',
  },
  VIABLE: {
    label: 'VIABLE',
    badgeClass: 'border-purple-400/50 bg-purple-500/20 text-purple-200',
    borderClass: 'border-purple-500/35',
    bgClass: 'bg-purple-950/15',
  },
  RIESGOSA: {
    label: 'RIESGOSA',
    badgeClass: 'border-rose-400/50 bg-rose-500/20 text-rose-200',
    borderClass: 'border-rose-500/35',
    bgClass: 'bg-rose-950/15',
  },
};

export function PurpleOtpAuditCard({
  verdict,
  enemyCount,
}: PurpleOtpAuditCardProps) {
  const style = RATING_STYLE[verdict.fitRating];

  return (
    <section
      data-testid="purple-otp-audit-card"
      aria-labelledby="purple-otp-audit-heading"
      className={`rounded-xl border ${style.borderClass} ${style.bgClass} p-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
            Modo Build Kayn Morado (OTP · Cesaroxx#TNBHD / Void#steeI)
          </p>
          <h2
            id="purple-otp-audit-heading"
            className="mt-0.5 text-sm font-bold text-[var(--text-primary)]"
          >
            {verdict.headline}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
            {enemyCount}/5 rivales
          </span>
          <span
            data-testid="purple-otp-fit-badge"
            className={`rounded-md border px-2.5 py-1 text-xs font-bold tracking-wide ${style.badgeClass}`}
          >
            {style.label}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div>
          <h3 className="text-xs font-semibold text-emerald-300">
            Por qué rinde
          </h3>
          <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {verdict.whyItWorks.map((line, idx) => (
              <li key={idx}>• {line}</li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-amber-300">
            Qué vigilar
          </h3>
          <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {verdict.watchOuts.map((line, idx) => (
              <li key={idx}>• {line}</li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-purple-300">
            Variantes dentro del pool
          </h3>
          <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {verdict.variationNotes.map((line, idx) => (
              <li key={idx}>• {line}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

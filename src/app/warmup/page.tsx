import Link from 'next/link';
import { WarmupArenaView } from '@/components/warmup/WarmupArenaView';

export const dynamic = 'force-dynamic';

export default function WarmupPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] px-4 py-4 text-[var(--text-primary)] sm:px-6">
      <div className="mx-auto mb-3 flex max-w-[1160px] items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-[-0.02em]">
            Arena de Calentamiento
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Vista de prueba (Fase 2) · en Fase 3 se integra como pestaña principal en el header.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          ← Volver a BullakKayn Coach
        </Link>
      </div>
      <WarmupArenaView />
    </main>
  );
}

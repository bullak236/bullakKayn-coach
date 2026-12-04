'use client';

import { useEffect, useState } from 'react';
import type { UpdateCheckResult } from '@/lib/updateChecker';

interface BrandFooterProps {
  currentVersion?: string;
}

export function BrandFooter({ currentVersion = '1.2.0' }: BrandFooterProps) {
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/update-check', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<UpdateCheckResult>) : null))
      .then((data) => {
        if (data) setUpdateInfo(data);
      })
      .catch(() => {
        // Silent offline fallback
      });

    return () => controller.abort();
  }, []);

  const displayVersion = updateInfo?.currentVersion ?? currentVersion;

  return (
    <footer
      data-testid="brand-footer"
      className="mx-auto mt-8 max-w-[1440px] px-4 pb-2 sm:px-6"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 border-t border-[var(--border-subtle)]/60 pt-4 text-xs text-[var(--text-muted)] opacity-60 transition-opacity hover:opacity-100">
        <a
          href="https://github.com/bullak236/bullakKayn-coach"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5 fill-current"
          >
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          <span translate="no">BullakKayn Coach v{displayVersion}</span>
        </a>

        <span aria-hidden="true" className="text-[var(--border-strong)]">
          ·
        </span>

        <a
          href="https://github.com/bullak236"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          por <span translate="no" className="font-medium text-[var(--text-secondary)]">Bullak</span>
        </a>

        {updateInfo?.updateAvailable ? (
          <>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href={updateInfo.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="update-available-pill"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-400"
              />
              Actualización v{updateInfo.latestVersion} disponible
            </a>
          </>
        ) : null}
      </div>
    </footer>
  );
}

'use client';

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'bullakkayn_hide_first_use_guide_v2';

export function FirstUseGuide() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) !== '1') {
        setVisible(true);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <section
      data-testid="first-use-guide"
      className="rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-emerald-100">
          Guía rápida de primer uso (BullakKayn Coach v2.0)
        </h2>
        <button
          type="button"
          onClick={dismiss}
          className="text-[11px] text-emerald-200/80 hover:text-emerald-100"
        >
          Ocultar
        </button>
      </div>
      <ol className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <strong className="text-[var(--text-primary)]">1. Abrí LoL</strong>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            La app detecta tu cliente en solo lectura y entra en Modo Silencio durante la partida.
          </p>
        </li>
        <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <strong className="text-[var(--text-primary)]">2. Conexiones</strong>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Pegá tu Riot API Key y opcionalmente tu clave Gemini (`AQ.` / `AIza`) en tu PC.
          </p>
        </li>
        <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <strong className="text-[var(--text-primary)]">3. Coach Personal</strong>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Importá tu historial para ver fugas de LP, evolución de rango y timelines OTP.
          </p>
        </li>
        <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
          <strong className="text-[var(--text-primary)]">4. Diagnóstico</strong>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Confirmá que todo esté en verde antes de rankear y revisá el detector de parche 27.1.
          </p>
        </li>
      </ol>
    </section>
  );
}

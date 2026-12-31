'use client';

import { useCallback, useEffect, useState } from 'react';

interface ConnectionsStatusResponse {
  envLocalPath: string;
  riot: {
    configured: boolean;
    keyType: 'PERSONAL' | 'DEVELOPMENT';
    fingerprint: string | null;
    savedAt: string | null;
    expiryStatus: {
      isExpired: boolean;
      showWarning: boolean;
      hoursRemaining: number | null;
      message: string | null;
    };
    gameName: string;
    tagLine: string;
    platform: string;
    region: 'americas' | 'europe' | 'asia';
    resolvedAccount: {
      gameName: string;
      tagLine: string;
      region: 'americas' | 'europe' | 'asia';
      puuidResolvedAt: string;
    } | null;
  };
  gemini: {
    configured: boolean;
    keyFormat: 'AQ' | 'AIza' | 'CUSTOM' | null;
    fingerprint: string | null;
  };
  puuidMessage?: string | null;
}

interface ConnectionsPanelProps {
  onKeysStatusChanged?: (status: {
    hasRiotApiKey: boolean;
    hasGeminiApiKey: boolean;
  }) => void;
}

export function ConnectionsPanel({ onKeysStatusChanged }: ConnectionsPanelProps) {
  const [status, setStatus] = useState<ConnectionsStatusResponse | null>(null);
  const [riotKeyInput, setRiotKeyInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [riotKeyType, setRiotKeyType] = useState<'PERSONAL' | 'DEVELOPMENT'>('PERSONAL');
  const [gameName, setGameName] = useState('');
  const [tagLine, setTagLine] = useState('');
  const [platform, setPlatform] = useState('la2');
  const [region, setRegion] = useState<'americas' | 'europe' | 'asia'>('americas');

  const [riotFeedback, setRiotFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [geminiFeedback, setGeminiFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<'riot-save' | 'riot-test' | 'gemini-save' | 'gemini-test' | null>(null);

  const loadStatus = useCallback(async () => {
    const res = await fetch('/api/connections');
    if (!res.ok) return;
    const data = (await res.json()) as ConnectionsStatusResponse;
    setStatus(data);
    setRiotKeyType(data.riot.keyType);
    setGameName(data.riot.gameName);
    setTagLine(data.riot.tagLine);
    setPlatform(data.riot.platform);
    setRegion(data.riot.region);
    onKeysStatusChanged?.({
      hasRiotApiKey: data.riot.configured,
      hasGeminiApiKey: data.gemini.configured,
    });
  }, [onKeysStatusChanged]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSaveRiot = async () => {
    setBusy('riot-save');
    setRiotFeedback(null);
    try {
      const res = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(riotKeyInput.trim() ? { riotApiKey: riotKeyInput.trim() } : {}),
          riotKeyType,
          riotIdGameName: gameName.trim(),
          riotIdTagLine: tagLine.trim(),
          riotPlatform: platform,
          riotRegion: region,
        }),
      });
      const data = (await res.json()) as ConnectionsStatusResponse & { error?: string };
      if (!res.ok) {
        setRiotFeedback({ ok: false, text: data.error ?? 'No se pudo guardar.' });
        return;
      }
      setRiotKeyInput('');
      setStatus(data);
      onKeysStatusChanged?.({
        hasRiotApiKey: data.riot.configured,
        hasGeminiApiKey: data.gemini.configured,
      });
      setRiotFeedback({
        ok: true,
        text:
          data.puuidMessage ??
          'Configuración de Riot guardada localmente en .env.local (nunca se envía al navegador).',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTestRiot = async () => {
    setBusy('riot-test');
    setRiotFeedback(null);
    try {
      const res = await fetch('/api/connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'riot' }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setRiotFeedback({ ok: data.ok, text: data.message });
      await loadStatus();
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (provider: 'riot' | 'gemini') => {
    const res = await fetch(`/api/connections?provider=${provider}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    const data = (await res.json()) as ConnectionsStatusResponse;
    setStatus(data);
    onKeysStatusChanged?.({
      hasRiotApiKey: data.riot.configured,
      hasGeminiApiKey: data.gemini.configured,
    });
    if (provider === 'riot') {
      setRiotFeedback({ ok: true, text: 'RIOT_API_KEY eliminada de .env.local.' });
    } else {
      setGeminiFeedback({ ok: true, text: 'GEMINI_API_KEY eliminada de .env.local.' });
    }
  };

  const handleSaveGemini = async () => {
    if (!geminiKeyInput.trim()) return;
    setBusy('gemini-save');
    setGeminiFeedback(null);
    try {
      const res = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: geminiKeyInput.trim() }),
      });
      const data = (await res.json()) as ConnectionsStatusResponse & { error?: string };
      if (!res.ok) {
        setGeminiFeedback({ ok: false, text: data.error ?? 'No se pudo guardar.' });
        return;
      }
      setGeminiKeyInput('');
      setStatus(data);
      onKeysStatusChanged?.({
        hasRiotApiKey: data.riot.configured,
        hasGeminiApiKey: data.gemini.configured,
      });
      setGeminiFeedback({
        ok: true,
        text: `GEMINI_API_KEY guardada localmente (formato ${data.gemini.keyFormat ?? 'CUSTOM'}).`,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTestGemini = async () => {
    setBusy('gemini-test');
    setGeminiFeedback(null);
    try {
      const res = await fetch('/api/connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'gemini' }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setGeminiFeedback({ ok: data.ok, text: data.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-testid="connections-panel" className="space-y-4">
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Conexiones y Claves Locales
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Las claves se guardan exclusivamente en{' '}
          <code className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px]">
            {status?.envLocalPath ?? '.env.local'}
          </code>{' '}
          en la raíz del proyecto, nunca se copian a{' '}
          <code className="rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[11px]">
            .next/standalone
          </code>
          , nunca vuelven completas al navegador y nunca entran a Git.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Riot API Card */}
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Riot API Key (match-v5 / account-v1)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Trae timelines completas (ítems, ITEM_UNDO, skills 1–4, transformación) y OTPs.
              </p>
            </div>
            <span
              data-testid="riot-key-status-badge"
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                status?.riot.configured
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-slate-700/60 text-slate-300'
              }`}
            >
              {status?.riot.configured ? 'Configurada' : 'Sin cargar'}
            </span>
          </div>

          {status?.riot.configured && status.riot.expiryStatus.showWarning ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">
              {status.riot.expiryStatus.message}
            </div>
          ) : null}

          <div className="space-y-2 text-xs">
            <label className="block">
              <span className="font-medium text-[var(--text-secondary)]">
                RIOT_API_KEY (`RGAPI-...`)
              </span>
              <input
                type="password"
                autoComplete="off"
                data-testid="riot-key-input"
                value={riotKeyInput}
                onChange={(e) => setRiotKeyInput(e.target.value)}
                placeholder={
                  status?.riot.configured
                    ? `Guardada (hash ${status.riot.fingerprint ?? 'ok'}) — pegá otra para reemplazar`
                    : 'RGAPI-...'
                }
                className="mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-sky-400 focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                <input
                  type="radio"
                  name="riotKeyType"
                  checked={riotKeyType === 'PERSONAL'}
                  onChange={() => setRiotKeyType('PERSONAL')}
                />
                Personal Key permanente
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                <input
                  type="radio"
                  name="riotKeyType"
                  checked={riotKeyType === 'DEVELOPMENT'}
                  onChange={() => setRiotKeyType('DEVELOPMENT')}
                />
                Development Key (vence cada 24 h)
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              <input
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                placeholder="Riot ID (Nombre)"
                className="col-span-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              />
              <input
                type="text"
                value={tagLine}
                onChange={(e) => setTagLine(e.target.value)}
                placeholder="TAG"
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              />
              <select
                value={region}
                onChange={(e) =>
                  setRegion(e.target.value as 'americas' | 'europe' | 'asia')
                }
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="americas">americas</option>
                <option value="europe">europe</option>
                <option value="asia">asia</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                data-testid="riot-save-button"
                disabled={busy !== null}
                onClick={() => void handleSaveRiot()}
                className="rounded-md border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-50"
              >
                {busy === 'riot-save' ? 'Guardando...' : 'Guardar Riot'}
              </button>
              <button
                type="button"
                data-testid="riot-test-button"
                disabled={busy !== null || !status?.riot.configured}
                onClick={() => void handleTestRiot()}
                className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
              >
                {busy === 'riot-test' ? 'Probando...' : 'Probar conexión'}
              </button>
              {status?.riot.configured ? (
                <button
                  type="button"
                  onClick={() => void handleDelete('riot')}
                  className="ml-auto rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-950/60"
                >
                  Borrar clave
                </button>
              ) : null}
            </div>

            {riotFeedback ? (
              <p
                data-testid="riot-feedback"
                className={`rounded-md border px-3 py-2 text-xs ${
                  riotFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                }`}
              >
                {riotFeedback.text}
              </p>
            ) : null}
          </div>
        </section>

        {/* Gemini API Card */}
        <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Gemini API Key (Google AI Studio)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Acepta claves nuevas con prefijo <strong>AQ.</strong> y clásicas <strong>AIza</strong>. Enviada solo por header <code>x-goog-api-key</code>.
              </p>
            </div>
            <span
              data-testid="gemini-key-status-badge"
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                status?.gemini.configured
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-slate-700/60 text-slate-300'
              }`}
            >
              {status?.gemini.configured
                ? `Configurada (${status.gemini.keyFormat ?? 'OK'})`
                : 'Sin cargar'}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <label className="block">
              <span className="font-medium text-[var(--text-secondary)]">
                GEMINI_API_KEY (`AQ.` o `AIza`)
              </span>
              <input
                type="password"
                autoComplete="off"
                data-testid="gemini-key-input"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder={
                  status?.gemini.configured
                    ? `Guardada (hash ${status.gemini.fingerprint ?? 'ok'}) — pegá otra para reemplazar`
                    : 'AQ....'
                }
                className="mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-purple-400 focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                data-testid="gemini-save-button"
                disabled={busy !== null || !geminiKeyInput.trim()}
                onClick={() => void handleSaveGemini()}
                className="rounded-md border border-purple-400/50 bg-purple-500/20 px-3 py-1.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/30 disabled:opacity-40"
              >
                {busy === 'gemini-save' ? 'Guardando...' : 'Guardar Gemini'}
              </button>
              <button
                type="button"
                data-testid="gemini-test-button"
                disabled={busy !== null || !status?.gemini.configured}
                onClick={() => void handleTestGemini()}
                className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
              >
                {busy === 'gemini-test' ? 'Probando...' : 'Probar conexión'}
              </button>
              {status?.gemini.configured ? (
                <button
                  type="button"
                  onClick={() => void handleDelete('gemini')}
                  className="ml-auto rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-950/60"
                >
                  Borrar clave
                </button>
              ) : null}
            </div>

            {geminiFeedback ? (
              <p
                data-testid="gemini-feedback"
                className={`rounded-md border px-3 py-2 text-xs ${
                  geminiFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                }`}
              >
                {geminiFeedback.text}
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}

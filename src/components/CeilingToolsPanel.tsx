'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ExperimentEvaluation } from '@/engine/experimentsEngine';
import type { WeeklyReport } from '@/engine/weeklyReportEngine';
import type { PracticeDiaryEntry } from '@/lib/practiceDiaryStore';
import type { MapSide } from '@/engine/types';
import type { FocusMetricKey } from '@/lib/personalCoachSchemas';

export function CeilingToolsPanel() {
  const [weekly, setWeekly] = useState<WeeklyReport | null>(null);
  const [experiments, setExperiments] = useState<ExperimentEvaluation[]>([]);
  const [diary, setDiary] = useState<PracticeDiaryEntry[]>([]);
  const [bestSec, setBestSec] = useState<number | null>(null);

  // Forms
  const [expName, setExpName] = useState('');
  const [expHyp, setExpHyp] = useState('');
  const [expMetric, setExpMetric] = useState<FocusMetricKey>('deaths');
  const [expTarget, setExpTarget] = useState(5);

  const [prRoute, setPrRoute] = useState('Raptors -> Full Clear');
  const [prSide, setPrSide] = useState<MapSide>('BLUE_SIDE');
  const [prSec, setPrSec] = useState(200);
  const [prNote, setPrNote] = useState('');

  const loadAll = useCallback(async () => {
    const [wRes, eRes, dRes] = await Promise.all([
      fetch('/api/personal-coach/weekly-report'),
      fetch('/api/personal-coach/experiments'),
      fetch('/api/personal-coach/practice-diary'),
    ]);
    if (wRes.ok) {
      setWeekly(((await wRes.json()) as { report: WeeklyReport }).report);
    }
    if (eRes.ok) {
      setExperiments(
        ((await eRes.json()) as { evaluations: ExperimentEvaluation[] })
          .evaluations
      );
    }
    if (dRes.ok) {
      const d = (await dRes.json()) as {
        entries: PracticeDiaryEntry[];
        bestClearTimeSec: number | null;
      };
      setDiary(d.entries);
      setBestSec(d.bestClearTimeSec);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddExp = async () => {
    if (!expName.trim() || !expHyp.trim()) return;
    await fetch('/api/personal-coach/experiments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: expName.trim(),
        hypothesis: expHyp.trim(),
        metricFocus: expMetric,
        targetGames: expTarget,
      }),
    });
    setExpName('');
    setExpHyp('');
    await loadAll();
  };

  const handleAddDiary = async () => {
    await fetch('/api/personal-coach/practice-diary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        route: prRoute.trim() || 'Full Clear',
        mapSide: prSide,
        clearTimeSec: Math.max(60, Number(prSec) || 200),
        smiteChargesUsed: 2,
        note: prNote.trim(),
      }),
    });
    setPrNote('');
    await loadAll();
  };

  const fmtSec = (s: number) =>
    `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Weekly Report */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Informe Semanal (3 conclusiones + 1 objetivo)
        </h3>
        {weekly ? (
          <div className="mt-2.5 space-y-2">
            <ul className="list-disc space-y-1 pl-4 text-[11px] text-[var(--text-secondary)]">
              {weekly.conclusions.map((c, idx) => (
                <li key={idx}>{c}</li>
              ))}
            </ul>
            <p className="rounded-md border border-emerald-500/40 bg-emerald-950/30 p-2 text-[11px] font-semibold text-emerald-200">
              {weekly.singleObjective}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-[var(--text-muted)]">Cargando informe...</p>
        )}
      </section>

      {/* Experiments */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Experimentos (N partidas antes vs después)
        </h3>
        <div className="mt-2 space-y-1.5">
          <input
            type="text"
            value={expName}
            onChange={(e) => setExpName(e.target.value)}
            placeholder="Nombre (ej. Fleet + Cash Back)"
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={expHyp}
            onChange={(e) => setExpHyp(e.target.value)}
            placeholder="Hipótesis corta"
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          />
          <div className="flex gap-1.5">
            <select
              aria-label="Métrica del experimento"
              value={expMetric}
              onChange={(e) => setExpMetric(e.target.value as FocusMetricKey)}
              className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value="deaths">Muertes</option>
              <option value="deathsPre10">Muertes pre-10</option>
              <option value="csPerMin">CS/min</option>
              <option value="firstItemMin">1.º ítem</option>
            </select>
            <input
              type="number"
              min={3}
              max={50}
              value={expTarget}
              onChange={(e) => setExpTarget(Number(e.target.value) || 5)}
              className="w-14 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => void handleAddExp()}
              className="rounded border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100"
            >
              Crear
            </button>
          </div>
        </div>
        <div className="mt-2.5 max-h-36 space-y-1.5 overflow-y-auto">
          {experiments.map((ev) => (
            <div
              key={ev.experiment.id}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[11px]"
            >
              <p className="font-semibold text-[var(--text-primary)]">
                {ev.experiment.name} ({ev.afterSampleSize}/{ev.experiment.targetGames})
              </p>
              <p className="text-[var(--text-secondary)] tabular-nums">
                Antes: {ev.beforeMedian ?? '—'} → Después: {ev.afterMedian ?? '—'}
              </p>
              <p className="text-[10px] text-amber-200/90">{ev.disclaimer}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Practice Diary */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Diario de Práctica (Clear)
          </h3>
          <span className="text-[11px] tabular-nums text-emerald-300">
            PB: {bestSec !== null ? fmtSec(bestSec) : '—'} (obj. 3:15)
          </span>
        </div>
        <div className="mt-2 space-y-1.5">
          <input
            type="text"
            value={prRoute}
            onChange={(e) => setPrRoute(e.target.value)}
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          />
          <div className="flex gap-1.5">
            <select
              aria-label="Lado del clear"
              value={prSide}
              onChange={(e) => setPrSide(e.target.value as MapSide)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            >
              <option value="BLUE_SIDE">Azul</option>
              <option value="RED_SIDE">Rojo</option>
            </select>
            <input
              type="number"
              min={60}
              max={600}
              value={prSec}
              onChange={(e) => setPrSec(Number(e.target.value) || 200)}
              placeholder="seg"
              className="w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[11px] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => void handleAddDiary()}
              className="rounded border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100"
            >
              Anotar
            </button>
          </div>
          <input
            type="text"
            value={prNote}
            onChange={(e) => setPrNote(e.target.value)}
            placeholder="Nota (ej. mejoré kiteo de Lobos)"
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          />
        </div>
        <ul className="mt-2.5 max-h-28 space-y-1 overflow-y-auto text-[11px]">
          {diary.slice(0, 6).map((e) => (
            <li
              key={e.id}
              className="flex justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 tabular-nums"
            >
              <span className="truncate">{e.date} · {e.route}</span>
              <strong className="ml-2 text-sky-200">{fmtSec(e.clearTimeSec)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

'use client';

import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { AiUsageStatus } from '@/lib/aiProviderAdapter';
import type { CoachChatTurnResult } from '@/lib/coachChatEngine';
import type { CoachChatMode } from '@/lib/coachChatTools';
import type {
  BlindComparisonEntry,
  FeedbackReason,
} from '@/lib/coachEvaluationStore';
import type { CoachMemoryFile } from '@/lib/coachMemoryStore';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  mode: CoachChatMode;
  questionRef?: string;
  text: string;
  result?: CoachChatTurnResult;
  feedbackSent?: 'UP' | 'DOWN';
}

interface CoachChatPanelProps {
  extraLabContent?: ReactNode;
}

const MODE_LABELS: Readonly<Record<CoachChatMode, string>> = {
  POST_MATCH: 'Post-partida',
  PRE_MATCH_MATCHUP: 'Matchup',
  WEEKLY_REVIEW: 'Semanal',
  FREE_QUESTION: 'Libre',
};

const QUICK_CHIPS: ReadonlyArray<{
  label: string;
  mode: CoachChatMode;
  question: string;
}> = [
  {
    label: '¿Cuál es mi mayor fuga de LP?',
    mode: 'WEEKLY_REVIEW',
    question: '¿Cuál es mi mayor fuga de LP en mis últimas partidas?',
  },
  {
    label: '¿Qué corregir de mi última partida?',
    mode: 'POST_MATCH',
    question: '¿Qué es lo principal que tengo que corregir de mi última partida?',
  },
  {
    label: 'Resumen de esta semana',
    mode: 'WEEKLY_REVIEW',
    question: 'Dame un resumen concreto de cómo jugué esta semana.',
  },
];

const DOWN_REASONS: ReadonlyArray<{ key: FeedbackReason; label: string }> = [
  { key: 'INCORRECT_METRIC', label: 'Métrica incorrecta' },
  { key: 'WRONG_PRIORITY', label: 'Prioridad equivocada' },
  { key: 'NOT_ACTIONABLE', label: 'Poco aplicable' },
  { key: 'TOO_LONG', label: 'Muy largo' },
  { key: 'OTHER', label: 'Otro' },
];

export function CoachChatPanel({ extraLabContent }: CoachChatPanelProps) {
  const [mode, setMode] = useState<CoachChatMode>('WEEKLY_REVIEW');
  const [question, setQuestion] = useState('');
  const [enemyJg, setEnemyJg] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memory, setMemory] = useState<CoachMemoryFile | null>(null);
  const [usage, setUsage] = useState<AiUsageStatus | null>(null);
  const [loading, setLoading] = useState(false);

  // Feedback UI
  const [pendingDownId, setPendingDownId] = useState<string | null>(null);
  const [downReason, setDownReason] = useState<FeedbackReason>('WRONG_PRIORITY');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [feedbackSummary, setFeedbackSummary] = useState<{
    total: number;
    upCount: number;
    downCount: number;
    improvedCount: number;
  }>({ total: 0, upCount: 0, downCount: 0, improvedCount: 0 });

  // Knowledge Base UI (inside Laboratorio drawer)
  const [kbEntries, setKbEntries] = useState<KaynKnowledgeEntry[]>([]);
  const [kbFilter, setKbFilter] = useState<'ALL' | 'UNVERIFIED' | 'VERIFIED'>('ALL');

  // Blind Comparison UI (inside Laboratorio drawer)
  const [blindEntries, setBlindEntries] = useState<BlindComparisonEntry[]>([]);
  const [scoreboard, setScoreboard] = useState({
    totalResolved: 0,
    bullakWins: 0,
    externalWins: 0,
    ties: 0,
  });
  const [bcMatchKey, setBcMatchKey] = useState('');
  const [bcApp, setBcApp] = useState('iTero');
  const [bcBullak, setBcBullak] = useState('');
  const [bcExternal, setBcExternal] = useState('');

  const loadMeta = useCallback(async () => {
    const [chatRes, kbRes, bcRes, fbRes] = await Promise.all([
      fetch('/api/personal-coach/chat'),
      fetch('/api/personal-coach/knowledge'),
      fetch('/api/personal-coach/blind-compare'),
      fetch('/api/personal-coach/feedback'),
    ]);
    if (chatRes.ok) {
      const data = (await chatRes.json()) as {
        memory: CoachMemoryFile;
        usage: AiUsageStatus;
      };
      setMemory(data.memory);
      setUsage(data.usage);
    }
    if (kbRes.ok) {
      const data = (await kbRes.json()) as { entries: KaynKnowledgeEntry[] };
      setKbEntries(data.entries ?? []);
    }
    if (bcRes.ok) {
      const data = (await bcRes.json()) as {
        entries: BlindComparisonEntry[];
        scoreboard: typeof scoreboard;
      };
      setBlindEntries(data.entries ?? []);
      setScoreboard(data.scoreboard);
    }
    if (fbRes.ok) {
      const data = (await fbRes.json()) as {
        total: number;
        upCount: number;
        downCount: number;
        improvedCount: number;
      };
      setFeedbackSummary({
        total: data.total ?? 0,
        upCount: data.upCount ?? 0,
        downCount: data.downCount ?? 0,
        improvedCount: data.improvedCount ?? 0,
      });
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const submitQuestion = async (targetMode: CoachChatMode, rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;
    setLoading(true);
    setFeedbackNotice(null);
    setMode(targetMode);
    const userId = `u_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', mode: targetMode, text: q },
    ]);
    setQuestion('');

    try {
      const res = await fetch('/api/personal-coach/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: targetMode,
          question: q,
          ...(targetMode === 'PRE_MATCH_MATCHUP' && enemyJg.trim()
            ? { enemyJunglerQuery: enemyJg.trim() }
            : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          turn: CoachChatTurnResult;
          memory: CoachMemoryFile;
          usage: AiUsageStatus;
        };
        setMemory(data.memory);
        setUsage(data.usage);
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            mode: targetMode,
            questionRef: q,
            text: data.turn.answer,
            result: data.turn,
          },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveRec = async (msg: ChatMessage) => {
    const rec = msg.result?.suggestedRecommendation;
    if (!rec) return;
    const res = await fetch('/api/personal-coach/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: msg.mode,
        question: 'save',
        saveRecommendation: {
          text: rec.text,
          targetMetric: rec.targetMetric,
          baselineMedian: rec.baselineMedian,
          matchKeysCited: msg.result?.citations ?? [],
        },
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { memory: CoachMemoryFile };
      setMemory(data.memory);
    }
  };

  const handleSendFeedback = async (
    msg: ChatMessage,
    rating: 'UP' | 'DOWN',
    reason: FeedbackReason
  ) => {
    const res = await fetch('/api/personal-coach/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: msg.mode,
        question: msg.questionRef ?? 'Consulta al coach',
        answer: msg.text,
        rating,
        reason,
        targetMetric: msg.result?.suggestedRecommendation?.targetMetric ?? null,
        baselineMedian: msg.result?.suggestedRecommendation?.baselineMedian ?? null,
      }),
    });
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, feedbackSent: rating } : m))
      );
      setPendingDownId(null);
      setFeedbackNotice(
        rating === 'DOWN'
          ? 'Feedback guardado para seguir afinando al coach.'
          : '¡Gracias! Quedó guardado que esta respuesta te sirvió.'
      );
      void loadMeta();
    }
  };

  const handleToggleKnowledge = async (entry: KaynKnowledgeEntry) => {
    const res = await fetch('/api/personal-coach/knowledge', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: entry.id,
        verifiedByUser: !entry.verifiedByUser,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { entries: KaynKnowledgeEntry[] };
      setKbEntries(data.entries ?? []);
    }
  };

  const handleCreateBlind = async () => {
    if (!bcMatchKey.trim() || !bcBullak.trim() || !bcExternal.trim()) return;
    const res = await fetch('/api/personal-coach/blind-compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        matchKey: bcMatchKey.trim(),
        externalAppLabel: bcApp.trim() || 'iTero',
        bullakText: bcBullak.trim(),
        externalText: bcExternal.trim(),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        entries: BlindComparisonEntry[];
        scoreboard: typeof scoreboard;
      };
      setBlindEntries(data.entries ?? []);
      setScoreboard(data.scoreboard);
      setBcMatchKey('');
      setBcBullak('');
      setBcExternal('');
    }
  };

  const handleResolveBlind = async (id: string, pickedSide: 'A' | 'B' | 'TIE') => {
    const res = await fetch('/api/personal-coach/blind-compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve', id, pickedSide }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        entries: BlindComparisonEntry[];
        scoreboard: typeof scoreboard;
      };
      setBlindEntries(data.entries ?? []);
      setScoreboard(data.scoreboard);
    }
  };

  const verifiedCount = kbEntries.filter((e) => e.verifiedByUser).length;
  const filteredKb = kbEntries.filter((e) =>
    kbFilter === 'ALL'
      ? true
      : kbFilter === 'VERIFIED'
        ? e.verifiedByUser
        : !e.verifiedByUser
  );

  return (
    <div className="space-y-4">
      <section
        data-testid="coach-chat-panel"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Preguntale al Coach
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Respuestas cortas verificadas contra tus partidas reales de SoloQ.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MODE_LABELS) as CoachChatMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                  mode === m
                    ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {/* 1-click quick question chips */}
          <div className="flex flex-wrap gap-2">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={loading}
                onClick={() => void submitQuestion(chip.mode, chip.question)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-sky-400/50 hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {mode === 'PRE_MATCH_MATCHUP' ? (
            <input
              type="text"
              value={enemyJg}
              onChange={(e) => setEnemyJg(e.target.value)}
              placeholder="Jungla enemigo (ej. Lee Sin, Rengar, Sejuani)"
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            />
          ) : null}

          <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
            {messages.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                Tocá una pregunta rápida de arriba o escribí tu duda sobre un matchup, tu semana o tu última partida.
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3 ${
                    msg.role === 'user'
                      ? 'ml-10 bg-sky-950/40 text-sky-100'
                      : 'mr-2 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  {msg.result?.assertions?.length ? (
                    <div className="space-y-2.5">
                      <ol className="space-y-2">
                        {msg.result.assertions.slice(0, 3).map((a, i) => (
                          <li key={i} className="space-y-0.5 text-[13px] leading-relaxed">
                            <p className="text-[var(--text-primary)]">
                              <strong className="mr-1.5 text-sky-300">{i + 1}.</strong>
                              {a.claim}
                            </p>
                            <p className="pl-4 text-xs text-sky-200/90">
                              Qué hacer: {a.action}
                            </p>
                          </li>
                        ))}
                      </ol>

                      <details className="text-[11px] text-[var(--text-muted)]">
                        <summary className="cursor-pointer select-none hover:text-[var(--text-secondary)]">
                          Ver evidencia técnica
                        </summary>
                        <ul className="mt-1.5 space-y-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 font-mono text-[10px]">
                          {msg.result.assertions.slice(0, 3).map((a, i) => (
                            <li key={i} className="flex flex-wrap items-center gap-1.5">
                              <span>
                                {a.metric}
                                {a.value !== null ? ` = ${a.value}` : ''}
                                {a.matchKey ? ` (${a.matchKey})` : ''}
                              </span>
                              {a.knowledgeTitle ? (
                                <span
                                  className={`rounded px-1 font-sans ${
                                    a.knowledgeVerifiedByUser
                                      ? 'bg-emerald-500/20 text-emerald-200'
                                      : 'bg-amber-500/20 text-amber-200'
                                  }`}
                                >
                                  {a.knowledgeVerifiedByUser
                                    ? `KB aprobada: ${a.knowledgeTitle}`
                                    : `Sin verificar: ${a.knowledgeTitle}`}
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed">
                      {msg.text}
                    </p>
                  )}

                  {msg.result ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)]/60 pt-2 text-[10px] text-[var(--text-muted)]">
                      <span>
                        {msg.result.source === 'GEMINI'
                          ? 'IA verificada con tus datos'
                          : 'Resumen verificado'}
                      </span>
                      {msg.result.suggestedRecommendation ? (
                        <button
                          type="button"
                          onClick={() => void handleSaveRec(msg)}
                          className="rounded border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/25"
                        >
                          + Guardar meta
                        </button>
                      ) : null}
                      {!msg.feedbackSent ? (
                        <div className="ml-auto inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Respuesta útil"
                            onClick={() =>
                              void handleSendFeedback(msg, 'UP', 'HELPFUL')
                            }
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] hover:border-emerald-400"
                          >
                            👍
                          </button>
                          <button
                            type="button"
                            aria-label="Respuesta incorrecta o poco útil"
                            onClick={() => setPendingDownId(msg.id)}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] hover:border-rose-400"
                          >
                            👎
                          </button>
                        </div>
                      ) : (
                        <span className="ml-auto text-emerald-300">
                          {msg.feedbackSent === 'UP' ? '👍 Útil' : '👎 Anotado'}
                        </span>
                      )}
                    </div>
                  ) : null}

                  {pendingDownId === msg.id ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded border border-rose-500/30 bg-rose-950/20 p-2 text-[11px]">
                      <select
                        aria-label="Motivo del pulgar abajo"
                        value={downReason}
                        onChange={(e) => setDownReason(e.target.value as FeedbackReason)}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                      >
                        {DOWN_REASONS.map((r) => (
                          <option key={r.key} value={r.key}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleSendFeedback(msg, 'DOWN', downReason)}
                        className="rounded bg-rose-500/25 px-2 py-0.5 font-semibold text-rose-100"
                      >
                        Enviar rechazo
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDownId(null)}
                        className="text-[var(--text-muted)]"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>

          {feedbackNotice ? (
            <p className="text-[11px] text-emerald-300">{feedbackNotice}</p>
          ) : null}

          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitQuestion(mode, question);
              }}
              placeholder="Escribí tu pregunta (ej. ¿Cómo juego contra Lee Sin?)"
              className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
            <button
              type="button"
              disabled={loading || !question.trim()}
              onClick={() => void submitQuestion(mode, question)}
              className="rounded-md border border-sky-400/50 bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-40"
            >
              {loading ? 'Pensando...' : 'Preguntar'}
            </button>
          </div>
        </div>
      </section>

      {/* Single collapsed Laboratorio drawer consolidating all technical/advanced tools */}
      <details
        data-testid="coach-lab-drawer"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          <span>Herramientas avanzadas (Laboratorio)</span>
          <span className="text-[11px] font-normal text-[var(--text-muted)]">
            Memoria · Base de conocimiento · Entrenador · Comparación A/B · Cuota
          </span>
        </summary>

        <div className="space-y-4 border-t border-[var(--border-subtle)] p-4 text-xs">
          {/* AI Usage & Local Memory */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 lg:col-span-5">
              <h4 className="font-semibold text-[var(--text-primary)]">
                Cuota local de IA y feedback
              </h4>
              {usage ? (
                <p className="mt-1.5 tabular-nums text-[var(--text-secondary)]">
                  Uso: <strong>{usage.usedLastHour}/{usage.maxPerHour}</strong> última hora ·{' '}
                  <strong>{usage.usedLastDay}/{usage.maxPerDay}</strong> hoy
                </p>
              ) : (
                <p className="mt-1.5 text-[var(--text-muted)]">Cargando cuota...</p>
              )}
              {feedbackSummary.total > 0 ? (
                <p className="mt-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
                  Feedback: 👍 {feedbackSummary.upCount} · 👎 {feedbackSummary.downCount} ·{' '}
                  <strong className="text-emerald-300">
                    {feedbackSummary.improvedCount} mejoraron luego
                  </strong>
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Sin feedback registrado todavía.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 lg:col-span-7">
              <h4 className="font-semibold text-[var(--text-primary)]">
                Memoria local de objetivos
              </h4>
              {memory && memory.recommendations.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {memory.recommendations.slice(0, 5).map((rec) => (
                    <li
                      key={rec.id}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-[11px]"
                    >
                      <p className="text-[var(--text-primary)]">{rec.text}</p>
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                        Estado:{' '}
                        <strong
                          className={
                            rec.status === 'IMPROVED'
                              ? 'text-emerald-300'
                              : rec.status === 'ACTIVE'
                                ? 'text-sky-300'
                                : 'text-amber-300'
                          }
                        >
                          {rec.status}
                        </strong>
                        {rec.baselineMedian !== null
                          ? ` · Base: ${rec.baselineMedian}`
                          : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Sin recomendaciones guardadas todavía. Guardá una desde el chat para medir si mejora tu mediana.
                </p>
              )}
            </div>
          </div>

          {/* Knowledge Base approval panel */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-[var(--text-primary)]">
                Base de conocimiento de Kayn ({verifiedCount}/{kbEntries.length} aprobadas)
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(['ALL', 'UNVERIFIED', 'VERIFIED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setKbFilter(f)}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      kbFilter === f
                        ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {f === 'ALL' ? 'Todas' : f === 'VERIFIED' ? 'Aprobadas' : 'Sin verificar'}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2.5 max-h-64 space-y-2 overflow-y-auto pr-1">
              {filteredKb.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[var(--text-primary)]">{entry.title}</strong>
                      <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                        {entry.category} · v{entry.patch}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          entry.verifiedByUser
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {entry.verifiedByUser ? 'Aprobada' : 'Sin verificar'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {entry.summary}
                    </p>
                    <p className="mt-0.5 text-[11px] text-sky-200">
                      Regla: {entry.actionableRule}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleKnowledge(entry)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                      entry.verifiedByUser
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                    }`}
                  >
                    {entry.verifiedByUser ? 'Revocar' : 'Aprobar'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Blind A/B Comparison */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <h4 className="font-semibold text-[var(--text-primary)]">
              Comparación a ciegas vs otra app ({scoreboard.bullakWins} Bullak ·{' '}
              {scoreboard.externalWins} externa · {scoreboard.ties} empate)
            </h4>
            <div className="mt-2.5 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={bcMatchKey}
                  onChange={(e) => setBcMatchKey(e.target.value)}
                  placeholder="MatchKey (ej. LA2_123456)"
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={bcApp}
                  onChange={(e) => setBcApp(e.target.value)}
                  placeholder="App externa (ej. iTero)"
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <textarea
                  rows={2}
                  value={bcBullak}
                  onChange={(e) => setBcBullak(e.target.value)}
                  placeholder="Consejo de BullakKayn Coach"
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <textarea
                  rows={2}
                  value={bcExternal}
                  onChange={(e) => setBcExternal(e.target.value)}
                  placeholder="Consejo pegado de la otra app"
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleCreateBlind()}
                className="rounded-md border border-purple-400/50 bg-purple-500/20 px-3 py-1 text-xs font-semibold text-purple-100 hover:bg-purple-500/30"
              >
                Crear duelo a ciegas
              </button>

              <div className="space-y-2">
                {blindEntries.slice(0, 5).map((entry) => {
                  const textA = entry.optionAIsBullak ? entry.bullakText : entry.externalText;
                  const textB = entry.optionAIsBullak ? entry.externalText : entry.bullakText;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5"
                    >
                      <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                        {entry.matchKey}
                        {entry.winner
                          ? ` · Ganador revelado: ${
                              entry.winner === 'BULLAK'
                                ? 'BullakKayn'
                                : entry.winner === 'EXTERNAL'
                                  ? entry.externalAppLabel
                                  : 'Empate'
                            }`
                          : ' · Elegí cuál consejo es mejor sin saber cuál es cuál'}
                      </p>
                      <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="rounded bg-[var(--bg-elevated)] p-2">
                          <strong className="text-[11px] text-sky-200">Opción A</strong>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{textA}</p>
                        </div>
                        <div className="rounded bg-[var(--bg-elevated)] p-2">
                          <strong className="text-[11px] text-purple-200">Opción B</strong>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{textB}</p>
                        </div>
                      </div>
                      {!entry.winner ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleResolveBlind(entry.id, 'A')}
                            className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-100"
                          >
                            Gana A
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResolveBlind(entry.id, 'B')}
                            className="rounded border border-purple-400/50 bg-purple-500/15 px-2 py-0.5 text-[11px] text-purple-100"
                          >
                            Gana B
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResolveBlind(entry.id, 'TIE')}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                          >
                            Empate
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {extraLabContent}
        </div>
      </details>
    </div>
  );
}

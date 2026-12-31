'use client';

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

const MODE_LABELS: Readonly<Record<CoachChatMode, string>> = {
  POST_MATCH: 'Post-partida',
  PRE_MATCH_MATCHUP: 'Plan matchup',
  WEEKLY_REVIEW: 'Revisión semanal',
  FREE_QUESTION: 'Pregunta libre',
};

const DOWN_REASONS: ReadonlyArray<{ key: FeedbackReason; label: string }> = [
  { key: 'INCORRECT_METRIC', label: 'Métrica incorrecta' },
  { key: 'WRONG_PRIORITY', label: 'Prioridad equivocada' },
  { key: 'NOT_ACTIONABLE', label: 'Poco aplicable' },
  { key: 'TOO_LONG', label: 'Muy largo' },
  { key: 'OTHER', label: 'Otro' },
];

export function CoachChatPanel() {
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

  // Knowledge Base UI
  const [kbEntries, setKbEntries] = useState<KaynKnowledgeEntry[]>([]);
  const [kbFilter, setKbFilter] = useState<'ALL' | 'UNVERIFIED' | 'VERIFIED'>('ALL');
  const [kbOpen, setKbOpen] = useState(false);

  // Blind Comparison UI
  const [blindOpen, setBlindOpen] = useState(false);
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

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    setFeedbackNotice(null);
    const userId = `u_${Date.now()}`;
    setMessages((prev) => [...prev, { id: userId, role: 'user', mode, text: q }]);
    setQuestion('');

    try {
      const res = await fetch('/api/personal-coach/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          question: q,
          ...(mode === 'PRE_MATCH_MATCHUP' && enemyJg.trim()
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
            mode,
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
          ? 'Feedback guardado y sumado a tu set local de evaluación.'
          : 'Gracias por confirmar que la respuesta sirvió.'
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
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Coach IA (Analista → Revisor → Verificador determinístico)
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Máximo 3 puntos por respuesta, con evidencia verificada por métrica y partida.
            </p>
          </div>
          {usage ? (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] tabular-nums text-[var(--text-secondary)]">
              Cuota: {usage.usedLastHour}/{usage.maxPerHour} h · {usage.usedLastDay}/{usage.maxPerDay} día
            </span>
          ) : null}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(MODE_LABELS) as CoachChatMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    mode === m
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {MODE_LABELS[m]}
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

            <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
              {messages.length === 0 ? (
                <p className="text-[var(--text-muted)]">
                  Preguntale sobre tus partidas, un matchup o tu revisión semanal. Cada afirmación se verifica contra tus datos reales.
                </p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-md p-2.5 ${
                      msg.role === 'user'
                        ? 'ml-8 bg-sky-950/40 text-sky-100'
                        : 'mr-2 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    }`}
                  >
                    {msg.result?.assertions?.length ? (
                      <ol className="space-y-1.5">
                        {msg.result.assertions.slice(0, 3).map((a, i) => (
                          <li
                            key={i}
                            className="rounded border border-[var(--border-subtle)]/70 bg-[var(--bg-canvas)] px-2 py-1.5"
                          >
                            <p className="font-medium text-[var(--text-primary)]">
                              {i + 1}. {a.claim}
                            </p>
                            <p className="mt-0.5 text-[11px] text-sky-200">
                              Acción: {a.action}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-[var(--text-muted)]">
                              <span className="font-mono">
                                {a.metric}
                                {a.value !== null ? ` = ${a.value}` : ''}
                                {a.matchKey ? ` (${a.matchKey})` : ''}
                              </span>
                              {a.knowledgeTitle ? (
                                <span
                                  className={`rounded px-1 ${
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
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    )}

                    {msg.result ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-muted)]">
                        <span>
                          {msg.result.source === 'GEMINI'
                            ? `IA verificada (${msg.result.pipelineStages.analystModel ?? 'gemini'}${
                                msg.result.pipelineStages.reviewerApplied ? ' + revisor' : ''
                              })`
                            : 'Fallback determinístico verificado'}
                          {msg.result.pipelineStages.droppedByVerifier > 0
                            ? ` · ${msg.result.pipelineStages.droppedByVerifier} descartada(s)`
                            : ''}
                        </span>
                        {msg.result.suggestedRecommendation ? (
                          <button
                            type="button"
                            onClick={() => void handleSaveRec(msg)}
                            className="rounded border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/25"
                          >
                            + Guardar en memoria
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
                            {msg.feedbackSent === 'UP' ? '👍 Enviado' : '👎 En eval'}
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
                  if (e.key === 'Enter') void handleAsk();
                }}
                placeholder="Ej: ¿Cuál es mi principal fuga de LP ahora?"
                className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                disabled={loading || !question.trim()}
                onClick={() => void handleAsk()}
                className="rounded-md border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-40"
              >
                {loading ? 'Analizando...' : 'Preguntar'}
              </button>
            </div>
          </div>

          <aside className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs lg:col-span-4">
            <h4 className="font-semibold text-[var(--text-primary)]">
              Memoria local de objetivos
            </h4>
            {feedbackSummary.total > 0 ? (
              <p className="mt-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] tabular-nums text-[var(--text-secondary)]">
                Feedback: 👍 {feedbackSummary.upCount} · 👎 {feedbackSummary.downCount} ·{' '}
                <strong className="text-emerald-300">
                  {feedbackSummary.improvedCount} mejoraron luego
                </strong>
              </p>
            ) : null}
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
          </aside>
        </div>
      </section>

      {/* Collapsible Knowledge Base approval panel */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
        <button
          type="button"
          onClick={() => setKbOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            Base de conocimiento de Kayn ({verifiedCount}/{kbEntries.length} aprobadas)
          </span>
          <span className="text-xs text-[var(--text-muted)]">
            {kbOpen ? 'Ocultar' : 'Revisar y aprobar'}
          </span>
        </button>

        {kbOpen ? (
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'UNVERIFIED', 'VERIFIED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setKbFilter(f)}
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    kbFilter === f
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {f === 'ALL' ? 'Todas' : f === 'VERIFIED' ? 'Aprobadas' : 'Sin verificar'}
                </button>
              ))}
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredKb.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-[var(--text-primary)]">{entry.title}</strong>
                      <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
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
                        ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                        : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                    }`}
                  >
                    {entry.verifiedByUser ? 'Revocar' : 'Aprobar'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Collapsible Blind A/B Comparison */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
        <button
          type="button"
          onClick={() => setBlindOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            Comparación a ciegas vs otra app ({scoreboard.bullakWins} Bullak · {scoreboard.externalWins} externa · {scoreboard.ties} empate)
          </span>
          <span className="text-xs text-[var(--text-muted)]">
            {blindOpen ? 'Ocultar' : 'Abrir'}
          </span>
        </button>

        {blindOpen ? (
          <div className="mt-3 space-y-3 text-xs">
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
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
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
                      <div className="rounded bg-[var(--bg-canvas)] p-2">
                        <strong className="text-[11px] text-sky-200">Opción A</strong>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{textA}</p>
                      </div>
                      <div className="rounded bg-[var(--bg-canvas)] p-2">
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
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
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
        ) : null}
      </section>
    </div>
  );
}

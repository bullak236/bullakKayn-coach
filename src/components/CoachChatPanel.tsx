'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AiUsageStatus } from '@/lib/aiProviderAdapter';
import type { CoachChatTurnResult } from '@/lib/coachChatEngine';
import type { CoachChatMode } from '@/lib/coachChatTools';
import type { CoachMemoryFile } from '@/lib/coachMemoryStore';

interface ChatMessage {
  role: 'user' | 'assistant';
  mode: CoachChatMode;
  text: string;
  result?: CoachChatTurnResult;
}

const MODE_LABELS: Readonly<Record<CoachChatMode, string>> = {
  POST_MATCH: 'Post-partida',
  PRE_MATCH_MATCHUP: 'Plan matchup',
  WEEKLY_REVIEW: 'Revisión semanal',
  FREE_QUESTION: 'Pregunta libre',
};

export function CoachChatPanel() {
  const [mode, setMode] = useState<CoachChatMode>('WEEKLY_REVIEW');
  const [question, setQuestion] = useState('');
  const [enemyJg, setEnemyJg] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memory, setMemory] = useState<CoachMemoryFile | null>(null);
  const [usage, setUsage] = useState<AiUsageStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const loadMeta = useCallback(async () => {
    const res = await fetch('/api/personal-coach/chat');
    if (!res.ok) return;
    const data = (await res.json()) as {
      memory: CoachMemoryFile;
      usage: AiUsageStatus;
    };
    setMemory(data.memory);
    setUsage(data.usage);
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    setMessages((prev) => [...prev, { role: 'user', mode, text: q }]);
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
            role: 'assistant',
            mode,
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

  return (
    <section
      data-testid="coach-chat-panel"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Coach IA Conversacional (con verificación anti-alucinación)
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            Usa consultas acotadas sin enviar tu Riot ID, PUUID ni todo el historial.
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

          <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
            {messages.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                Preguntale algo concreto sobre tus partidas, un matchup o tu revisión semanal. Cada cifra se verifica contra tus datos reales.
              </p>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-md p-2.5 ${
                    msg.role === 'user'
                      ? 'ml-8 bg-sky-950/40 text-sky-100'
                      : 'mr-4 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.result ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-muted)]">
                      <span>
                        {msg.result.source === 'GEMINI'
                          ? 'IA verificada'
                          : 'Fallback determinístico verificado'}
                      </span>
                      {msg.result.citations.length > 0 ? (
                        <span className="font-mono">
                          Citas: {msg.result.citations.join(', ')}
                        </span>
                      ) : null}
                      {msg.result.suggestedRecommendation ? (
                        <button
                          type="button"
                          onClick={() => void handleSaveRec(msg)}
                          className="rounded border border-emerald-400/50 bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200 hover:bg-emerald-500/25"
                        >
                          + Guardar en memoria
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>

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
  );
}

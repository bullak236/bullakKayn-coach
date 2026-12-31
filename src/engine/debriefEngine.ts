import { computeMatchSignals } from '@/engine/matchSignalsEngine';
import type { ItemStaticData } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type DebriefMomentCategory =
  | 'DEATH_PRE_OBJECTIVE'
  | 'DEATH_WITH_LOSS'
  | 'DEATH_UNSPENT_GOLD'
  | 'DEATH_ISOLATED'
  | 'SLOW_FIRST_CLEAR'
  | 'POOR_RECALL';

export interface DebriefMoment {
  rank: number;
  timestampSec: number;
  minuteLabel: string;
  category: DebriefMomentCategory;
  costScore: number;
  title: string;
  evidence: string;
  replayQuestion: string;
  precisionNote: string;
}

export interface MatchDebriefReport {
  matchKey: string;
  status: 'READY' | 'REQUIRES_TIMELINE';
  win: boolean | null;
  durationLabel: string;
  moments: DebriefMoment[];
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Produces a 60-second post-match debrief highlighting up to 3 most expensive
 * deaths/decisions with exact replay timestamps. Never invents data when
 * timeline is missing.
 */
export function buildMatchDebrief(
  match: NormalizedPersonalMatch,
  itemsById?: ReadonlyMap<number, ItemStaticData>
): MatchDebriefReport {
  const signals = computeMatchSignals(match, itemsById);
  if (!signals.hasTimeline) {
    return {
      matchKey: match.matchKey,
      status: 'REQUIRES_TIMELINE',
      win: match.win,
      durationLabel: formatDuration(match.gameDurationSec),
      moments: [],
    };
  }

  const candidates: Array<Omit<DebriefMoment, 'rank'>> = [];

  for (const d of signals.deaths) {
    const preObj = d.secToNextObjective !== null && d.secToNextObjective <= 90;
    const lostCount = d.lostAfterDeath.length;
    const highUnspent = d.unspentGold !== null && d.unspentGold >= 1200;

    let costScore = 25;
    let category: DebriefMomentCategory = 'DEATH_ISOLATED';
    let title = `Muerte en ${d.mapZone}`;
    let replayQuestion = '¿Tenías información del mapa y E disponible antes de entrar a esa zona?';

    if (preObj) {
      costScore += 55 + lostCount * 20;
      category = 'DEATH_PRE_OBJECTIVE';
      title = `Muerte ${d.secToNextObjective}s antes de objetivo`;
      replayQuestion =
        '¿Podías esperar a tu equipo o backear 60s antes en lugar de contestar sin ventaja?';
    } else if (lostCount > 0) {
      costScore += 40 + lostCount * 15;
      category = 'DEATH_WITH_LOSS';
      title = `Muerte seguida de pérdida de mapa`;
      replayQuestion = '¿Valía la pena pelear esa zona con un objetivo/torre vulnerable detrás?';
    } else if (highUnspent) {
      costScore += 30;
      category = 'DEATH_UNSPENT_GOLD';
      title = `Muerte con ${d.unspentGold} oro sin gastar`;
      replayQuestion = '¿Podías cortar el clear 10s antes y volver con tu componente comprado?';
    }

    if (d.goldDiffAtTime !== null && d.goldDiffAtTime < 0) costScore += 8;
    if (d.levelDiffAtTime !== null && d.levelDiffAtTime < 0) costScore += 6;

    const parts: string[] = [];
    if (d.goldDiffAtTime !== null) {
      parts.push(`dif. oro ${d.goldDiffAtTime >= 0 ? '+' : ''}${d.goldDiffAtTime}`);
    }
    if (d.levelDiffAtTime !== null) {
      parts.push(`dif. lvl ${d.levelDiffAtTime >= 0 ? '+' : ''}${d.levelDiffAtTime}`);
    }
    if (d.unspentGold !== null) {
      parts.push(`${d.unspentGold} oro en mano`);
    }
    if (d.lostAfterDeath.length > 0) {
      parts.push(`se perdió: ${d.lostAfterDeath.join(', ')}`);
    }

    candidates.push({
      timestampSec: d.timestampSec,
      minuteLabel: d.minuteLabel,
      category,
      costScore,
      title,
      evidence: parts.length > 0 ? parts.join(' · ') : `Zona: ${d.mapZone}`,
      replayQuestion,
      precisionNote: d.precisionNote,
    });
  }

  const fc = signals.firstClearEfficiency;
  if (fc.metBenchmark === false && fc.jungleCsAt4 !== null) {
    candidates.push({
      timestampSec: 240,
      minuteLabel: '4:00',
      category: 'SLOW_FIRST_CLEAR',
      costScore: 28,
      title: `Primer clear lento (${fc.jungleCsAt4} CS / lvl ${fc.levelAt4 ?? '—'})`,
      evidence: `Benchmark: ${fc.benchmarkCs} CS y nivel ${fc.benchmarkLevel} al min 4.`,
      replayQuestion: '¿Perdiste segundos en el primer ciclo o forzaste un gank antes de tiempo?',
      precisionNote: fc.precisionNote,
    });
  }

  for (const r of signals.recallQualities) {
    if (
      r.goldBeforeRecall !== null &&
      r.goldBeforeRecall >= 1400 &&
      r.spendEfficiency !== null &&
      r.spendEfficiency < 0.6
    ) {
      candidates.push({
        timestampSec: r.timestampSec,
        minuteLabel: r.minuteLabel,
        category: 'POOR_RECALL',
        costScore: 20,
        title: `Recall poco eficiente con ${r.goldBeforeRecall} oro`,
        evidence: `Gastaste ${r.goldSpent} oro (${Math.round(r.spendEfficiency * 100)}%).`,
        replayQuestion: '¿Podías completar un ítem épico o sumar Centinela de Control?',
        precisionNote: r.precisionNote,
      });
    }
  }

  const moments = candidates
    .sort((a, b) => b.costScore - a.costScore || a.timestampSec - b.timestampSec)
    .slice(0, 3)
    .map((m, idx) => ({ ...m, rank: idx + 1 }));

  return {
    matchKey: match.matchKey,
    status: 'READY',
    win: match.win,
    durationLabel: formatDuration(match.gameDurationSec),
    moments,
  };
}

import { deriveDailySeed } from '@/engine/warmup/patterns';

export interface DailyDuelEntry {
  dateKey: string;
  seed: number;
  bestScore: number;
  bestSurvivalSec: number;
  bestReactionMs: number | null;
  attempts: number;
  updatedAt: string;
}

export interface DailyDuelComparison {
  todayKey: string;
  yesterdayKey: string;
  todaySeed: number;
  todayRecord: DailyDuelEntry | null;
  yesterdayRecord: DailyDuelEntry | null;
  scoreDeltaVsYesterday: number | null;
  survivalDeltaSec: number | null;
  reactionDeltaMs: number | null;
  headline: string;
}

/**
 * Formats a JS Date using LOCAL calendar fields (never UTC toISOString drift).
 */
export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the previous calendar date key (`YYYY-MM-DD`) safely across month/year boundaries.
 */
export function getYesterdayDateKey(todayKey: string): string {
  const [yStr, mStr, dStr] = todayKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return formatLocalDateKey(dt);
}

export function buildDailyDuelComparison(
  todayKey: string,
  dailyHistory: Readonly<Record<string, DailyDuelEntry>>
): DailyDuelComparison {
  const yesterdayKey = getYesterdayDateKey(todayKey);
  const todaySeed = deriveDailySeed(todayKey);
  const todayRecord = dailyHistory[todayKey] ?? null;
  const yesterdayRecord = dailyHistory[yesterdayKey] ?? null;

  let scoreDeltaVsYesterday: number | null = null;
  let survivalDeltaSec: number | null = null;
  let reactionDeltaMs: number | null = null;
  let headline: string;

  if (todayRecord && yesterdayRecord) {
    scoreDeltaVsYesterday = Math.round(todayRecord.bestScore - yesterdayRecord.bestScore);
    survivalDeltaSec =
      Math.round((todayRecord.bestSurvivalSec - yesterdayRecord.bestSurvivalSec) * 10) / 10;
    if (todayRecord.bestReactionMs !== null && yesterdayRecord.bestReactionMs !== null) {
      reactionDeltaMs = Math.round(
        todayRecord.bestReactionMs - yesterdayRecord.bestReactionMs
      );
    }
    const sign = scoreDeltaVsYesterday >= 0 ? '+' : '';
    headline =
      scoreDeltaVsYesterday >= 0
        ? `Hoy superaste ayer por ${sign}${scoreDeltaVsYesterday} pts (${todayRecord.bestScore} vs ${yesterdayRecord.bestScore}).`
        : `Hoy estás ${scoreDeltaVsYesterday} pts abajo de ayer (${todayRecord.bestScore} vs ${yesterdayRecord.bestScore}).`;
  } else if (todayRecord) {
    headline = `Marca de hoy: ${todayRecord.bestScore} pts (${todayRecord.attempts} intento${todayRecord.attempts === 1 ? '' : 's'}). Mañana vas a poder compararla.`;
  } else if (yesterdayRecord) {
    headline = `Marca de ayer a superar: ${yesterdayRecord.bestScore} pts (${yesterdayRecord.bestSurvivalSec}s) en la semilla fija del día.`;
  } else {
    headline = `Semilla fija del día lista (${todayKey}): jugá tu primera tanda para guardar tu marca y compararla mañana.`;
  }

  return {
    todayKey,
    yesterdayKey,
    todaySeed,
    todayRecord,
    yesterdayRecord,
    scoreDeltaVsYesterday,
    survivalDeltaSec,
    reactionDeltaMs,
    headline,
  };
}

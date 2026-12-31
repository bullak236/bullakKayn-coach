import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export interface WeeklyReport {
  windowLabel: string;
  gamesCount: number;
  wins: number;
  losses: number;
  winrate: number | null;
  matchKeys: string[];
  conclusions: [string, string, string];
  singleObjective: string;
}

export function buildWeeklyReport(params: {
  matches: readonly NormalizedPersonalMatch[];
  diagnosis: PersonalCoachDiagnosis;
  nowMs?: number;
}): WeeklyReport {
  const now = params.nowMs ?? Date.now();
  const weekAgo = now - 7 * 86_400_000;
  const weekly = [...params.matches]
    .filter((m) => !m.isRemake && m.mapId === 11 && m.gameCreation >= weekAgo)
    .sort((a, b) => b.gameCreation - a.gameCreation);

  const wins = weekly.filter((m) => m.win === true).length;
  const losses = weekly.filter((m) => m.win === false).length;
  const winrate =
    weekly.length > 0 ? Math.round((wins / weekly.length) * 1000) / 10 : null;
  const matchKeys = weekly.map((m) => m.matchKey);

  const topLeak = params.diagnosis.lpLeaks[0];
  const avgDeaths =
    weekly.length > 0
      ? Math.round(
          (weekly.reduce((s, m) => s + (m.stats.deaths ?? 0), 0) / weekly.length) * 10
        ) / 10
      : null;

  const c1 =
    weekly.length > 0
      ? `Volumen semanal: ${weekly.length} partidas (${wins}W/${losses}L, ${winrate ?? 0}% WR) respaldadas por ${matchKeys.slice(0, 3).join(', ')}.`
      : 'No jugaste partidas registradas en los últimos 7 días.';
  const c2 =
    avgDeaths !== null
      ? `Promedio de muertes esta semana: ${avgDeaths} por partida. Causa más etiquetada: ${params.diagnosis.deathAnalysis.mostFrequentCause ?? 'sin etiquetar aún'}.`
      : 'Sin suficientes datos de muertes en la ventana semanal.';
  const c3 = topLeak
    ? `Brecha principal de LP vigente: ${topLeak.label} (mediana ${topLeak.currentMedian} → meta ${topLeak.personalTarget}).`
    : `Rutina activa sin fuga crítica pendiente: seguí midiendo "${params.diagnosis.routine.primary.label}".`;

  const singleObjective = topLeak
    ? `Objetivo único de la semana: llevar "${topLeak.label}" de ${topLeak.currentMedian} a ${topLeak.personalTarget}.`
    : `Objetivo único de la semana: sostener consistencia en "${params.diagnosis.routine.primary.label}" durante 10 partidas.`;

  return {
    windowLabel: 'Últimos 7 días',
    gamesCount: weekly.length,
    wins,
    losses,
    winrate,
    matchKeys,
    conclusions: [c1, c2, c3],
    singleObjective,
  };
}

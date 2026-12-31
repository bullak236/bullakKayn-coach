import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type TimeSlotKey = 'MADRUGADA' | 'MANANA' | 'TARDE' | 'NOCHE';
export type ConsecutiveBucketKey = '#1' | '#2' | '#3' | '#4+';

export interface SessionBucketRow<T extends string> {
  key: T;
  label: string;
  games: number;
  wins: number;
  winrate: number | null;
  medianDeaths: number | null;
  smallSampleWarning: string | null;
}

export interface SessionAnalysisReport {
  totalMatches: number;
  totalSessions: number;
  consecutiveBuckets: Array<SessionBucketRow<ConsecutiveBucketKey> & { bucket: ConsecutiveBucketKey }>;
  timeSlotBuckets: Array<SessionBucketRow<TimeSlotKey> & { slot: TimeSlotKey }>;
  disclaimer: string;
}

const MAX_SESSION_GAP_MS = 90 * 60 * 1000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]! * 100) / 100;
  return Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 100) / 100;
}

function slotForHour(hour: number): TimeSlotKey {
  if (hour >= 6 && hour < 12) return 'MANANA';
  if (hour >= 12 && hour < 18) return 'TARDE';
  if (hour >= 18 && hour < 24) return 'NOCHE';
  return 'MADRUGADA';
}

/**
 * Descriptive analysis of SoloQ performance by consecutive game index within a
 * session (gap <= 90 min) and by local time-of-day slot. Explicitly avoids
 * claiming causal explanations.
 */
export function analyzeSessions(
  soloqMatches: readonly NormalizedPersonalMatch[],
  timezoneOffsetMinutes = -180
): SessionAnalysisReport {
  const sorted = [...soloqMatches]
    .filter((m) => !m.isRemake && m.queueBucket === 'SOLOQ' && m.gameCreation > 0)
    .sort((a, b) => a.gameCreation - b.gameCreation);

  const consecMap = new Map<ConsecutiveBucketKey, NormalizedPersonalMatch[]>([
    ['#1', []],
    ['#2', []],
    ['#3', []],
    ['#4+', []],
  ]);
  const slotMap = new Map<TimeSlotKey, NormalizedPersonalMatch[]>([
    ['MANANA', []],
    ['TARDE', []],
    ['NOCHE', []],
    ['MADRUGADA', []],
  ]);

  let totalSessions = 0;
  let prevEndMs: number | null = null;
  let indexInSession = 0;

  for (const m of sorted) {
    const startMs = m.gameCreation;
    if (prevEndMs === null || startMs - prevEndMs > MAX_SESSION_GAP_MS) {
      totalSessions++;
      indexInSession = 1;
    } else {
      indexInSession++;
    }
    prevEndMs = startMs + m.gameDurationSec * 1000;

    const bucket: ConsecutiveBucketKey =
      indexInSession === 1
        ? '#1'
        : indexInSession === 2
          ? '#2'
          : indexInSession === 3
            ? '#3'
            : '#4+';
    consecMap.get(bucket)!.push(m);

    const localMs = startMs + timezoneOffsetMinutes * 60 * 1000;
    const localHour = new Date(localMs).getUTCHours();
    slotMap.get(slotForHour(localHour))!.push(m);
  }

  const buildRow = <T extends string>(
    key: T,
    label: string,
    list: readonly NormalizedPersonalMatch[]
  ): SessionBucketRow<T> => {
    const withOutcome = list.filter((m) => m.win !== null);
    const wins = withOutcome.filter((m) => m.win === true).length;
    const deaths = list
      .map((m) => m.stats.deaths)
      .filter((v): v is number => v !== null);
    return {
      key,
      label,
      games: list.length,
      wins,
      winrate:
        withOutcome.length > 0
          ? Math.round((wins / withOutcome.length) * 1000) / 10
          : null,
      medianDeaths: median(deaths),
      smallSampleWarning:
        list.length > 0 && list.length < 5
          ? `Muestra chica (${list.length}p).`
          : null,
    };
  };

  const consecutiveBuckets = (['#1', '#2', '#3', '#4+'] as const).map((b) => ({
    ...buildRow(b, b === '#4+' ? '4.ª o más' : `${b} de la sesión`, consecMap.get(b)!),
    bucket: b,
  }));

  const slotLabels: Readonly<Record<TimeSlotKey, string>> = {
    MANANA: 'Mañana (06–12)',
    TARDE: 'Tarde (12–18)',
    NOCHE: 'Noche (18–00)',
    MADRUGADA: 'Madrugada (00–06)',
  };
  const timeSlotBuckets = (['MANANA', 'TARDE', 'NOCHE', 'MADRUGADA'] as const).map(
    (s) => ({
      ...buildRow(s, slotLabels[s], slotMap.get(s)!),
      slot: s,
    })
  );

  return {
    totalMatches: sorted.length,
    totalSessions,
    consecutiveBuckets,
    timeSlotBuckets,
    disclaimer:
      'Resumen descriptivo por horario y partidas seguidas (hueco ≤ 90 min): muestra patrones observados sin afirmar causas.',
  };
}

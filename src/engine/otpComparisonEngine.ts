import type { KaynForm, MapSide } from '@/engine/types';
import { extractMatchMetrics } from '@/engine/personalCoachEngine';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type OtpTag = string;

export interface OtpCachedMatch {
  otpTag: OtpTag;
  regionBucket?: 'americas' | 'europe' | 'asia';
  match: NormalizedPersonalMatch;
}

export interface OtpComparisonFilters {
  style: KaynForm | 'ALL';
  enemyJunglerId: number | null;
  patch: string | null;
  mapSide: MapSide | 'ALL';
}

export interface OtpMetricRow {
  key:
    | 'goldAt10'
    | 'xpAt10'
    | 'csAt10'
    | 'goldAt14'
    | 'csPerMin'
    | 'firstBackMin'
    | 'firstItemMin'
    | 'secondItemMin'
    | 'transformMin'
    | 'deaths'
    | 'deathsPre10'
    | 'objectivesPerGame';
  label: string;
  direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER';
  mine: number | null;
  otp: number | null;
  delta: number | null;
}

export interface OtpMinutePoint {
  minute: number;
  svgX: number;
  svgY: number;
  sampleSize: number;
}

export interface OtpComparisonResult {
  filters: OtpComparisonFilters;
  mySampleSize: number;
  otpSampleSize: number;
  distinctOtpsCount: number;
  otpBreakdown: Record<OtpTag, number>;
  availablePatches: string[];
  availableEnemyJunglerIds: number[];
  sampleWarning: string | null;
  metrics: OtpMetricRow[];
  otpCoreItemIds: Array<{ itemId: number; count: number; sharePercent: number }>;
  otpMinutePoints: OtpMinutePoint[];
  myMinutePoints: OtpMinutePoint[];
}

const WORLD_MAX = 15_000;

function toSvgCoords(x: number, y: number): { svgX: number; svgY: number } {
  const svgX = Math.round(Math.max(0, Math.min(1000, (x / WORLD_MAX) * 1000)));
  const svgY = Math.round(
    Math.max(0, Math.min(1000, 1000 - (y / WORLD_MAX) * 1000))
  );
  return { svgX, svgY };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function majorMinorOf(version: string): string {
  const parts = version.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
}

function matchesFilters(
  m: NormalizedPersonalMatch,
  filters: OtpComparisonFilters
): boolean {
  if (m.isRemake || m.mapId !== 11) return false;
  if (filters.style !== 'ALL' && m.style !== filters.style) return false;
  if (
    filters.enemyJunglerId !== null &&
    m.enemyJunglerId !== filters.enemyJunglerId
  ) {
    return false;
  }
  if (filters.patch && majorMinorOf(m.gameVersion) !== majorMinorOf(filters.patch)) {
    return false;
  }
  if (filters.mapSide !== 'ALL' && m.mapSide !== filters.mapSide) return false;
  return true;
}

function getFrameStat(
  m: NormalizedPersonalMatch,
  targetMin: number,
  getter: (f: NonNullable<NormalizedPersonalMatch['timeline']>['frames'][number]) => number | null
): number | null {
  if (!m.timeline || m.timeline.frames.length === 0) return null;
  let best = m.timeline.frames[0]!;
  let bestDiff = Math.abs(best.minute - targetMin);
  for (const fr of m.timeline.frames) {
    const diff = Math.abs(fr.minute - targetMin);
    if (diff < bestDiff) {
      best = fr;
      bestDiff = diff;
    }
  }
  return bestDiff <= 1 ? getter(best) : null;
}

function buildMinutePoints(
  matches: readonly NormalizedPersonalMatch[]
): OtpMinutePoint[] {
  const points: OtpMinutePoint[] = [];
  for (let minute = 1; minute <= 6; minute++) {
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (const m of matches) {
      const fr = m.timeline?.frames.find((f) => f.minute === minute);
      if (fr && fr.x !== null && fr.y !== null) {
        const pt = toSvgCoords(fr.x, fr.y);
        sumX += pt.svgX;
        sumY += pt.svgY;
        count++;
      }
    }
    if (count > 0) {
      points.push({
        minute,
        svgX: Math.round(sumX / count),
        svgY: Math.round(sumY / count),
        sampleSize: count,
      });
    }
  }
  return points;
}

export function compareAgainstOtps(params: {
  myMatches: readonly NormalizedPersonalMatch[];
  otpMatches: readonly OtpCachedMatch[];
  completedItemIds: ReadonlySet<number>;
  filters: OtpComparisonFilters;
}): OtpComparisonResult {
  const myFiltered = params.myMatches.filter((m) =>
    matchesFilters(m, params.filters)
  );
  const otpFiltered = params.otpMatches.filter((o) =>
    matchesFilters(o.match, params.filters)
  );

  const otpBreakdown: Record<OtpTag, number> = {};
  for (const o of otpFiltered) {
    otpBreakdown[o.otpTag] = (otpBreakdown[o.otpTag] ?? 0) + 1;
  }
  const distinctOtpsCount = Object.keys(otpBreakdown).length;

  const patchSet = new Set<string>();
  const jgSet = new Set<number>();
  for (const o of params.otpMatches) {
    patchSet.add(majorMinorOf(o.match.gameVersion));
    if (o.match.enemyJunglerId) jgSet.add(o.match.enemyJunglerId);
  }
  for (const m of params.myMatches) {
    patchSet.add(majorMinorOf(m.gameVersion));
    if (m.enemyJunglerId) jgSet.add(m.enemyJunglerId);
  }
  const availablePatches = Array.from(patchSet).sort((a, b) => b.localeCompare(a));
  const availableEnemyJunglerIds = Array.from(jgSet).sort((a, b) => a - b);

  const extractAll = (list: readonly NormalizedPersonalMatch[]) => {
    const metrics = list.map((m) =>
      extractMatchMetrics(m, params.completedItemIds)
    );
    return {
      goldAt10: list
        .map((m) => getFrameStat(m, 10, (f) => f.gold))
        .filter((v): v is number => v !== null),
      xpAt10: list
        .map((m) => getFrameStat(m, 10, (f) => f.xp))
        .filter((v): v is number => v !== null),
      csAt10: list
        .map((m) =>
          getFrameStat(m, 10, (f) =>
            f.minionsKilled !== null || f.jungleMinionsKilled !== null
              ? (f.minionsKilled ?? 0) + (f.jungleMinionsKilled ?? 0)
              : null
          )
        )
        .filter((v): v is number => v !== null),
      goldAt14: list
        .map((m) => getFrameStat(m, 14, (f) => f.gold))
        .filter((v): v is number => v !== null),
      csPerMin: metrics
        .map((m) => m.csPerMin)
        .filter((v): v is number => v !== null),
      firstBackMin: metrics
        .map((m) => m.firstBackMin)
        .filter((v): v is number => v !== null),
      firstItemMin: metrics
        .map((m) => m.firstItemMin)
        .filter((v): v is number => v !== null),
      secondItemMin: metrics
        .map((m) => m.secondItemMin)
        .filter((v): v is number => v !== null),
      transformMin: metrics
        .map((m) => m.transformMin)
        .filter((v): v is number => v !== null),
      deaths: metrics
        .map((m) => m.deaths)
        .filter((v): v is number => v !== null),
      deathsPre10: metrics
        .map((m) => m.deathsPre10)
        .filter((v): v is number => v !== null),
      objectivesPerGame: metrics
        .map((m) => {
          const { grubs, herald, dragons } = m.objectiveParticipation;
          if (grubs === null && herald === null && dragons === null) return null;
          return (grubs ?? 0) + (herald ?? 0) + (dragons ?? 0);
        })
        .filter((v): v is number => v !== null),
    };
  };

  const myStats = extractAll(myFiltered);
  const otpStats = extractAll(otpFiltered.map((o) => o.match));

  const defs: Array<{
    key: OtpMetricRow['key'];
    label: string;
    direction: OtpMetricRow['direction'];
  }> = [
    { key: 'goldAt10', label: 'Oro @10', direction: 'HIGHER_IS_BETTER' },
    { key: 'xpAt10', label: 'XP @10', direction: 'HIGHER_IS_BETTER' },
    { key: 'csAt10', label: 'CS total @10', direction: 'HIGHER_IS_BETTER' },
    { key: 'goldAt14', label: 'Oro @14', direction: 'HIGHER_IS_BETTER' },
    { key: 'csPerMin', label: 'CS / min', direction: 'HIGHER_IS_BETTER' },
    { key: 'firstBackMin', label: '1.º back (min)', direction: 'LOWER_IS_BETTER' },
    { key: 'firstItemMin', label: '1.º ítem (min)', direction: 'LOWER_IS_BETTER' },
    { key: 'secondItemMin', label: '2.º ítem (min)', direction: 'LOWER_IS_BETTER' },
    { key: 'transformMin', label: 'Transformación (min)', direction: 'LOWER_IS_BETTER' },
    { key: 'deaths', label: 'Muertes totales', direction: 'LOWER_IS_BETTER' },
    { key: 'deathsPre10', label: 'Muertes pre-10', direction: 'LOWER_IS_BETTER' },
    {
      key: 'objectivesPerGame',
      label: 'Objetivos (participación)',
      direction: 'HIGHER_IS_BETTER',
    },
  ];

  const metrics: OtpMetricRow[] = defs.map((def) => {
    const mineRaw = median(myStats[def.key]);
    const otpRaw = median(otpStats[def.key]);
    const mine = mineRaw !== null ? round2(mineRaw) : null;
    const otp = otpRaw !== null ? round2(otpRaw) : null;
    const delta =
      mine !== null && otp !== null ? round2(mine - otp) : null;
    return { ...def, mine, otp, delta };
  });

  // Top core items built by OTPs in this context
  const itemCounts = new Map<number, number>();
  for (const o of otpFiltered) {
    const uniqueCompleted = new Set(
      o.match.stats.items.filter((id) => params.completedItemIds.has(id))
    );
    for (const id of uniqueCompleted) {
      itemCounts.set(id, (itemCounts.get(id) ?? 0) + 1);
    }
  }
  const otpCoreItemIds = Array.from(itemCounts.entries())
    .map(([itemId, count]) => ({
      itemId,
      count,
      sharePercent:
        otpFiltered.length > 0 ? round2((count / otpFiltered.length) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  let sampleWarning: string | null = null;
  if (otpFiltered.length === 0) {
    sampleWarning =
      'No hay partidas OTP cacheadas para este filtro (0 partidas). Probá ampliar el jungla enemigo, lado o parche.';
  } else if (otpFiltered.length < 3 || myFiltered.length < 3) {
    sampleWarning = `Tamaño de muestra chico (vos: ${myFiltered.length}, OTPs: ${otpFiltered.length}). Tomá las diferencias como referencia orientativa.`;
  }

  return {
    filters: params.filters,
    mySampleSize: myFiltered.length,
    otpSampleSize: otpFiltered.length,
    distinctOtpsCount,
    otpBreakdown,
    availablePatches,
    availableEnemyJunglerIds,
    sampleWarning,
    metrics,
    otpCoreItemIds,
    otpMinutePoints: buildMinutePoints(otpFiltered.map((o) => o.match)),
    myMinutePoints: buildMinutePoints(myFiltered),
  };
}

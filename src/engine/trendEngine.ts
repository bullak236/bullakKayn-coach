import { extractMatchMetrics } from '@/engine/personalCoachEngine';
import type {
  FocusMetricKey,
  NormalizedPersonalMatch,
  RoutinePlan,
} from '@/lib/personalCoachSchemas';

export interface TrendPoint {
  matchKey: string;
  timestamp: number;
  dateLabel: string;
  patch: string;
  value: number;
}

export interface TrendMarker {
  index: number;
  label: string;
}

export interface MetricTrendSeries {
  metric: FocusMetricKey;
  points: TrendPoint[];
  patchChanges: TrendMarker[];
  focusMarkers: TrendMarker[];
}

function majorMinor(version: string): string {
  const parts = version.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
}

export function buildMetricTrendSeries(params: {
  matches: readonly NormalizedPersonalMatch[];
  metric: FocusMetricKey;
  completedItemIds: ReadonlySet<number>;
  routineHistory: RoutinePlan['history'];
}): MetricTrendSeries {
  const ordered = [...params.matches]
    .filter((m) => !m.isRemake && m.mapId === 11)
    .sort((a, b) => a.gameCreation - b.gameCreation);

  const points: TrendPoint[] = [];
  const patchChanges: TrendMarker[] = [];
  let prevPatch: string | null = null;

  for (const m of ordered) {
    const met = extractMatchMetrics(m, params.completedItemIds);
    const val = met[params.metric];
    if (val === null) continue;
    const patch = majorMinor(m.gameVersion);
    const idx = points.length;
    points.push({
      matchKey: m.matchKey,
      timestamp: m.gameCreation,
      dateLabel: new Date(m.gameCreation).toISOString().slice(5, 10),
      patch,
      value: val,
    });
    if (prevPatch !== null && patch !== prevPatch) {
      patchChanges.push({ index: idx, label: patch });
    }
    prevPatch = patch;
  }

  const focusMarkers: TrendMarker[] = [];
  for (const h of params.routineHistory) {
    const t = Date.parse(h.masteredAt);
    if (!Number.isFinite(t)) continue;
    const idx = points.findIndex((p) => p.timestamp >= t);
    if (idx >= 0) {
      focusMarkers.push({ index: idx, label: h.label });
    }
  }

  return {
    metric: params.metric,
    points,
    patchChanges,
    focusMarkers,
  };
}

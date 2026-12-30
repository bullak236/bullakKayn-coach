import type { JungleMapNodesFile, MapNodeId, MapSide } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export const SR_MAP_MIN = -120;
export const SR_MAP_MAX_X = 14870;
export const SR_MAP_MAX_Y = 14980;

export function gameCoordToSvg(
  x: number,
  y: number
): { svgX: number; svgY: number } {
  const rawX = ((x - SR_MAP_MIN) / (SR_MAP_MAX_X - SR_MAP_MIN)) * 1000;
  const rawY = 1000 - ((y - SR_MAP_MIN) / (SR_MAP_MAX_Y - SR_MAP_MIN)) * 1000;
  return {
    svgX: Math.round(Math.max(0, Math.min(1000, rawX)) * 10) / 10,
    svgY: Math.round(Math.max(0, Math.min(1000, rawY)) * 10) / 10,
  };
}

export interface MapTelemetryFilters {
  style: 'ALL' | 'BLUE' | 'RED' | 'PURPLE';
  mapSide: 'ALL' | MapSide;
  outcome: 'ALL' | 'WIN' | 'LOSS';
  phase: 'ALL' | 'EARLY' | 'MID' | 'LATE';
}

export interface EarlyRoutePoint {
  minute: number;
  svgX: number;
  svgY: number;
  jungleCs: number;
  level: number | null;
}

export interface InferredCampEvent {
  minute: number;
  nodeId: MapNodeId;
  label: string;
  svgX: number;
  svgY: number;
  csDelta: number;
  confidence: 'ALTA' | 'MEDIA' | 'BAJA';
}

export interface TelemetryPoint {
  matchKey: string;
  timestampSec: number;
  minuteLabel: string;
  svgX: number;
  svgY: number;
  label: string;
}

export interface HeatmapCell {
  gx: number;
  gy: number;
  svgX: number;
  svgY: number;
  intensity: number;
}

export interface MapTelemetryResult {
  filteredMatchCount: number;
  heatmapEnabled: boolean;
  earlyRouteDisclaimer: string;
  wardsDisclaimer: string;
  earlyRoutePoints: EarlyRoutePoint[];
  inferredCamps: InferredCampEvent[];
  deaths: TelemetryPoint[];
  kills: TelemetryPoint[];
  objectives: TelemetryPoint[];
  heatmapCells: HeatmapCell[];
}

function matchesPhase(timestampSec: number, phase: MapTelemetryFilters['phase']): boolean {
  if (phase === 'ALL') return true;
  if (phase === 'EARLY') return timestampSec < 600;
  if (phase === 'MID') return timestampSec >= 600 && timestampSec < 1500;
  return timestampSec >= 1500;
}

function formatMinSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function buildMapTelemetry(
  matches: readonly NormalizedPersonalMatch[],
  mapNodes: JungleMapNodesFile,
  filters: MapTelemetryFilters
): MapTelemetryResult {
  const filtered = matches
    .filter((m) => !m.isRemake && m.mapId === 11)
    .filter((m) => filters.style === 'ALL' || m.style === filters.style)
    .filter((m) => filters.mapSide === 'ALL' || m.mapSide === filters.mapSide)
    .filter((m) =>
      filters.outcome === 'ALL'
        ? true
        : filters.outcome === 'WIN'
          ? m.win === true
          : m.win === false
    )
    .sort((a, b) => b.gameCreation - a.gameCreation);

  const campNodes = Object.values(mapNodes.nodes).filter(
    (n) => n.category === 'CAMP' || n.category === 'SCUTTLE'
  );

  // Early route (min 1-6) taken from the most recent filtered match with timeline
  const sampleForRoute = filtered.find((m) => m.timeline && m.timeline.frames.length > 0);
  const earlyRoutePoints: EarlyRoutePoint[] = [];
  const inferredCamps: InferredCampEvent[] = [];

  if (sampleForRoute?.timeline) {
    const earlyFrames = sampleForRoute.timeline.frames
      .filter((f) => f.minute >= 1 && f.minute <= 6)
      .sort((a, b) => a.minute - b.minute);

    let prevJgCs = 0;
    let prevXp = 0;
    for (const f of earlyFrames) {
      if (f.x !== null && f.y !== null) {
        const { svgX, svgY } = gameCoordToSvg(f.x, f.y);
        const curCs = f.jungleMinionsKilled ?? prevJgCs;
        earlyRoutePoints.push({
          minute: f.minute,
          svgX,
          svgY,
          jungleCs: curCs,
          level: f.level,
        });

        const csDelta = curCs - prevJgCs;
        const xpDelta = (f.xp ?? prevXp) - prevXp;
        if (csDelta >= 3 && campNodes.length > 0) {
          let closest = campNodes[0]!;
          let bestDist = Infinity;
          for (const node of campNodes) {
            const dx = node.x - svgX;
            const dy = node.y - svgY;
            const dist = Math.hypot(dx, dy);
            if (dist < bestDist) {
              bestDist = dist;
              closest = node;
            }
          }

          let confidence: InferredCampEvent['confidence'] = 'BAJA';
          if (bestDist <= 140 && csDelta >= 4 && xpDelta > 0) {
            confidence = 'ALTA';
          } else if (bestDist <= 260 && csDelta >= 3) {
            confidence = 'MEDIA';
          }

          inferredCamps.push({
            minute: f.minute,
            nodeId: closest.id,
            label: closest.label,
            svgX: closest.x,
            svgY: closest.y,
            csDelta,
            confidence,
          });
        }

        prevJgCs = curCs;
        prevXp = f.xp ?? prevXp;
      }
    }
  }

  const deaths: TelemetryPoint[] = [];
  const kills: TelemetryPoint[] = [];
  const objectives: TelemetryPoint[] = [];
  const heatGrid = new Map<string, number>();

  for (const m of filtered) {
    if (!m.timeline) continue;
    for (const d of m.timeline.deaths) {
      if (d.x === null || d.y === null || !matchesPhase(d.timestampSec, filters.phase)) continue;
      const { svgX, svgY } = gameCoordToSvg(d.x, d.y);
      deaths.push({
        matchKey: m.matchKey,
        timestampSec: d.timestampSec,
        minuteLabel: formatMinSec(d.timestampSec),
        svgX,
        svgY,
        label: `Muerte ${formatMinSec(d.timestampSec)}`,
      });
      const gx = Math.min(9, Math.floor(svgX / 100));
      const gy = Math.min(9, Math.floor(svgY / 100));
      heatGrid.set(`${gx},${gy}`, (heatGrid.get(`${gx},${gy}`) ?? 0) + 1);
    }

    for (const k of m.timeline.kills) {
      if (k.x === null || k.y === null || !matchesPhase(k.timestampSec, filters.phase)) continue;
      const { svgX, svgY } = gameCoordToSvg(k.x, k.y);
      kills.push({
        matchKey: m.matchKey,
        timestampSec: k.timestampSec,
        minuteLabel: formatMinSec(k.timestampSec),
        svgX,
        svgY,
        label: `Kill ${formatMinSec(k.timestampSec)}`,
      });
    }

    for (const o of m.timeline.objectives) {
      if (o.x === null || o.y === null || !matchesPhase(o.timestampSec, filters.phase)) continue;
      const { svgX, svgY } = gameCoordToSvg(o.x, o.y);
      objectives.push({
        matchKey: m.matchKey,
        timestampSec: o.timestampSec,
        minuteLabel: formatMinSec(o.timestampSec),
        svgX,
        svgY,
        label: `${o.monsterType} ${formatMinSec(o.timestampSec)}`,
      });
    }
  }

  const heatmapEnabled = filtered.length >= 10;
  const maxHeat = heatmapEnabled ? Math.max(1, ...Array.from(heatGrid.values())) : 1;
  const heatmapCells: HeatmapCell[] = heatmapEnabled
    ? Array.from(heatGrid.entries()).map(([key, count]) => {
        const [gxStr, gyStr] = key.split(',');
        const gx = Number(gxStr);
        const gy = Number(gyStr);
        return {
          gx,
          gy,
          svgX: gx * 100 + 50,
          svgY: gy * 100 + 50,
          intensity: Math.round((count / maxHeat) * 100) / 100,
        };
      })
    : [];

  return {
    filteredMatchCount: filtered.length,
    heatmapEnabled,
    earlyRouteDisclaimer:
      'La ruta punteada min 1–6 no es el camino real: hay una muestra por minuto en la timeline.',
    wardsDisclaimer:
      'Sin capa de wards: los eventos de centinelas no traen coordenadas (x, y).',
    earlyRoutePoints,
    inferredCamps,
    deaths,
    kills,
    objectives,
    heatmapCells,
  };
}

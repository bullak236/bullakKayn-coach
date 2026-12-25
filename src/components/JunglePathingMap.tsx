'use client';

import { useState } from 'react';
import type {
  ClearGuidePlan,
  JungleMapNodesFile,
  KaynForm,
  MapNodeId,
  PathingAction,
  PathingPlan,
  SmiteUsage,
} from '@/engine/types';
import { AlertTriangleIcon, CompassIcon } from '@/components/icons';

interface JunglePathingMapProps {
  minimapUrl: string;
  mapNodes: JungleMapNodesFile;
  pathingPlan: PathingPlan;
  recommendedForm: KaynForm;
  clearGuide?: ClearGuidePlan;
}

const SMITE_BADGE_META: Readonly<
  Exclude<SmiteUsage, 'NONE'> extends infer K
    ? Record<K & string, { label: string; cls: string }>
    : never
> = {
  USE_SMITE_1: {
    label: 'Smite 1',
    cls: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  },
  USE_SMITE_2: {
    label: 'Smite 2',
    cls: 'border-orange-400/50 bg-orange-500/15 text-orange-200',
  },
  HOLD_FOR_SCUTTLE: {
    label: 'Guardar Smite',
    cls: 'border-teal-400/50 bg-teal-500/15 text-teal-200',
  },
};

const FORM_ROUTE_COLOR: Readonly<Record<KaynForm, string>> = {
  BLUE: '#38bdf8',
  RED: '#fb7185',
  PURPLE: '#c084fc',
};

const ACTION_BADGE_META: Readonly<
  Record<
    PathingAction,
    { label: string; fill: string; stroke: string; pillClass: string }
  >
> = {
  START: {
    label: 'Inicio',
    fill: '#0f172a',
    stroke: '#f8fafc',
    pillClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  CLEAR: {
    label: 'Limpiar',
    fill: '#0f172a',
    stroke: '#94a3b8',
    pillClass: 'bg-slate-800 text-slate-200 border-slate-600/50',
  },
  INVADE: {
    label: 'Invade',
    fill: '#451a03',
    stroke: '#fbbf24',
    pillClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  },
  SCUTTLE: {
    label: 'Cangrejo',
    fill: '#042f2e',
    stroke: '#2dd4bf',
    pillClass: 'bg-teal-500/20 text-teal-200 border-teal-400/50',
  },
  GANK: {
    label: 'Gank',
    fill: '#1e1b4b',
    stroke: '#f8fafc',
    pillClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
  RESET: {
    label: 'Reset',
    fill: '#1e293b',
    stroke: '#cbd5e1',
    pillClass: 'bg-slate-800 text-slate-300 border-slate-600/50',
  },
};

function computeTrimmedSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  trimStart = 28,
  trimEnd = 34
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len <= trimStart + trimEnd + 8) {
    return { sx: x1, sy: y1, ex: x2, ey: y2 };
  }
  const ux = dx / len;
  const uy = dy / len;
  return {
    sx: Math.round(x1 + ux * trimStart),
    sy: Math.round(y1 + uy * trimStart),
    ex: Math.round(x2 - ux * trimEnd),
    ey: Math.round(y2 - uy * trimEnd),
  };
}

export function JunglePathingMap({
  minimapUrl,
  mapNodes,
  pathingPlan,
  recommendedForm,
  clearGuide,
}: JunglePathingMapProps) {
  const [activeStep, setActiveStep] = useState<number>(1);
  const [selectedDangerNode, setSelectedDangerNode] = useState<MapNodeId | null>(
    null
  );

  const routeColor = FORM_ROUTE_COLOR[recommendedForm];
  const priorityLaneNodeId: MapNodeId =
    pathingPlan.priorityLane === 'TOP'
      ? 'LANE_TOP'
      : pathingPlan.priorityLane === 'MID'
        ? 'LANE_MID'
        : 'LANE_BOT';
  const priorityNode = mapNodes.nodes[priorityLaneNodeId];

  const dangerByNode = new Map(
    pathingPlan.dangerZones.map((dz) => [dz.nodeId, dz])
  );

  const safeActiveStep = pathingPlan.steps.some(
    (s) => s.stepNumber === activeStep
  )
    ? activeStep
    : 1;

  const activeStepObj =
    pathingPlan.steps.find((s) => s.stepNumber === safeActiveStep) ??
    pathingPlan.steps[0];

  const clearStepByNumber = new Map(
    (clearGuide?.steps ?? []).map((cs) => [cs.stepNumber, cs])
  );
  const activeClearStep = activeStepObj
    ? clearStepByNumber.get(activeStepObj.stepNumber)
    : undefined;

  const activeDanger =
    selectedDangerNode
      ? dangerByNode.get(selectedDangerNode)
      : activeStepObj
        ? dangerByNode.get(activeStepObj.nodeId)
        : undefined;

  return (
    <section
      data-testid="jungle-pathing-map-panel"
      aria-labelledby="minimap-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <CompassIcon className="h-4 w-4 text-sky-300" />
          <h2
            id="minimap-heading"
            className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            Ruta Inicial de Jungla ({pathingPlan.mapSide === 'BLUE_SIDE' ? 'Lado Azul' : 'Lado Rojo'})
          </h2>
        </div>
        <span
          data-testid="pathing-route-name"
          className="text-xs font-medium text-[var(--text-secondary)]"
        >
          {pathingPlan.routeName}
        </span>
      </div>

      {/* Season 26 Static Benchmark Timers Strip */}
      {clearGuide ? (
        <div
          data-testid="s26-timers-bar"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] tabular-nums"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              {clearGuide.summary.seasonLabel} (benchmarks):
            </span>
            <span>
              Spawn <strong className="text-[var(--text-primary)]">{clearGuide.summary.campSpawnTime}</strong>
            </span>
            <span>
              Gromp/Krugs <strong className="text-[var(--text-primary)]">{clearGuide.summary.grompKrugsSpawnTime}</strong>
            </span>
            <span>
              Clear est. <strong className="text-emerald-300">{clearGuide.summary.estimatedClearTime}</strong>
            </span>
            <span>
              Cangrejo <strong className="text-teal-300">{clearGuide.summary.scuttleSpawnTime}</strong>
            </span>
          </div>
          <span className="text-[var(--text-muted)]">
            Respawn 1.º camp: {clearGuide.summary.firstCampRespawnWindow}
          </span>
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(280px,380px)_1fr]">
        {/* Square Official Minimap + SVG Tactical Overlay */}
        <div className="mx-auto w-full max-w-[380px]">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[#070a0f]">
            <img
              src={minimapUrl}
              alt="Minimapa oficial de la Grieta del Invocador"
              width={380}
              height={380}
              className="h-full w-full select-none object-cover opacity-85 contrast-110"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-slate-950/25"
            />

            <svg
              data-testid="pathing-svg-overlay"
              viewBox="0 0 1000 1000"
              role="img"
              aria-label={`Ruta en minimapa: ${pathingPlan.routeName}`}
              className="absolute inset-0 h-full w-full"
            >
              <defs>
                <marker
                  id="kayn-route-arrow"
                  viewBox="0 0 12 12"
                  refX="9"
                  refY="6"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto"
                >
                  <path d="M 1 1 L 11 6 L 1 11 z" fill={routeColor} />
                </marker>
              </defs>

              {/* Priority Lane Target Beacon */}
              <g pointerEvents="none">
                <circle
                  cx={priorityNode.x}
                  cy={priorityNode.y}
                  r={58}
                  fill={routeColor}
                  fillOpacity={0.14}
                  stroke={routeColor}
                  strokeOpacity={0.65}
                  strokeWidth={3}
                  strokeDasharray="10 8"
                />
              </g>

              {/* Directional Route Segments */}
              {pathingPlan.steps.slice(0, -1).map((step, idx) => {
                const next = pathingPlan.steps[idx + 1]!;
                const fromNode = mapNodes.nodes[step.nodeId];
                const toNode = mapNodes.nodes[next.nodeId];
                const { sx, sy, ex, ey } = computeTrimmedSegment(
                  fromNode.x,
                  fromNode.y,
                  toNode.x,
                  toNode.y
                );
                const isHighlightedSegment =
                  safeActiveStep === step.stepNumber ||
                  safeActiveStep === next.stepNumber;

                return (
                  <g key={`${step.stepNumber}-${next.stepNumber}`} pointerEvents="none">
                    <line
                      x1={sx}
                      y1={sy}
                      x2={ex}
                      y2={ey}
                      stroke="#05080f"
                      strokeWidth={isHighlightedSegment ? 15 : 12}
                      strokeLinecap="round"
                      opacity={0.9}
                    />
                    <line
                      data-testid={`route-segment-${step.stepNumber}`}
                      x1={sx}
                      y1={sy}
                      x2={ex}
                      y2={ey}
                      stroke={routeColor}
                      strokeWidth={isHighlightedSegment ? 8 : 5.5}
                      strokeLinecap="round"
                      className="route-dash-flow"
                      markerEnd="url(#kayn-route-arrow)"
                    />
                  </g>
                );
              })}

              {/* Danger Zone Alerts (1v1 River / Invade Warnings) */}
              {pathingPlan.dangerZones.map((dz) => {
                const dNode = mapNodes.nodes[dz.nodeId];
                const isStepAlsoHere = pathingPlan.steps.some(
                  (s) => s.nodeId === dz.nodeId
                );
                // Offset badge slightly above-right if a numbered route node occupies the exact same camp/scuttle
                const badgeX = isStepAlsoHere ? dNode.x + 36 : dNode.x;
                const badgeY = isStepAlsoHere ? dNode.y - 36 : dNode.y;

                return (
                  <g
                    key={`danger-${dz.nodeId}`}
                    data-testid={`danger-zone-marker-${dz.nodeId}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Zona de peligro en ${dNode.label}: ${dz.reason}`}
                    onClick={() => setSelectedDangerNode(dz.nodeId)}
                    onFocus={() => setSelectedDangerNode(dz.nodeId)}
                    onMouseEnter={() => setSelectedDangerNode(dz.nodeId)}
                    onMouseLeave={() => setSelectedDangerNode(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDangerNode(dz.nodeId);
                      }
                    }}
                    className="cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-300"
                  >
                    <circle
                      cx={dNode.x}
                      cy={dNode.y}
                      r={44}
                      fill="#f43f5e"
                      fillOpacity={0.18}
                      stroke="#fb7185"
                      strokeWidth={3.5}
                      strokeDasharray="7 5"
                    />
                    <circle
                      cx={badgeX}
                      cy={badgeY}
                      r={20}
                      fill="#881337"
                      stroke="#fda4af"
                      strokeWidth={3}
                    />
                    <text
                      x={badgeX}
                      y={badgeY + 7}
                      textAnchor="middle"
                      fill="#ffe4e6"
                      fontSize="24"
                      fontWeight="800"
                    >
                      !
                    </text>
                  </g>
                );
              })}

              {/* Numbered Route Step Nodes */}
              {pathingPlan.steps.map((step) => {
                const node = mapNodes.nodes[step.nodeId];
                const actionMeta = ACTION_BADGE_META[step.action];
                const isActive = safeActiveStep === step.stepNumber;
                const radius =
                  step.action === 'GANK'
                    ? 31
                    : step.action === 'START' || step.action === 'INVADE'
                      ? 29
                      : 26;

                return (
                  <g
                    key={step.stepNumber}
                    data-testid={`map-step-node-${step.stepNumber}`}
                    data-node-id={step.nodeId}
                    data-node-x={node.x}
                    data-node-y={node.y}
                    role="button"
                    tabIndex={0}
                    aria-label={`Paso ${step.stepNumber}: ${node.label} (${actionMeta.label})`}
                    style={{
                      transformBox: 'fill-box',
                      transformOrigin: 'center',
                    }}
                    onFocus={() => {
                      setSelectedDangerNode(null);
                      setActiveStep(step.stepNumber);
                    }}
                    onMouseEnter={() => {
                      setSelectedDangerNode(null);
                      setActiveStep(step.stepNumber);
                    }}
                    onClick={() => {
                      setSelectedDangerNode(null);
                      setActiveStep(step.stepNumber);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDangerNode(null);
                        setActiveStep(step.stepNumber);
                      }
                    }}
                    className={`cursor-pointer transition-transform focus-visible:outline-2 focus-visible:outline-sky-300 ${
                      isActive ? 'scale-115' : 'hover:scale-110'
                    }`}
                  >
                    {isActive ? (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={radius + 10}
                        fill="none"
                        stroke={routeColor}
                        strokeWidth={4}
                        opacity={0.95}
                      />
                    ) : null}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={
                        step.action === 'START' || step.action === 'GANK'
                          ? routeColor
                          : actionMeta.fill
                      }
                      stroke={isActive ? '#ffffff' : actionMeta.stroke}
                      strokeWidth={isActive ? 5 : 4}
                    />
                    <text
                      x={node.x}
                      y={node.y + 8}
                      textAnchor="middle"
                      fill={
                        step.action === 'START' || step.action === 'GANK'
                          ? '#06090f'
                          : '#f8fafc'
                      }
                      fontSize="24"
                      fontWeight="800"
                    >
                      {step.stepNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Active Step / Danger Inspection Callout right below minimap */}
          {activeDanger ? (
            <div
              data-testid="active-danger-banner"
              className="mt-2.5 flex items-start gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5 text-xs text-[var(--status-danger-text)]"
            >
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{activeDanger.reason}</span>
            </div>
          ) : activeStepObj ? (
            <div className="mt-2.5 space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-secondary)]">
              <p>
                <strong className="font-semibold text-[var(--text-primary)]">
                  Paso {activeStepObj.stepNumber} ({mapNodes.nodes[activeStepObj.nodeId].label}
                  {activeClearStep
                    ? ` · ${activeClearStep.targetStartTime} → ${activeClearStep.targetFinishTime}`
                    : ''}
                  ):
                </strong>{' '}
                {activeStepObj.note}
              </p>
              {activeClearStep ? (
                <>
                  <p className="text-[11px] leading-snug text-sky-200/90">
                    <strong className="font-semibold text-sky-200">
                      Ejecución:
                    </strong>{' '}
                    {activeClearStep.abilitiesToUse}
                  </p>
                  <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                    <strong className="font-semibold text-[var(--text-secondary)]">
                      Kiteo / E:
                    </strong>{' '}
                    {activeClearStep.kitingTip}
                  </p>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Synchronized Interactive Step List */}
        <div className="flex flex-col justify-between">
          <ol
            aria-label="Pasos ordenados de la ruta de jungla"
            className="space-y-1.5"
          >
            {pathingPlan.steps.map((step) => {
              const node = mapNodes.nodes[step.nodeId];
              const actionMeta = ACTION_BADGE_META[step.action];
              const clearStep = clearStepByNumber.get(step.stepNumber);
              const isSelected = safeActiveStep === step.stepNumber;
              const hasDanger = dangerByNode.has(step.nodeId);

              return (
                <li key={step.stepNumber}>
                  <button
                    type="button"
                    data-testid={`path-step-item-${step.stepNumber}`}
                    onMouseEnter={() => {
                      setSelectedDangerNode(null);
                      setActiveStep(step.stepNumber);
                    }}
                    onClick={() => {
                      setSelectedDangerNode(null);
                      setActiveStep(step.stepNumber);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                      isSelected
                        ? 'border-sky-400/70 bg-[var(--bg-interactive)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--bg-elevated)] text-xs font-bold tabular-nums text-[var(--text-primary)]">
                      {step.stepNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {node.label}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${actionMeta.pillClass}`}
                        >
                          {actionMeta.label}
                        </span>
                        {clearStep ? (
                          <span
                            style={{ fontFamily: 'var(--font-mono), monospace' }}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]"
                          >
                            {clearStep.targetStartTime}→{clearStep.targetFinishTime}
                          </span>
                        ) : null}
                        {clearStep?.skillUpHere ? (
                          <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                            +{clearStep.skillUpHere} (Nv.{clearStep.levelAfterCamp})
                          </span>
                        ) : null}
                        {clearStep && clearStep.smiteUsage !== 'NONE' ? (
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${SMITE_BADGE_META[clearStep.smiteUsage].cls}`}
                          >
                            {SMITE_BADGE_META[clearStep.smiteUsage].label}
                          </span>
                        ) : null}
                        {hasDanger ? (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-500/50 bg-rose-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                            <AlertTriangleIcon className="h-3 w-3" />
                            Riesgo 1v1
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                        {step.note}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>

          <p className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {pathingPlan.orbAlignmentNote}
          </p>
        </div>
      </div>
    </section>
  );
}

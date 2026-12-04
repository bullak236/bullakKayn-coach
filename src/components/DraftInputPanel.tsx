'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  DraftSlot,
  MapSide,
  OrbProfile,
  ResolvedDraftParticipant,
  Role,
} from '@/engine/types';
import {
  ChampionPicker,
  type ChampionPickerOption,
} from '@/components/ChampionPicker';
import {
  ChevronDownIcon,
  CloseIcon,
  RoleIcon,
  SwapIcon,
} from '@/components/icons';

export type EditableEnemySlot = {
  championId: number | null;
  role?: Role;
};

export type EditableAllySlot = {
  slotRole: Role;
  championId: number | null;
};

const DEFAULT_ENEMY_SLOT_HINTS: readonly Role[] = [
  'TOP',
  'JUNGLE',
  'MID',
  'ADC',
  'SUPPORT',
] as const;

const ROLE_SHORT_LABELS: Readonly<Record<Role, string>> = {
  TOP: 'TOP',
  JUNGLE: 'JG',
  MID: 'MID',
  ADC: 'ADC',
  SUPPORT: 'SUPP',
};

const ORB_BADGE_META: Readonly<
  Record<OrbProfile, { label: string; dotClass: string; textClass: string }>
> = {
  BLUE: {
    label: 'Orbe Azul',
    dotClass: 'bg-sky-400',
    textClass: 'text-sky-200',
  },
  RED: {
    label: 'Orbe Rojo',
    dotClass: 'bg-rose-400',
    textClass: 'text-rose-200',
  },
  TRANSFORMER: {
    label: 'Cambiaforma',
    dotClass: 'bg-purple-400',
    textClass: 'text-purple-200',
  },
  KAYLE_SCALING: {
    label: 'Nv.6 Azul',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-200',
  },
};

type ActivePickerTarget =
  | { team: 'ENEMY'; index: number }
  | { team: 'ALLY'; index: number }
  | null;

interface DraftInputPanelProps {
  mapSide: MapSide;
  enemySlots: readonly [
    EditableEnemySlot,
    EditableEnemySlot,
    EditableEnemySlot,
    EditableEnemySlot,
    EditableEnemySlot,
  ];
  allySlots: readonly EditableAllySlot[];
  resolvedEnemies: readonly ResolvedDraftParticipant[] | null;
  champions: readonly ChampionPickerOption[];
  onChangeMapSide: (side: MapSide) => void;
  onSelectEnemyChampion: (slotIndex: number, championId: number) => void;
  onClearEnemySlot: (slotIndex: number) => void;
  onSwapEnemyRoles: (indexA: number, indexB: number) => void;
  onResetEnemyRoles: () => void;
  onSelectAllyChampion: (slotIndex: number, championId: number | null) => void;
}

export function DraftInputPanel({
  mapSide,
  enemySlots,
  allySlots,
  resolvedEnemies,
  champions,
  onChangeMapSide,
  onSelectEnemyChampion,
  onClearEnemySlot,
  onSwapEnemyRoles,
  onResetEnemyRoles,
  onSelectAllyChampion,
}: DraftInputPanelProps) {
  const [activePicker, setActivePicker] = useState<ActivePickerTarget>(null);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [alliesExpanded, setAlliesExpanded] = useState(false);

  const champById = useMemo(
    () => new Map(champions.map((c) => [c.championId, c])),
    [champions]
  );

  // Map resolved participant back to each enemy slot by championId
  const resolvedByChampId = useMemo(() => {
    const map = new Map<number, ResolvedDraftParticipant>();
    if (resolvedEnemies) {
      for (const participant of resolvedEnemies) {
        map.set(participant.championId, participant);
      }
    }
    return map;
  }, [resolvedEnemies]);

  const usedChampionIds = useMemo(() => {
    const used = new Set<number>();
    // Kayn is always the user's jungler (championId 141)
    used.add(141);
    for (const s of enemySlots) {
      if (s.championId !== null) used.add(s.championId);
    }
    for (const a of allySlots) {
      if (a.championId !== null) used.add(a.championId);
    }
    // Allow re-selecting current slot's own champion if editing
    if (activePicker?.team === 'ENEMY') {
      const current = enemySlots[activePicker.index]?.championId;
      if (current) used.delete(current);
    } else if (activePicker?.team === 'ALLY') {
      const current = allySlots[activePicker.index]?.championId;
      if (current) used.delete(current);
    }
    return used;
  }, [enemySlots, allySlots, activePicker]);

  const filledAlliesCount = allySlots.filter((a) => a.championId !== null).length;
  const hasLockedEnemyRoles = enemySlots.some((e) => Boolean(e.role));
  const anyEnemiesFilled = enemySlots.some((e) => e.championId !== null);
  const allEnemiesFilled = enemySlots.every((e) => e.championId !== null);

  // Global keyboard shortcuts (1-5 opens enemy slot 1-5; "/" opens first empty slot)
  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '5') {
        e.preventDefault();
        const slotIdx = Number(e.key) - 1;
        setSwapSourceIndex(null);
        setActivePicker({ team: 'ENEMY', index: slotIdx });
      } else if (e.key === '/') {
        e.preventDefault();
        const firstEmpty = enemySlots.findIndex((s) => s.championId === null);
        setSwapSourceIndex(null);
        setActivePicker({
          team: 'ENEMY',
          index: firstEmpty !== -1 ? firstEmpty : 0,
        });
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [enemySlots]);

  function handlePickChampion(champ: ChampionPickerOption) {
    if (!activePicker) return;

    if (activePicker.team === 'ENEMY') {
      const idx = activePicker.index;
      onSelectEnemyChampion(idx, champ.championId);

      // Auto-advance to next empty enemy slot for <10s entry flow
      const nextEmptyIdx = enemySlots.findIndex(
        (slot, sIdx) => sIdx !== idx && slot.championId === null
      );
      if (nextEmptyIdx !== -1) {
        setActivePicker({ team: 'ENEMY', index: nextEmptyIdx });
      } else {
        setActivePicker(null);
      }
    } else {
      onSelectAllyChampion(activePicker.index, champ.championId);
      setActivePicker(null);
    }
  }

  function handleSwapClick(slotIndex: number) {
    if (swapSourceIndex === null) {
      setSwapSourceIndex(slotIndex);
      return;
    }
    if (swapSourceIndex === slotIndex) {
      setSwapSourceIndex(null);
      return;
    }
    onSwapEnemyRoles(swapSourceIndex, slotIndex);
    setSwapSourceIndex(null);
  }

  const activePickerMeta = useMemo(() => {
    if (!activePicker) return null;
    if (activePicker.team === 'ENEMY') {
      const roleHint =
        enemySlots[activePicker.index]?.role ??
        DEFAULT_ENEMY_SLOT_HINTS[activePicker.index] ??
        'TOP';
      return {
        label: `Rival ${activePicker.index + 1} (${ROLE_SHORT_LABELS[roleHint]})`,
        preferredRole: roleHint,
      };
    }
    const allyRole = allySlots[activePicker.index]?.slotRole ?? 'TOP';
    return {
      label: `Aliado ${ROLE_SHORT_LABELS[allyRole]}`,
      preferredRole: allyRole,
    };
  }, [activePicker, enemySlots, allySlots]);

  // Unused import type guard
  void (null as unknown as DraftSlot);

  return (
    <section
      aria-labelledby="draft-panel-heading"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="draft-panel-heading"
            className="text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            Draft de Partida
          </h2>

          {anyEnemiesFilled ? (
            <span className="text-xs text-[var(--text-muted)]">
              {swapSourceIndex !== null
                ? 'Hacé clic en otro casillero (ocupado o vacío) para fijar su rol al instante'
                : allEnemiesFilled
                  ? 'Roles rivales inferidos — intercambialos en 1 clic si hay flex pick'
                  : 'Auto-ordenando rivales por rol — podés mover cualquier pick en 1 clic'}
            </span>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              Cargá los 5 campeones rivales para calcular forma, build y ruta
            </span>
          )}

          {hasLockedEnemyRoles ? (
            <button
              type="button"
              data-testid="reset-enemy-roles"
              onClick={() => {
                setSwapSourceIndex(null);
                onResetEnemyRoles();
              }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Restaurar roles auto
            </button>
          ) : null}
        </div>

        {/* Map Side Switch */}
        <div
          role="group"
          aria-label="Seleccionar lado del mapa"
          className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
        >
          <button
            type="button"
            data-testid="map-side-blue"
            aria-pressed={mapSide === 'BLUE_SIDE'}
            onClick={() => onChangeMapSide('BLUE_SIDE')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
              mapSide === 'BLUE_SIDE'
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Lado Azul (Abajo-Izq)
          </button>
          <button
            type="button"
            data-testid="map-side-red"
            aria-pressed={mapSide === 'RED_SIDE'}
            onClick={() => onChangeMapSide('RED_SIDE')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
              mapSide === 'RED_SIDE'
                ? 'bg-rose-500/20 text-rose-200 border border-rose-400/50'
                : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Lado Rojo (Arriba-Der)
          </button>
        </div>
      </div>

      {/* 5 Mandatory Enemy Slots */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {enemySlots.map((slot, idx) => {
          const champ =
            slot.championId !== null ? champById.get(slot.championId) : undefined;
          const resolved =
            slot.championId !== null
              ? resolvedByChampId.get(slot.championId)
              : undefined;
          const displayRole: Role =
            resolved?.role ?? slot.role ?? DEFAULT_ENEMY_SLOT_HINTS[idx]!;
          const isPickerOpenHere =
            activePicker?.team === 'ENEMY' && activePicker.index === idx;
          const isSwapSource = swapSourceIndex === idx;
          const isSwapCandidate =
            swapSourceIndex !== null && swapSourceIndex !== idx;
          const orbMeta = champ ? ORB_BADGE_META[champ.orbProfile] : null;

          return (
            <div
              key={idx}
              data-testid={`enemy-slot-${idx}`}
              className={`flex flex-col justify-between rounded-xl border p-2.5 transition-colors ${
                isSwapSource
                  ? 'border-amber-400 bg-amber-500/10'
                  : isPickerOpenHere
                    ? 'border-sky-400 bg-[var(--bg-elevated)]'
                    : champ
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                      : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]'
              }`}
            >
              {/* Top row: Role + Auto/Locked indicator + Clear */}
              <div className="flex items-center justify-between gap-1.5 pb-2">
                <div className="flex items-center gap-1.5">
                  <RoleIcon
                    role={displayRole}
                    className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                  />
                  <span
                    data-testid={`enemy-slot-${idx}-role`}
                    className="text-xs font-bold tracking-wide text-[var(--text-primary)]"
                  >
                    {ROLE_SHORT_LABELS[displayRole]}
                  </span>
                  {champ ? (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        slot.role
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'bg-slate-800 text-[var(--text-muted)]'
                      }`}
                    >
                      {slot.role ? 'Fijado' : 'Auto'}
                    </span>
                  ) : null}
                </div>

                {champ ? (
                  <button
                    type="button"
                    aria-label={`Quitar a ${champ.name}`}
                    onClick={() => {
                      setSwapSourceIndex(null);
                      onClearEnemySlot(idx);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <kbd
                    style={{ fontFamily: 'var(--font-mono), monospace' }}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] tabular-nums text-[var(--text-muted)]"
                  >
                    {idx + 1}
                  </kbd>
                )}
              </div>

              {/* Main slot select trigger */}
              <button
                type="button"
                data-testid={`enemy-select-trigger-${idx}`}
                onClick={() => {
                  setSwapSourceIndex(null);
                  setActivePicker(
                    isPickerOpenHere ? null : { team: 'ENEMY', index: idx }
                  );
                }}
                className="flex w-full items-center gap-2.5 rounded-lg p-1 text-left transition-colors hover:bg-[var(--bg-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                {champ ? (
                  <>
                    <img
                      src={champ.iconUrl}
                      alt=""
                      width={44}
                      height={44}
                      className="h-11 w-11 shrink-0 rounded-lg border border-[var(--border-strong)] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        translate="no"
                        className="truncate text-sm font-semibold text-[var(--text-primary)]"
                      >
                        {champ.name}
                      </p>
                      {orbMeta ? (
                        <p
                          className={`mt-0.5 inline-flex items-center gap-1.5 text-xs ${orbMeta.textClass}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${orbMeta.dotClass}`}
                          />
                          {orbMeta.label}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="flex h-11 w-full items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] px-2 text-xs font-medium text-[var(--text-muted)]">
                    + Elegir rival {ROLE_SHORT_LABELS[displayRole]}
                  </div>
                )}
              </button>

              {/* 1-Click Role Move / Swap control (works on partial 1..4 and full 5/5 drafts) */}
              {champ || isSwapCandidate ? (
                <button
                  type="button"
                  data-testid={`enemy-swap-btn-${idx}`}
                  onClick={() => handleSwapClick(idx)}
                  className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                    isSwapSource
                      ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                      : isSwapCandidate
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SwapIcon className="h-3.5 w-3.5" />
                  {isSwapSource
                    ? 'Cancelar cambio'
                    : isSwapCandidate
                      ? champ
                        ? `Cambiar por ${ROLE_SHORT_LABELS[displayRole]}`
                        : `Mover a ${ROLE_SHORT_LABELS[displayRole]}`
                      : 'Intercambiar rol'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Inline Keyboard Champion Picker */}
      {activePicker && activePickerMeta ? (
        <ChampionPicker
          champions={champions}
          disabledChampionIds={usedChampionIds}
          targetLabel={activePickerMeta.label}
          preferredRole={activePickerMeta.preferredRole}
          onSelect={handlePickChampion}
          onClose={() => setActivePicker(null)}
        />
      ) : null}

      {/* Collapsible Optional Allies */}
      <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
        <button
          type="button"
          data-testid="toggle-allies-button"
          aria-expanded={alliesExpanded}
          aria-controls="optional-allies-panel"
          onClick={() => setAlliesExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span>
              {filledAlliesCount > 0
                ? `Aliados: ${filledAlliesCount}/4 detectados`
                : 'Aliados (Opcional — refina frontline, Full AD y setup)'}
            </span>
            {filledAlliesCount === 0 ? (
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 tabular-nums text-[var(--text-muted)]">
                0/4
              </span>
            ) : (
              <span
                data-testid="allies-collapsed-preview"
                className="inline-flex flex-wrap items-center gap-1.5"
              >
                {allySlots.map((ally) => {
                  const allyChamp =
                    ally.championId !== null
                      ? champById.get(ally.championId)
                      : undefined;
                  if (!allyChamp) return null;
                  return (
                    <span
                      key={ally.slotRole}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                    >
                      <img
                        src={allyChamp.iconUrl}
                        alt=""
                        width={16}
                        height={16}
                        className="h-4 w-4 rounded-sm object-cover"
                      />
                      <span className="font-semibold text-emerald-300">
                        {ROLE_SHORT_LABELS[ally.slotRole]}
                      </span>
                      <span translate="no" className="text-[var(--text-secondary)]">
                        {allyChamp.name}
                      </span>
                    </span>
                  );
                })}
              </span>
            )}
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 transition-transform ${
              alliesExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {alliesExpanded ? (
          <div
            id="optional-allies-panel"
            className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
          >
            {allySlots.map((ally, aIdx) => {
              const champ =
                ally.championId !== null
                  ? champById.get(ally.championId)
                  : undefined;
              const isOpenHere =
                activePicker?.team === 'ALLY' && activePicker.index === aIdx;

              return (
                <div
                  key={ally.slotRole}
                  data-testid={`ally-slot-${ally.slotRole}`}
                  className={`flex items-center justify-between gap-2 rounded-lg border p-2 ${
                    isOpenHere
                      ? 'border-sky-400 bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`ally-select-trigger-${ally.slotRole}`}
                    onClick={() =>
                      setActivePicker(
                        isOpenHere ? null : { team: 'ALLY', index: aIdx }
                      )
                    }
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded p-0.5 text-left transition-colors hover:bg-[var(--bg-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    {champ ? (
                      <>
                        <img
                          src={champ.iconUrl}
                          alt=""
                          width={36}
                          height={36}
                          className="h-9 w-9 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block text-[11px] font-semibold text-emerald-300">
                            Aliado {ROLE_SHORT_LABELS[ally.slotRole]}
                          </span>
                          <span
                            translate="no"
                            className="block truncate text-xs font-semibold text-[var(--text-primary)]"
                          >
                            {champ.name}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 py-1.5 pl-1 text-xs text-[var(--text-muted)]">
                        <RoleIcon role={ally.slotRole} className="h-4 w-4" />
                        <span>+ Aliado {ROLE_SHORT_LABELS[ally.slotRole]}</span>
                      </div>
                    )}
                  </button>

                  {champ ? (
                    <button
                      type="button"
                      aria-label={`Quitar aliado ${champ.name}`}
                      onClick={() => onSelectAllyChampion(aIdx, null)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}

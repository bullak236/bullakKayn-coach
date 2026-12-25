import type { DraftSlot, MapSide, Role } from '@/engine/types';
import {
  ALL_ROLES,
  resolvePartialRoles,
  type PartialPickCandidate,
  type RoleWeightsMap,
} from '@/engine/roleResolver';

export interface RawLcuTeamMember {
  cellId?: number;
  championId?: number;
  championPickIntent?: number;
  assignedPosition?: string;
  spell1Id?: number;
  spell2Id?: number;
  team?: number;
  teamId?: number;
}

export interface RawLcuAction {
  id?: number;
  actorCellId?: number;
  championId?: number;
  completed?: boolean;
  isAllyAction?: boolean;
  isInProgress?: boolean;
  type?: string;
}

export interface RawLcuChampSelectSession {
  localPlayerCellId?: number;
  teamId?: number;
  myTeam?: RawLcuTeamMember[];
  theirTeam?: RawLcuTeamMember[];
  actions?: RawLcuAction[][];
}

export const SMITE_SPELL_ID = 11;
const KAYN_CHAMPION_ID = 141;

export interface NormalizedLcuDraftPayload {
  mapSide: MapSide | null;
  localPlayerRole: Role | null;
  localPlayerSpells: number[];
  localPlayerHasSmite: boolean | null;
  missingSmiteWarning: boolean;
  enemyChampionIds: number[];
  allies: DraftSlot[];
}

export interface LockableEnemySlot {
  championId: number | null;
  role?: Role;
}

export interface LcuAllyFallbackContext {
  championsById: ReadonlyMap<number, PartialPickCandidate>;
  tagsMap: RoleWeightsMap;
}

const LCU_POSITION_TO_ROLE: Readonly<Record<string, Role>> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MID',
  mid: 'MID',
  bottom: 'ADC',
  bot: 'ADC',
  adc: 'ADC',
  utility: 'SUPPORT',
  support: 'SUPPORT',
};

export function getAllySlotRoles(
  localPlayerRole: Role | null
): [Role, Role, Role, Role] {
  const excluded: Role = localPlayerRole ?? 'JUNGLE';
  const remaining = ALL_ROLES.filter((r) => r !== excluded);
  return remaining.slice(0, 4) as [Role, Role, Role, Role];
}

function resolveTeamCodeToMapSide(code: unknown): MapSide | null {
  if (code === 1 || code === 100) return 'BLUE_SIDE';
  if (code === 2 || code === 200) return 'RED_SIDE';
  return null;
}

function invertMapSide(side: MapSide | null): MapSide | null {
  if (side === 'BLUE_SIDE') return 'RED_SIDE';
  if (side === 'RED_SIDE') return 'BLUE_SIDE';
  return null;
}

function positiveChampId(val: unknown): number | null {
  return typeof val === 'number' && Number.isInteger(val) && val > 0
    ? val
    : null;
}

export function mapChampSelectSession(
  rawSession: unknown,
  fallbackContext?: LcuAllyFallbackContext
): NormalizedLcuDraftPayload {
  if (!rawSession || typeof rawSession !== 'object') {
    return {
      mapSide: null,
      localPlayerRole: null,
      localPlayerSpells: [],
      localPlayerHasSmite: null,
      missingSmiteWarning: false,
      enemyChampionIds: [],
      allies: [],
    };
  }

  const session = rawSession as RawLcuChampSelectSession;
  const myTeam = Array.isArray(session.myTeam) ? session.myTeam : [];
  const theirTeam = Array.isArray(session.theirTeam) ? session.theirTeam : [];
  const actionGroups = Array.isArray(session.actions) ? session.actions : [];

  // Index active/completed 'pick' actions by actorCellId (strictly ignoring 'ban' actions)
  const pickActionByCellId = new Map<
    number,
    { championId: number; completed: boolean }
  >();
  const unlinkedEnemyPickIds: number[] = [];

  for (const group of actionGroups) {
    if (!Array.isArray(group)) continue;
    for (const action of group) {
      if (!action || typeof action !== 'object') continue;
      if (action.type !== 'pick') continue;

      const champId = positiveChampId(action.championId);
      if (!champId) continue;

      if (typeof action.actorCellId === 'number') {
        const prev = pickActionByCellId.get(action.actorCellId);
        if (!prev || !prev.completed || Boolean(action.completed)) {
          pickActionByCellId.set(action.actorCellId, {
            championId: champId,
            completed: Boolean(action.completed),
          });
        }
      } else if (action.isAllyAction === false) {
        unlinkedEnemyPickIds.push(champId);
      }
    }
  }

  // Detect mapSide from session.teamId, myTeam[].team, or inverted theirTeam[].team
  let mapSide = resolveTeamCodeToMapSide(session.teamId);
  if (!mapSide) {
    for (const member of myTeam) {
      mapSide =
        resolveTeamCodeToMapSide(member.team) ??
        resolveTeamCodeToMapSide(member.teamId);
      if (mapSide) break;
    }
  }
  if (!mapSide) {
    for (const enemy of theirTeam) {
      const enemySide =
        resolveTeamCodeToMapSide(enemy.team) ??
        resolveTeamCodeToMapSide(enemy.teamId);
      if (enemySide) {
        mapSide = invertMapSide(enemySide);
        break;
      }
    }
  }

  const resolveMemberChampId = (member: RawLcuTeamMember): number => {
    const direct = positiveChampId(member.championId);
    if (direct) return direct;

    if (typeof member.cellId === 'number') {
      const fromAction = pickActionByCellId.get(member.cellId)?.championId;
      if (fromAction) return fromAction;
    }

    const intent = positiveChampId(member.championPickIntent);
    if (intent) return intent;

    return 0;
  };

  // Detect localPlayerRole, summoner spells & forgotten Smite check
  let localPlayerRole: Role | null = null;
  let localPlayerSpells: number[] = [];
  let localPlayerHasSmite: boolean | null = null;
  let missingSmiteWarning = false;

  if (session.localPlayerCellId !== undefined) {
    const localMember = myTeam.find(
      (m) => m.cellId === session.localPlayerCellId
    );
    if (localMember) {
      if (localMember.assignedPosition) {
        localPlayerRole =
          LCU_POSITION_TO_ROLE[
            localMember.assignedPosition.trim().toLowerCase()
          ] ?? null;
      }

      const rawSpells = [localMember.spell1Id, localMember.spell2Id].filter(
        (id): id is number =>
          typeof id === 'number' && Number.isInteger(id) && id > 0
      );
      if (rawSpells.length > 0) {
        localPlayerSpells = rawSpells;
        localPlayerHasSmite = rawSpells.includes(SMITE_SPELL_ID);
        const localChampId = resolveMemberChampId(localMember);
        const isJunglerOrKayn =
          localPlayerRole === 'JUNGLE' || localChampId === KAYN_CHAMPION_ID;
        missingSmiteWarning = isJunglerOrKayn && !localPlayerHasSmite;
      }
    }
  }

  // Extract progressive enemy picks/hovers (> 0), deduplicated and capped at 5
  const seenEnemyIds = new Set<number>();
  const enemyChampionIds: number[] = [];
  for (const enemy of theirTeam) {
    const id = resolveMemberChampId(enemy);
    if (id > 0 && !seenEnemyIds.has(id) && enemyChampionIds.length < 5) {
      seenEnemyIds.add(id);
      enemyChampionIds.push(id);
    }
  }

  for (const extraId of unlinkedEnemyPickIds) {
    if (
      extraId > 0 &&
      !seenEnemyIds.has(extraId) &&
      enemyChampionIds.length < 5
    ) {
      seenEnemyIds.add(extraId);
      enemyChampionIds.push(extraId);
    }
  }

  // Extract up to 4 progressive ally picks/hovers excluding localPlayerCellId
  const seenAllyIds = new Set<number>();
  const claimedRoles = new Set<Role>();
  const roleBoundAllies: Array<{ championId: number; role: Role }> = [];
  const unassignedAllyIds: number[] = [];

  for (const member of myTeam) {
    if (
      session.localPlayerCellId !== undefined &&
      member.cellId === session.localPlayerCellId
    ) {
      continue;
    }
    const id = resolveMemberChampId(member);
    if (id <= 0 || seenAllyIds.has(id)) continue;
    if (roleBoundAllies.length + unassignedAllyIds.length >= 4) break;

    seenAllyIds.add(id);
    const posKey = (member.assignedPosition ?? '').trim().toLowerCase();
    const mappedRole = LCU_POSITION_TO_ROLE[posKey];

    if (mappedRole && !claimedRoles.has(mappedRole)) {
      claimedRoles.add(mappedRole);
      roleBoundAllies.push({ championId: id, role: mappedRole });
    } else {
      unassignedAllyIds.push(id);
    }
  }

  // Fallback auto-sort via resolvePartialRoles when assignedPosition is empty (Custom/Bots)
  const fallbackUnresolved: DraftSlot[] = [];
  if (unassignedAllyIds.length > 0) {
    if (fallbackContext) {
      const openAllyRoles = getAllySlotRoles(localPlayerRole).filter(
        (r) => !claimedRoles.has(r)
      );
      const candidates: PartialPickCandidate[] = [];
      for (const id of unassignedAllyIds) {
        const meta = fallbackContext.championsById.get(id);
        if (meta) {
          candidates.push(meta);
        } else {
          fallbackUnresolved.push({ championId: id });
        }
      }

      if (candidates.length > 0 && openAllyRoles.length > 0) {
        const solved = resolvePartialRoles(
          candidates,
          fallbackContext.tagsMap,
          {},
          openAllyRoles
        );
        for (const role of openAllyRoles) {
          const hit = solved[role];
          if (hit) {
            roleBoundAllies.push({ championId: hit.championId, role });
          }
        }
      }
    } else {
      for (const id of unassignedAllyIds) {
        fallbackUnresolved.push({ championId: id });
      }
    }
  }

  // Sort role-bound allies in canonical ALL_ROLES order (TOP -> JUNGLE -> MID -> ADC -> SUPPORT)
  roleBoundAllies.sort(
    (a, b) => ALL_ROLES.indexOf(a.role) - ALL_ROLES.indexOf(b.role)
  );

  const allies: DraftSlot[] = [...roleBoundAllies, ...fallbackUnresolved];

  return {
    mapSide,
    localPlayerRole,
    localPlayerSpells,
    localPlayerHasSmite,
    missingSmiteWarning,
    enemyChampionIds,
    allies,
  };
}

/**
 * Merges incoming LCU enemy championIds into the 5 UI slots while strictly
 * preserving any user-locked manual role swaps for champions still present.
 */
export function mergeLcuEnemiesWithLockedRoles(
  currentSlots: readonly LockableEnemySlot[],
  incomingEnemyIds: readonly number[]
): [
  LockableEnemySlot,
  LockableEnemySlot,
  LockableEnemySlot,
  LockableEnemySlot,
  LockableEnemySlot,
] {
  const lockedRoleByChampId = new Map<number, Role>();
  for (const slot of currentSlots) {
    if (slot.championId !== null && slot.role) {
      lockedRoleByChampId.set(slot.championId, slot.role);
    }
  }

  const usedLockedRoles = new Set<Role>();
  const nextSlots: LockableEnemySlot[] = [];

  for (let i = 0; i < 5; i++) {
    const champId = incomingEnemyIds[i];
    if (champId && champId > 0) {
      const preservedRole = lockedRoleByChampId.get(champId);
      if (preservedRole && !usedLockedRoles.has(preservedRole)) {
        usedLockedRoles.add(preservedRole);
        nextSlots.push({ championId: champId, role: preservedRole });
      } else {
        nextSlots.push({ championId: champId });
      }
    } else {
      nextSlots.push({ championId: null });
    }
  }

  return nextSlots as [
    LockableEnemySlot,
    LockableEnemySlot,
    LockableEnemySlot,
    LockableEnemySlot,
    LockableEnemySlot,
  ];
}

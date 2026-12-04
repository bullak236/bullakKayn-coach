import type {
  ChampionStaticData,
  ChampionTacticalTags,
  DraftSlot,
  EngineContext,
  ResolvedDraftParticipant,
  Role,
} from '@/engine/types';

export const ALL_ROLES: readonly Role[] = [
  'TOP',
  'JUNGLE',
  'MID',
  'ADC',
  'SUPPORT',
] as const;

const ALLY_NON_JUNGLE_ROLES: readonly Role[] = [
  'TOP',
  'MID',
  'ADC',
  'SUPPORT',
] as const;

export interface PartialPickCandidate {
  championId: number;
  key: string;
  roles?: readonly Role[];
  attackRange?: number;
}

export type RoleWeightsMap = Readonly<
  Record<
    string,
    Pick<ChampionTacticalTags, 'roleWeights'> & Partial<ChampionTacticalTags>
  >
>;

export interface PartialRoleSlotAssignment {
  championId: number;
  roleLockedByUser: boolean;
}

export type PartialRoleAssignmentMap = Record<
  Role,
  PartialRoleSlotAssignment | null
>;

const championMapCache = new WeakMap<
  readonly ChampionStaticData[],
  ReadonlyMap<number, ChampionStaticData>
>();

function getChampionByIdMap(
  champions: readonly ChampionStaticData[]
): ReadonlyMap<number, ChampionStaticData> {
  const cached = championMapCache.get(champions);
  if (cached) return cached;
  const built = new Map<number, ChampionStaticData>();
  for (const c of champions) {
    built.set(c.championId, c);
  }
  championMapCache.set(champions, built);
  return built;
}

/**
 * Pure injective role solver for partial or full drafts (1..5 champions).
 * Maximizes sum of roleWeights over P(|availableRoles|, k) <= 120 permutations (< 0.1ms),
 * strictly honoring user-locked roles indexed by championId and leaving unfilled roles null.
 */
export function resolvePartialRoles(
  picks: readonly PartialPickCandidate[],
  tagsMap: RoleWeightsMap,
  lockedRolesByChampId: Readonly<Record<number, Role>> = {},
  availableRoles: readonly Role[] = ALL_ROLES
): PartialRoleAssignmentMap {
  const result: PartialRoleAssignmentMap = {
    TOP: null,
    JUNGLE: null,
    MID: null,
    ADC: null,
    SUPPORT: null,
  };

  if (picks.length === 0 || availableRoles.length === 0) {
    return result;
  }

  // Deduplicate picks by championId and cap at availableRoles.length
  const uniquePicks: PartialPickCandidate[] = [];
  const seenIds = new Set<number>();
  for (const pick of picks) {
    if (
      pick.championId > 0 &&
      !seenIds.has(pick.championId) &&
      uniquePicks.length < availableRoles.length
    ) {
      seenIds.add(pick.championId);
      uniquePicks.push(pick);
    }
  }

  if (uniquePicks.length === 0) {
    return result;
  }

  const allowedRoleSet = new Set<Role>(availableRoles);
  const usedLockedRoles = new Set<Role>();
  const fixedRoleByIndex = new Array<Role | null>(uniquePicks.length).fill(
    null
  );
  const unlockedPickIndices: number[] = [];

  uniquePicks.forEach((pick, idx) => {
    const requestedLock = lockedRolesByChampId[pick.championId];
    if (
      requestedLock &&
      allowedRoleSet.has(requestedLock) &&
      !usedLockedRoles.has(requestedLock)
    ) {
      usedLockedRoles.add(requestedLock);
      fixedRoleByIndex[idx] = requestedLock;
    } else {
      unlockedPickIndices.push(idx);
    }
  });

  const remainingRoles = availableRoles.filter((r) => !usedLockedRoles.has(r));

  let bestRoles: Role[] | null = null;
  let bestScore = -Infinity;

  const workingRoles: Role[] = fixedRoleByIndex.map(
    (locked) => locked ?? remainingRoles[0] ?? 'TOP'
  );
  const usedRemainingIdx = new Array<boolean>(remainingRoles.length).fill(
    false
  );

  function search(depth: number) {
    if (depth === unlockedPickIndices.length) {
      let score = 0;
      for (let i = 0; i < uniquePicks.length; i++) {
        const pick = uniquePicks[i]!;
        const role = workingRoles[i]!;
        const tagEntry = tagsMap[pick.key];
        score += computePartialRoleAffinity(pick, tagEntry, role, i);
      }
      if (score > bestScore) {
        bestScore = score;
        bestRoles = workingRoles.slice();
      }
      return;
    }

    const pickIdx = unlockedPickIndices[depth]!;
    for (let rIdx = 0; rIdx < remainingRoles.length; rIdx++) {
      if (usedRemainingIdx[rIdx]) continue;
      usedRemainingIdx[rIdx] = true;
      workingRoles[pickIdx] = remainingRoles[rIdx]!;
      search(depth + 1);
      usedRemainingIdx[rIdx] = false;
    }
  }

  search(0);

  const chosen = bestRoles ?? workingRoles;
  uniquePicks.forEach((pick, idx) => {
    const role = chosen[idx]!;
    result[role] = {
      championId: pick.championId,
      roleLockedByUser: fixedRoleByIndex[idx] !== null,
    };
  });

  return result;
}

function computePartialRoleAffinity(
  pick: PartialPickCandidate,
  tags:
    | (Pick<ChampionTacticalTags, 'roleWeights'> & Partial<ChampionTacticalTags>)
    | undefined,
  role: Role,
  pickIndex: number
): number {
  const explicit = tags?.roleWeights?.[role];
  if (explicit !== undefined && explicit > 0) {
    return explicit + (5 - pickIndex) * 1e-6;
  }

  let fallback = 0.001;
  if (pick.roles?.includes(role)) {
    fallback += 0.08;
  }
  if (role === 'JUNGLE' && tags?.earlyJgThreat !== undefined && tags.earlyJgThreat !== null) {
    fallback += 0.025;
  } else if (
    role === 'ADC' &&
    (pick.attackRange ?? 0) >= 450 &&
    tags?.damageProfile === 'AD'
  ) {
    fallback += 0.025;
  } else if (
    role === 'SUPPORT' &&
    (tags?.hardCcScore ?? 0) + (tags?.shieldScore ?? 0) + (tags?.healingScore ?? 0) >= 3
  ) {
    fallback += 0.025;
  } else if (role === 'TOP' && tags?.durability && tags.durability !== 'SQUISHY') {
    fallback += 0.02;
  } else if (
    role === 'MID' &&
    (tags?.damageProfile === 'AP' || (tags?.mobilityScore ?? 0) >= 2)
  ) {
    fallback += 0.02;
  }

  const roleOrderIdx = ALL_ROLES.indexOf(role);
  return fallback + (5 - pickIndex) * 1e-5 + (5 - roleOrderIdx) * 1e-6;
}

export function resolveEnemyRoles(
  enemySlots: readonly [DraftSlot, DraftSlot, DraftSlot, DraftSlot, DraftSlot],
  context: Pick<EngineContext, 'champions' | 'championTags'>
): ResolvedDraftParticipant[] {
  return assignOptimalUniqueRoles(enemySlots, ALL_ROLES, context);
}

export function resolveAllyParticipants(
  allySlots: readonly DraftSlot[] | undefined,
  context: Pick<EngineContext, 'champions' | 'championTags'>
): ResolvedDraftParticipant[] {
  if (!allySlots || allySlots.length === 0) {
    return [];
  }

  const explicitRoles = new Set(
    allySlots.map((s) => s.role).filter((r): r is Role => Boolean(r))
  );
  const candidatePool: Role[] = [...ALLY_NON_JUNGLE_ROLES];
  for (const r of explicitRoles) {
    if (!candidatePool.includes(r)) {
      candidatePool.push(r);
    }
  }

  return assignOptimalUniqueRoles(allySlots, candidatePool, context);
}

function assignOptimalUniqueRoles(
  slots: readonly DraftSlot[],
  availableRolePool: readonly Role[],
  context: Pick<EngineContext, 'champions' | 'championTags'>
): ResolvedDraftParticipant[] {
  const champById = getChampionByIdMap(context.champions);

  const hydratedSlots = slots.map((slot) => {
    const champ = champById.get(slot.championId);
    if (!champ) {
      throw new Error(`Unknown championId ${slot.championId} in draft input`);
    }
    const tags = context.championTags[champ.key];
    if (!tags) {
      throw new Error(`Missing tactical tags for champion "${champ.key}"`);
    }
    return {
      slot,
      champ,
      tags,
    };
  });

  const lockedRoles = new Set<Role>();
  for (const entry of hydratedSlots) {
    const locked = entry.slot.role;
    if (locked) {
      if (lockedRoles.has(locked)) {
        throw new Error(`Duplicate locked role "${locked}" in draft slots`);
      }
      lockedRoles.add(locked);
    }
  }

  const unlockedIndices: number[] = [];
  hydratedSlots.forEach((entry, index) => {
    if (!entry.slot.role) {
      unlockedIndices.push(index);
    }
  });

  const remainingRoles = availableRolePool.filter((r) => !lockedRoles.has(r));

  let bestAssignment: Role[] | null = null;
  let bestScore = -Infinity;

  const workingRoles: Role[] = hydratedSlots.map((e) => e.slot.role ?? 'TOP');
  const usedRoleIdx = new Array<boolean>(remainingRoles.length).fill(false);

  function search(depth: number) {
    if (depth === unlockedIndices.length) {
      let score = 0;
      for (let idx = 0; idx < hydratedSlots.length; idx++) {
        const { champ, tags } = hydratedSlots[idx]!;
        const role = workingRoles[idx]!;
        score += computePartialRoleAffinity(champ, tags, role, idx);
      }

      if (score > bestScore) {
        bestScore = score;
        bestAssignment = workingRoles.slice();
      }
      return;
    }

    const targetSlotIdx = unlockedIndices[depth]!;
    for (let rIdx = 0; rIdx < remainingRoles.length; rIdx++) {
      if (usedRoleIdx[rIdx]) continue;
      usedRoleIdx[rIdx] = true;
      workingRoles[targetSlotIdx] = remainingRoles[rIdx]!;
      search(depth + 1);
      usedRoleIdx[rIdx] = false;
    }
  }

  search(0);

  if (!bestAssignment) {
    throw new Error('Could not resolve valid unique roles for draft slots');
  }

  const finalRoles: Role[] = bestAssignment;

  return hydratedSlots.map(({ slot, champ, tags }, idx) => ({
    championId: champ.championId,
    key: champ.key,
    name: champ.name,
    iconUrl: champ.iconUrl,
    attackRange: champ.attackRange,
    role: finalRoles[idx]!,
    roleLockedByUser: Boolean(slot.role),
    orbProfile: tags.orbProfileOverride ?? champ.orbProfile,
    tags,
  }));
}

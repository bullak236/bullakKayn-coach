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

  // Kayn occupies JUNGLE on the allied team; allow explicit role override if passed, else infer from non-Jungle pool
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

  // Verify no duplicate user-locked roles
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

  // Single pre-allocated working buffer across at most 5! = 120 permutations
  const workingRoles: Role[] = hydratedSlots.map((e) => e.slot.role ?? 'TOP');
  const usedRoleIdx = new Array<boolean>(remainingRoles.length).fill(false);

  function search(depth: number) {
    if (depth === unlockedIndices.length) {
      let score = 0;
      for (let idx = 0; idx < hydratedSlots.length; idx++) {
        const { champ, tags } = hydratedSlots[idx]!;
        const role = workingRoles[idx]!;
        score += computeRoleAffinityScore(champ, tags, role, idx);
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

function computeRoleAffinityScore(
  champ: ChampionStaticData,
  tags: ChampionTacticalTags,
  role: Role,
  slotIndex: number
): number {
  const explicit = tags.roleWeights[role];
  if (explicit !== undefined && explicit > 0) {
    // Slight deterministic tie-break favoring higher primary base weight & earlier slot order
    return explicit + (5 - slotIndex) * 1e-6;
  }

  // Deterministic fallback when champion has no explicit weight for a leftover role
  let fallback = 0.001;
  if (champ.roles.includes(role)) {
    fallback += 0.04;
  }

  if (role === 'JUNGLE' && tags.earlyJgThreat !== null) {
    fallback += 0.025;
  } else if (role === 'ADC' && champ.attackRange >= 450 && tags.damageProfile === 'AD') {
    fallback += 0.025;
  } else if (
    role === 'SUPPORT' &&
    tags.hardCcScore + tags.shieldScore + tags.healingScore >= 3
  ) {
    fallback += 0.025;
  } else if (role === 'TOP' && tags.durability !== 'SQUISHY') {
    fallback += 0.02;
  } else if (role === 'MID' && (tags.damageProfile === 'AP' || tags.mobilityScore >= 2)) {
    fallback += 0.02;
  }

  const roleOrderIdx = ALL_ROLES.indexOf(role);
  return fallback + (5 - slotIndex) * 1e-5 + (5 - roleOrderIdx) * 1e-6;
}

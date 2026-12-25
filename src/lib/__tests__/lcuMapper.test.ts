import { describe, expect, it } from 'vitest';
import {
  getAllySlotRoles,
  mapChampSelectSession,
  mergeLcuEnemiesWithLockedRoles,
} from '@/lib/lcuMapper';
import { getRealEngineContext } from '@/engine/__tests__/testFixtures';

describe('lcuMapper', () => {
  it('detects BLUE_SIDE/RED_SIDE, extracts localPlayerRole, excludes localPlayerCellId, and maps Riot assignedPosition strings on allies regardless of pick order', () => {
    const blueSession = {
      localPlayerCellId: 1,
      myTeam: [
        // Picked out of standard order: Support first, then ADC, Mid, Top
        { cellId: 4, championId: 89, assignedPosition: 'utility', team: 100 },
        { cellId: 1, championId: 141, assignedPosition: 'jungle', team: 100 }, // Local Kayn -> excluded from allies!
        { cellId: 3, championId: 222, assignedPosition: 'bottom', team: 100 },
        { cellId: 2, championId: 61, assignedPosition: 'middle', team: 100 },
        { cellId: 0, championId: 516, assignedPosition: 'top', team: 100 },
      ],
      theirTeam: [
        { cellId: 5, championId: 122 },
        { cellId: 6, championId: 64 },
        { cellId: 7, championId: 103 },
        { cellId: 8, championId: 0 },
        { cellId: 9, championId: -1 },
      ],
    };

    const mappedBlue = mapChampSelectSession(blueSession);
    expect(mappedBlue.mapSide).toBe('BLUE_SIDE');
    expect(mappedBlue.localPlayerRole).toBe('JUNGLE');
    expect(getAllySlotRoles(mappedBlue.localPlayerRole)).toEqual([
      'TOP',
      'MID',
      'ADC',
      'SUPPORT',
    ]);
    expect(mappedBlue.enemyChampionIds).toEqual([122, 64, 103]);
    // Canonical role order regardless of cellId / pick order!
    expect(mappedBlue.allies).toEqual([
      { championId: 516, role: 'TOP' },
      { championId: 61, role: 'MID' },
      { championId: 222, role: 'ADC' },
      { championId: 89, role: 'SUPPORT' },
    ]);

    const redSession = {
      localPlayerCellId: 6,
      myTeam: [{ cellId: 6, championId: 141, assignedPosition: 'top', team: 2 }],
      theirTeam: [{ championId: 122, teamId: 100 }],
    };
    const mappedRed = mapChampSelectSession(redSession);
    expect(mappedRed.mapSide).toBe('RED_SIDE');
    expect(mappedRed.localPlayerRole).toBe('TOP');
    expect(getAllySlotRoles(mappedRed.localPlayerRole)).toEqual([
      'JUNGLE',
      'MID',
      'ADC',
      'SUPPORT',
    ]);
  });

  it('handles live allied Position Swaps and Champion Swaps accurately via assignedPosition + cellId', () => {
    // Initial state: cell 0 is TOP hovering Orianna (61) for Mid teammate, cell 2 is MID hovering Ornn (516) for Top teammate
    const beforeSwap = mapChampSelectSession({
      localPlayerCellId: 1,
      myTeam: [
        { cellId: 0, championId: 61, assignedPosition: 'top', team: 1 },
        { cellId: 1, championId: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 2, championId: 516, assignedPosition: 'middle', team: 1 },
      ],
      theirTeam: [],
    });
    expect(beforeSwap.allies).toEqual([
      { championId: 61, role: 'TOP' },
      { championId: 516, role: 'MID' },
    ]);

    // Case A: Champion Swap (trade) -> cell 0 keeps 'top' & gets Ornn (516), cell 2 keeps 'middle' & gets Orianna (61)
    const afterChampSwap = mapChampSelectSession({
      localPlayerCellId: 1,
      myTeam: [
        { cellId: 0, championId: 516, assignedPosition: 'top', team: 1 },
        { cellId: 1, championId: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 2, championId: 61, assignedPosition: 'middle', team: 1 },
      ],
      theirTeam: [],
    });
    expect(afterChampSwap.allies).toEqual([
      { championId: 516, role: 'TOP' },
      { championId: 61, role: 'MID' },
    ]);

    // Case B: Position Swap -> cell 0 changes assignedPosition to 'middle' (keeping Orianna 61), cell 2 changes assignedPosition to 'top' (keeping Ornn 516)
    const afterPositionSwap = mapChampSelectSession({
      localPlayerCellId: 1,
      myTeam: [
        { cellId: 0, championId: 61, assignedPosition: 'middle', team: 1 },
        { cellId: 1, championId: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 2, championId: 516, assignedPosition: 'top', team: 1 },
      ],
      theirTeam: [],
    });
    expect(afterPositionSwap.allies).toEqual([
      { championId: 516, role: 'TOP' },
      { championId: 61, role: 'MID' },
    ]);
  });

  it('auto-sorts allies via resolvePartialRoles fallback when assignedPosition is empty (Custom / Bots mode)', async () => {
    const ctx = await getRealEngineContext();
    const aphelios = ctx.champions.find((c) => c.key === 'Aphelios')!;
    const lulu = ctx.champions.find((c) => c.key === 'Lulu')!;
    const champsById = new Map(ctx.champions.map((c) => [c.championId, c]));

    const customSession = {
      localPlayerCellId: 0,
      myTeam: [
        { cellId: 0, championId: 141, assignedPosition: '', team: 1 },
        { cellId: 1, championId: lulu.championId, assignedPosition: '', team: 1 },
        { cellId: 2, championId: aphelios.championId, assignedPosition: '', team: 1 },
      ],
      theirTeam: [],
    };

    const mapped = mapChampSelectSession(customSession, {
      championsById: champsById,
      tagsMap: ctx.championTags,
    });

    expect(mapped.allies).toEqual([
      { championId: aphelios.championId, role: 'ADC' },
      { championId: lulu.championId, role: 'SUPPORT' },
    ]);
  });

  it('populates progressive hovers from championPickIntent and active pick actions while strictly ignoring ban actions', () => {
    const progressiveSession = {
      localPlayerCellId: 1,
      myTeam: [
        { cellId: 0, championId: 0, championPickIntent: 516, assignedPosition: 'top', team: 1 },
        { cellId: 1, championId: 0, championPickIntent: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 2, championId: 61, championPickIntent: 0, assignedPosition: 'middle', team: 1 },
        { cellId: 3, championId: 0, championPickIntent: 0, assignedPosition: 'bottom', team: 1 },
      ],
      theirTeam: [
        { cellId: 5, championId: 122, championPickIntent: 0 },
        { cellId: 6, championId: 0, championPickIntent: 64 },
        { cellId: 7, championId: 0, championPickIntent: 0 },
        { cellId: 8, championId: 0, championPickIntent: 0 },
        { cellId: 9, championId: 0, championPickIntent: 0 },
      ],
      actions: [
        [
          { actorCellId: 5, type: 'ban', championId: 238, completed: true, isAllyAction: false },
          { actorCellId: 8, type: 'ban', championId: 157, completed: true, isAllyAction: false },
        ],
        [
          { actorCellId: 7, type: 'pick', championId: 103, completed: false, isInProgress: true, isAllyAction: false },
          { actorCellId: 3, type: 'pick', championId: 222, completed: false, isInProgress: true, isAllyAction: true },
        ],
      ],
    };

    const mapped = mapChampSelectSession(progressiveSession);
    expect(mapped.mapSide).toBe('BLUE_SIDE');
    expect(mapped.enemyChampionIds).toEqual([122, 64, 103]);
    expect(mapped.allies).toEqual([
      { championId: 516, role: 'TOP' },
      { championId: 61, role: 'MID' },
      { championId: 222, role: 'ADC' },
    ]);
  });

  it('preserves user-locked manual enemy role swaps across repeated LCU Champ Select updates while clearing changed picks', () => {
    const currentUiSlots = [
      { championId: 80, role: 'JUNGLE' as const },
      { championId: 78, role: 'SUPPORT' as const },
      { championId: 79 },
      { championId: 222 },
      { championId: null },
    ];

    const afterFifthPick = mergeLcuEnemiesWithLockedRoles(currentUiSlots, [
      80, 78, 79, 222, 117,
    ]);

    expect(afterFifthPick).toEqual([
      { championId: 80, role: 'JUNGLE' },
      { championId: 78, role: 'SUPPORT' },
      { championId: 79 },
      { championId: 222 },
      { championId: 117 },
    ]);
  });

  it('detects missing Smite (11) when local player is JUNGLE or Kayn (141) with Flash + Ignite [4, 14]', () => {
    const missingSmite = mapChampSelectSession({
      localPlayerCellId: 1,
      myTeam: [
        {
          cellId: 1,
          championId: 141,
          assignedPosition: 'jungle',
          spell1Id: 4,
          spell2Id: 14,
          team: 1,
        },
      ],
      theirTeam: [],
    });
    expect(missingSmite.localPlayerSpells).toEqual([4, 14]);
    expect(missingSmite.localPlayerHasSmite).toBe(false);
    expect(missingSmite.missingSmiteWarning).toBe(true);

    const hasSmite = mapChampSelectSession({
      localPlayerCellId: 1,
      myTeam: [
        {
          cellId: 1,
          championId: 141,
          assignedPosition: 'jungle',
          spell1Id: 4,
          spell2Id: 11,
          team: 1,
        },
      ],
      theirTeam: [],
    });
    expect(hasSmite.localPlayerSpells).toEqual([4, 11]);
    expect(hasSmite.localPlayerHasSmite).toBe(true);
    expect(hasSmite.missingSmiteWarning).toBe(false);

    // Non-jungle without Kayn -> no warning
    const topLaner = mapChampSelectSession({
      localPlayerCellId: 0,
      myTeam: [
        {
          cellId: 0,
          championId: 122,
          assignedPosition: 'top',
          spell1Id: 4,
          spell2Id: 12,
          team: 1,
        },
      ],
      theirTeam: [],
    });
    expect(topLaner.localPlayerHasSmite).toBe(false);
    expect(topLaner.missingSmiteWarning).toBe(false);
  });
});

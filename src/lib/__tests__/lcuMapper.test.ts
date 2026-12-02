import { describe, expect, it } from 'vitest';
import {
  mapChampSelectSession,
  mergeLcuEnemiesWithLockedRoles,
} from '@/lib/lcuMapper';

describe('lcuMapper', () => {
  it('detects BLUE_SIDE/RED_SIDE, excludes localPlayerCellId, and maps Riot assignedPosition strings on allies', () => {
    const blueSession = {
      localPlayerCellId: 1,
      myTeam: [
        { cellId: 0, championId: 516, assignedPosition: 'top', team: 100 },
        { cellId: 1, championId: 141, assignedPosition: 'jungle', team: 100 }, // Local Kayn -> excluded from allies!
        { cellId: 2, championId: 61, assignedPosition: 'middle', team: 100 },
        { cellId: 3, championId: 222, assignedPosition: 'bottom', team: 100 },
        { cellId: 4, championId: 89, assignedPosition: 'utility', team: 100 },
      ],
      theirTeam: [
        { cellId: 5, championId: 122 },
        { cellId: 6, championId: 64 },
        { cellId: 7, championId: 103 },
        { cellId: 8, championId: 0 }, // Not picked yet
        { cellId: 9, championId: -1 }, // Invalid/none
      ],
    };

    const mappedBlue = mapChampSelectSession(blueSession);
    expect(mappedBlue.mapSide).toBe('BLUE_SIDE');
    expect(mappedBlue.enemyChampionIds).toEqual([122, 64, 103]);
    expect(mappedBlue.allies).toEqual([
      { championId: 516, role: 'TOP' },
      { championId: 61, role: 'MID' },
      { championId: 222, role: 'ADC' },
      { championId: 89, role: 'SUPPORT' },
    ]);

    const redSession = {
      localPlayerCellId: 6,
      myTeam: [{ cellId: 6, championId: 141, assignedPosition: 'jungle', team: 2 }],
      theirTeam: [{ championId: 122, teamId: 100 }],
    };
    expect(mapChampSelectSession(redSession).mapSide).toBe('RED_SIDE');

    const unknownSideSession = {
      localPlayerCellId: 0,
      myTeam: [{ cellId: 0, championId: 141 }],
      theirTeam: [],
    };
    expect(mapChampSelectSession(unknownSideSession).mapSide).toBeNull();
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
        { cellId: 5, championId: 122, championPickIntent: 0 }, // Locked Darius
        { cellId: 6, championId: 0, championPickIntent: 64 }, // Declared/hovered Lee Sin
        { cellId: 7, championId: 0, championPickIntent: 0 }, // Hovering in actions[]
        { cellId: 8, championId: 0, championPickIntent: 0 },
        { cellId: 9, championId: 0, championPickIntent: 0 },
      ],
      actions: [
        [
          // Ban phase actions MUST NEVER leak into picks
          { actorCellId: 5, type: 'ban', championId: 238, completed: true, isAllyAction: false },
          { actorCellId: 8, type: 'ban', championId: 157, completed: true, isAllyAction: false },
        ],
        [
          // Active pick hover on cellId 7 (Orianna = 61 on ally, let's hover Ahri = 103 on enemy) and cellId 3 (Jinx = 222 on ally)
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

    const afterTradeReorder = mergeLcuEnemiesWithLockedRoles(afterFifthPick, [
      78, 80, 79, 222, 117,
    ]);
    expect(afterTradeReorder[0]).toEqual({ championId: 78, role: 'SUPPORT' });
    expect(afterTradeReorder[1]).toEqual({ championId: 80, role: 'JUNGLE' });

    const afterHoverChange = mergeLcuEnemiesWithLockedRoles(afterTradeReorder, [
      516, 80, 79, 222, 117,
    ]);
    expect(afterHoverChange[0]).toEqual({ championId: 516 });
    expect(afterHoverChange[1]).toEqual({ championId: 80, role: 'JUNGLE' });
  });
});

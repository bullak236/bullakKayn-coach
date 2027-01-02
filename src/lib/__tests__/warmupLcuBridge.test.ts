import { describe, expect, it } from 'vitest';
import type { LcuWatcherSnapshot } from '@/lib/lcuWatcher';
import { resolveWarmupLcuDirective } from '@/lib/warmupLcuBridge';

function snap(
  status: LcuWatcherSnapshot['status'],
  gameflowPhase: string | null
): LcuWatcherSnapshot {
  return { status, gameflowPhase, draft: null };
}

describe('warmupLcuBridge', () => {
  it('freezes loop in IN_PROGRESS_SILENT, InProgress or Reconnect', () => {
    expect(resolveWarmupLcuDirective(snap('IN_PROGRESS_SILENT', 'InProgress'))).toEqual(
      expect.objectContaining({
        mode: 'FROZEN_IN_PROGRESS',
        shouldFreezeLoop: true,
        shouldPause: true,
      })
    );
    expect(resolveWarmupLcuDirective(snap('CONNECTED_IDLE', 'Reconnect'))).toEqual(
      expect.objectContaining({
        mode: 'FROZEN_IN_PROGRESS',
        shouldFreezeLoop: true,
        shouldPause: true,
      })
    );
  });

  it('freezes loop in CHAMP_SELECT', () => {
    expect(resolveWarmupLcuDirective(snap('CHAMP_SELECT', 'ChampSelect'))).toEqual(
      expect.objectContaining({
        mode: 'FROZEN_CHAMP_SELECT',
        shouldFreezeLoop: true,
        shouldPause: true,
      })
    );
  });

  it('pauses without freezing loop during ReadyCheck', () => {
    expect(resolveWarmupLcuDirective(snap('CONNECTED_IDLE', 'ReadyCheck'))).toEqual(
      expect.objectContaining({
        mode: 'PAUSED_READY_CHECK',
        shouldFreezeLoop: false,
        shouldPause: true,
      })
    );
  });

  it('stays ACTIVE in Lobby, Matchmaking, None, or DISCONNECTED', () => {
    expect(resolveWarmupLcuDirective(snap('CONNECTED_IDLE', 'Matchmaking')).mode).toBe('ACTIVE');
    expect(resolveWarmupLcuDirective(snap('CONNECTED_IDLE', 'Lobby')).mode).toBe('ACTIVE');
    expect(resolveWarmupLcuDirective(snap('DISCONNECTED', null)).mode).toBe('ACTIVE');
  });
});

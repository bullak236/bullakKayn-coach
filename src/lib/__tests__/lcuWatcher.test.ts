import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getLcuWatcher,
  LcuStateMachine,
  LcuWatcherService,
  type LcuWatcherSnapshot,
} from '@/lib/lcuWatcher';
import type { LcuCredentials } from '@/lib/lcuClient';

const FAKE_CREDS: LcuCredentials = {
  pid: 3572,
  port: 53390,
  password: 'tok',
  protocol: 'https',
  authHeader: 'Basic cmlvdDp0b2s=',
};

describe('LcuStateMachine, WAMP WebSocket & HTTP Polling Fallback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('persists singleton watcher on globalThis across module evaluations', () => {
    const first = getLcuWatcher();
    const second = getLcuWatcher();
    expect(first).toBe(second);
    expect(
      (globalThis as { __kaynLcuWatcher?: unknown }).__kaynLcuWatcher
    ).toBe(first);
  });

  it('transitions cleanly across DISCONNECTED -> CONNECTED_IDLE -> CHAMP_SELECT -> IN_PROGRESS_SILENT -> Lobby -> CHAMP_SELECT', () => {
    const emitted: LcuWatcherSnapshot[] = [];
    const machine = new LcuStateMachine((snap) => emitted.push(snap));

    expect(machine.getSnapshot().status).toBe('DISCONNECTED');

    machine.handleGameflowPhase('Lobby');
    expect(machine.getSnapshot().status).toBe('CONNECTED_IDLE');

    machine.handleGameflowPhase('ChampSelect');
    machine.handleChampSelectSession('Create', {
      localPlayerCellId: 0,
      myTeam: [
        { cellId: 0, championId: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 1, championId: 89, assignedPosition: 'utility', team: 1 },
      ],
      theirTeam: [{ cellId: 5, championId: 122 }],
    });

    expect(machine.getSnapshot().status).toBe('CHAMP_SELECT');
    expect(machine.getSnapshot().draft?.mapSide).toBe('BLUE_SIDE');
    expect(machine.getSnapshot().draft?.enemyChampionIds).toEqual([122]);

    const countBeforeDuplicate = emitted.length;
    machine.handleChampSelectSession('Update', {
      localPlayerCellId: 0,
      myTeam: [
        { cellId: 0, championId: 141, assignedPosition: 'jungle', team: 1 },
        { cellId: 1, championId: 89, assignedPosition: 'utility', team: 1 },
      ],
      theirTeam: [{ cellId: 5, championId: 122 }],
    });
    expect(emitted.length).toBe(countBeforeDuplicate);

    machine.handleGameflowPhase('InProgress');
    expect(machine.getSnapshot().status).toBe('IN_PROGRESS_SILENT');
    expect(machine.getSnapshot().draft).toBeNull();

    const countDuringMatch = emitted.length;
    machine.handleGameflowPhase('Reconnect');
    machine.handleChampSelectSession('Update', {
      localPlayerCellId: 0,
      myTeam: [],
      theirTeam: [{ cellId: 5, championId: 64 }],
    });
    expect(emitted.length).toBe(countDuringMatch);

    machine.handleGameflowPhase('EndOfGame');
    expect(machine.getSnapshot().status).toBe('CONNECTED_IDLE');

    machine.handleGameflowPhase('ChampSelect');
    machine.handleChampSelectSession('Create', {
      localPlayerCellId: 2,
      myTeam: [{ cellId: 2, championId: 141, assignedPosition: 'jungle', team: 2 }],
      theirTeam: [{ cellId: 7, championId: 64 }],
    });
    expect(machine.getSnapshot().status).toBe('CHAMP_SELECT');
    expect(machine.getSnapshot().draft?.mapSide).toBe('RED_SIDE');
    expect(machine.getSnapshot().draft?.enemyChampionIds).toEqual([64]);

    machine.handleDisconnected();
    expect(machine.getSnapshot().status).toBe('DISCONNECTED');
  });

  it('negotiates "wamp" WebSocket subprotocol, hydrates HTTP immediately even if WS fails, polls every 1.5s in ChampSelect, and stops polling 100% in IN_PROGRESS_SILENT', async () => {
    vi.useFakeTimers();

    let currentPhase = 'ChampSelect';
    let currentEnemies = [122];
    let httpCalls = 0;
    const requestedSubprotocols: Array<string | undefined> = [];

    const fakeHttpGet = async <T = unknown>(
      _creds: LcuCredentials,
      endpoint: string
    ): Promise<T> => {
      httpCalls++;
      if (endpoint === '/lol-gameflow/v1/gameflow-phase') {
        return currentPhase as T;
      }
      if (endpoint === '/lol-champ-select/v1/session') {
        return {
          localPlayerCellId: 0,
          myTeam: [{ cellId: 0, championId: 141, assignedPosition: 'jungle', team: 1 }],
          theirTeam: currentEnemies.map((id, idx) => ({
            cellId: 5 + idx,
            championId: id,
          })),
        } as T;
      }
      throw new Error(`Unexpected endpoint: ${endpoint}`);
    };

    const fakeCreateWs = (_url: string, subprotocol: string) => {
      requestedSubprotocols.push(subprotocol);
      const emitter = new EventEmitter() as EventEmitter & {
        send: (data: string) => void;
        close: () => void;
      };
      emitter.send = () => undefined;
      emitter.close = () => undefined;
      // Simulate WebSocket failing in standalone (e.g. unexpected 404/error)
      queueMicrotask(() => {
        emitter.emit('error', new Error('Unexpected server response: 404'));
        emitter.emit('close');
      });
      return emitter;
    };

    const service = new LcuWatcherService({
      discoverCredentials: async () => FAKE_CREDS,
      httpGetJson: fakeHttpGet,
      createWebSocket: fakeCreateWs,
      pollIntervalMs: 1_500,
    });

    const snapshots: LcuWatcherSnapshot[] = [];
    const unsubscribe = service.subscribe((s) => snapshots.push(s));

    // Flush initial async discovery + immediate HTTP hydration
    await vi.advanceTimersByTimeAsync(20);

    expect(requestedSubprotocols[0]).toBe('wamp');
    // Even though WS emitted error+close, HTTP hydration succeeded immediately -> NOT stuck in DISCONNECTED!
    expect(snapshots.at(-1)?.status).toBe('CHAMP_SELECT');
    expect(snapshots.at(-1)?.draft?.enemyChampionIds).toEqual([122]);

    // Enemy 2 & 3 lock in -> 1.5s HTTP fallback picks them up!
    currentEnemies = [122, 64, 61];
    await vi.advanceTimersByTimeAsync(1_550);
    expect(snapshots.at(-1)?.draft?.enemyChampionIds).toEqual([122, 64, 61]);

    // Match starts -> next poll sees InProgress -> transitions to IN_PROGRESS_SILENT and SHUTS OFF 1.5s polling!
    currentPhase = 'InProgress';
    await vi.advanceTimersByTimeAsync(1_550);
    expect(snapshots.at(-1)?.status).toBe('IN_PROGRESS_SILENT');

    const callsUponEnteringMatch = httpCalls;
    // Advance 15 full seconds during match -> ZERO 1.5s HTTP polling calls!
    await vi.advanceTimersByTimeAsync(15_000);
    expect(httpCalls).toBe(callsUponEnteringMatch);

    unsubscribe();
  });

  it('fires post-game callback via setServerKeepAlive when transitioning from IN_PROGRESS_SILENT to WaitingForStats/EndOfGame', async () => {
    vi.useFakeTimers();

    let currentPhase = 'InProgress';
    const endedPhases: string[] = [];

    const service = new LcuWatcherService({
      discoverCredentials: async () => FAKE_CREDS,
      httpGetJson: async <T = unknown>() => currentPhase as T,
      createWebSocket: () => {
        const emitter = new EventEmitter() as EventEmitter & {
          send: (data: string) => void;
          close: () => void;
        };
        emitter.send = () => undefined;
        emitter.close = () => undefined;
        queueMicrotask(() => emitter.emit('close'));
        return emitter;
      },
      silentReconnectDelayMs: 5_000,
    });

    service.setServerKeepAlive(true, (phase) => endedPhases.push(phase));
    await vi.advanceTimersByTimeAsync(20);
    expect(endedPhases).toEqual([]);

    currentPhase = 'WaitingForStats';
    await vi.advanceTimersByTimeAsync(5_100);
    expect(endedPhases).toEqual(['WaitingForStats']);

    service.setServerKeepAlive(false);
  });
});

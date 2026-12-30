import { defaultLcuAdapter, type LcuClientAdapter } from '@/lib/lcuAdapter';
import type { LcuCredentials } from '@/lib/lcuClient';
import {
  mapChampSelectSession,
  type NormalizedLcuDraftPayload,
} from '@/lib/lcuMapper';

export type LcuConnectionStatus =
  | 'DISCONNECTED'
  | 'CONNECTED_IDLE'
  | 'CHAMP_SELECT'
  | 'IN_PROGRESS_SILENT';

export interface LcuWatcherSnapshot {
  status: LcuConnectionStatus;
  gameflowPhase: string | null;
  draft: NormalizedLcuDraftPayload | null;
}

export interface LcuWebSocketLike {
  on(event: 'open', listener: () => void): unknown;
  on(event: 'message', listener: (data: Buffer | string) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  removeAllListeners(): unknown;
  send(data: string): void;
  close(): void;
}

export interface LcuWatcherDependencies {
  adapter?: LcuClientAdapter;
  discoverCredentials?: () => Promise<LcuCredentials | null>;
  httpGetJson?: <T = unknown>(
    creds: LcuCredentials,
    endpointPath: string,
    timeoutMs?: number
  ) => Promise<T>;
  createWebSocket?: (
    url: string,
    subprotocol: string,
    creds: LcuCredentials
  ) => LcuWebSocketLike;
  pollIntervalMs?: number;
  reconnectDelayMs?: number;
  silentReconnectDelayMs?: number;
}

const SILENT_GAMEFLOW_PHASES = new Set(['InProgress', 'Reconnect']);
const WAMP_SUBPROTOCOL = 'wamp';

export class LcuStateMachine {
  private snapshot: LcuWatcherSnapshot = {
    status: 'DISCONNECTED',
    gameflowPhase: null,
    draft: null,
  };
  private lastFingerprint = JSON.stringify(this.snapshot);
  private readonly onEmit: (snapshot: LcuWatcherSnapshot) => void;

  constructor(onEmit: (snapshot: LcuWatcherSnapshot) => void) {
    this.onEmit = onEmit;
  }

  getSnapshot(): LcuWatcherSnapshot {
    return this.snapshot;
  }

  handleDisconnected(): void {
    this.transition({
      status: 'DISCONNECTED',
      gameflowPhase: null,
      draft: null,
    });
  }

  handleGameflowPhase(phase: unknown): void {
    const cleanPhase = typeof phase === 'string' ? phase : 'None';

    if (SILENT_GAMEFLOW_PHASES.has(cleanPhase)) {
      // Enter Silent Mode: emit once and suppress any duplicate InProgress/Reconnect ticks
      if (this.snapshot.status === 'IN_PROGRESS_SILENT') {
        return;
      }
      this.transition({
        status: 'IN_PROGRESS_SILENT',
        gameflowPhase: cleanPhase,
        draft: null,
      });
      return;
    }

    if (cleanPhase === 'ChampSelect') {
      this.transition({
        status: 'CHAMP_SELECT',
        gameflowPhase: 'ChampSelect',
        draft: this.snapshot.draft ?? {
          mapSide: null,
          localPlayerRole: null,
          localPlayerSpells: [],
          localPlayerHasSmite: null,
          missingSmiteWarning: false,
          enemyChampionIds: [],
          allies: [],
        },
      });
      return;
    }

    // Lobby, None, Matchmaking, ReadyCheck, EndOfGame, WaitingForStats, PreEndOfGame
    this.transition({
      status: 'CONNECTED_IDLE',
      gameflowPhase: cleanPhase,
      draft: null,
    });
  }

  handleChampSelectSession(
    eventType: 'Create' | 'Update' | 'Delete' | string,
    rawData: unknown
  ): void {
    // Strictly ignore any Champ Select payloads while in Silent Mode
    if (this.snapshot.status === 'IN_PROGRESS_SILENT') {
      return;
    }

    if (eventType === 'Delete') {
      if (this.snapshot.status === 'CHAMP_SELECT') {
        this.transition({
          status: 'CONNECTED_IDLE',
          gameflowPhase: 'None',
          draft: null,
        });
      }
      return;
    }

    const mapped = mapChampSelectSession(rawData);
    this.transition({
      status: 'CHAMP_SELECT',
      gameflowPhase: 'ChampSelect',
      draft: mapped,
    });
  }

  private transition(next: LcuWatcherSnapshot): void {
    const fp = JSON.stringify(next);
    if (fp === this.lastFingerprint) {
      return;
    }
    this.snapshot = next;
    this.lastFingerprint = fp;
    this.onEmit(next);
  }
}

type SnapshotListener = (snapshot: LcuWatcherSnapshot) => void;

const POST_GAME_PHASES = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame']);

export class LcuWatcherService {
  private readonly listeners = new Set<SnapshotListener>();
  private readonly machine: LcuStateMachine;
  private readonly discoverFn: () => Promise<LcuCredentials | null>;
  private readonly httpGetFn: <T = unknown>(
    creds: LcuCredentials,
    endpointPath: string,
    timeoutMs?: number
  ) => Promise<T>;
  private readonly createWsFn: (
    url: string,
    subprotocol: string,
    creds: LcuCredentials
  ) => LcuWebSocketLike;
  private readonly pollIntervalMs: number;
  private readonly reconnectDelayMs: number;
  private readonly silentReconnectDelayMs: number;

  private activeCreds: LcuCredentials | null = null;
  private ws: LcuWebSocketLike | null = null;
  private wsOpen = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollInFlight = false;
  private connecting = false;
  private prevStatus: LcuConnectionStatus = 'DISCONNECTED';
  private serverKeepAliveUnsub: (() => void) | null = null;

  constructor(deps: LcuWatcherDependencies = {}) {
    const adapter = deps.adapter ?? defaultLcuAdapter;
    this.discoverFn = deps.discoverCredentials ?? (() => adapter.discoverCredentials());
    this.httpGetFn =
      deps.httpGetJson ??
      ((creds, endpointPath, timeoutMs) =>
        adapter.getJson(creds, endpointPath, timeoutMs));
    this.createWsFn =
      deps.createWebSocket ??
      ((url, subprotocol, creds) =>
        adapter.createWebSocket(url, subprotocol, creds));
    this.pollIntervalMs = deps.pollIntervalMs ?? 1_500;
    this.reconnectDelayMs = deps.reconnectDelayMs ?? 4_000;
    this.silentReconnectDelayMs = deps.silentReconnectDelayMs ?? 30_000;

    this.machine = new LcuStateMachine((snap) => {
      this.prevStatus = snap.status;
      this.syncPollingWithStatus(snap.status);
      for (const listener of this.listeners) {
        listener(snap);
      }
    });
  }

  /**
   * Keeps a server-side watcher subscription active when Auto-Capture is enabled
   * so post-game transitions are captured even if no browser tab is open.
   */
  setServerKeepAlive(
    enabled: boolean,
    onPostGameTransition?: (phase: string) => void
  ): void {
    if (!enabled) {
      if (this.serverKeepAliveUnsub) {
        this.serverKeepAliveUnsub();
        this.serverKeepAliveUnsub = null;
      }
      return;
    }

    if (this.serverKeepAliveUnsub) {
      return;
    }

    let lastStatus: LcuConnectionStatus = this.machine.getSnapshot().status;
    this.serverKeepAliveUnsub = this.subscribe((snap) => {
      const exitedInGame =
        lastStatus === 'IN_PROGRESS_SILENT' &&
        snap.status === 'CONNECTED_IDLE' &&
        snap.gameflowPhase !== null &&
        POST_GAME_PHASES.has(snap.gameflowPhase);
      lastStatus = snap.status;
      if (exitedInGame && onPostGameTransition && snap.gameflowPhase) {
        onPostGameTransition(snap.gameflowPhase);
      }
    });
    void this.prevStatus;
  }

  subscribe(listener: SnapshotListener): () => void {
    const wasEmpty = this.listeners.size === 0;
    this.listeners.add(listener);

    // Immediately push current snapshot on subscribe
    listener(this.machine.getSnapshot());

    if (wasEmpty) {
      void this.ensureConnected();
    } else if (
      this.activeCreds &&
      this.machine.getSnapshot().status !== 'IN_PROGRESS_SILENT'
    ) {
      // Refresh state immediately for newly opened browser tab without waiting 1.5s
      void this.hydrateViaHttp(this.activeCreds).catch(() => undefined);
    }

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.teardown();
      }
    };
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private stopHttpPollLoop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private startHttpPollLoop(): void {
    if (
      this.pollTimer ||
      this.listeners.size === 0 ||
      !this.activeCreds ||
      this.machine.getSnapshot().status === 'IN_PROGRESS_SILENT'
    ) {
      return;
    }

    this.pollTimer = setInterval(() => {
      void this.runHttpPollTick();
    }, this.pollIntervalMs);
  }

  private syncPollingWithStatus(status: LcuConnectionStatus): void {
    if (status === 'IN_PROGRESS_SILENT' || status === 'DISCONNECTED') {
      // Strictly shut off 1.5s HTTP polling in Silent Mode or when disconnected
      this.stopHttpPollLoop();
      if (status === 'IN_PROGRESS_SILENT' && !this.wsOpen && this.activeCreds) {
        // If WAMP socket is unavailable while in-game, check quietly once every 30s for EndOfGame
        this.scheduleSilentPhaseCheck();
      }
      return;
    }

    if (this.activeCreds && this.listeners.size > 0) {
      this.startHttpPollLoop();
    }
  }

  private scheduleSilentPhaseCheck(): void {
    if (this.reconnectTimer || this.listeners.size === 0) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.listeners.size === 0) return;
      if (this.activeCreds) {
        void this.hydrateViaHttp(this.activeCreds).then((alive) => {
          if (!alive) {
            this.handleLostClient();
          } else if (
            this.machine.getSnapshot().status === 'IN_PROGRESS_SILENT' &&
            !this.wsOpen
          ) {
            this.openWampWebSocket(this.activeCreds!);
            this.scheduleSilentPhaseCheck();
          }
        });
      } else {
        void this.ensureConnected();
      }
    }, this.silentReconnectDelayMs);
  }

  private teardown(): void {
    this.clearReconnectTimer();
    this.stopHttpPollLoop();
    this.closeSocketOnly();
    this.activeCreds = null;
    this.connecting = false;
  }

  private closeSocketOnly(): void {
    if (this.ws) {
      this.ws.removeAllListeners();
      try {
        this.ws.close();
      } catch {
        // Ignore close error on half-open socket
      }
      this.ws = null;
    }
    this.wsOpen = false;
  }

  private scheduleReconnect(delayMs: number): void {
    this.clearReconnectTimer();
    if (this.listeners.size === 0) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensureConnected();
    }, delayMs);
  }

  private handleLostClient(): void {
    const wasSilent =
      this.machine.getSnapshot().status === 'IN_PROGRESS_SILENT';
    this.stopHttpPollLoop();
    this.closeSocketOnly();
    this.activeCreds = null;
    this.connecting = false;
    this.machine.handleDisconnected();
    this.scheduleReconnect(
      wasSilent ? this.silentReconnectDelayMs : this.reconnectDelayMs
    );
  }

  private async ensureConnected(): Promise<void> {
    if (this.listeners.size === 0 || this.connecting || this.activeCreds) {
      return;
    }

    this.connecting = true;
    try {
      const creds = await this.discoverFn();
      if (!creds || this.listeners.size === 0) {
        this.connecting = false;
        this.machine.handleDisconnected();
        this.scheduleReconnect(this.reconnectDelayMs);
        return;
      }

      this.activeCreds = creds;

      // 1. Hydrate immediately via HTTP BEFORE waiting on WebSocket handshake
      const alive = await this.hydrateViaHttp(creds);
      if (!alive || this.listeners.size === 0) {
        this.connecting = false;
        this.handleLostClient();
        return;
      }

      this.connecting = false;
      this.syncPollingWithStatus(this.machine.getSnapshot().status);

      // 2. Open WAMP 1.0 WebSocket ('wamp' subprotocol) for instant push events
      this.openWampWebSocket(creds);
    } catch {
      this.connecting = false;
      this.handleLostClient();
    }
  }

  private async hydrateViaHttp(creds: LcuCredentials): Promise<boolean> {
    try {
      const phase = await this.httpGetFn<string>(
        creds,
        '/lol-gameflow/v1/gameflow-phase',
        2_000
      );
      this.machine.handleGameflowPhase(phase);

      if (phase === 'ChampSelect') {
        const session = await this.httpGetFn<unknown>(
          creds,
          '/lol-champ-select/v1/session',
          2_000
        ).catch(() => null);
        if (session) {
          this.machine.handleChampSelectSession('Update', session);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private async runHttpPollTick(): Promise<void> {
    if (
      this.pollInFlight ||
      !this.activeCreds ||
      this.listeners.size === 0 ||
      this.machine.getSnapshot().status === 'IN_PROGRESS_SILENT'
    ) {
      return;
    }

    this.pollInFlight = true;
    try {
      const alive = await this.hydrateViaHttp(this.activeCreds);
      if (!alive) {
        this.handleLostClient();
      }
    } finally {
      this.pollInFlight = false;
    }
  }

  private openWampWebSocket(creds: LcuCredentials): void {
    if (this.ws || this.listeners.size === 0) return;

    let socket: LcuWebSocketLike;
    try {
      socket = this.createWsFn(
        `wss://127.0.0.1:${creds.port}/`,
        WAMP_SUBPROTOCOL,
        creds
      );
    } catch {
      this.ws = null;
      this.wsOpen = false;
      this.syncPollingWithStatus(this.machine.getSnapshot().status);
      return;
    }

    this.ws = socket;
    this.wsOpen = false;

    socket.on('open', () => {
      if (this.ws !== socket) return;
      this.wsOpen = true;
      try {
        socket.send(
          JSON.stringify([5, 'OnJsonApiEvent_lol-gameflow_v1_gameflow-phase'])
        );
        socket.send(
          JSON.stringify([5, 'OnJsonApiEvent_lol-champ-select_v1_session'])
        );
      } catch {
        // Handled by error/close
      }
    });

    socket.on('message', (rawBuf) => {
      try {
        const text =
          typeof rawBuf === 'string'
            ? rawBuf.trim()
            : rawBuf.toString('utf-8').trim();
        if (!text) return;
        const frame = JSON.parse(text) as unknown;
        if (!Array.isArray(frame) || frame[0] !== 8) return;

        const eventName = frame[1];
        const payload = frame[2] as
          | { eventType?: string; data?: unknown }
          | undefined;
        if (!payload) return;

        if (eventName === 'OnJsonApiEvent_lol-gameflow_v1_gameflow-phase') {
          this.machine.handleGameflowPhase(payload.data);
          if (payload.data === 'ChampSelect' && this.activeCreds) {
            void this.hydrateViaHttp(this.activeCreds);
          }
        } else if (
          eventName === 'OnJsonApiEvent_lol-champ-select_v1_session'
        ) {
          this.machine.handleChampSelectSession(
            payload.eventType ?? 'Update',
            payload.data
          );
        }
      } catch {
        // Ignore WAMP welcome [0,...] or non-event frames
      }
    });

    const onSocketClosed = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.wsOpen = false;
      if (this.listeners.size === 0 || !this.activeCreds) return;

      // Do NOT mark DISCONNECTED if HTTP loopback is still alive!
      // In Silent Mode, avoid immediate HTTP probing — schedule quiet check instead.
      if (this.machine.getSnapshot().status === 'IN_PROGRESS_SILENT') {
        this.scheduleSilentPhaseCheck();
        return;
      }

      const currentCreds = this.activeCreds;
      void this.hydrateViaHttp(currentCreds).then((alive) => {
        if (!alive && this.activeCreds === currentCreds) {
          this.handleLostClient();
        } else {
          this.syncPollingWithStatus(this.machine.getSnapshot().status);
        }
      });
    };

    socket.on('close', onSocketClosed);
    socket.on('error', () => {
      try {
        socket.close();
      } catch {
        onSocketClosed();
      }
    });
  }
}

declare global {
  var __kaynLcuWatcher: LcuWatcherService | undefined;
}

export function getLcuWatcher(): LcuWatcherService {
  if (!globalThis.__kaynLcuWatcher) {
    globalThis.__kaynLcuWatcher = new LcuWatcherService();
  }
  return globalThis.__kaynLcuWatcher;
}

import WebSocket from 'ws';
import {
  discoverLcuCredentials,
  lcuGetJson,
  lcuLoopbackAgent,
  type LcuCredentials,
} from '@/lib/lcuClient';
import type { LcuWebSocketLike } from '@/lib/lcuWatcher';

/**
 * Read-only adapter isolating all access to Riot's local client API (LCU).
 * Riot announced a new client architecture for 2027; swapping the adapter
 * allows migrating discovery/transport without touching watcher or coach logic.
 */
export interface LcuClientAdapter {
  readonly adapterName: string;
  discoverCredentials(): Promise<LcuCredentials | null>;
  getJson<T = unknown>(
    creds: LcuCredentials,
    endpointPath: string,
    timeoutMs?: number
  ): Promise<T>;
  createWebSocket(
    url: string,
    subprotocol: string,
    creds: LcuCredentials
  ): LcuWebSocketLike;
}

export const defaultLcuAdapter: LcuClientAdapter = {
  adapterName: 'lcu-loopback-v1-readonly',
  discoverCredentials: () => discoverLcuCredentials(),
  getJson: <T = unknown>(
    creds: LcuCredentials,
    endpointPath: string,
    timeoutMs = 2_500
  ) => lcuGetJson<T>(creds, endpointPath, timeoutMs),
  createWebSocket: (url, subprotocol, creds) =>
    new WebSocket(url, subprotocol, {
      agent: lcuLoopbackAgent,
      rejectUnauthorized: false,
      headers: {
        Authorization: creds.authHeader,
      },
      handshakeTimeout: 3_000,
    }) as unknown as LcuWebSocketLike,
};

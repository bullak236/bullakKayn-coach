'use client';

import { useEffect, useState } from 'react';
import type { LcuWatcherSnapshot } from '@/lib/lcuWatcher';

type LcuSnapshotListener = (snapshot: LcuWatcherSnapshot) => void;
type LcuErrorListener = () => void;

interface SharedLcuStreamState {
  source: EventSource | null;
  refCount: number;
  lastSnapshot: LcuWatcherSnapshot | null;
  listeners: Set<LcuSnapshotListener>;
  errorListeners: Set<LcuErrorListener>;
}

const DEFAULT_SNAPSHOT: LcuWatcherSnapshot = {
  status: 'DISCONNECTED',
  gameflowPhase: null,
  draft: null,
};

let sharedState: SharedLcuStreamState | null = null;

function getSharedState(): SharedLcuStreamState {
  if (!sharedState) {
    sharedState = {
      source: null,
      refCount: 0,
      lastSnapshot: null,
      listeners: new Set(),
      errorListeners: new Set(),
    };
  }
  return sharedState;
}

/**
 * Ref-counted singleton subscription over the single `/api/lcu-stream` SSE endpoint.
 * Ensures the browser never opens a second parallel EventSource to the LCU watcher.
 */
export function subscribeLcuStream(
  onSnapshot: LcuSnapshotListener,
  onError?: LcuErrorListener
): () => void {
  const state = getSharedState();
  state.listeners.add(onSnapshot);
  if (onError) {
    state.errorListeners.add(onError);
  }
  state.refCount += 1;

  if (state.lastSnapshot) {
    onSnapshot(state.lastSnapshot);
  }

  if (!state.source && typeof EventSource !== 'undefined') {
    const source = new EventSource('/api/lcu-stream');
    source.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data) as LcuWatcherSnapshot;
        state.lastSnapshot = snapshot;
        for (const listener of state.listeners) {
          listener(snapshot);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };
    source.onerror = () => {
      for (const errListener of state.errorListeners) {
        errListener();
      }
    };
    state.source = source;
  }

  return () => {
    state.listeners.delete(onSnapshot);
    if (onError) {
      state.errorListeners.delete(onError);
    }
    state.refCount = Math.max(0, state.refCount - 1);
    if (state.refCount === 0 && state.source) {
      state.source.close();
      state.source = null;
    }
  };
}

/**
 * React hook consuming the single shared read-only `/api/lcu-stream` connection.
 */
export function useLcuStream(enabled = true): LcuWatcherSnapshot {
  const [snapshot, setSnapshot] = useState<LcuWatcherSnapshot>(
    () => sharedState?.lastSnapshot ?? DEFAULT_SNAPSHOT
  );

  useEffect(() => {
    if (!enabled) return;
    return subscribeLcuStream(
      (next) => setSnapshot(next),
      () =>
        setSnapshot((prev) =>
          prev.status === 'DISCONNECTED'
            ? prev
            : { status: 'DISCONNECTED', gameflowPhase: null, draft: null }
        )
    );
  }, [enabled]);

  return snapshot;
}

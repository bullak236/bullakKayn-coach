import type { LcuWatcherSnapshot } from '@/lib/lcuWatcher';

export type WarmupLcuMode =
  | 'ACTIVE'
  | 'PAUSED_READY_CHECK'
  | 'FROZEN_CHAMP_SELECT'
  | 'FROZEN_IN_PROGRESS';

export interface WarmupLcuDirective {
  mode: WarmupLcuMode;
  shouldFreezeLoop: boolean;
  shouldPause: boolean;
  label: string;
  overlayMessage: string | null;
}

/**
 * Pure read-only policy mapping LCU snapshots to Warmup Arena pause/freeze behavior.
 * Never modifies LCU state or breaks `IN_PROGRESS_SILENT`.
 */
export function resolveWarmupLcuDirective(
  snapshot: LcuWatcherSnapshot | null
): WarmupLcuDirective {
  const phase = snapshot?.gameflowPhase ?? null;
  const status = snapshot?.status ?? 'DISCONNECTED';

  if (
    status === 'IN_PROGRESS_SILENT' ||
    phase === 'InProgress' ||
    phase === 'Reconnect'
  ) {
    return {
      mode: 'FROZEN_IN_PROGRESS',
      shouldFreezeLoop: true,
      shouldPause: true,
      label: 'En partida · Arena congelada (0% CPU)',
      overlayMessage: 'Estás en partida: la Arena se congeló automáticamente para mantener Modo Silencio.',
    };
  }

  if (status === 'CHAMP_SELECT' || phase === 'ChampSelect') {
    return {
      mode: 'FROZEN_CHAMP_SELECT',
      shouldFreezeLoop: true,
      shouldPause: true,
      label: 'Champ Select · Arena pausada',
      overlayMessage: 'Entraste a Champ Select: pasá a la pestaña Champ Select para ver tu forma, build y pathing.',
    };
  }

  if (phase === 'ReadyCheck') {
    return {
      mode: 'PAUSED_READY_CHECK',
      shouldFreezeLoop: false,
      shouldPause: true,
      label: 'Partida encontrada · Pausa',
      overlayMessage: '¡Saltó cola! La tanda se pausó para que aceptes la partida.',
    };
  }

  if (status === 'CONNECTED_IDLE' && phase === 'Matchmaking') {
    return {
      mode: 'ACTIVE',
      shouldFreezeLoop: false,
      shouldPause: false,
      label: 'En cola · auto-pausa ON',
      overlayMessage: null,
    };
  }

  if (status === 'CONNECTED_IDLE') {
    return {
      mode: 'ACTIVE',
      shouldFreezeLoop: false,
      shouldPause: false,
      label: 'LoL conectado · auto-pausa ON',
      overlayMessage: null,
    };
  }

  return {
    mode: 'ACTIVE',
    shouldFreezeLoop: false,
    shouldPause: false,
    label: 'Modo libre (LCU desconectado)',
    overlayMessage: null,
  };
}

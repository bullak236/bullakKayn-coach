import { resolvePersonalPuuid } from '@/lib/connectionVerifier';
import { defaultLcuAdapter } from '@/lib/lcuAdapter';
import { getLcuWatcher } from '@/lib/lcuWatcher';
import { getRuntimeSecret } from '@/lib/localEnvStore';
import { syncPatchData } from '@/lib/patchSync';
import type { PersonalCoachSettings } from '@/lib/personalCoachSchemas';
import {
  readPersonalCoachSettings,
  saveRawAndUpsertMatches,
} from '@/lib/personalCoachStore';
import { fetchPersonalMatchesFromLcu } from '@/lib/personalMatchIngest';
import { captureRankSnapshot } from '@/lib/rankTracker';

const RETRY_DELAYS_MS = [5_000, 15_000, 30_000] as const;

interface AutoCaptureGlobalState {
  initialized: boolean;
  activeRetryTimers: ReturnType<typeof setTimeout>[];
}

declare global {
  var __kaynAutoCaptureState: AutoCaptureGlobalState | undefined;
}

function getAutoCaptureState(): AutoCaptureGlobalState {
  if (!globalThis.__kaynAutoCaptureState) {
    globalThis.__kaynAutoCaptureState = {
      initialized: false,
      activeRetryTimers: [],
    };
  }
  return globalThis.__kaynAutoCaptureState;
}

function clearRetryTimers() {
  const state = getAutoCaptureState();
  for (const t of state.activeRetryTimers) clearTimeout(t);
  state.activeRetryTimers = [];
}

export function resetAutoCaptureStateForTests(): void {
  clearRetryTimers();
  const state = getAutoCaptureState();
  state.initialized = false;
}

async function runSingleLcuCaptureAttempt(): Promise<number> {
  const patch = await syncPatchData().catch(() => null);
  const itemsById = patch
    ? new Map(patch.items.map((it) => [it.id, it]))
    : undefined;
  const { records } = await fetchPersonalMatchesFromLcu({
    adapter: defaultLcuAdapter,
    itemsById,
  });
  if (records.length === 0) return 0;
  const summary = await saveRawAndUpsertMatches(records);
  if (summary.added > 0) {
    const apiKey = getRuntimeSecret('RIOT_API_KEY');
    if (apiKey) {
      const settings = await readPersonalCoachSettings().catch(() => null);
      if (settings?.riotIdGameName && settings.riotIdTagLine) {
        const resolved = await resolvePersonalPuuid({
          apiKey,
          gameName: settings.riotIdGameName,
          tagLine: settings.riotIdTagLine,
          region: settings.riotRegion,
        }).catch(() => ({ puuid: null }));
        if (resolved.puuid) {
          await captureRankSnapshot({
            apiKey,
            puuid: resolved.puuid,
            platform: settings.riotPlatform,
            afterMatchKey: records[0]?.match.matchKey ?? null,
          }).catch(() => undefined);
        }
      }
    }
  }
  return summary.added;
}

export function schedulePostGameCaptureRetries(): void {
  clearRetryTimers();
  const state = getAutoCaptureState();
  for (const delay of RETRY_DELAYS_MS) {
    const timer = setTimeout(() => {
      void runSingleLcuCaptureAttempt()
        .then((added) => {
          if (added > 0) {
            clearRetryTimers();
          }
        })
        .catch(() => undefined);
    }, delay);
    state.activeRetryTimers.push(timer);
  }
}

export function applyAutoCaptureServerMode(enabled: boolean): void {
  const watcher = getLcuWatcher();
  watcher.setServerKeepAlive(enabled, () => {
    schedulePostGameCaptureRetries();
  });
  if (!enabled) {
    clearRetryTimers();
  }
}

export interface AutoCaptureInitDeps {
  readSettings?: () => Promise<PersonalCoachSettings>;
  setServerKeepAlive?: (
    enabled: boolean,
    onPostGameTransition?: (phase: string) => void
  ) => void;
  runInitialSync?: () => Promise<number>;
}

export async function ensureAutoCaptureInitialized(
  deps: AutoCaptureInitDeps = {}
): Promise<void> {
  const state = getAutoCaptureState();
  if (state.initialized) return;
  state.initialized = true;

  const readSettings = deps.readSettings ?? (() => readPersonalCoachSettings());
  const settings = await readSettings();
  if (!settings.autoCaptureEnabled) {
    return;
  }

  console.info('[auto-capture] Captura automatica activa al iniciar servidor');

  if (deps.setServerKeepAlive) {
    deps.setServerKeepAlive(true, () => {
      schedulePostGameCaptureRetries();
    });
  } else {
    applyAutoCaptureServerMode(true);
  }

  const runInitialSync = deps.runInitialSync ?? runSingleLcuCaptureAttempt;
  void runInitialSync().catch(() => undefined);
}

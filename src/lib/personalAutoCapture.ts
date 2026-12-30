import { defaultLcuAdapter } from '@/lib/lcuAdapter';
import { getLcuWatcher } from '@/lib/lcuWatcher';
import { syncPatchData } from '@/lib/patchSync';
import {
  readPersonalCoachSettings,
  saveRawAndUpsertMatches,
} from '@/lib/personalCoachStore';
import { fetchPersonalMatchesFromLcu } from '@/lib/personalMatchIngest';

const RETRY_DELAYS_MS = [5_000, 15_000, 30_000] as const;

let activeRetryTimers: ReturnType<typeof setTimeout>[] = [];
let initialized = false;

function clearRetryTimers() {
  for (const t of activeRetryTimers) clearTimeout(t);
  activeRetryTimers = [];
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
  return summary.added;
}

export function schedulePostGameCaptureRetries(): void {
  clearRetryTimers();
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
    activeRetryTimers.push(timer);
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

export async function ensureAutoCaptureInitialized(): Promise<void> {
  if (initialized) return;
  initialized = true;
  const settings = await readPersonalCoachSettings();
  if (settings.autoCaptureEnabled) {
    applyAutoCaptureServerMode(true);
    void runSingleLcuCaptureAttempt().catch(() => undefined);
  }
}

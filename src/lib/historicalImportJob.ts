import path from 'node:path';
import type { ItemStaticData } from '@/engine/types';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { atomicWriteJson, readJsonSafe } from '@/lib/personalCoachRepository';
import {
  HistoricalImportJobStateSchema,
  type HistoricalImportJobState,
} from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  saveRawAndUpsertMatches,
} from '@/lib/personalCoachStore';
import {
  normalizeRiotApiPersonalMatch,
  type IngestedMatchRecord,
} from '@/lib/personalMatchIngest';
import { RiotRateLimiter } from '@/lib/riotOtpSync';

const KAYN_CHAMPION_ID = 141;

export interface HistoricalImportGlobalState {
  running: boolean;
  pauseRequested: boolean;
  activePromise: Promise<HistoricalImportJobState> | null;
}

declare global {
  var __kaynHistoricalImportState: HistoricalImportGlobalState | undefined;
}

export function getImportRuntimeState(): HistoricalImportGlobalState {
  if (!globalThis.__kaynHistoricalImportState) {
    globalThis.__kaynHistoricalImportState = {
      running: false,
      pauseRequested: false,
      activePromise: null,
    };
  }
  return globalThis.__kaynHistoricalImportState;
}

export function requestPauseHistoricalImport(): void {
  const runtime = getImportRuntimeState();
  runtime.pauseRequested = true;
}

export function getDefaultImportJobState(pageSize = 100): HistoricalImportJobState {
  return {
    schemaVersion: 1,
    status: 'IDLE',
    pageStart: 0,
    pageSize,
    totalIdsScanned: 0,
    kaynFound: 0,
    added: 0,
    merged: 0,
    skippedAlreadyRich: 0,
    exhausted: false,
    startedAt: null,
    updatedAt: null,
    lastError: null,
  };
}

function getImportJobPath(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach', 'import-job.json');
}

export async function readImportJobState(
  dataDir = resolveProjectDataDir()
): Promise<HistoricalImportJobState> {
  return readJsonSafe(
    getImportJobPath(dataDir),
    HistoricalImportJobStateSchema,
    getDefaultImportJobState()
  );
}

async function saveImportJobState(
  state: HistoricalImportJobState,
  dataDir: string
): Promise<HistoricalImportJobState> {
  const validated = HistoricalImportJobStateSchema.parse({
    ...state,
    updatedAt: new Date().toISOString(),
  });
  await atomicWriteJson(getImportJobPath(dataDir), validated);
  return validated;
}

export interface RunHistoricalImportParams {
  apiKey: string;
  puuid: string;
  region?: 'americas' | 'europe' | 'asia';
  dataDir?: string;
  pageSize?: number;
  queueId?: number | null;
  reset?: boolean;
  maxScanTotal?: number;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  fetchFn?: typeof fetch;
  rateLimiter?: RiotRateLimiter;
  shouldPause?: () => boolean;
}

export async function runHistoricalImportJob(
  params: RunHistoricalImportParams
): Promise<HistoricalImportJobState> {
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const region = params.region ?? 'americas';
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 100));
  const limiter = params.rateLimiter ?? new RiotRateLimiter();
  const fetchFn = params.fetchFn ?? fetch;
  const runtime = getImportRuntimeState();

  const shouldPause = () =>
    runtime.pauseRequested || Boolean(params.shouldPause?.());

  let state = params.reset
    ? getDefaultImportJobState(pageSize)
    : await readImportJobState(dataDir);

  if (state.status === 'COMPLETED' && !params.reset) {
    return state;
  }

  state = {
    ...state,
    status: 'RUNNING',
    pageSize,
    startedAt: state.startedAt ?? new Date().toISOString(),
    lastError: null,
  };
  state = await saveImportJobState(state, dataDir);

  const existingList = await listPersonalMatches(dataDir);
  const existingByKey = new Map(existingList.map((m) => [m.matchKey, m]));
  const batch: IngestedMatchRecord[] = [];

  const flushBatch = async () => {
    if (batch.length === 0) return;
    const summary = await saveRawAndUpsertMatches(batch, dataDir);
    state.added += summary.added;
    state.merged += summary.merged;
    for (const rec of batch) {
      existingByKey.set(rec.match.matchKey, rec.match);
    }
    batch.length = 0;
  };

  try {
    let pageScannedTotal = 0;
    while (true) {
      if (shouldPause()) {
        await flushBatch();
        state.status = 'PAUSED';
        return await saveImportJobState(state, dataDir);
      }

      if (
        params.maxScanTotal !== undefined &&
        pageScannedTotal >= params.maxScanTotal
      ) {
        await flushBatch();
        state.status = 'PAUSED';
        return await saveImportJobState(state, dataDir);
      }

      const queueParam =
        params.queueId === null ? '' : `&queue=${params.queueId ?? 420}`;
      const idsUrl = `https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
        params.puuid
      )}/ids?start=${state.pageStart}&count=${pageSize}${queueParam}`;
      const ids =
        (await limiter.requestJson<string[]>(idsUrl, params.apiKey, fetchFn)) ?? [];

      if (ids.length === 0) {
        await flushBatch();
        state.exhausted = true;
        state.status = 'COMPLETED';
        return await saveImportJobState(state, dataDir);
      }

      let processedInPage = 0;
      for (const matchId of ids) {
        if (shouldPause()) {
          await flushBatch();
          state.pageStart += processedInPage;
          state.status = 'PAUSED';
          return await saveImportJobState(state, dataDir);
        }

        if (
          params.maxScanTotal !== undefined &&
          pageScannedTotal >= params.maxScanTotal
        ) {
          await flushBatch();
          state.pageStart += processedInPage;
          state.status = 'PAUSED';
          return await saveImportJobState(state, dataDir);
        }

        processedInPage++;
        pageScannedTotal++;
        state.totalIdsScanned++;

        const existing = existingByKey.get(matchId.toUpperCase());
        const alreadyRich =
          existing &&
          existing.sources.includes('RIOT_API') &&
          existing.timeline !== null &&
          (existing.timeline.itemEvents.length > 0 ||
            existing.timeline.skillEvents.length > 0);
        if (alreadyRich) {
          state.skippedAlreadyRich++;
          continue;
        }

        const matchDetail = await limiter.requestJson<unknown>(
          `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
            matchId
          )}`,
          params.apiKey,
          fetchFn
        );
        if (!matchDetail) continue;

        const info = (matchDetail as { info?: { participants?: Array<Record<string, unknown>> } })
          ?.info;
        const hasKayn = Array.isArray(info?.participants)
          ? info.participants.some(
              (p) => p?.puuid === params.puuid && Number(p?.championId) === KAYN_CHAMPION_ID
            )
          : false;
        if (!hasKayn) continue;

        state.kaynFound++;
        const timeline = await limiter
          .requestJson<unknown>(
            `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
              matchId
            )}/timeline`,
            params.apiKey,
            fetchFn
          )
          .catch(() => null);

        const normalized = normalizeRiotApiPersonalMatch({
          match: matchDetail,
          timeline,
          trackedPuuid: params.puuid,
          itemsById: params.itemsById,
        });
        if (!normalized) continue;

        batch.push({
          match: normalized,
          rawPayload: { matchDetail, timeline },
          source: 'RIOT_API',
        });

        if (batch.length >= 5) {
          await flushBatch();
          state = await saveImportJobState(
            { ...state, pageStart: state.pageStart + processedInPage },
            dataDir
          );
          processedInPage = 0;
        }
      }

      await flushBatch();
      state.pageStart += processedInPage;
      state = await saveImportJobState(state, dataDir);

      if (ids.length < pageSize) {
        state.exhausted = true;
        state.status = 'COMPLETED';
        return await saveImportJobState(state, dataDir);
      }
    }
  } catch (err) {
    await flushBatch().catch(() => undefined);
    state.status = 'ERROR';
    state.lastError =
      err instanceof Error ? err.message : 'Error inesperado al importar historial.';
    return await saveImportJobState(state, dataDir);
  }
}

export function startHistoricalImportInBackground(
  params: RunHistoricalImportParams
): { started: boolean } {
  const runtime = getImportRuntimeState();
  if (runtime.running) {
    return { started: false };
  }
  runtime.running = true;
  runtime.pauseRequested = false;

  runtime.activePromise = runHistoricalImportJob(params)
    .finally(() => {
      runtime.running = false;
      runtime.pauseRequested = false;
      runtime.activePromise = null;
    });

  return { started: true };
}

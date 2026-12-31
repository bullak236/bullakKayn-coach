import fs from 'node:fs/promises';
import path from 'node:path';
import { evaluatePatchGuardian, type PatchGuardianReport } from '@/engine/patchGuardian';
import { loadCoachBenchmarks } from '@/lib/coachBenchmarks';
import { resolveEnvLocalPath, resolveProjectDataDir } from '@/lib/dataDir';
import { defaultLcuAdapter } from '@/lib/lcuAdapter';
import {
  computeDevKeyExpiryStatus,
  detectGeminiKeyFormat,
  getRuntimeSecret,
  type DevKeyExpiryStatus,
  type GeminiKeyFormat,
  type RiotKeyType,
} from '@/lib/localEnvStore';
import { syncPatchData } from '@/lib/patchSync';
import type { PersonalCoachSettings } from '@/lib/personalCoachSchemas';
import {
  listPersonalMatches,
  readPersonalCoachSettings,
  writePersonalCoachSettings,
} from '@/lib/personalCoachStore';
import { loadRunePlaybooks } from '@/lib/runePlaybooks';

export interface RiotConnectionTestResult {
  ok: boolean;
  expired: boolean;
  statusCode: number | null;
  accountLabel: string | null;
  region: string;
  platform: string;
  message: string;
}

export interface GeminiConnectionTestResult {
  ok: boolean;
  statusCode: number | null;
  keyFormat: GeminiKeyFormat;
  modelsCount: number | null;
  message: string;
}

export interface PuuidReResolutionResult {
  clearedOtpPuuidCache: boolean;
  resolvedAccount: {
    gameName: string;
    tagLine: string;
    region: 'americas' | 'europe' | 'asia';
    puuidResolvedAt: string;
  } | null;
  warning: string | null;
}

export async function testRiotApiConnection(params: {
  apiKey: string;
  riotKeyType: RiotKeyType;
  gameName?: string;
  tagLine?: string;
  region?: 'americas' | 'europe' | 'asia';
  platform?: string;
  fetchFn?: typeof fetch;
}): Promise<RiotConnectionTestResult> {
  const apiKey = params.apiKey.trim();
  const region = params.region ?? 'americas';
  const platform = (params.platform ?? 'la2').toLowerCase();
  const fetchFn = params.fetchFn ?? fetch;

  if (!apiKey) {
    return {
      ok: false,
      expired: false,
      statusCode: null,
      accountLabel: null,
      region,
      platform,
      message: 'No hay RIOT_API_KEY cargada.',
    };
  }

  const gameName = params.gameName?.trim() ?? '';
  const tagLine = params.tagLine?.trim() ?? '';
  const url =
    gameName && tagLine
      ? `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
      : `https://${platform}.api.riotgames.com/lol/status/v4/platform-data`;

  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'X-Riot-Token': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (res.status === 401 || res.status === 403) {
      const expiredMsg =
        params.riotKeyType === 'DEVELOPMENT'
          ? 'Riot rechazó la clave (HTTP ' +
            res.status +
            '). Recordá que una Development Key vence cada 24 h: generá una nueva y volvé a guardarla.'
          : 'Riot rechazó la clave (HTTP ' +
            res.status +
            '). Verificá que tu Personal API Key esté vigente y copiada completa.';
      return {
        ok: false,
        expired: true,
        statusCode: res.status,
        accountLabel: null,
        region,
        platform,
        message: expiredMsg,
      };
    }

    if (res.status === 404 && gameName && tagLine) {
      return {
        ok: false,
        expired: false,
        statusCode: 404,
        accountLabel: null,
        region,
        platform,
        message: `La clave responde, pero no se encontró el Riot ID ${gameName}#${tagLine} en ${region}.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        expired: false,
        statusCode: res.status,
        accountLabel: null,
        region,
        platform,
        message: `Riot API devolvió HTTP ${res.status}. Probá de nuevo en unos segundos.`,
      };
    }

    if (gameName && tagLine) {
      const body = (await res.json()) as { gameName?: string; tagLine?: string };
      const label = `${body.gameName ?? gameName}#${body.tagLine ?? tagLine}`;
      return {
        ok: true,
        expired: false,
        statusCode: 200,
        accountLabel: label,
        region,
        platform,
        message: `Conexión verificada con Riot API (${label} · ${region}).`,
      };
    }

    return {
      ok: true,
      expired: false,
      statusCode: 200,
      accountLabel: null,
      region,
      platform,
      message: `Clave válida en Riot API (${platform}). Cargá tu Riot ID para resolver tu cuenta y traer timelines.`,
    };
  } catch (err) {
    return {
      ok: false,
      expired: false,
      statusCode: null,
      accountLabel: null,
      region,
      platform,
      message:
        err instanceof Error
          ? `No se pudo conectar con Riot API: ${err.message}`
          : 'Error de red al conectar con Riot API.',
    };
  }
}

/**
 * Validates Gemini API keys (both new `AQ.` and legacy `AIza` formats) strictly
 * through the `x-goog-api-key` HTTP header — NEVER via `?key=` query string.
 */
export async function testGeminiApiConnection(params: {
  apiKey: string;
  fetchFn?: typeof fetch;
}): Promise<GeminiConnectionTestResult> {
  const apiKey = params.apiKey.trim();
  const keyFormat = detectGeminiKeyFormat(apiKey);
  const fetchFn = params.fetchFn ?? fetch;

  if (!apiKey) {
    return {
      ok: false,
      statusCode: null,
      keyFormat: 'CUSTOM',
      modelsCount: null,
      message: 'No hay GEMINI_API_KEY cargada.',
    };
  }

  try {
    const res = await fetchFn(
      'https://generativelanguage.googleapis.com/v1beta/models',
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8_000),
      }
    );

    if (res.status === 401 || res.status === 403 || res.status === 400) {
      return {
        ok: false,
        statusCode: res.status,
        keyFormat,
        modelsCount: null,
        message: `Google AI Studio rechazó la clave (HTTP ${res.status}). Revisá que esté activa y sin restricciones bloqueando este equipo.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        keyFormat,
        modelsCount: null,
        message: `Gemini API devolvió HTTP ${res.status}.`,
      };
    }

    const body = (await res.json()) as { models?: unknown[] };
    const count = Array.isArray(body.models) ? body.models.length : 0;
    return {
      ok: true,
      statusCode: 200,
      keyFormat,
      modelsCount: count,
      message: `Conexión verificada con Gemini API (formato ${keyFormat}, ${count} modelos disponibles).`,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: null,
      keyFormat,
      modelsCount: null,
      message:
        err instanceof Error
          ? `No se pudo conectar con Gemini API: ${err.message}`
          : 'Error de red al conectar con Gemini API.',
    };
  }
}

/**
 * Clears cached encrypted PUUIDs whenever `RIOT_API_KEY` changes (since Riot
 * encrypts PUUIDs per API key/application) and re-resolves the user's PUUID
 * from their Riot ID without modifying or duplicating `matches.json`.
 */
export async function handleRiotKeyChanged(params: {
  dataDir?: string;
  apiKey: string;
  gameName?: string;
  tagLine?: string;
  region?: 'americas' | 'europe' | 'asia';
  fetchFn?: typeof fetch;
}): Promise<PuuidReResolutionResult> {
  const dataDir = params.dataDir ?? resolveProjectDataDir();
  const otpCachePath = path.join(dataDir, 'cache', 'otp-puuids.json');
  const personalPuuidPath = path.join(
    dataDir,
    'personal-coach',
    'riot-puuid-cache.json'
  );

  let clearedOtpPuuidCache = false;
  for (const target of [otpCachePath, personalPuuidPath]) {
    const removed = await fs
      .unlink(target)
      .then(() => true)
      .catch(() => false);
    if (target === otpCachePath && removed) {
      clearedOtpPuuidCache = true;
    }
  }

  const gameName = params.gameName?.trim() ?? '';
  const tagLine = params.tagLine?.trim() ?? '';
  const region = params.region ?? 'americas';
  const apiKey = params.apiKey.trim();

  if (!apiKey || !gameName || !tagLine) {
    return {
      clearedOtpPuuidCache,
      resolvedAccount: null,
      warning:
        !gameName || !tagLine
          ? 'Se limpió el caché viejo de PUUIDs. Cargá tu Riot ID para resolver el nuevo PUUID.'
          : null,
    };
  }

  const fetchFn = params.fetchFn ?? fetch;
  try {
    const url = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'X-Riot-Token': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return {
        clearedOtpPuuidCache,
        resolvedAccount: null,
        warning: `No se pudo re-resolver el PUUID para ${gameName}#${tagLine} (HTTP ${res.status}).`,
      };
    }

    const account = (await res.json()) as {
      puuid?: string;
      gameName?: string;
      tagLine?: string;
    };
    if (!account.puuid) {
      return {
        clearedOtpPuuidCache,
        resolvedAccount: null,
        warning: 'La respuesta de account-v1 no incluyó puuid.',
      };
    }

    const resolvedAt = new Date().toISOString();
    await fs.mkdir(path.dirname(personalPuuidPath), { recursive: true });
    await fs.writeFile(
      personalPuuidPath,
      JSON.stringify(
        {
          puuid: account.puuid,
          gameName: account.gameName ?? gameName,
          tagLine: account.tagLine ?? tagLine,
          region,
          resolvedAt,
        },
        null,
        2
      ),
      'utf-8'
    );

    const resolvedAccount = {
      gameName: account.gameName ?? gameName,
      tagLine: account.tagLine ?? tagLine,
      region,
      puuidResolvedAt: resolvedAt,
    };
    await writePersonalCoachSettings({ resolvedRiotAccount: resolvedAccount }, dataDir);

    return {
      clearedOtpPuuidCache,
      resolvedAccount,
      warning: null,
    };
  } catch (err) {
    return {
      clearedOtpPuuidCache,
      resolvedAccount: null,
      warning:
        err instanceof Error
          ? `Error al re-resolver PUUID: ${err.message}`
          : 'Error al re-resolver PUUID.',
    };
  }
}

/**
 * Resolves the user's encrypted Riot PUUID from `data/personal-coach/riot-puuid-cache.json`
 * when it matches the configured Riot ID + region, otherwise fetches `account-v1` and persists it.
 * Never logs or returns the raw API key.
 */
export async function resolvePersonalPuuid(params: {
  apiKey: string;
  gameName: string;
  tagLine: string;
  region?: 'americas' | 'europe' | 'asia';
  dataDir?: string;
  fetchFn?: typeof fetch;
}): Promise<{ puuid: string | null; warning: string | null }> {
  const apiKey = params.apiKey.trim();
  const gameName = params.gameName.trim();
  const tagLine = params.tagLine.trim();
  const region = params.region ?? 'americas';
  const dataDir = params.dataDir ?? resolveProjectDataDir();

  if (!apiKey || !gameName || !tagLine) {
    return {
      puuid: null,
      warning: 'Falta RIOT_API_KEY o Riot ID configurado para resolver tu cuenta.',
    };
  }

  const cachePath = path.join(dataDir, 'personal-coach', 'riot-puuid-cache.json');
  try {
    const raw = await fs.readFile(cachePath, 'utf-8');
    const cached = JSON.parse(raw) as {
      puuid?: string;
      gameName?: string;
      tagLine?: string;
      region?: string;
    };
    if (
      cached.puuid &&
      cached.gameName?.toLowerCase() === gameName.toLowerCase() &&
      cached.tagLine?.toLowerCase() === tagLine.toLowerCase() &&
      cached.region === region
    ) {
      return { puuid: cached.puuid, warning: null };
    }
  } catch {
    // Cache miss; fetch from account-v1 below
  }

  const fetchFn = params.fetchFn ?? fetch;
  try {
    const url = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
      gameName
    )}/${encodeURIComponent(tagLine)}`;
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'X-Riot-Token': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      return {
        puuid: null,
        warning: `No se pudo resolver el Riot ID ${gameName}#${tagLine} (HTTP ${res.status}).`,
      };
    }

    const account = (await res.json()) as {
      puuid?: string;
      gameName?: string;
      tagLine?: string;
    };
    if (!account.puuid) {
      return { puuid: null, warning: 'account-v1 no devolvió puuid.' };
    }

    const resolvedAt = new Date().toISOString();
    await fs.mkdir(path.dirname(cachePath), { recursive: true });
    await fs.writeFile(
      cachePath,
      JSON.stringify(
        {
          puuid: account.puuid,
          gameName: account.gameName ?? gameName,
          tagLine: account.tagLine ?? tagLine,
          region,
          resolvedAt,
        },
        null,
        2
      ),
      'utf-8'
    );
    await writePersonalCoachSettings(
      {
        resolvedRiotAccount: {
          gameName: account.gameName ?? gameName,
          tagLine: account.tagLine ?? tagLine,
          region,
          puuidResolvedAt: resolvedAt,
        },
      },
      dataDir
    );

    return { puuid: account.puuid, warning: null };
  } catch (err) {
    return {
      puuid: null,
      warning:
        err instanceof Error
          ? `Error al consultar account-v1: ${err.message}`
          : 'Error al consultar account-v1.',
    };
  }
}

export interface DiagnosticsSnapshot {
  checkedAt: string;
  paths: {
    envLocalPath: string;
    envLocalExists: boolean;
    dataDir: string;
    insideStandalone: boolean;
  };
  lcu: {
    status: 'OK' | 'WARN';
    message: string;
    port: number | null;
  };
  history: {
    totalMatches: number;
    lcuMatches: number;
    riotApiMatches: number;
    withTimelineCount: number;
    lastMatchAt: string | null;
  };
  riotApi: {
    configured: boolean;
    keyType: RiotKeyType;
    expiryStatus: DevKeyExpiryStatus;
    resolvedAccount: PersonalCoachSettings['resolvedRiotAccount'];
  };
  geminiApi: {
    configured: boolean;
    keyFormat: GeminiKeyFormat | null;
  };
  autoCapture: {
    enabled: boolean;
  };
  patch: {
    patchVersion: string | null;
    dataFreshness: string | null;
    championCount: number;
    itemCount: number;
    guardian: PatchGuardianReport | null;
  };
  backup: {
    lastBackupAt: string | null;
  };
}

export async function buildDiagnosticsSnapshot(
  dataDir = resolveProjectDataDir(),
  envPath = resolveEnvLocalPath()
): Promise<DiagnosticsSnapshot> {
  const [settings, matches, patch, playbooks, benchmarks, lcuCreds, envExists] =
    await Promise.all([
      readPersonalCoachSettings(dataDir),
      listPersonalMatches(dataDir),
      syncPatchData().catch(() => null),
      loadRunePlaybooks(dataDir).catch(() => null),
      loadCoachBenchmarks(dataDir).catch(() => null),
      defaultLcuAdapter.discoverCredentials().catch(() => null),
      fs
        .stat(envPath)
        .then(() => true)
        .catch(() => false),
    ]);

  const riotKey = getRuntimeSecret('RIOT_API_KEY', envPath);
  const geminiKey = getRuntimeSecret('GEMINI_API_KEY', envPath);
  const normalizedEnvPath = envPath.replace(/\\/g, '/').toLowerCase();
  const normalizedDataDir = dataDir.replace(/\\/g, '/').toLowerCase();
  const insideStandalone =
    normalizedEnvPath.includes('/.next/standalone/') ||
    normalizedDataDir.includes('/.next/standalone/');

  const guardian =
    patch && playbooks && benchmarks
      ? evaluatePatchGuardian({
          currentPatch: patch.meta.patchVersion,
          playbooks,
          clearGuideSeason: 'Temporada 26',
          clearGuideVerifiedPatch: patch.meta.patchVersion,
          benchmarksVerifiedPatch: benchmarks.verifiedPatch,
        })
      : null;

  const latestMatch = matches[0] ?? null;

  return {
    checkedAt: new Date().toISOString(),
    paths: {
      envLocalPath: envPath,
      envLocalExists: envExists,
      dataDir,
      insideStandalone,
    },
    lcu: lcuCreds
      ? {
          status: 'OK',
          message: `Cliente detectado en 127.0.0.1:${lcuCreds.port} (solo lectura).`,
          port: lcuCreds.port,
        }
      : {
          status: 'WARN',
          message: 'Cliente de LoL cerrado o lockfile no detectado.',
          port: null,
        },
    history: {
      totalMatches: matches.length,
      lcuMatches: matches.filter((m) => m.sources.includes('LCU')).length,
      riotApiMatches: matches.filter((m) => m.sources.includes('RIOT_API')).length,
      withTimelineCount: matches.filter((m) => m.timeline !== null).length,
      lastMatchAt: latestMatch?.gameCreation
        ? new Date(latestMatch.gameCreation).toISOString()
        : null,
    },
    riotApi: {
      configured: Boolean(riotKey),
      keyType: settings.riotKeyType,
      expiryStatus: computeDevKeyExpiryStatus(
        settings.riotKeyType,
        settings.riotKeySavedAt
      ),
      resolvedAccount: settings.resolvedRiotAccount,
    },
    geminiApi: {
      configured: Boolean(geminiKey),
      keyFormat: geminiKey ? detectGeminiKeyFormat(geminiKey) : null,
    },
    autoCapture: {
      enabled: settings.autoCaptureEnabled,
    },
    patch: {
      patchVersion: patch?.meta.patchVersion ?? null,
      dataFreshness: patch?.meta.dataFreshness ?? null,
      championCount: patch?.champions.length ?? 0,
      itemCount: patch?.items.length ?? 0,
      guardian,
    },
    backup: {
      lastBackupAt: settings.lastBackupAt,
    },
  };
}

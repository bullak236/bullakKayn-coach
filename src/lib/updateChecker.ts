import pkg from '../../package.json';

export const APP_VERSION: string = pkg.version;

const GITHUB_RELEASES_API_URL =
  'https://api.github.com/repos/bullak236/bullakKayn-coach/releases/latest';
const GITHUB_RELEASES_HTML_URL =
  'https://github.com/bullak236/bullakKayn-coach/releases';
const CACHE_TTL_MS = 60 * 60 * 1_000; // 60 minutes

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
}

interface CachedUpdateEntry {
  expiresAtMs: number;
  currentVersion: string;
  result: UpdateCheckResult;
}

declare global {
  var __bullakUpdateCheckCache: CachedUpdateEntry | undefined;
}

export function clearUpdateCheckCache(): void {
  globalThis.__bullakUpdateCheckCache = undefined;
}

export function normalizeSemverString(raw: string): string | null {
  const cleaned = raw.trim().replace(/^[vV]/, '').split(/[-+]/)[0] ?? '';
  if (!/^\d+\.\d+\.\d+$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const normA = normalizeSemverString(a);
  const normB = normalizeSemverString(b);
  if (!normA || !normB) return 0;

  const partsA = normA.split('.').map(Number);
  const partsB = normB.split('.').map(Number);

  for (let i = 0; i < 3; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

export interface CheckUpdateOptions {
  currentVersion?: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
}

export async function checkGitHubReleaseUpdate(
  options: CheckUpdateOptions = {}
): Promise<UpdateCheckResult> {
  const currentVersion =
    normalizeSemverString(options.currentVersion ?? APP_VERSION) ?? APP_VERSION;
  const now = options.nowMs ?? Date.now();

  const cached = globalThis.__bullakUpdateCheckCache;
  if (
    cached &&
    cached.currentVersion === currentVersion &&
    now < cached.expiresAtMs
  ) {
    return cached.result;
  }

  const fallback: UpdateCheckResult = {
    currentVersion,
    latestVersion: currentVersion,
    updateAvailable: false,
    releaseUrl: GITHUB_RELEASES_HTML_URL,
  };

  const fetchFn = options.fetchFn ?? fetch;

  try {
    const res = await fetchFn(GITHUB_RELEASES_API_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `BullakKayn-Coach/${currentVersion}`,
      },
      signal: AbortSignal.timeout(3_000),
    });

    if (!res.ok) {
      globalThis.__bullakUpdateCheckCache = {
        currentVersion,
        expiresAtMs: now + CACHE_TTL_MS,
        result: fallback,
      };
      return fallback;
    }

    const payload = (await res.json()) as {
      tag_name?: unknown;
      html_url?: unknown;
    };

    const rawTag =
      typeof payload.tag_name === 'string' ? payload.tag_name : '';
    const latestClean = normalizeSemverString(rawTag);
    if (!latestClean) {
      globalThis.__bullakUpdateCheckCache = {
        currentVersion,
        expiresAtMs: now + CACHE_TTL_MS,
        result: fallback,
      };
      return fallback;
    }

    const updateAvailable = compareSemver(latestClean, currentVersion) > 0;
    const releaseUrl =
      typeof payload.html_url === 'string' &&
      payload.html_url.startsWith('https://github.com/')
        ? payload.html_url
        : GITHUB_RELEASES_HTML_URL;

    const computed: UpdateCheckResult = {
      currentVersion,
      latestVersion: latestClean,
      updateAvailable,
      releaseUrl,
    };

    globalThis.__bullakUpdateCheckCache = {
      currentVersion,
      expiresAtMs: now + CACHE_TTL_MS,
      result: computed,
    };

    return computed;
  } catch {
    globalThis.__bullakUpdateCheckCache = {
      currentVersion,
      expiresAtMs: now + CACHE_TTL_MS,
      result: fallback,
    };
    return fallback;
  }
}

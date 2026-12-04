import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkGitHubReleaseUpdate,
  clearUpdateCheckCache,
  compareSemver,
} from '@/lib/updateChecker';

describe('updateChecker & semver comparison', () => {
  beforeEach(() => {
    clearUpdateCheckCache();
  });

  it('compares semver strings numerically including v-prefixes and multi-digit minors/patches', () => {
    expect(compareSemver('1.2.0', '1.2.1')).toBe(-1);
    expect(compareSemver('1.2.1', '1.2.0')).toBe(1);
    expect(compareSemver('1.2.0', '1.10.0')).toBe(-1);
    expect(compareSemver('1.10.0', '1.2.0')).toBe(1);
    expect(compareSemver('v1.3.0', '1.2.0')).toBe(1);
    expect(compareSemver('1.2.0', 'v1.2.0')).toBe(0);
  });

  it('detects available GitHub release updates and caches result for 60 minutes', async () => {
    let networkCalls = 0;
    const fakeFetch: typeof fetch = async () => {
      networkCalls++;
      return new Response(
        JSON.stringify({
          tag_name: 'v1.3.0',
          html_url: 'https://github.com/bullak236/bullakKayn-coach/releases/tag/v1.3.0',
        }),
        { status: 200 }
      );
    };

    const first = await checkGitHubReleaseUpdate({
      currentVersion: '1.2.0',
      fetchFn: fakeFetch,
      nowMs: 1_000,
    });

    expect(first).toEqual({
      currentVersion: '1.2.0',
      latestVersion: '1.3.0',
      updateAvailable: true,
      releaseUrl: 'https://github.com/bullak236/bullakKayn-coach/releases/tag/v1.3.0',
    });
    expect(networkCalls).toBe(1);

    // Within 60-minute cache window -> zero extra fetch calls
    const second = await checkGitHubReleaseUpdate({
      currentVersion: '1.2.0',
      fetchFn: fakeFetch,
      nowMs: 1_000 + 30 * 60 * 1_000,
    });
    expect(second.updateAvailable).toBe(true);
    expect(networkCalls).toBe(1);
  });

  it('returns clean updateAvailable=false on 404 (no releases yet) or network failure without throwing', async () => {
    const notFound = await checkGitHubReleaseUpdate({
      currentVersion: '1.2.0',
      fetchFn: async () => new Response('Not Found', { status: 404 }),
    });
    expect(notFound.updateAvailable).toBe(false);
    expect(notFound.currentVersion).toBe('1.2.0');

    clearUpdateCheckCache();

    const offline = await checkGitHubReleaseUpdate({
      currentVersion: '1.2.0',
      fetchFn: async () => {
        throw new Error('getaddrinfo ENOTFOUND api.github.com');
      },
    });
    expect(offline.updateAvailable).toBe(false);
    expect(offline.currentVersion).toBe('1.2.0');
  });
});

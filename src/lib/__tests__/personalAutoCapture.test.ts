import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureAutoCaptureInitialized,
  resetAutoCaptureStateForTests,
} from '@/lib/personalAutoCapture';
import { register } from '@/instrumentation';

describe('personalAutoCapture & server instrumentation bootstrap', () => {
  const prevRuntime = process.env.NEXT_RUNTIME;

  afterEach(() => {
    resetAutoCaptureStateForTests();
    vi.restoreAllMocks();
    if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = prevRuntime;
  });

  it('initializes keep-alive and initial sync once when autoCaptureEnabled is true (idempotent)', async () => {
    const readSettings = vi.fn().mockResolvedValue({
      schemaVersion: 1,
      autoCaptureEnabled: true,
      tiltAlertEnabled: true,
      tiltLossStreakThreshold: 3,
      riotIdGameName: '',
      riotIdTagLine: '',
      riotPlatform: 'la2',
      riotRegion: 'americas',
      maxRiotScanMatches: 100,
    });
    const setKeepAlive = vi.fn();
    const initialSync = vi.fn().mockResolvedValue(0);

    await ensureAutoCaptureInitialized({
      readSettings,
      setServerKeepAlive: setKeepAlive,
      runInitialSync: initialSync,
    });
    await ensureAutoCaptureInitialized({
      readSettings,
      setServerKeepAlive: setKeepAlive,
      runInitialSync: initialSync,
    });

    expect(readSettings).toHaveBeenCalledTimes(1);
    expect(setKeepAlive).toHaveBeenCalledTimes(1);
    expect(setKeepAlive).toHaveBeenCalledWith(true, expect.any(Function));
    expect(initialSync).toHaveBeenCalledTimes(1);
  });

  it('does NOT activate keep-alive or initial sync when autoCaptureEnabled is false', async () => {
    const readSettings = vi.fn().mockResolvedValue({
      schemaVersion: 1,
      autoCaptureEnabled: false,
      tiltAlertEnabled: true,
      tiltLossStreakThreshold: 3,
      riotIdGameName: '',
      riotIdTagLine: '',
      riotPlatform: 'la2',
      riotRegion: 'americas',
      maxRiotScanMatches: 100,
    });
    const setKeepAlive = vi.fn();
    const initialSync = vi.fn().mockResolvedValue(0);

    await ensureAutoCaptureInitialized({
      readSettings,
      setServerKeepAlive: setKeepAlive,
      runInitialSync: initialSync,
    });

    expect(readSettings).toHaveBeenCalledTimes(1);
    expect(setKeepAlive).not.toHaveBeenCalled();
    expect(initialSync).not.toHaveBeenCalled();
  });

  it('calls ensureAutoCaptureInitialized from instrumentation register() on nodejs runtime and skips edge', async () => {
    process.env.NEXT_RUNTIME = 'edge';
    await register();
    expect(
      (globalThis as { __kaynAutoCaptureState?: { initialized?: boolean } })
        .__kaynAutoCaptureState?.initialized
    ).toBeFalsy();

    resetAutoCaptureStateForTests();
    process.env.NEXT_RUNTIME = 'nodejs';
    await register();
    expect(
      (globalThis as { __kaynAutoCaptureState?: { initialized?: boolean } })
        .__kaynAutoCaptureState?.initialized
    ).toBe(true);
  });
});

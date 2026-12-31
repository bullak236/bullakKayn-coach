import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  computeDevKeyExpiryStatus,
  deleteLocalEnvSecret,
  detectGeminiKeyFormat,
  getRuntimeSecret,
  hashSecretFingerprint,
  parseEnvFile,
  setLocalEnvSecret,
} from '@/lib/localEnvStore';
import { resolveEnvLocalPath, resolveProjectRootDir } from '@/lib/dataDir';

describe('localEnvStore & standalone .env.local resolution', () => {
  let tempRoot: string;
  let envFile: string;
  const prevEnvFile = process.env.KAYN_ENV_FILE;
  const prevProjectRoot = process.env.KAYN_PROJECT_ROOT;
  const prevDataDir = process.env.KAYN_DATA_DIR;
  const prevRiot = process.env.RIOT_API_KEY;
  const prevGemini = process.env.GEMINI_API_KEY;

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-env-store-'));
    envFile = path.join(tempRoot, '.env.local');
    process.env.KAYN_ENV_FILE = envFile;
    delete process.env.RIOT_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(async () => {
    if (prevEnvFile === undefined) delete process.env.KAYN_ENV_FILE;
    else process.env.KAYN_ENV_FILE = prevEnvFile;
    if (prevProjectRoot === undefined) delete process.env.KAYN_PROJECT_ROOT;
    else process.env.KAYN_PROJECT_ROOT = prevProjectRoot;
    if (prevDataDir === undefined) delete process.env.KAYN_DATA_DIR;
    else process.env.KAYN_DATA_DIR = prevDataDir;
    if (prevRiot === undefined) delete process.env.RIOT_API_KEY;
    else process.env.RIOT_API_KEY = prevRiot;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('resolves project root and .env.local outside .next/standalone', () => {
    delete process.env.KAYN_ENV_FILE;
    delete process.env.KAYN_PROJECT_ROOT;
    process.env.KAYN_DATA_DIR = path.join(tempRoot, 'data');

    expect(resolveProjectRootDir()).toBe(tempRoot);
    expect(resolveEnvLocalPath()).toBe(path.join(tempRoot, '.env.local'));
  });

  it('writes, reads live, preserves other variables, and deletes RIOT_API_KEY and AQ./AIza GEMINI_API_KEY atomically', async () => {
    await fs.writeFile(
      envFile,
      '# Comentario local\nCUSTOM_FLAG=hello\n',
      'utf-8'
    );

    await setLocalEnvSecret('RIOT_API_KEY', 'TEST-RIOT-SYNTHETIC-001', envFile);
    await setLocalEnvSecret('GEMINI_API_KEY', 'TEST-AQ-OPAQUE-KEY-002', envFile);

    const raw = await fs.readFile(envFile, 'utf-8');
    expect(raw).toContain('# Comentario local');
    expect(raw).toContain('CUSTOM_FLAG=hello');

    const parsed = parseEnvFile(raw);
    expect(parsed.RIOT_API_KEY).toBe('TEST-RIOT-SYNTHETIC-001');
    expect(parsed.GEMINI_API_KEY).toBe('TEST-AQ-OPAQUE-KEY-002');

    // Live reload without restart
    expect(getRuntimeSecret('RIOT_API_KEY', envFile)).toBe('TEST-RIOT-SYNTHETIC-001');
    expect(getRuntimeSecret('GEMINI_API_KEY', envFile)).toBe('TEST-AQ-OPAQUE-KEY-002');

    // Delete cleanly removes from both file and process.env
    await deleteLocalEnvSecret('GEMINI_API_KEY', envFile);
    expect(getRuntimeSecret('GEMINI_API_KEY', envFile)).toBe('');
    const afterDelete = await fs.readFile(envFile, 'utf-8');
    expect(afterDelete).not.toContain('GEMINI_API_KEY');
    expect(afterDelete).toContain('RIOT_API_KEY=');
  });

  it('recognizes AQ., AIza and custom opaque Gemini key formats and hashes non-reversibly', () => {
    expect(detectGeminiKeyFormat('AQ.sampleformatvalue')).toBe('AQ');
    expect(detectGeminiKeyFormat('AIzasampleformatvalue')).toBe('AIza');
    expect(detectGeminiKeyFormat('opaque-custom-token')).toBe('CUSTOM');

    const fp1 = hashSecretFingerprint('sample-secret-a');
    const fp2 = hashSecretFingerprint('sample-secret-b');
    expect(fp1).not.toBe(fp2);
    expect(fp1).not.toContain('sample-secret-a');
  });

  it('computes 24h expiry warnings ONLY for DEVELOPMENT keys, never PERSONAL', () => {
    const now = Date.parse('2026-12-30T23:00:00.000Z');
    const personal = computeDevKeyExpiryStatus(
      'PERSONAL',
      '2026-12-01T00:00:00.000Z',
      now
    );
    expect(personal.isExpired).toBe(false);
    expect(personal.showWarning).toBe(false);

    const freshDev = computeDevKeyExpiryStatus(
      'DEVELOPMENT',
      '2026-12-30T20:00:00.000Z',
      now
    );
    expect(freshDev.isExpired).toBe(false);
    expect(freshDev.showWarning).toBe(true);
    expect(freshDev.hoursRemaining).toBeCloseTo(21, 1);

    const expiredDev = computeDevKeyExpiryStatus(
      'DEVELOPMENT',
      '2026-12-29T20:00:00.000Z',
      now
    );
    expect(expiredDev.isExpired).toBe(true);
    expect(expiredDev.hoursRemaining).toBe(0);
  });
});

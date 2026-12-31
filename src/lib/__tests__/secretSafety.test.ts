import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SECRET_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'Riot API Key (RGAPI-)', regex: /RGAPI-[0-9a-fA-F-]{20,}/ },
  { label: 'Legacy Google AI Key (AIza)', regex: /AIza[0-9A-Za-z_-]{30,}/ },
  { label: 'Google AI Studio Key (AQ.)', regex: /AQ\.[0-9A-Za-z_-]{20,}/ },
];

const FORBIDDEN_TRACKED_PATH_PATTERNS: ReadonlyArray<RegExp> = [
  /^\.env($|\.)/,
  /^data\/cache\//,
  /^data\/lcu-config\.json$/,
  /^data\/personal-coach\//,
  /captured-lcu-sample\.json$/,
  /^corpus-worker\//,
];

describe('repository secret safety gate', () => {
  it('enforces .gitignore exclusions for local env files, personal data, caches and raw captures', async () => {
    const gitignore = await fs.readFile(path.resolve('.gitignore'), 'utf-8');
    const requiredRules = [
      '.env',
      '.env.local',
      '.env.*.local',
      'data/cache/',
      'data/lcu-config.json',
      'data/personal-coach/',
      'captured-lcu-sample.json',
      'corpus-worker/',
    ];
    for (const rule of requiredRules) {
      expect(gitignore, `Missing .gitignore rule: ${rule}`).toContain(rule);
    }
  });

  it('guarantees zero tracked secret keys (RGAPI-, AIza, AQ.) or sensitive local paths in git ls-files', async () => {
    const trackedRaw = execFileSync('git', ['ls-files'], {
      encoding: 'utf-8',
    });
    const trackedFiles = trackedRaw
      .split(/\r?\n/)
      .map((f) => f.trim())
      .filter(Boolean);

    for (const relPath of trackedFiles) {
      if (relPath === '.env.example') continue;
      for (const pattern of FORBIDDEN_TRACKED_PATH_PATTERNS) {
        expect(
          pattern.test(relPath),
          `Forbidden sensitive path tracked by git: ${relPath}`
        ).toBe(false);
      }

      if (/\.(png|ico|woff2|jpg|jpeg|webp)$/i.test(relPath)) continue;
      const content = await fs.readFile(path.resolve(relPath), 'utf-8');
      for (const { label, regex } of SECRET_PATTERNS) {
        expect(
          regex.test(content),
          `Potential secret detected (${label}) in tracked file: ${relPath}`
        ).toBe(false);
      }
    }
  });
});

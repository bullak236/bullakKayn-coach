import path from 'node:path';

/**
 * Resolves the root `data/` directory reliably both in standard execution
 * and inside `.next/standalone/server.js` (which calls `process.chdir(__dirname)`).
 */
export function resolveProjectDataDir(): string {
  const envDir = process.env.KAYN_DATA_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }

  const cwd = process.cwd();
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
  if (normalized.endsWith('/.next/standalone')) {
    return path.resolve(cwd, '..', '..', 'data');
  }

  return path.join(cwd, 'data');
}

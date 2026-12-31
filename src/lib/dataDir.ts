import path from 'node:path';

/**
 * Resolves the real project root directory reliably both in standard execution
 * and inside `.next/standalone/server.js` (which calls `process.chdir(__dirname)`).
 */
export function resolveProjectRootDir(): string {
  const explicitRoot = process.env.KAYN_PROJECT_ROOT?.trim();
  if (explicitRoot) {
    return path.resolve(explicitRoot);
  }

  const envDataDir = process.env.KAYN_DATA_DIR?.trim();
  if (envDataDir) {
    const resolved = path.resolve(envDataDir);
    const base = path.basename(resolved).toLowerCase();
    if (base === 'data') {
      return path.dirname(resolved);
    }
    return resolved;
  }

  const cwd = process.cwd();
  const normalized = cwd.replace(/\\/g, '/').replace(/\/+$/, '');
  if (normalized.endsWith('/.next/standalone')) {
    return path.resolve(cwd, '..', '..');
  }

  return cwd;
}

/**
 * Resolves the root `data/` directory reliably both in standard execution
 * and inside `.next/standalone/server.js`.
 */
export function resolveProjectDataDir(): string {
  const envDir = process.env.KAYN_DATA_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }

  return path.join(resolveProjectRootDir(), 'data');
}

/**
 * Resolves the project root `.env.local` file without ever placing secrets
 * inside `.next/standalone/`.
 */
export function resolveEnvLocalPath(): string {
  const overrideFile = process.env.KAYN_ENV_FILE?.trim();
  if (overrideFile) {
    return path.resolve(overrideFile);
  }

  return path.join(resolveProjectRootDir(), '.env.local');
}

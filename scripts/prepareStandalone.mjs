import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const standaloneDir = path.join(root, '.next', 'standalone');

async function copyDirectoryIfPresent(src, dest) {
  try {
    await fs.access(src);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(src, dest, { recursive: true, force: true });
  } catch {
    // Optional asset folder does not exist; skip safely
  }
}

await copyDirectoryIfPresent(
  path.join(root, '.next', 'static'),
  path.join(standaloneDir, '.next', 'static')
);

await copyDirectoryIfPresent(
  path.join(root, 'public'),
  path.join(standaloneDir, 'public')
);

console.log('[prepareStandalone] Static and public assets copied into .next/standalone/');

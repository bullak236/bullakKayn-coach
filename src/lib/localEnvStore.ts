import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { resolveEnvLocalPath } from '@/lib/dataDir';

export type ManagedSecretKey = 'RIOT_API_KEY' | 'GEMINI_API_KEY' | 'GEMINI_MODEL';
export type RiotKeyType = 'PERSONAL' | 'DEVELOPMENT';
export type GeminiKeyFormat = 'AQ' | 'AIza' | 'CUSTOM';

export interface DevKeyExpiryStatus {
  isExpired: boolean;
  showWarning: boolean;
  hoursRemaining: number | null;
  message: string | null;
}

const DEV_KEY_LIFETIME_MS = 24 * 60 * 60 * 1000;

export function parseEnvFile(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) result[key] = value;
  }
  return result;
}

export function readLocalEnvFileSync(
  envPath = resolveEnvLocalPath()
): Record<string, string> {
  try {
    const raw = fs.readFileSync(envPath, 'utf-8');
    return parseEnvFile(raw);
  } catch {
    return {};
  }
}

export async function readLocalEnvFile(
  envPath = resolveEnvLocalPath()
): Promise<Record<string, string>> {
  try {
    const raw = await fsp.readFile(envPath, 'utf-8');
    return parseEnvFile(raw);
  } catch {
    return {};
  }
}

/**
 * Loads `.env.local` from the real project root into `process.env` at server boot
 * (without copying secrets into `.next/standalone/`).
 */
export function hydrateProcessEnvFromLocalFile(
  envPath = resolveEnvLocalPath()
): void {
  const parsed = readLocalEnvFileSync(envPath);
  for (const [key, value] of Object.entries(parsed)) {
    if (value && !process.env[key]?.trim()) {
      process.env[key] = value;
    }
  }
}

/**
 * Reads a secret dynamically from the real root `.env.local` first so updates
 * made in the Connections screen take effect immediately without rebuilding or restarting.
 */
export function getRuntimeSecret(
  key: ManagedSecretKey,
  envPath = resolveEnvLocalPath()
): string {
  const fromFile = readLocalEnvFileSync(envPath)[key]?.trim();
  if (fromFile) {
    process.env[key] = fromFile;
    return fromFile;
  }
  return (process.env[key] ?? '').trim();
}

function serializeEnvValue(value: string): string {
  const trimmed = value.trim();
  if (/[\s#"']/.test(trimmed)) {
    return `"${trimmed.replace(/"/g, '\\"')}"`;
  }
  return trimmed;
}

async function atomicWriteText(filePath: string, content: string): Promise<void> {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmpPath, content, 'utf-8');
  await fsp.rename(tmpPath, filePath);
}

/**
 * Atomically sets or updates a single key in the root `.env.local`, preserving
 * all unrelated lines and comments, and updates `process.env` immediately.
 */
export async function setLocalEnvSecret(
  key: ManagedSecretKey,
  value: string,
  envPath = resolveEnvLocalPath()
): Promise<void> {
  const trimmed = value.trim();
  if (!trimmed) {
    await deleteLocalEnvSecret(key, envPath);
    return;
  }

  let existingRaw = '';
  try {
    existingRaw = await fsp.readFile(envPath, 'utf-8');
  } catch {
    existingRaw = '';
  }

  const lines = existingRaw ? existingRaw.split(/\r?\n/) : [];
  const nextLine = `${key}=${serializeEnvValue(trimmed)}`;
  let replaced = false;

  const updatedLines = lines.map((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return rawLine;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) return rawLine;
    const k = line.slice(0, eqIdx).trim();
    if (k === key) {
      replaced = true;
      return nextLine;
    }
    return rawLine;
  });

  if (!replaced) {
    if (updatedLines.length > 0 && updatedLines[updatedLines.length - 1] !== '') {
      updatedLines.push('');
    }
    updatedLines.push(nextLine);
  }

  const finalContent = `${updatedLines.join('\n').replace(/\n+$/, '')}\n`;
  await atomicWriteText(envPath, finalContent);
  process.env[key] = trimmed;
}

export async function deleteLocalEnvSecret(
  key: ManagedSecretKey,
  envPath = resolveEnvLocalPath()
): Promise<void> {
  let existingRaw = '';
  try {
    existingRaw = await fsp.readFile(envPath, 'utf-8');
  } catch {
    delete process.env[key];
    return;
  }

  const keptLines = existingRaw.split(/\r?\n/).filter((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return true;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) return true;
    return line.slice(0, eqIdx).trim() !== key;
  });

  const finalContent = keptLines.length
    ? `${keptLines.join('\n').replace(/\n+$/, '')}\n`
    : '';
  await atomicWriteText(envPath, finalContent);
  delete process.env[key];
}

/**
 * Accepts both new Google AI Studio `AQ.` keys and legacy `AIza` keys as opaque strings.
 */
export function detectGeminiKeyFormat(rawKey: string): GeminiKeyFormat {
  const key = rawKey.trim();
  if (key.startsWith('AQ.')) return 'AQ';
  if (key.startsWith('AIza')) return 'AIza';
  return 'CUSTOM';
}

export function hashSecretFingerprint(rawKey: string): string {
  return crypto
    .createHash('sha256')
    .update(rawKey.trim())
    .digest('hex')
    .slice(0, 12);
}

export function computeDevKeyExpiryStatus(
  keyType: RiotKeyType,
  savedAtIso: string | null,
  nowMs = Date.now()
): DevKeyExpiryStatus {
  if (keyType !== 'DEVELOPMENT') {
    return {
      isExpired: false,
      showWarning: false,
      hoursRemaining: null,
      message: null,
    };
  }

  if (!savedAtIso) {
    return {
      isExpired: false,
      showWarning: true,
      hoursRemaining: null,
      message: 'Development Key: vence cada 24 h. Revisá su vigencia en el portal de Riot.',
    };
  }

  const savedMs = Date.parse(savedAtIso);
  if (!Number.isFinite(savedMs)) {
    return {
      isExpired: false,
      showWarning: true,
      hoursRemaining: null,
      message: 'Development Key: vence cada 24 h.',
    };
  }

  const remainingMs = DEV_KEY_LIFETIME_MS - (nowMs - savedMs);
  if (remainingMs <= 0) {
    return {
      isExpired: true,
      showWarning: true,
      hoursRemaining: 0,
      message:
        'Tu Development API Key venció (dura 24 h). Generá una nueva en developer.riotgames.com y pegala acá.',
    };
  }

  const hoursRemaining = Math.round((remainingMs / (60 * 60 * 1000)) * 10) / 10;
  return {
    isExpired: false,
    showWarning: true,
    hoursRemaining,
    message: `Development Key activa · vence en aprox. ${hoursRemaining} h (dura 24 h).`,
  };
}

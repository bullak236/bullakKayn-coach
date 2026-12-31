import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import https from 'node:https';
import path from 'node:path';
import { promisify } from 'node:util';
import { resolveProjectDataDir } from '@/lib/dataDir';

const execFileAsync = promisify(execFile);

export interface LcuCredentials {
  pid: number;
  port: number;
  password: string;
  protocol: 'https';
  authHeader: string;
}

export interface LeagueUxProcessInfo {
  executablePath?: string | null;
  commandLine?: string | null;
}

const STANDARD_DRIVE_LETTERS: readonly string[] = ['C', 'D', 'E', 'F'];

export const DEFAULT_LOL_CANDIDATE_DIRS: readonly string[] =
  STANDARD_DRIVE_LETTERS.map((drive) =>
    path.win32.join(`${drive}:`, 'Riot Games', 'League of Legends')
  );

function getProgramDataRoot(): string {
  const envKey = ['PROGRAM', 'DATA'].join('');
  return process.env[envKey] ?? ['C:', 'ProgramData'].join(path.sep);
}

function getDefaultProductSettingsYamlPath(): string {
  return path.join(
    getProgramDataRoot(),
    'Riot Games',
    'Metadata',
    'league_of_legends.live',
    'league_of_legends.live.product_settings.yaml'
  );
}

function getDefaultRiotInstallsJsonPath(): string {
  return path.join(
    getProgramDataRoot(),
    'Riot Games',
    'RiotClientInstalls.json'
  );
}

// Dedicated loopback-only HTTPS agent accepting Riot's local self-signed cert (never global!)
export const lcuLoopbackAgent = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
});

export function parseLockfileContent(raw: string): LcuCredentials | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  if (parts.length !== 5) return null;

  const pid = Number(parts[1]);
  const port = Number(parts[2]);
  const password = parts[3] ?? '';
  const protocol = parts[4];

  if (
    !Number.isInteger(pid) ||
    pid <= 0 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !password ||
    protocol !== 'https'
  ) {
    return null;
  }

  return {
    pid,
    port,
    password,
    protocol: 'https',
    authHeader: `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`,
  };
}

export function parseRiotProductSettingsYaml(rawYaml: string): string | null {
  if (!rawYaml.trim()) return null;
  const match =
    /^\s*product_install_full_path:\s*"?([^"\r\n]+)"?\s*$/m.exec(rawYaml);
  const rawPath = match?.[1]?.trim();
  if (!rawPath) return null;
  return normalizeDirPath(rawPath);
}

export function parseRiotClientInstallsJson(rawJson: string): string[] {
  if (!rawJson.trim()) return [];
  try {
    const parsed = JSON.parse(rawJson) as {
      associated_client?: Record<string, unknown>;
    };
    if (!parsed || typeof parsed.associated_client !== 'object') {
      return [];
    }
    const results: string[] = [];
    for (const key of Object.keys(parsed.associated_client)) {
      const lower = key.toLowerCase();
      if (
        lower.includes('league of legends') &&
        !lower.includes('teamfight tactics')
      ) {
        const clean = normalizeDirPath(key);
        if (clean) results.push(clean);
      }
    }
    return results;
  } catch {
    return [];
  }
}

export function parseProcessCommandLine(
  commandLine: string
): (LcuCredentials & { installDirectory?: string }) | null {
  if (!commandLine.trim()) return null;

  const portMatch = /--app-port=([0-9]+)/i.exec(commandLine);
  const tokenMatch = /--remoting-auth-token=([^\s"]+)/i.exec(commandLine);
  const pidMatch = /--app-pid=([0-9]+)/i.exec(commandLine);
  const dirMatch =
    /"--install-directory=([^"]+)"/i.exec(commandLine) ??
    /--install-directory=([^\s"]+)/i.exec(commandLine);

  const port = Number(portMatch?.[1]);
  const password = tokenMatch?.[1] ?? '';
  const pid = pidMatch?.[1] ? Number(pidMatch[1]) : 1;

  if (!Number.isInteger(port) || port < 1 || port > 65535 || !password) {
    return null;
  }

  return {
    pid: Number.isInteger(pid) && pid > 0 ? pid : 1,
    port,
    password,
    protocol: 'https',
    authHeader: `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`,
    installDirectory: dirMatch?.[1]?.trim(),
  };
}

export interface DiscoverLcuOptions {
  configFilePath?: string;
  productSettingsYamlPath?: string;
  riotInstallsJsonPath?: string;
  candidateDirs?: readonly string[];
  queryProcessCommandLine?: () => Promise<string>;
  queryProcessInfo?: () => Promise<LeagueUxProcessInfo | null>;
  verifyPortAlive?: (creds: LcuCredentials) => Promise<boolean>;
}

export async function discoverLcuCredentials(
  options: DiscoverLcuOptions = {}
): Promise<LcuCredentials | null> {
  const configPath =
    options.configFilePath ??
    path.join(resolveProjectDataDir(), 'lcu-config.json');
  const yamlPath =
    options.productSettingsYamlPath ?? getDefaultProductSettingsYamlPath();
  const installsPath =
    options.riotInstallsJsonPath ?? getDefaultRiotInstallsJsonPath();
  const verifyAlive = options.verifyPortAlive ?? probeLcuAlive;

  const savedDir = await readSavedInstallDir(configPath);
  const metadataDirs = await readMetadataCandidateDirs(yamlPath, installsPath);

  const orderedDirs: string[] = [];
  const seenDirs = new Set<string>();
  const pushCandidate = (dir: string | null | undefined) => {
    if (!dir) return;
    const normalized = normalizeDirPath(dir);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (seenDirs.has(key)) return;
    seenDirs.add(key);
    orderedDirs.push(normalized);
  };

  pushCandidate(savedDir);
  for (const d of metadataDirs) pushCandidate(d);
  for (const d of options.candidateDirs ?? DEFAULT_LOL_CANDIDATE_DIRS) {
    pushCandidate(d);
  }

  // 1. Fast path (<1ms): direct lockfile read across saved config, Riot metadata & C:/D:/E:/F:
  for (const dir of orderedDirs) {
    const creds = await tryReadAliveLockfile(dir, verifyAlive);
    if (creds) {
      if (!savedDir || savedDir.toLowerCase() !== dir.toLowerCase()) {
        await persistInstallDir(configPath, dir);
      }
      return creds;
    }
  }

  // 2. Fallback: modern PowerShell CIM query reading both CommandLine & ExecutablePath (no wmic)
  const procInfo = options.queryProcessInfo
    ? await options.queryProcessInfo().catch(() => null)
    : options.queryProcessCommandLine
      ? {
          commandLine: await options
            .queryProcessCommandLine()
            .catch(() => ''),
          executablePath: null,
        }
      : await queryLeagueUxViaPowerShell().catch(() => null);

  if (!procInfo) return null;

  const execParentDir =
    typeof procInfo.executablePath === 'string' && procInfo.executablePath.trim()
      ? normalizeDirPath(path.dirname(procInfo.executablePath.trim()))
      : null;

  if (typeof procInfo.commandLine === 'string' && procInfo.commandLine.trim()) {
    const fromCmd = parseProcessCommandLine(procInfo.commandLine);
    if (fromCmd) {
      const { installDirectory, ...creds } = fromCmd;
      if (await verifyAlive(creds)) {
        const dirToSave = installDirectory
          ? normalizeDirPath(installDirectory)
          : execParentDir;
        if (dirToSave) {
          await persistInstallDir(configPath, dirToSave);
        }
        return creds;
      }
    }
  }

  // If CommandLine was empty/redacted by Windows UAC, read lockfile from ExecutablePath's directory
  if (execParentDir) {
    const credsFromExecDir = await tryReadAliveLockfile(
      execParentDir,
      verifyAlive
    );
    if (credsFromExecDir) {
      await persistInstallDir(configPath, execParentDir);
      return credsFromExecDir;
    }
  }

  return null;
}

function normalizeDirPath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = path.normalize(trimmed).replace(/[\\/]+$/, '');
  return normalized || null;
}

async function tryReadAliveLockfile(
  dir: string,
  verifyAlive: (creds: LcuCredentials) => Promise<boolean>
): Promise<LcuCredentials | null> {
  const raw = await fs
    .readFile(path.join(dir, 'lockfile'), 'utf-8')
    .catch(() => null);
  if (!raw) return null;
  const creds = parseLockfileContent(raw);
  if (!creds) return null;
  return (await verifyAlive(creds)) ? creds : null;
}

async function readMetadataCandidateDirs(
  yamlPath: string,
  installsJsonPath: string
): Promise<string[]> {
  const dirs: string[] = [];
  const rawYaml = await fs.readFile(yamlPath, 'utf-8').catch(() => '');
  const fromYaml = parseRiotProductSettingsYaml(rawYaml);
  if (fromYaml) dirs.push(fromYaml);

  const rawInstalls = await fs
    .readFile(installsJsonPath, 'utf-8')
    .catch(() => '');
  for (const d of parseRiotClientInstallsJson(rawInstalls)) {
    dirs.push(d);
  }
  return dirs;
}

async function readSavedInstallDir(configPath: string): Promise<string | null> {
  try {
    const parsed = JSON.parse(await fs.readFile(configPath, 'utf-8')) as {
      installDirectory?: unknown;
    };
    return typeof parsed.installDirectory === 'string'
      ? normalizeDirPath(parsed.installDirectory)
      : null;
  } catch {
    return null;
  }
}

async function persistInstallDir(
  configPath: string,
  installDirectory: string
): Promise<void> {
  await fs
    .mkdir(path.dirname(configPath), { recursive: true })
    .catch(() => undefined);
  await fs
    .writeFile(
      configPath,
      JSON.stringify({ installDirectory }, null, 2),
      'utf-8'
    )
    .catch(() => undefined);
}

async function queryLeagueUxViaPowerShell(): Promise<LeagueUxProcessInfo | null> {
  if (process.platform !== 'win32') return null;
  const script =
    'Get-CimInstance Win32_Process -Filter "name = \'LeagueClientUx.exe\'" | Select-Object -First 1 ExecutablePath, CommandLine | ConvertTo-Json -Compress';
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: 5_000, windowsHide: true }
  );
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  const parsed = JSON.parse(trimmed) as {
    ExecutablePath?: string | null;
    CommandLine?: string | null;
  };
  return {
    executablePath: parsed.ExecutablePath ?? null,
    commandLine: parsed.CommandLine ?? null,
  };
}

export function lcuGetJson<T = unknown>(
  creds: LcuCredentials,
  endpointPath: string,
  timeoutMs = 2_500
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: creds.port,
        path: endpointPath,
        method: 'GET',
        agent: lcuLoopbackAgent,
        headers: {
          Authorization: creds.authHeader,
          Accept: 'application/json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`LCU HTTP ${res.statusCode ?? 0} on ${endpointPath}`));
            return;
          }
          try {
            resolve(JSON.parse(text) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`LCU request timeout on ${endpointPath}`));
    });
    req.on('error', reject);
    req.end();
  });
}

async function probeLcuAlive(creds: LcuCredentials): Promise<boolean> {
  try {
    await lcuGetJson<string>(creds, '/lol-gameflow/v1/gameflow-phase', 1_500);
    return true;
  } catch {
    return false;
  }
}

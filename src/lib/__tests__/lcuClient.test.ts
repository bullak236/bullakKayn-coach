import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LOL_CANDIDATE_DIRS,
  discoverLcuCredentials,
  parseLockfileContent,
  parseProcessCommandLine,
  parseRiotClientInstallsJson,
  parseRiotProductSettingsYaml,
} from '@/lib/lcuClient';

describe('lcuClient lockfile, metadata & multi-drive discovery', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kayn-lcu-test-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('includes C:, D:, E:, and F: standard Riot directories in DEFAULT_LOL_CANDIDATE_DIRS', () => {
    expect(DEFAULT_LOL_CANDIDATE_DIRS).toEqual([
      'C:\\Riot Games\\League of Legends',
      'D:\\Riot Games\\League of Legends',
      'E:\\Riot Games\\League of Legends',
      'F:\\Riot Games\\League of Legends',
    ]);
  });

  it('parses valid Riot lockfile strings and rejects malformed/invalid lockfiles', () => {
    const parsed = parseLockfileContent(
      'LeagueClient:19420:58123:xYz_Token-99:https\n'
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.pid).toBe(19420);
    expect(parsed?.port).toBe(58123);
    expect(parsed?.password).toBe('xYz_Token-99');
    expect(parsed?.protocol).toBe('https');
    expect(parsed?.authHeader).toBe(
      `Basic ${Buffer.from('riot:xYz_Token-99').toString('base64')}`
    );

    expect(parseLockfileContent('')).toBeNull();
    expect(parseLockfileContent('LeagueClient:abc:58123:tok:https')).toBeNull();
    expect(parseLockfileContent('LeagueClient:123:99999:tok:https')).toBeNull();
    expect(parseLockfileContent('LeagueClient:123:58123::https')).toBeNull();
    expect(parseLockfileContent('too:few:parts')).toBeNull();
  });

  it('extracts install path from product_settings.yaml and RiotClientInstalls.json', () => {
    const sampleYaml = [
      'default_locale: "es_MX"',
      'product_install_full_path: "D:/Riot Games/League of Legends"',
      'product_install_root: "D:/Riot Games/"',
    ].join('\n');

    expect(parseRiotProductSettingsYaml(sampleYaml)).toBe(
      path.normalize('D:/Riot Games/League of Legends')
    );

    const sampleInstalls = JSON.stringify({
      associated_client: {
        'D:/Riot Games/Teamfight Tactics/Live/':
          'D:/Riot Games/Riot Client/RiotClientServices.exe',
        'F:/Games/Riot Games/League of Legends/':
          'D:/Riot Games/Riot Client/RiotClientServices.exe',
      },
    });

    expect(parseRiotClientInstallsJson(sampleInstalls)).toEqual([
      path.normalize('F:/Games/Riot Games/League of Legends'),
    ]);
  });

  it('extracts port, token, pid, and quoted install-directory with spaces from LeagueClientUx.exe CommandLine', () => {
    const rawCmd =
      '"D:\\Riot Games\\League of Legends\\LeagueClientUx.exe" "--remoting-auth-token=MySecret_Token123" "--app-port=61432" "--app-pid=8844" "--install-directory=D:\\Riot Games\\League of Legends"';

    const parsed = parseProcessCommandLine(rawCmd);
    expect(parsed).not.toBeNull();
    expect(parsed?.port).toBe(61432);
    expect(parsed?.password).toBe('MySecret_Token123');
    expect(parsed?.pid).toBe(8844);
    expect(parsed?.installDirectory).toBe('D:\\Riot Games\\League of Legends');
  });

  it('discovers LoL directory from Riot metadata files, persists lcu-config.json, and avoids PowerShell', async () => {
    const customDriveLolDir = path.join(tempDir, 'DriveD', 'League of Legends');
    const configPath = path.join(tempDir, 'lcu-config.json');
    const yamlPath = path.join(tempDir, 'product_settings.yaml');
    await fs.mkdir(customDriveLolDir, { recursive: true });
    await fs.writeFile(
      path.join(customDriveLolDir, 'lockfile'),
      'LeagueClient:3572:53390:MetaToken_22:https',
      'utf-8'
    );
    await fs.writeFile(
      yamlPath,
      `product_install_full_path: "${customDriveLolDir.replace(/\\/g, '/')}"\n`,
      'utf-8'
    );

    let psCalls = 0;
    const creds = await discoverLcuCredentials({
      configFilePath: configPath,
      productSettingsYamlPath: yamlPath,
      riotInstallsJsonPath: path.join(tempDir, 'missing.json'),
      candidateDirs: [],
      queryProcessInfo: async () => {
        psCalls++;
        return null;
      },
      verifyPortAlive: async () => true,
    });

    expect(psCalls).toBe(0);
    expect(creds?.port).toBe(53390);
    expect(creds?.password).toBe('MetaToken_22');

    const savedCfg = JSON.parse(await fs.readFile(configPath, 'utf-8')) as {
      installDirectory: string;
    };
    expect(savedCfg.installDirectory).toBe(path.normalize(customDriveLolDir));
  });

  it('falls back to ExecutablePath parent lockfile when CommandLine is empty (elevated process ACL) and caches installDirectory', async () => {
    const fakeLolDir = path.join(tempDir, 'ElevatedLoL');
    const configPath = path.join(tempDir, 'lcu-config.json');
    await fs.mkdir(fakeLolDir, { recursive: true });
    await fs.writeFile(
      path.join(fakeLolDir, 'lockfile'),
      'LeagueClient:9012:60111:ExecPathTok99:https',
      'utf-8'
    );

    let psCalls = 0;
    const first = await discoverLcuCredentials({
      configFilePath: configPath,
      productSettingsYamlPath: path.join(tempDir, 'none.yaml'),
      riotInstallsJsonPath: path.join(tempDir, 'none.json'),
      candidateDirs: [],
      queryProcessInfo: async () => {
        psCalls++;
        return {
          executablePath: path.join(fakeLolDir, 'LeagueClientUx.exe'),
          commandLine: '', // Empty due to Windows elevation boundary
        };
      },
      verifyPortAlive: async () => true,
    });

    expect(psCalls).toBe(1);
    expect(first?.port).toBe(60111);
    expect(first?.password).toBe('ExecPathTok99');

    // 2nd run reads directly from saved lcu-config.json with ZERO PowerShell calls
    const second = await discoverLcuCredentials({
      configFilePath: configPath,
      productSettingsYamlPath: path.join(tempDir, 'none.yaml'),
      riotInstallsJsonPath: path.join(tempDir, 'none.json'),
      candidateDirs: [],
      queryProcessInfo: async () => {
        psCalls++;
        return null;
      },
      verifyPortAlive: async () => true,
    });

    expect(psCalls).toBe(1);
    expect(second?.port).toBe(60111);
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
  });
});

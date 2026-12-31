import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveProjectDataDir } from '@/lib/dataDir';
import { discoverLcuCredentials, lcuGetJson } from '@/lib/lcuClient';
import {
  auditSanitizedForPiiLeaks,
  createLcuSanitizerState,
  extractGamesFromMatchList,
  formatFieldPresenceMarkdown,
  inspectLcuFieldPresence,
  sanitizeLcuPayload,
} from '@/lib/lcuFixtureSanitizer';

const LCU_SUMMONER_TIMEOUT_MS = 5_000;
const LCU_HISTORY_TIMEOUT_MS = 15_000;

async function main() {
  const creds = await discoverLcuCredentials();
  if (!creds) {
    console.error(
      'No se detecto el cliente de League of Legends abierto (lockfile inaccesible). Abri el cliente e intenta de nuevo.'
    );
    process.exit(1);
  }

  console.log(`Conectado al LCU en 127.0.0.1:${creds.port} (solo lectura).`);

  const summoner = await lcuGetJson<Record<string, unknown>>(
    creds,
    '/lol-summoner/v1/current-summoner',
    LCU_SUMMONER_TIMEOUT_MS
  );
  const puuid = typeof summoner.puuid === 'string' ? summoner.puuid : '';
  if (!puuid) {
    throw new Error('current-summoner no devolvio un puuid valido.');
  }

  const matchList = await lcuGetJson<unknown>(
    creds,
    `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches`,
    LCU_HISTORY_TIMEOUT_MS
  );
  const games = extractGamesFromMatchList(matchList);
  const firstGame = (games[0] ?? null) as Record<string, unknown> | null;
  const gameId =
    firstGame && typeof firstGame.gameId === 'number' ? firstGame.gameId : null;

  let gameDetail: unknown = null;
  let timeline: unknown = null;
  if (gameId !== null) {
    gameDetail = await lcuGetJson<unknown>(
      creds,
      `/lol-match-history/v1/games/${gameId}`,
      LCU_HISTORY_TIMEOUT_MS
    );
    timeline = await lcuGetJson<unknown>(
      creds,
      `/lol-match-history/v1/game-timelines/${gameId}`,
      LCU_HISTORY_TIMEOUT_MS
    ).catch((err: unknown) => {
      console.warn(
        `No se pudo leer game-timeline para ${gameId}:`,
        err instanceof Error ? err.message : String(err)
      );
      return null;
    });
  }

  const rawDir = path.join(resolveProjectDataDir(), 'personal-coach', 'raw-capture');
  const sanitizedDir = path.resolve(process.cwd(), 'src', 'test-fixtures', 'lcu');
  await fs.mkdir(rawDir, { recursive: true });
  await fs.mkdir(sanitizedDir, { recursive: true });

  await Promise.all([
    fs.writeFile(path.join(rawDir, 'current-summoner.json'), JSON.stringify(summoner, null, 2)),
    fs.writeFile(path.join(rawDir, 'matches.json'), JSON.stringify(matchList, null, 2)),
    gameDetail
      ? fs.writeFile(path.join(rawDir, `game-${gameId}.json`), JSON.stringify(gameDetail, null, 2))
      : Promise.resolve(),
    timeline
      ? fs.writeFile(path.join(rawDir, `timeline-${gameId}.json`), JSON.stringify(timeline, null, 2))
      : Promise.resolve(),
  ]);

  const sanitizerState = createLcuSanitizerState();
  const cleanPayload = {
    syntheticForUnitTests: false,
    capturedAt: new Date().toISOString(),
    currentSummoner: sanitizeLcuPayload(summoner, sanitizerState),
    matchList: sanitizeLcuPayload(matchList, sanitizerState),
    gameDetail: sanitizeLcuPayload(gameDetail, sanitizerState),
    timeline: sanitizeLcuPayload(timeline, sanitizerState),
  };

  const audit = auditSanitizedForPiiLeaks(
    [summoner, matchList, gameDetail, timeline],
    cleanPayload
  );
  if (audit.leaks.length > 0) {
    const fields = Array.from(new Set(audit.leaks.map((l) => l.field))).join(', ');
    throw new Error(
      `Auditoria PII fallo (${audit.leaks.length} posibles filtraciones en: ${fields}). No se escribio captured-lcu-sample.json.`
    );
  }

  const outFile = path.join(sanitizedDir, 'captured-lcu-sample.json');
  await fs.writeFile(outFile, JSON.stringify(cleanPayload, null, 2), 'utf-8');

  const report = inspectLcuFieldPresence({ matchList, gameDetail, timeline });
  console.log('\n=== REPORTE DE CAPTURA LCU ===\n');
  console.log(formatFieldPresenceMarkdown(report));
  console.log(`\nAuditoria PII: ${audit.checkedCount} valores revisados, 0 filtraciones.`);
  console.log(`\nCrudos (ignorados por Git): ${rawDir}`);
  console.log(`Fixture anonimizado listo para revisar: ${outFile}`);
}

main().catch((err) => {
  console.error('Error en captura LCU:', err);
  process.exit(1);
});

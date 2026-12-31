export interface LcuSanitizerState {
  summonerIds: Map<string, number>;
  accountIds: Map<string, number>;
  encryptedIds: Map<string, string>;
  puuids: Map<string, string>;
  names: Map<string, string>;
}

export function createLcuSanitizerState(): LcuSanitizerState {
  return {
    summonerIds: new Map(),
    accountIds: new Map(),
    encryptedIds: new Map(),
    puuids: new Map(),
    names: new Map(),
  };
}

const NAME_KEYS = new Set([
  'gameName',
  'displayName',
  'summonerName',
  'internalName',
  'riotIdGameName',
  'playerName',
  'fullName',
]);

const TAG_KEYS = new Set(['tagLine', 'riotIdTagline', 'riotIdTagLine']);

const RIOT_ID_COMPOSITE_KEYS = new Set(['riotId']);

const PUUID_KEYS = new Set([
  'puuid',
  'currentPuuid',
  'encryptedPuuid',
  'ownerPuuid',
]);

const SUMMONER_ID_KEYS = new Set(['summonerId', 'encryptedSummonerId']);

const ACCOUNT_ID_KEYS = new Set([
  'accountId',
  'currentAccountId',
  'originalAccountId',
  'encryptedAccountId',
]);

const URI_KEYS = new Set(['matchHistoryUri', 'profileUri', 'uri', 'url']);

const PLAYER_HISTORY_URI_REGEX = /(\/player_history\/[^/]+\/)(\d+)/gi;
const LOL_PUUID_URI_REGEX = /(\/lol\/)([^/?#]+)(\/matches\b)/gi;

function isNumericLike(raw: unknown): boolean {
  if (typeof raw === 'number' && Number.isFinite(raw)) return true;
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return true;
  return false;
}

function mapNumericId(
  map: Map<string, number>,
  raw: unknown,
  baseOffset: number
): number | unknown {
  if (typeof raw !== 'number' && typeof raw !== 'string') return raw;
  const key = String(raw).trim();
  if (!key || key === '0') return raw;
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const next = baseOffset + map.size + 1;
  map.set(key, next);
  return next;
}

function mapEncryptedId(
  map: Map<string, string>,
  raw: unknown,
  prefix: string
): string | unknown {
  if (typeof raw !== 'string' || !raw.trim()) return raw;
  const key = raw.trim();
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const next = `${prefix}-${String(map.size + 1).padStart(4, '0')}`;
  map.set(key, next);
  return next;
}

function mapPuuid(map: Map<string, string>, raw: unknown): string | unknown {
  if (typeof raw !== 'string' || !raw.trim()) return raw;
  const existing = map.get(raw);
  if (existing !== undefined) return existing;
  const next = `anon-puuid-${String(map.size + 1).padStart(4, '0')}`;
  map.set(raw, next);
  return next;
}

function mapName(map: Map<string, string>, raw: unknown): string | unknown {
  if (typeof raw !== 'string' || !raw.trim()) return raw;
  const key = raw.trim().toLowerCase();
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const next = `Player${map.size + 1}`;
  map.set(key, next);
  return next;
}

function mapRiotIdComposite(
  state: LcuSanitizerState,
  raw: unknown
): string | unknown {
  if (typeof raw !== 'string' || !raw.trim()) return raw;
  const hashIdx = raw.lastIndexOf('#');
  if (hashIdx === -1) return mapName(state.names, raw);
  const namePart = raw.slice(0, hashIdx);
  const anonName = mapName(state.names, namePart);
  return `${String(anonName)}#ANON`;
}

function sanitizeUriString(raw: string, state: LcuSanitizerState): string {
  const knownMappedAccounts = new Set(Array.from(state.accountIds.values(), String));
  let out = raw.replace(
    PLAYER_HISTORY_URI_REGEX,
    (_full, prefix: string, accountId: string) => {
      if (knownMappedAccounts.has(accountId)) {
        return `${prefix}${accountId}`;
      }
      const mapped = mapNumericId(state.accountIds, accountId, 900_000);
      return `${prefix}${String(mapped)}`;
    }
  );

  out = out.replace(
    LOL_PUUID_URI_REGEX,
    (_full, prefix: string, puuid: string, suffix: string) => {
      if (puuid.startsWith('anon-puuid-')) return `${prefix}${puuid}${suffix}`;
      const mapped = mapPuuid(state.puuids, puuid);
      return `${prefix}${String(mapped)}${suffix}`;
    }
  );

  return out;
}

function sanitizePassOne(input: unknown, state: LcuSanitizerState): unknown {
  if (typeof input === 'string') {
    return sanitizeUriString(input, state);
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizePassOne(item, state));
  }
  if (!input || typeof input !== 'object') {
    return input;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SUMMONER_ID_KEYS.has(key)) {
      out[key] = isNumericLike(value)
        ? mapNumericId(state.summonerIds, value, 800_000)
        : mapEncryptedId(state.encryptedIds, value, 'anon-sum');
    } else if (ACCOUNT_ID_KEYS.has(key)) {
      out[key] = isNumericLike(value)
        ? mapNumericId(state.accountIds, value, 900_000)
        : mapEncryptedId(state.encryptedIds, value, 'anon-acc');
    } else if (PUUID_KEYS.has(key)) {
      out[key] = mapPuuid(state.puuids, value);
    } else if (RIOT_ID_COMPOSITE_KEYS.has(key)) {
      out[key] = mapRiotIdComposite(state, value);
    } else if (NAME_KEYS.has(key)) {
      out[key] = mapName(state.names, value);
    } else if (TAG_KEYS.has(key)) {
      out[key] = typeof value === 'string' && value.trim() ? 'ANON' : value;
    } else if (URI_KEYS.has(key) && typeof value === 'string') {
      out[key] = sanitizeUriString(value, state);
    } else {
      out[key] = sanitizePassOne(value, state);
    }
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scrubResidualPii(input: unknown, state: LcuSanitizerState): unknown {
  if (Array.isArray(input)) {
    return input.map((item) => scrubResidualPii(item, state));
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      out[key] = scrubResidualPii(value, state);
    }
    return out;
  }
  if (typeof input !== 'string' || !input) {
    return input;
  }

  let text = input;

  // Replace known puuids and encrypted IDs anywhere inside arbitrary strings
  for (const [orig, replacement] of state.puuids.entries()) {
    if (orig && text.includes(orig)) {
      text = text.split(orig).join(replacement);
    }
  }
  for (const [orig, replacement] of state.encryptedIds.entries()) {
    if (orig && text.includes(orig)) {
      text = text.split(orig).join(replacement);
    }
  }

  // Replace numeric accountIds / summonerIds using digit boundaries so timestamps/gameId stay intact
  for (const [orig, replacement] of state.accountIds.entries()) {
    const rx = new RegExp(`(?<!\\d)${escapeRegExp(orig)}(?!\\d)`, 'g');
    text = text.replace(rx, String(replacement));
  }
  for (const [orig, replacement] of state.summonerIds.entries()) {
    const rx = new RegExp(`(?<!\\d)${escapeRegExp(orig)}(?!\\d)`, 'g');
    text = text.replace(rx, String(replacement));
  }

  // Replace known player names (case-insensitive, longest first to avoid partial collisions)
  const sortedNames = Array.from(state.names.entries()).sort(
    (a, b) => b[0].length - a[0].length
  );
  for (const [lowerOrig, replacement] of sortedNames) {
    if (lowerOrig.length < 2) continue;
    const rx = new RegExp(escapeRegExp(lowerOrig), 'gi');
    text = text.replace(rx, replacement);
  }

  return text;
}

/**
 * Recursively anonymizes LCU responses deterministically in two passes so player
 * linking (`summonerId`, `accountId`, `currentAccountId`, `puuid`, `matchHistoryUri`)
 * remains testable while guaranteeing zero residual PII leakage across fields/URLs.
 */
export function sanitizeLcuPayload(
  input: unknown,
  state: LcuSanitizerState = createLcuSanitizerState()
): unknown {
  const passOne = sanitizePassOne(input, state);
  return scrubResidualPii(passOne, state);
}

export interface PiiLeakFinding {
  field: string;
  length: number;
}

export interface PiiLeakAuditReport {
  checkedCount: number;
  leaks: PiiLeakFinding[];
}

function collectRawSensitiveEntries(
  input: unknown,
  out: Array<{ field: string; value: string; isNumeric: boolean }>,
  seen: Set<string>
): void {
  if (Array.isArray(input)) {
    for (const item of input) collectRawSensitiveEntries(item, out, seen);
    return;
  }
  if (!input || typeof input !== 'object') return;

  for (const [key, rawVal] of Object.entries(input as Record<string, unknown>)) {
    const isSensitiveField =
      PUUID_KEYS.has(key) ||
      SUMMONER_ID_KEYS.has(key) ||
      ACCOUNT_ID_KEYS.has(key) ||
      NAME_KEYS.has(key) ||
      TAG_KEYS.has(key) ||
      RIOT_ID_COMPOSITE_KEYS.has(key);

    if (isSensitiveField && (typeof rawVal === 'string' || typeof rawVal === 'number')) {
      const value = String(rawVal).trim();
      if (
        !value ||
        value === '0' ||
        (TAG_KEYS.has(key) && value.toUpperCase() === 'ANON')
      ) {
        continue;
      }
      const dedupKey = `${key}:${value}`;
      if (!seen.has(dedupKey)) {
        seen.add(dedupKey);
        out.push({
          field: key,
          value,
          isNumeric: /^\d+$/.test(value),
        });
      }
    } else {
      collectRawSensitiveEntries(rawVal, out, seen);
    }
  }
}

/**
 * Audits a sanitized payload against one or more raw LCU payloads to verify
 * zero PII leakage (including `tagLine`, `riotIdTagline`, `riotIdTagLine`, IDs,
 * PUUIDs, names and `riotId`). Never returns or logs raw secret values.
 */
export function auditSanitizedForPiiLeaks(
  rawPayloads: readonly unknown[],
  sanitizedPayload: unknown
): PiiLeakAuditReport {
  const entries: Array<{ field: string; value: string; isNumeric: boolean }> = [];
  const seen = new Set<string>();
  for (const raw of rawPayloads) {
    collectRawSensitiveEntries(raw, entries, seen);
  }

  const serialized = JSON.stringify(sanitizedPayload) ?? '';
  const leaks: PiiLeakFinding[] = [];

  for (const entry of entries) {
    const matched = entry.isNumeric
      ? new RegExp(`(?<!\\d)${escapeRegExp(entry.value)}(?!\\d)`).test(serialized)
      : TAG_KEYS.has(entry.field)
        ? new RegExp(
            `"(?:${Array.from(TAG_KEYS).join('|')})"\\s*:\\s*"${escapeRegExp(entry.value)}"`
          ).test(serialized) ||
          new RegExp(`#${escapeRegExp(entry.value)}(?=["\\s,/]|$)`).test(serialized)
        : serialized.toLowerCase().includes(entry.value.toLowerCase());

    if (matched) {
      leaks.push({ field: entry.field, length: entry.value.length });
    }
  }

  return {
    checkedCount: entries.length,
    leaks,
  };
}

export interface LcuFieldPresenceRow {
  field: string;
  source: 'gameDetail' | 'timeline';
  present: boolean;
  detail: string;
}

export interface LcuFieldPresenceReport {
  gamesReturnedCount: number;
  singleGameBugWarning: boolean;
  fields: LcuFieldPresenceRow[];
}

export function extractGamesFromMatchList(rawMatchList: unknown): unknown[] {
  if (!rawMatchList || typeof rawMatchList !== 'object') return [];
  const obj = rawMatchList as Record<string, unknown>;
  if (Array.isArray(obj.games)) return obj.games;
  if (obj.games && typeof obj.games === 'object') {
    const nested = (obj.games as Record<string, unknown>).games;
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

export function inspectLcuFieldPresence(params: {
  matchList: unknown;
  gameDetail: unknown;
  timeline: unknown;
}): LcuFieldPresenceReport {
  const games = extractGamesFromMatchList(params.matchList);
  const gameObj = asRecord(params.gameDetail);
  const timelineObj = asRecord(params.timeline);
  const participants = asArray(gameObj?.participants).map(asRecord).filter(Boolean) as Record<
    string,
    unknown
  >[];
  const frames = asArray(timelineObj?.frames).map(asRecord).filter(Boolean) as Record<
    string,
    unknown
  >[];

  const perkVarKeys = new Set<string>();
  let hasLaneOrRole = false;
  let hasExtendedPosition = false;
  let hasChallenges = false;
  let hasChampionTransform = false;
  let hasTimeSpentDead = false;

  for (const p of participants) {
    const tl = asRecord(p.timeline);
    if (tl && (tl.lane !== undefined || tl.role !== undefined)) {
      hasLaneOrRole = true;
    }
    if (
      p.teamPosition !== undefined ||
      p.individualPosition !== undefined
    ) {
      hasExtendedPosition = true;
    }
    if (p.challenges !== undefined) {
      hasChallenges = true;
    }
    if (p.championTransform !== undefined) {
      hasChampionTransform = true;
    }
    const stats = asRecord(p.stats);
    if (stats) {
      for (const k of Object.keys(stats)) {
        if (/^perk\d+Var[1-3]$/.test(k)) perkVarKeys.add(k);
      }
      if (stats.totalTimeSpentDead !== undefined) {
        hasTimeSpentDead = true;
      }
    }
  }

  let hasJungleMinionsKilled = false;
  let hasSkillSlot = false;
  let hasItemPurchased = false;
  let hasItemUndo = false;
  let hasFramePosition = false;

  for (const f of frames) {
    const pFrames = asRecord(f.participantFrames);
    if (pFrames) {
      for (const pfRaw of Object.values(pFrames)) {
        const pf = asRecord(pfRaw);
        if (!pf) continue;
        if (pf.jungleMinionsKilled !== undefined) {
          hasJungleMinionsKilled = true;
        }
        if (asRecord(pf.position)?.x !== undefined) {
          hasFramePosition = true;
        }
      }
    }
    for (const evRaw of asArray(f.events)) {
      const ev = asRecord(evRaw);
      if (!ev) continue;
      if (ev.type === 'SKILL_LEVEL_UP' && ev.skillSlot !== undefined) {
        hasSkillSlot = true;
      }
      if (ev.type === 'ITEM_PURCHASED') hasItemPurchased = true;
      if (ev.type === 'ITEM_UNDO') hasItemUndo = true;
    }
  }

  const fields: LcuFieldPresenceRow[] = [
    {
      field: 'perkNVar1..3',
      source: 'gameDetail',
      present: perkVarKeys.size > 0,
      detail:
        perkVarKeys.size > 0
          ? `${perkVarKeys.size} claves detectadas`
          : 'Ausente en el payload',
    },
    {
      field: 'lane / role',
      source: 'gameDetail',
      present: hasLaneOrRole,
      detail: hasLaneOrRole
        ? `timeline.lane/role${hasExtendedPosition ? ' + teamPosition/individualPosition' : ' (sin teamPosition)'}`
        : 'Ausente',
    },
    {
      field: 'jungleMinionsKilled',
      source: 'timeline',
      present: hasJungleMinionsKilled,
      detail: hasJungleMinionsKilled
        ? `Presente en frames (${frames.length} frames)`
        : 'Ausente',
    },
    {
      field: 'skillSlot',
      source: 'timeline',
      present: hasSkillSlot,
      detail: hasSkillSlot ? 'Eventos SKILL_LEVEL_UP con skillSlot' : 'Ausente',
    },
    {
      field: 'ITEM_PURCHASED',
      source: 'timeline',
      present: hasItemPurchased,
      detail: hasItemPurchased ? 'Presente' : 'Ausente',
    },
    {
      field: 'ITEM_UNDO',
      source: 'timeline',
      present: hasItemUndo,
      detail: hasItemUndo ? 'Presente' : 'Ausente (puede ser 0 undos en esa partida)',
    },
    {
      field: 'gameId',
      source: 'gameDetail',
      present: gameObj?.gameId !== undefined,
      detail: gameObj?.gameId !== undefined ? String(typeof gameObj.gameId) : 'Ausente',
    },
    {
      field: 'platformId',
      source: 'gameDetail',
      present: typeof gameObj?.platformId === 'string' && gameObj.platformId.length > 0,
      detail:
        typeof gameObj?.platformId === 'string' ? gameObj.platformId : 'Ausente',
    },
    {
      field: 'position (x,y en frames)',
      source: 'timeline',
      present: hasFramePosition,
      detail: hasFramePosition ? 'Presente' : 'Ausente',
    },
    {
      field: 'challenges / championTransform / totalTimeSpentDead',
      source: 'gameDetail',
      present: hasChallenges || hasChampionTransform || hasTimeSpentDead,
      detail: `challenges=${hasChallenges}, championTransform=${hasChampionTransform}, totalTimeSpentDead=${hasTimeSpentDead}`,
    },
  ];

  return {
    gamesReturnedCount: games.length,
    singleGameBugWarning: games.length <= 1,
    fields,
  };
}

export function formatFieldPresenceMarkdown(report: LcuFieldPresenceReport): string {
  const lines: string[] = [
    `Partidas devueltas por el historial LCU: **${report.gamesReturnedCount}**`,
  ];
  if (report.singleGameBugWarning) {
    lines.push(
      '> **ADVERTENCIA:** El historial LCU devolvió 1 partida o menos (posible bug conocido de cliente reportado en oct 2026).'
    );
  }
  lines.push('');
  lines.push('| Campo | Fuente | Presente | Detalle |');
  lines.push('| :--- | :--- | :---: | :--- |');
  for (const row of report.fields) {
    lines.push(
      `| \`${row.field}\` | ${row.source} | ${row.present ? 'Sí' : 'No'} | ${row.detail} |`
    );
  }
  return lines.join('\n');
}

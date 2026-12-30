export interface LcuSanitizerState {
  summonerIds: Map<string, number>;
  accountIds: Map<string, number>;
  puuids: Map<string, string>;
  names: Map<string, string>;
}

export function createLcuSanitizerState(): LcuSanitizerState {
  return {
    summonerIds: new Map(),
    accountIds: new Map(),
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
]);

const TAG_KEYS = new Set(['tagLine', 'riotIdTagline']);

const PUUID_KEYS = new Set(['puuid']);
const SUMMONER_ID_KEYS = new Set(['summonerId']);
const ACCOUNT_ID_KEYS = new Set(['accountId']);

function mapId(map: Map<string, number>, raw: unknown, baseOffset: number): number | unknown {
  if (typeof raw !== 'number' && typeof raw !== 'string') return raw;
  const key = String(raw);
  if (!key || key === '0') return raw;
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const next = baseOffset + map.size + 1;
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

/**
 * Recursively anonymizes LCU responses deterministically so player linking
 * (`summonerId`, `accountId`, `puuid`) remains testable without leaking PII.
 */
export function sanitizeLcuPayload(
  input: unknown,
  state: LcuSanitizerState = createLcuSanitizerState()
): unknown {
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeLcuPayload(item, state));
  }
  if (!input || typeof input !== 'object') {
    return input;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SUMMONER_ID_KEYS.has(key)) {
      out[key] = mapId(state.summonerIds, value, 800_000);
    } else if (ACCOUNT_ID_KEYS.has(key)) {
      out[key] = mapId(state.accountIds, value, 900_000);
    } else if (PUUID_KEYS.has(key)) {
      out[key] = mapPuuid(state.puuids, value);
    } else if (NAME_KEYS.has(key)) {
      out[key] = mapName(state.names, value);
    } else if (TAG_KEYS.has(key)) {
      out[key] = typeof value === 'string' && value.trim() ? 'ANON' : value;
    } else {
      out[key] = sanitizeLcuPayload(value, state);
    }
  }
  return out;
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

/**
 * Shared, 100% pure feature-extraction contract for BullakKayn Corpus & Models (v2.1).
 *
 * Strictly causal:
 * - Pre-draft features NEVER include `kaynForm` or `championTransform`.
 * - Minute-frame features at minute `t` ONLY consume information available at `timestamp <= t * 60_000`.
 * - Zero Node.js or React dependencies so this file can be vendored verbatim into the
 *   private `bullakKayn-corpus-worker` repo and verified via `FEATURE_SCHEMA_CHECKSUM`.
 */

export const FEATURE_SCHEMA_VERSION = 1 as const;

export const KAYN_CHAMPION_ID = 141 as const;
export const SOLOQ_QUEUE_ID = 420 as const;
export const SUMMONERS_RIFT_MAP_ID = 11 as const;
export const MIN_CLEAN_DURATION_SEC = 900 as const;
export const MIN_PLAYER_TIME_PLAYED_SEC = 600 as const;
export const CONTROL_WARD_ITEM_ID = 2055 as const;

export type CorpusStratum = 'MASTER_PLUS' | 'GOLD_EMERALD';
export type CorpusMapSide = 'BLUE_SIDE' | 'RED_SIDE';
export type CorpusKaynForm = 'BLUE' | 'RED' | 'PURPLE' | 'NONE';

export const PRE_DRAFT_FEATURE_NAMES = [
  'isBlueSide',
  'isMasterPlus',
  'enemyJgId',
  'enemyRangedCount',
  'enemyMeleeCount',
  'allyRangedCount',
  'allyMeleeCount',
] as const;

export const MINUTE_FRAME_FEATURE_NAMES = [
  'minute',
  'isBlueSide',
  'goldDiff',
  'xpDiff',
  'csDiff',
  'levelDiff',
  'unspentGold',
  'killsToDate',
  'deathsToDate',
  'assistsToDate',
  'teamDragons',
  'enemyDragons',
  'teamGrubs',
  'teamHeralds',
  'completedItemsCount',
  'controlWardsToDate',
  'isMasterPlus',
] as const;

export const KEY_EVENT_TYPES = ['DEATH', 'OBJECTIVE'] as const;

export const FEATURE_SCHEMA_DESCRIPTOR = {
  version: FEATURE_SCHEMA_VERSION,
  preDraftFeatures: PRE_DRAFT_FEATURE_NAMES,
  minuteFrameFeatures: MINUTE_FRAME_FEATURE_NAMES,
  keyEventTypes: KEY_EVENT_TYPES,
} as const;

/**
 * Canonical SHA-256 hex digest of `JSON.stringify(FEATURE_SCHEMA_DESCRIPTOR)`.
 * Verified against `node:crypto` in unit tests and mirrored in Python trainers.
 */
export const FEATURE_SCHEMA_CHECKSUM =
  '8aba397dd61adc0dfdcaadd02b10f446f2ad35d5fb96f97cae0525be337732fa' as const;

export interface PreDraftFeatures {
  isBlueSide: 0 | 1;
  isMasterPlus: 0 | 1;
  enemyJgId: number;
  enemyRangedCount: number;
  enemyMeleeCount: number;
  allyRangedCount: number;
  allyMeleeCount: number;
}

export interface MinuteFrameFeatures {
  minute: number;
  isBlueSide: 0 | 1;
  goldDiff: number;
  xpDiff: number;
  csDiff: number;
  levelDiff: number;
  unspentGold: number;
  killsToDate: number;
  deathsToDate: number;
  assistsToDate: number;
  teamDragons: number;
  enemyDragons: number;
  teamGrubs: number;
  teamHeralds: number;
  completedItemsCount: number;
  controlWardsToDate: number;
  isMasterPlus: 0 | 1;
}

export interface CorpusKeyEvent {
  eventType: 'DEATH' | 'OBJECTIVE';
  timestampSec: number;
  minute: number;
  x: number | null;
  y: number | null;
  currentGoldBefore: number | null;
  secToNextObj: number | null;
  lostObj90s: 0 | 1;
  monsterType: string | null;
}

export interface RawMatchParticipantForCorpus {
  puuid?: string;
  championId?: number;
  teamId?: number;
  teamPosition?: string;
  individualPosition?: string;
  win?: boolean;
  championTransform?: number;
  gameEndedInEarlySurrender?: boolean;
  timePlayed?: number;
  totalMinionsKilled?: number;
  neutralMinionsKilled?: number;
  totalDamageDealtToChampions?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  visionWardsBoughtInGame?: number;
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  participantId?: number;
}

export interface RawMatchInfoForCorpus {
  queueId?: number;
  mapId?: number;
  gameDuration?: number;
  gameCreation?: number;
  gameVersion?: string;
  platformId?: string;
  participants?: RawMatchParticipantForCorpus[];
}

export interface CleanMatchCheckResult {
  ok: boolean;
  reason:
    | 'OK'
    | 'WRONG_QUEUE_OR_MAP'
    | 'REMAKE_OR_SHORT'
    | 'NO_KAYN_JUNGLE'
    | 'EARLY_SURRENDER'
    | 'AFK_DETECTED'
    | 'MISSING_ENEMY_JUNGLER';
  kaynParticipant?: RawMatchParticipantForCorpus;
  enemyJunglerParticipant?: RawMatchParticipantForCorpus;
}

export interface RawTimelineEventForCorpus {
  type?: string;
  timestamp?: number;
  participantId?: number;
  killerId?: number;
  victimId?: number;
  assistingParticipantIds?: number[];
  itemId?: number;
  beforeId?: number;
  monsterType?: string;
  killerTeamId?: number;
  position?: { x?: number; y?: number };
}

export interface RawTimelineParticipantFrame {
  totalGold?: number;
  currentGold?: number;
  xp?: number;
  level?: number;
  minionsKilled?: number;
  jungleMinionsKilled?: number;
}

export interface RawTimelineFrameForCorpus {
  timestamp?: number;
  participantFrames?: Record<string, RawTimelineParticipantFrame>;
  events?: RawTimelineEventForCorpus[];
}

export function roundTimestampToUtcDay(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '1970-01-01';
  return new Date(epochMs).toISOString().slice(0, 10);
}

export function extractPatchMajorMinor(gameVersion: string): string {
  const parts = gameVersion.trim().split('.');
  if (parts.length >= 2) return `${parts[0]}.${parts[1]}`;
  return gameVersion.trim() || 'unknown';
}

function isJunglePosition(p: RawMatchParticipantForCorpus): boolean {
  const pos = (p.teamPosition || p.individualPosition || '').toUpperCase();
  return pos === 'JUNGLE';
}

/**
 * Validates whether a `match-v5` info block is clean enough for the Kayn corpus:
 * SoloQ (420), Summoner's Rift (11), duration >= 900 s, Kayn in JUNGLE,
 * no early surrender, and no AFK participant.
 */
export function isCleanSoloqMatch(info: RawMatchInfoForCorpus): CleanMatchCheckResult {
  if (info.queueId !== SOLOQ_QUEUE_ID || info.mapId !== SUMMONERS_RIFT_MAP_ID) {
    return { ok: false, reason: 'WRONG_QUEUE_OR_MAP' };
  }
  const duration = Number(info.gameDuration ?? 0);
  if (!Number.isFinite(duration) || duration < MIN_CLEAN_DURATION_SEC) {
    return { ok: false, reason: 'REMAKE_OR_SHORT' };
  }
  const participants = Array.isArray(info.participants) ? info.participants : [];
  const kayn = participants.find(
    (p) => p.championId === KAYN_CHAMPION_ID && isJunglePosition(p)
  );
  if (!kayn || (kayn.teamId !== 100 && kayn.teamId !== 200)) {
    return { ok: false, reason: 'NO_KAYN_JUNGLE' };
  }
  if (participants.some((p) => p.gameEndedInEarlySurrender === true)) {
    return { ok: false, reason: 'EARLY_SURRENDER' };
  }
  const hasAfk = participants.some((p) => {
    const timePlayed = Number(p.timePlayed ?? duration);
    const totalCs =
      Number(p.totalMinionsKilled ?? 0) + Number(p.neutralMinionsKilled ?? 0);
    const dmg = Number(p.totalDamageDealtToChampions ?? 0);
    return timePlayed < MIN_PLAYER_TIME_PLAYED_SEC || (totalCs === 0 && dmg === 0);
  });
  if (hasAfk) {
    return { ok: false, reason: 'AFK_DETECTED' };
  }
  const enemyJg = participants.find(
    (p) => p.teamId !== kayn.teamId && isJunglePosition(p)
  );
  if (!enemyJg || !enemyJg.championId || enemyJg.championId <= 0) {
    return { ok: false, reason: 'MISSING_ENEMY_JUNGLER' };
  }
  return {
    ok: true,
    reason: 'OK',
    kaynParticipant: kayn,
    enemyJunglerParticipant: enemyJg,
  };
}

/**
 * Classifies final observed Kayn form strictly for descriptive storage
 * (`corpus_matches.kayn_form`) — NEVER used as a pre-draft model feature.
 */
export function classifyCorpusKaynForm(
  participant: RawMatchParticipantForCorpus,
  lethalityItemIds: ReadonlySet<number>
): CorpusKaynForm {
  if (participant.championTransform === 2) return 'BLUE';
  if (participant.championTransform === 0) return 'NONE';
  if (participant.championTransform === 1) {
    const items = [
      participant.item0,
      participant.item1,
      participant.item2,
      participant.item3,
      participant.item4,
      participant.item5,
    ].filter((id): id is number => typeof id === 'number' && id > 0);
    const lethalityCount = items.filter((id) => lethalityItemIds.has(id)).length;
    return lethalityCount >= 2 ? 'PURPLE' : 'RED';
  }
  return 'NONE';
}

export function extractPreDraftFeatures(params: {
  mapSide: CorpusMapSide;
  stratum: CorpusStratum;
  enemyJgId: number;
  enemyChampionIds: readonly number[];
  allyChampionIds: readonly number[];
  isRangedChampion: (championId: number) => boolean;
}): PreDraftFeatures {
  let enemyRangedCount = 0;
  let enemyMeleeCount = 0;
  for (const id of params.enemyChampionIds) {
    if (params.isRangedChampion(id)) enemyRangedCount++;
    else enemyMeleeCount++;
  }
  let allyRangedCount = 0;
  let allyMeleeCount = 0;
  for (const id of params.allyChampionIds) {
    if (params.isRangedChampion(id)) allyRangedCount++;
    else allyMeleeCount++;
  }
  return {
    isBlueSide: params.mapSide === 'BLUE_SIDE' ? 1 : 0,
    isMasterPlus: params.stratum === 'MASTER_PLUS' ? 1 : 0,
    enemyJgId: params.enemyJgId,
    enemyRangedCount,
    enemyMeleeCount,
    allyRangedCount,
    allyMeleeCount,
  };
}

/**
 * Extracts strictly causal per-minute feature rows (`minute >= 1`).
 * Events occurring after `frame.timestamp` are never folded into minute `t`.
 */
export function extractMinuteFrameFeatures(params: {
  frames: readonly RawTimelineFrameForCorpus[];
  kaynParticipantId: number;
  enemyJgParticipantId: number;
  kaynTeamId: 100 | 200;
  stratum: CorpusStratum;
  completedItemIds: ReadonlySet<number>;
}): MinuteFrameFeatures[] {
  const isBlueSide: 0 | 1 = params.kaynTeamId === 100 ? 1 : 0;
  const isMasterPlus: 0 | 1 = params.stratum === 'MASTER_PLUS' ? 1 : 0;

  let killsToDate = 0;
  let deathsToDate = 0;
  let assistsToDate = 0;
  let teamDragons = 0;
  let enemyDragons = 0;
  let teamGrubs = 0;
  let teamHeralds = 0;
  let controlWardsToDate = 0;
  const purchasedStack: number[] = [];

  const result: MinuteFrameFeatures[] = [];

  const sortedFrames = [...params.frames].sort(
    (a, b) => Number(a.timestamp ?? 0) - Number(b.timestamp ?? 0)
  );

  for (const frame of sortedFrames) {
    const tsMs = Number(frame.timestamp ?? 0);
    const minute = Math.round(tsMs / 60_000);

    const events = Array.isArray(frame.events) ? frame.events : [];
    for (const ev of events) {
      if (Number(ev.timestamp ?? tsMs) > tsMs) continue;
      if (ev.type === 'CHAMPION_KILL') {
        if (ev.killerId === params.kaynParticipantId) killsToDate++;
        else if (ev.victimId === params.kaynParticipantId) deathsToDate++;
        else if (
          Array.isArray(ev.assistingParticipantIds) &&
          ev.assistingParticipantIds.includes(params.kaynParticipantId)
        ) {
          assistsToDate++;
        }
      } else if (ev.type === 'ELITE_MONSTER_KILL') {
        const monster = (ev.monsterType ?? '').toUpperCase();
        const isTeam = ev.killerTeamId === params.kaynTeamId;
        if (monster === 'DRAGON') {
          if (isTeam) teamDragons++;
          else enemyDragons++;
        } else if (monster === 'HORDE' && isTeam) {
          teamGrubs++;
        } else if (monster === 'RIFTHERALD' && isTeam) {
          teamHeralds++;
        }
      } else if (ev.type === 'ITEM_PURCHASED' && ev.participantId === params.kaynParticipantId) {
        const itemId = Number(ev.itemId ?? 0);
        if (itemId > 0) {
          purchasedStack.push(itemId);
          if (itemId === CONTROL_WARD_ITEM_ID) controlWardsToDate++;
        }
      } else if (ev.type === 'ITEM_UNDO' && ev.participantId === params.kaynParticipantId) {
        const target = Number(ev.beforeId ?? ev.itemId ?? 0);
        for (let i = purchasedStack.length - 1; i >= 0; i--) {
          if (purchasedStack[i] === target) {
            purchasedStack.splice(i, 1);
            if (target === CONTROL_WARD_ITEM_ID && controlWardsToDate > 0) {
              controlWardsToDate--;
            }
            break;
          }
        }
      }
    }

    if (minute < 1) continue;

    const pf = frame.participantFrames ?? {};
    const kaynPf = pf[String(params.kaynParticipantId)];
    const enemyPf = pf[String(params.enemyJgParticipantId)];
    if (!kaynPf || !enemyPf) continue;

    const kaynCs =
      Number(kaynPf.minionsKilled ?? 0) + Number(kaynPf.jungleMinionsKilled ?? 0);
    const enemyCs =
      Number(enemyPf.minionsKilled ?? 0) + Number(enemyPf.jungleMinionsKilled ?? 0);
    const completedItemsCount = purchasedStack.filter((id) =>
      params.completedItemIds.has(id)
    ).length;

    result.push({
      minute,
      isBlueSide,
      goldDiff: Math.round(Number(kaynPf.totalGold ?? 0) - Number(enemyPf.totalGold ?? 0)),
      xpDiff: Math.round(Number(kaynPf.xp ?? 0) - Number(enemyPf.xp ?? 0)),
      csDiff: Math.round(kaynCs - enemyCs),
      levelDiff: Number(kaynPf.level ?? 1) - Number(enemyPf.level ?? 1),
      unspentGold: Math.round(Number(kaynPf.currentGold ?? 0)),
      killsToDate,
      deathsToDate,
      assistsToDate,
      teamDragons,
      enemyDragons,
      teamGrubs,
      teamHeralds,
      completedItemsCount,
      controlWardsToDate,
      isMasterPlus,
    });
  }

  return result;
}

export function extractKeyEvents(params: {
  frames: readonly RawTimelineFrameForCorpus[];
  kaynParticipantId: number;
  kaynTeamId: 100 | 200;
}): CorpusKeyEvent[] {
  const sortedFrames = [...params.frames].sort(
    (a, b) => Number(a.timestamp ?? 0) - Number(b.timestamp ?? 0)
  );
  const frameGoldByMin = new Map<number, number>();
  const allElite: Array<{ timestampSec: number; monsterType: string; killerTeamId: number | null; x: number | null; y: number | null }> = [];
  const rawDeaths: Array<{ timestampSec: number; x: number | null; y: number | null }> = [];

  for (const frame of sortedFrames) {
    const minute = Math.round(Number(frame.timestamp ?? 0) / 60_000);
    const kaynPf = frame.participantFrames?.[String(params.kaynParticipantId)];
    if (kaynPf && typeof kaynPf.currentGold === 'number') {
      frameGoldByMin.set(minute, Math.round(kaynPf.currentGold));
    }
    const events = Array.isArray(frame.events) ? frame.events : [];
    for (const ev of events) {
      const tsSec = Math.round(Number(ev.timestamp ?? frame.timestamp ?? 0) / 1000);
      const x = typeof ev.position?.x === 'number' ? Math.round(ev.position.x) : null;
      const y = typeof ev.position?.y === 'number' ? Math.round(ev.position.y) : null;
      if (ev.type === 'CHAMPION_KILL' && ev.victimId === params.kaynParticipantId) {
        rawDeaths.push({ timestampSec: tsSec, x, y });
      } else if (ev.type === 'ELITE_MONSTER_KILL' && typeof ev.monsterType === 'string') {
        allElite.push({
          timestampSec: tsSec,
          monsterType: ev.monsterType.toUpperCase(),
          killerTeamId: typeof ev.killerTeamId === 'number' ? ev.killerTeamId : null,
          x,
          y,
        });
      }
    }
  }

  const keyEvents: CorpusKeyEvent[] = [];

  for (const d of rawDeaths) {
    const deathMin = Math.floor(d.timestampSec / 60);
    let currentGoldBefore: number | null = null;
    for (const [fMin, gold] of frameGoldByMin.entries()) {
      if (fMin <= deathMin) {
        currentGoldBefore = gold;
      }
    }
    const nextObj = allElite
      .filter((o) => o.timestampSec >= d.timestampSec)
      .sort((a, b) => a.timestampSec - b.timestampSec)[0];
    const secToNextObj = nextObj ? nextObj.timestampSec - d.timestampSec : null;
    const lostObj90s: 0 | 1 = allElite.some(
      (o) =>
        o.timestampSec >= d.timestampSec &&
        o.timestampSec - d.timestampSec <= 90 &&
        o.killerTeamId !== null &&
        o.killerTeamId !== params.kaynTeamId
    )
      ? 1
      : 0;

    keyEvents.push({
      eventType: 'DEATH',
      timestampSec: d.timestampSec,
      minute: deathMin,
      x: d.x,
      y: d.y,
      currentGoldBefore,
      secToNextObj,
      lostObj90s,
      monsterType: null,
    });
  }

  for (const o of allElite) {
    keyEvents.push({
      eventType: 'OBJECTIVE',
      timestampSec: o.timestampSec,
      minute: Math.floor(o.timestampSec / 60),
      x: o.x,
      y: o.y,
      currentGoldBefore: null,
      secToNextObj: null,
      lostObj90s: o.killerTeamId !== null && o.killerTeamId !== params.kaynTeamId ? 1 : 0,
      monsterType: o.monsterType,
    });
  }

  return keyEvents.sort((a, b) => a.timestampSec - b.timestampSec);
}

/**
 * Quantizes a numeric feature vector into uint8 bytes using per-dimension
 * `[min, max]` bounds for compact `situation-index` storage.
 */
export function quantizeFeatureVectorUint8(
  vector: readonly number[],
  mins: readonly number[],
  maxs: readonly number[]
): Uint8Array {
  const out = new Uint8Array(vector.length);
  for (let i = 0; i < vector.length; i++) {
    const min = mins[i] ?? 0;
    const max = maxs[i] ?? 1;
    const span = max - min;
    if (span <= 0) {
      out[i] = 0;
      continue;
    }
    const clamped = Math.max(min, Math.min(max, vector[i] ?? min));
    out[i] = Math.round(((clamped - min) / span) * 255);
  }
  return out;
}

export function dequantizeFeatureVectorUint8(
  bytes: Uint8Array,
  mins: readonly number[],
  maxs: readonly number[]
): number[] {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const min = mins[i] ?? 0;
    const max = maxs[i] ?? 1;
    out.push(min + ((bytes[i] ?? 0) / 255) * (max - min));
  }
  return out;
}

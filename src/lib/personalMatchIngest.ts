import type {
  ItemStaticData,
  KaynForm,
  MapSide,
  Role,
  SpellSlot,
} from '@/engine/types';
import {
  NormalizedPersonalMatchSchema,
  PERSONAL_MATCH_SCHEMA_VERSION,
  type NormalizedPersonalMatch,
  type NormalizedTimeline,
  type PersonalMatchSource,
  type PersonalTransform,
  type QueueBucket,
  type TimelineItemPurchaseEvent,
  type TimelineMinuteFrame,
  type TimelineSkillLevelEvent,
} from '@/lib/personalCoachSchemas';
import { extractGamesFromMatchList } from '@/lib/lcuFixtureSanitizer';
import type { LcuClientAdapter } from '@/lib/lcuAdapter';
import { RiotRateLimiter } from '@/lib/riotOtpSync';

const KAYN_CHAMPION_ID = 141;
const REMAKE_DURATION_SEC = 300;
const SKILL_SLOT_MAP: Readonly<Record<number, SpellSlot>> = {
  1: 'Q',
  2: 'W',
  3: 'E',
  4: 'R',
};

export function classifyQueueBucket(queueId: number): QueueBucket {
  if (queueId === 420) return 'SOLOQ';
  if (queueId === 440) return 'FLEX';
  if (queueId === 400 || queueId === 430 || queueId === 490) return 'NORMAL';
  return 'OTHER';
}

function asNumOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function asIntOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 ? val : null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function mapRole(raw: unknown): Role | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.toUpperCase();
  if (upper === 'TOP') return 'TOP';
  if (upper === 'JUNGLE') return 'JUNGLE';
  if (upper === 'MIDDLE' || upper === 'MID') return 'MID';
  if (upper === 'BOTTOM' || upper === 'BOT' || upper === 'ADC') return 'ADC';
  if (upper === 'UTILITY' || upper === 'SUPPORT') return 'SUPPORT';
  return null;
}

function mapMapSide(teamId: unknown): MapSide | null {
  if (teamId === 100) return 'BLUE_SIDE';
  if (teamId === 200) return 'RED_SIDE';
  return null;
}

function mapTransform(raw: unknown): PersonalTransform | null {
  if (raw === 1) return 'RHAAST';
  if (raw === 2) return 'SHADOW_ASSASSIN';
  if (raw === 0) return 'NONE';
  return null;
}

function extractItemsArray(stats: Record<string, unknown>): number[] {
  const result: number[] = [];
  for (let i = 0; i <= 5; i++) {
    const val = asIntOrNull(stats[`item${i}`]);
    if (val && val > 0) result.push(val);
  }
  return result;
}

function extractPerkVars(stats: Record<string, unknown>): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(stats)) {
    if (/^perk\d+Var[1-3]$/.test(key) && typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function extractChallenges(raw: unknown): Record<string, number> | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function normalizeTimeline(
  rawTimeline: unknown,
  localParticipantId: number,
  enemyJgParticipantId: number | null,
  localTeamId: number | null,
  participantChampionsById?: ReadonlyMap<number, number>
): NormalizedTimeline | null {
  const tlObj = asRecord(rawTimeline);
  const infoObj = asRecord(tlObj?.info) ?? tlObj;
  const rawFrames = asArray(infoObj?.frames);
  if (rawFrames.length === 0) return null;

  const frames: TimelineMinuteFrame[] = [];
  const itemEvents: TimelineItemPurchaseEvent[] = [];
  const skillEvents: TimelineSkillLevelEvent[] = [];
  const deaths: NormalizedTimeline['deaths'] = [];
  const kills: NormalizedTimeline['kills'] = [];
  const objectives: NormalizedTimeline['objectives'] = [];
  const buildings: NormalizedTimeline['buildings'] = [];
  let transformMinuteSec: number | null = null;
  let inferredSkillLevel = 0;

  for (let idx = 0; idx < rawFrames.length; idx++) {
    const frame = asRecord(rawFrames[idx]);
    if (!frame) continue;
    const timestampMs = asNumOrNull(frame.timestamp) ?? idx * 60_000;
    const timestampSec = Math.round(timestampMs / 1000);
    const minute = Math.round(timestampSec / 60);

    const pFrames = asRecord(frame.participantFrames);
    const localPf = asRecord(pFrames?.[String(localParticipantId)]);
    const enemyPf =
      enemyJgParticipantId !== null
        ? asRecord(pFrames?.[String(enemyJgParticipantId)])
        : null;
    const localPos = asRecord(localPf?.position);

    const enemyMinions = asIntOrNull(enemyPf?.minionsKilled);
    const enemyJgMinions = asIntOrNull(enemyPf?.jungleMinionsKilled);

    frames.push({
      minute,
      timestampSec,
      gold: asNumOrNull(localPf?.totalGold),
      currentGold: asNumOrNull(localPf?.currentGold),
      xp: asNumOrNull(localPf?.xp),
      level: asIntOrNull(localPf?.level),
      minionsKilled: asIntOrNull(localPf?.minionsKilled),
      jungleMinionsKilled: asIntOrNull(localPf?.jungleMinionsKilled),
      x: asNumOrNull(localPos?.x),
      y: asNumOrNull(localPos?.y),
      enemyJgGold: asNumOrNull(enemyPf?.totalGold),
      enemyJgXp: asNumOrNull(enemyPf?.xp),
      enemyJgCs:
        enemyMinions !== null || enemyJgMinions !== null
          ? (enemyMinions ?? 0) + (enemyJgMinions ?? 0)
          : null,
      enemyJgLevel: asIntOrNull(enemyPf?.level),
    });

    for (const evRaw of asArray(frame.events)) {
      const ev = asRecord(evRaw);
      if (!ev || typeof ev.type !== 'string') continue;
      const evSec = Math.round((asNumOrNull(ev.timestamp) ?? timestampMs) / 1000);
      const pos = asRecord(ev.position);
      const px = asNumOrNull(pos?.x);
      const py = asNumOrNull(pos?.y);

      if (ev.type === 'CHAMPION_TRANSFORM' && ev.participantId === localParticipantId) {
        transformMinuteSec = evSec;
      }

      if (
        (ev.type === 'ITEM_PURCHASED' ||
          ev.type === 'ITEM_UNDO' ||
          ev.type === 'ITEM_SOLD' ||
          ev.type === 'ITEM_DESTROYED') &&
        ev.participantId === localParticipantId
      ) {
        const itemId = asIntOrNull(ev.itemId) ?? asIntOrNull(ev.beforeId) ?? 0;
        itemEvents.push({
          timestampSec: evSec,
          type: ev.type,
          itemId,
          beforeId: asIntOrNull(ev.beforeId),
          afterId: asIntOrNull(ev.afterId),
        });
      }

      if (
        ev.type === 'SKILL_LEVEL_UP' &&
        ev.participantId === localParticipantId
      ) {
        const slot = SKILL_SLOT_MAP[Number(ev.skillSlot)];
        if (slot) {
          inferredSkillLevel += 1;
          skillEvents.push({
            timestampSec: evSec,
            skillSlot: slot,
            level: inferredSkillLevel <= 18 ? inferredSkillLevel : null,
          });
        }
      }

      if (ev.type === 'CHAMPION_KILL') {
        if (ev.victimId === localParticipantId) {
          const killerId = asIntOrNull(ev.killerId);
          const assisting = asArray(ev.assistingParticipantIds);
          deaths.push({
            timestampSec: evSec,
            x: px,
            y: py,
            killerChampionId:
              killerId !== null && participantChampionsById
                ? (participantChampionsById.get(killerId) ?? null)
                : null,
            assistingCount: Array.isArray(ev.assistingParticipantIds) ? assisting.length : null,
            causeTag: null,
          });
        } else if (ev.killerId === localParticipantId) {
          const victimId = asIntOrNull(ev.victimId);
          kills.push({
            timestampSec: evSec,
            x: px,
            y: py,
            victimChampionId:
              victimId !== null && participantChampionsById
                ? (participantChampionsById.get(victimId) ?? null)
                : null,
          });
        }
      }

      if (ev.type === 'ELITE_MONSTER_KILL' && typeof ev.monsterType === 'string') {
        const assisting = asArray(ev.assistingParticipantIds);
        const involved =
          ev.killerId === localParticipantId || assisting.includes(localParticipantId);
        const killerTeamId =
          asIntOrNull(ev.killerTeamId) ??
          (involved && localTeamId ? localTeamId : null);
        objectives.push({
          timestampSec: evSec,
          monsterType: ev.monsterType,
          monsterSubType:
            typeof ev.monsterSubType === 'string' ? ev.monsterSubType : null,
          teamId: killerTeamId,
          x: px,
          y: py,
          participantInvolved: involved,
          assistingCount: Array.isArray(ev.assistingParticipantIds) ? assisting.length : null,
        });
      }

      if (ev.type === 'BUILDING_KILL' && typeof ev.buildingType === 'string') {
        buildings.push({
          timestampSec: evSec,
          teamId: asIntOrNull(ev.teamId),
          buildingType: ev.buildingType,
          laneType: typeof ev.laneType === 'string' ? ev.laneType : null,
          x: px,
          y: py,
        });
      }
    }
  }

  return {
    frames,
    itemEvents,
    skillEvents,
    deaths,
    kills,
    objectives,
    buildings,
    transformMinuteSec,
  };
}

export function suggestStyleFromItems(
  transform: PersonalTransform | null,
  items: readonly number[],
  itemsById: ReadonlyMap<number, ItemStaticData>
): KaynForm | null {
  if (transform === 'SHADOW_ASSASSIN') return 'BLUE';
  if (transform === 'NONE') return null;

  let lethalityCount = 0;
  let tankDefenseCount = 0;
  for (const id of items) {
    const it = itemsById.get(id);
    if (!it) continue;
    if (it.stats.lethality > 0) lethalityCount++;
    if (it.stats.hp >= 350 && (it.stats.armor >= 30 || it.stats.mr >= 30)) {
      tankDefenseCount++;
    }
  }

  if (lethalityCount >= 2 && tankDefenseCount === 0) return 'PURPLE';
  if (items.includes(6699) || items.includes(3179)) {
    if (lethalityCount >= 1 && tankDefenseCount === 0) return 'PURPLE';
  }
  if (transform === 'RHAAST') return 'RED';
  if (lethalityCount >= 2) return 'PURPLE';
  return items.length > 0 ? 'RED' : null;
}

export function normalizeLcuPersonalMatch(params: {
  gameDetail: unknown;
  timeline: unknown;
  localSummonerId: number;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
}): NormalizedPersonalMatch | null {
  const game = asRecord(params.gameDetail);
  if (!game) return null;

  const mapId = Number(game.mapId);
  const durationSec = Math.round(asNumOrNull(game.gameDuration) ?? 0);
  if (mapId !== 11) return null;
  if (durationSec < REMAKE_DURATION_SEC) return null;

  const gameId = Number(game.gameId);
  const platformId =
    typeof game.platformId === 'string' && game.platformId.trim()
      ? game.platformId.toUpperCase()
      : '';
  if (!Number.isInteger(gameId) || gameId <= 0 || !platformId) return null;

  const identities = asArray(game.participantIdentities)
    .map(asRecord)
    .filter(Boolean) as Record<string, unknown>[];
  const localIdentity = identities.find((id) => {
    const player = asRecord(id.player);
    return Number(player?.summonerId) === params.localSummonerId;
  });
  const localParticipantId = Number(localIdentity?.participantId);
  if (!Number.isInteger(localParticipantId) || localParticipantId <= 0) {
    return null;
  }

  const participants = asArray(game.participants)
    .map(asRecord)
    .filter(Boolean) as Record<string, unknown>[];
  const localP = participants.find(
    (p) => Number(p.participantId) === localParticipantId
  );
  if (!localP || Number(localP.championId) !== KAYN_CHAMPION_ID) {
    return null;
  }

  const localTeamId = asIntOrNull(localP.teamId);
  const localStats = asRecord(localP.stats) ?? {};
  const localTimelineMeta = asRecord(localP.timeline);

  const enemies = participants.filter((p) => p.teamId !== localTeamId);
  const allies = participants.filter(
    (p) => p.teamId === localTeamId && Number(p.participantId) !== localParticipantId
  );
  const enemyJg = enemies.find((p) => {
    const tl = asRecord(p.timeline);
    return mapRole(p.teamPosition ?? tl?.lane) === 'JUNGLE';
  });

  const teamKills = participants
    .filter((p) => p.teamId === localTeamId)
    .reduce((sum, p) => {
      const k = asIntOrNull(asRecord(p.stats)?.kills);
      return sum + (k ?? 0);
    }, 0);

  const laneMinions = asIntOrNull(localStats.totalMinionsKilled);
  const jgMinions = asIntOrNull(localStats.neutralMinionsKilled);
  const items = extractItemsArray(localStats);
  const transform = mapTransform(localP.championTransform);
  const style = params.itemsById
    ? suggestStyleFromItems(transform, items, params.itemsById)
    : null;

  const participantChampionsById = new Map<number, number>();
  for (const p of participants) {
    const pid = asIntOrNull(p.participantId);
    const cid = asIntOrNull(p.championId);
    if (pid !== null && cid !== null && cid > 0) {
      participantChampionsById.set(pid, cid);
    }
  }

  const timeline = params.timeline
    ? normalizeTimeline(
        params.timeline,
        localParticipantId,
        enemyJg ? Number(enemyJg.participantId) : null,
        localTeamId,
        participantChampionsById
      )
    : null;

  const queueId = asIntOrNull(game.queueId) ?? 0;
  const fieldProvenance: Record<string, PersonalMatchSource> = {
    stats: 'LCU',
    items: 'LCU',
    win: 'LCU',
  };
  if (transform !== null) fieldProvenance.transform = 'LCU';
  if (timeline !== null) fieldProvenance.timeline = 'LCU';

  return NormalizedPersonalMatchSchema.parse({
    schemaVersion: PERSONAL_MATCH_SCHEMA_VERSION,
    matchKey: `${platformId}_${gameId}`,
    platformId,
    gameId,
    queueId,
    queueBucket: classifyQueueBucket(queueId),
    mapId: 11,
    gameVersion: typeof game.gameVersion === 'string' ? game.gameVersion : 'unknown',
    gameCreation: asIntOrNull(game.gameCreation) ?? 0,
    gameDurationSec: durationSec,
    isRemake: false,
    win: typeof localStats.win === 'boolean' ? localStats.win : null,
    sources: ['LCU'],
    fieldProvenance,
    championId: 141,
    role: mapRole(localP.teamPosition ?? localTimelineMeta?.lane),
    mapSide: mapMapSide(localTeamId),
    transform,
    style,
    enemyJunglerId: enemyJg ? asIntOrNull(enemyJg.championId) : null,
    enemyChampionIds: enemies
      .map((p) => asIntOrNull(p.championId))
      .filter((id): id is number => id !== null && id > 0),
    allyChampionIds: allies
      .map((p) => asIntOrNull(p.championId))
      .filter((id): id is number => id !== null && id > 0),
    stats: {
      kills: asIntOrNull(localStats.kills),
      deaths: asIntOrNull(localStats.deaths),
      assists: asIntOrNull(localStats.assists),
      laneMinionsKilled: laneMinions,
      jungleMinionsKilled: jgMinions,
      totalCs:
        laneMinions !== null || jgMinions !== null
          ? (laneMinions ?? 0) + (jgMinions ?? 0)
          : null,
      totalDamageToChampions: asNumOrNull(localStats.totalDamageDealtToChampions),
      visionScore: asNumOrNull(localStats.visionScore),
      controlWardsBought: asIntOrNull(localStats.visionWardsBoughtInGame),
      wardsKilled: asIntOrNull(localStats.wardsKilled),
      teamKills: teamKills > 0 ? teamKills : null,
      items,
      keystoneRuneId: asIntOrNull(localStats.perk0),
      perkVars: extractPerkVars(localStats),
      totalTimeSpentDeadSec: asNumOrNull(localStats.totalTimeSpentDead),
      challenges: extractChallenges(localP.challenges),
    },
    timeline,
    postGameReview: null,
  });
}

export function normalizeRiotApiPersonalMatch(params: {
  match: unknown;
  timeline: unknown;
  trackedPuuid: string;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
}): NormalizedPersonalMatch | null {
  const matchObj = asRecord(params.match);
  const metadata = asRecord(matchObj?.metadata);
  const info = asRecord(matchObj?.info);
  if (!info) return null;

  const mapId = Number(info.mapId);
  const durationSec = Math.round(asNumOrNull(info.gameDuration) ?? 0);
  if (mapId !== 11 || durationSec < REMAKE_DURATION_SEC) return null;

  const matchIdStr = typeof metadata?.matchId === 'string' ? metadata.matchId : '';
  const platformFromId = matchIdStr.includes('_') ? matchIdStr.split('_')[0] : '';
  const platformId = (
    typeof info.platformId === 'string' && info.platformId.trim()
      ? info.platformId
      : platformFromId ?? ''
  ).toUpperCase();
  const gameId = Number(info.gameId ?? (matchIdStr.split('_')[1] ?? NaN));
  if (!Number.isInteger(gameId) || gameId <= 0 || !platformId) return null;

  const participants = asArray(info.participants)
    .map(asRecord)
    .filter(Boolean) as Record<string, unknown>[];
  const localP = participants.find(
    (p) => p.puuid === params.trackedPuuid && Number(p.championId) === KAYN_CHAMPION_ID
  );
  if (!localP) return null;

  const localParticipantId = Number(localP.participantId);
  const localTeamId = asIntOrNull(localP.teamId);
  const enemies = participants.filter((p) => p.teamId !== localTeamId);
  const allies = participants.filter(
    (p) => p.teamId === localTeamId && Number(p.participantId) !== localParticipantId
  );
  const enemyJg = enemies.find(
    (p) => mapRole(p.teamPosition ?? p.individualPosition) === 'JUNGLE'
  );

  const teamKills = participants
    .filter((p) => p.teamId === localTeamId)
    .reduce((sum, p) => sum + (asIntOrNull(p.kills) ?? 0), 0);

  const items = extractItemsArray(localP);
  const transform = mapTransform(localP.championTransform);
  const style = params.itemsById
    ? suggestStyleFromItems(transform, items, params.itemsById)
    : null;

  const laneMinions = asIntOrNull(localP.totalMinionsKilled);
  const jgMinions = asIntOrNull(localP.neutralMinionsKilled);

  const perksObj = asRecord(localP.perks);
  const primaryStyle = asRecord(asArray(perksObj?.styles)[0]);
  const primarySelection = asRecord(asArray(primaryStyle?.selections)[0]);
  const keystoneRuneId = asIntOrNull(primarySelection?.perk);

  const participantChampionsById = new Map<number, number>();
  for (const p of participants) {
    const pid = asIntOrNull(p.participantId);
    const cid = asIntOrNull(p.championId);
    if (pid !== null && cid !== null && cid > 0) {
      participantChampionsById.set(pid, cid);
    }
  }

  const timeline = params.timeline
    ? normalizeTimeline(
        params.timeline,
        localParticipantId,
        enemyJg ? Number(enemyJg.participantId) : null,
        localTeamId,
        participantChampionsById
      )
    : null;

  const queueId = asIntOrNull(info.queueId) ?? 0;
  const challenges = extractChallenges(localP.challenges);
  const fieldProvenance: Record<string, PersonalMatchSource> = {
    stats: 'RIOT_API',
    items: 'RIOT_API',
    win: 'RIOT_API',
  };
  if (transform !== null) fieldProvenance.transform = 'RIOT_API';
  if (timeline !== null) fieldProvenance.timeline = 'RIOT_API';
  if (challenges !== null) fieldProvenance.challenges = 'RIOT_API';

  return NormalizedPersonalMatchSchema.parse({
    schemaVersion: PERSONAL_MATCH_SCHEMA_VERSION,
    matchKey: `${platformId}_${gameId}`,
    platformId,
    gameId,
    queueId,
    queueBucket: classifyQueueBucket(queueId),
    mapId: 11,
    gameVersion: typeof info.gameVersion === 'string' ? info.gameVersion : 'unknown',
    gameCreation: asIntOrNull(info.gameCreation) ?? 0,
    gameDurationSec: durationSec,
    isRemake: false,
    win: typeof localP.win === 'boolean' ? localP.win : null,
    sources: ['RIOT_API'],
    fieldProvenance,
    championId: 141,
    role: mapRole(localP.teamPosition ?? localP.individualPosition),
    mapSide: mapMapSide(localTeamId),
    transform,
    style,
    enemyJunglerId: enemyJg ? asIntOrNull(enemyJg.championId) : null,
    enemyChampionIds: enemies
      .map((p) => asIntOrNull(p.championId))
      .filter((id): id is number => id !== null && id > 0),
    allyChampionIds: allies
      .map((p) => asIntOrNull(p.championId))
      .filter((id): id is number => id !== null && id > 0),
    stats: {
      kills: asIntOrNull(localP.kills),
      deaths: asIntOrNull(localP.deaths),
      assists: asIntOrNull(localP.assists),
      laneMinionsKilled: laneMinions,
      jungleMinionsKilled: jgMinions,
      totalCs:
        laneMinions !== null || jgMinions !== null
          ? (laneMinions ?? 0) + (jgMinions ?? 0)
          : null,
      totalDamageToChampions: asNumOrNull(localP.totalDamageDealtToChampions),
      visionScore: asNumOrNull(localP.visionScore),
      controlWardsBought: asIntOrNull(localP.visionWardsBoughtInGame),
      wardsKilled: asIntOrNull(localP.wardsKilled),
      teamKills: teamKills > 0 ? teamKills : null,
      items,
      keystoneRuneId,
      perkVars: null,
      totalTimeSpentDeadSec: asNumOrNull(localP.totalTimeSpentDead),
      challenges,
    },
    timeline,
    postGameReview: null,
  });
}

/**
 * Merges two normalized timelines preferring the richer source (e.g. Riot API
 * provides `itemEvents`, `skillEvents` and `transformMinuteSec` that LCU lacks).
 */
export function mergeTimelines(
  existing: NormalizedTimeline | null,
  incoming: NormalizedTimeline | null
): { timeline: NormalizedTimeline | null; upgradedFromIncoming: boolean } {
  if (!existing && !incoming) {
    return { timeline: null, upgradedFromIncoming: false };
  }
  if (!existing && incoming) {
    return { timeline: incoming, upgradedFromIncoming: true };
  }
  if (existing && !incoming) {
    return { timeline: existing, upgradedFromIncoming: false };
  }

  const ex = existing!;
  const inc = incoming!;
  const exRichness =
    ex.itemEvents.length + ex.skillEvents.length + (ex.transformMinuteSec !== null ? 5 : 0);
  const incRichness =
    inc.itemEvents.length + inc.skillEvents.length + (inc.transformMinuteSec !== null ? 5 : 0);

  const upgraded =
    incRichness > exRichness ||
    (ex.itemEvents.length === 0 && inc.itemEvents.length > 0) ||
    (ex.skillEvents.length === 0 && inc.skillEvents.length > 0) ||
    (ex.transformMinuteSec === null && inc.transformMinuteSec !== null);

  const mergedDeaths = (inc.deaths.length >= ex.deaths.length ? inc.deaths : ex.deaths).map(
    (d, idx) => ({
      ...d,
      causeTag: ex.deaths[idx]?.causeTag ?? d.causeTag ?? null,
      killerChampionId: d.killerChampionId ?? ex.deaths[idx]?.killerChampionId ?? null,
      assistingCount: d.assistingCount ?? ex.deaths[idx]?.assistingCount ?? null,
    })
  );

  const mergedKills = (inc.kills.length >= ex.kills.length ? inc.kills : ex.kills).map(
    (k, idx) => ({
      ...k,
      victimChampionId: k.victimChampionId ?? ex.kills[idx]?.victimChampionId ?? null,
    })
  );

  const mergedObjectives = (
    inc.objectives.length >= ex.objectives.length ? inc.objectives : ex.objectives
  ).map((o, idx) => ({
    ...o,
    assistingCount: o.assistingCount ?? ex.objectives[idx]?.assistingCount ?? null,
  }));

  return {
    timeline: {
      frames: inc.frames.length >= ex.frames.length ? inc.frames : ex.frames,
      itemEvents: inc.itemEvents.length > ex.itemEvents.length ? inc.itemEvents : ex.itemEvents,
      skillEvents: inc.skillEvents.length > ex.skillEvents.length ? inc.skillEvents : ex.skillEvents,
      deaths: mergedDeaths,
      kills: mergedKills,
      objectives: mergedObjectives,
      buildings:
        (inc.buildings?.length ?? 0) >= (ex.buildings?.length ?? 0)
          ? (inc.buildings ?? [])
          : (ex.buildings ?? []),
      transformMinuteSec: ex.transformMinuteSec ?? inc.transformMinuteSec,
    },
    upgradedFromIncoming: upgraded,
  };
}

/**
 * Merges two records sharing the same `platformId + gameId` matchKey.
 * Missing (`null`) fields are filled from the incoming record, recording `fieldProvenance`.
 */
export function mergePersonalMatches(
  existing: NormalizedPersonalMatch,
  incoming: NormalizedPersonalMatch
): NormalizedPersonalMatch {
  const sources = Array.from(new Set([...existing.sources, ...incoming.sources]));
  const provenance: Record<string, PersonalMatchSource> = {
    ...existing.fieldProvenance,
  };
  const incomingSource = incoming.sources[0] ?? 'RIOT_API';

  const pickField = <T>(
    fieldName: string,
    prevVal: T | null,
    nextVal: T | null
  ): T | null => {
    if (prevVal === null && nextVal !== null) {
      provenance[fieldName] = incomingSource;
      return nextVal;
    }
    return prevVal;
  };

  const mergedTl = mergeTimelines(existing.timeline, incoming.timeline);
  if (mergedTl.upgradedFromIncoming) {
    provenance.timeline = incomingSource;
  }

  return NormalizedPersonalMatchSchema.parse({
    ...existing,
    sources,
    fieldProvenance: provenance,
    role: pickField('role', existing.role, incoming.role),
    mapSide: pickField('mapSide', existing.mapSide, incoming.mapSide),
    transform: pickField('transform', existing.transform, incoming.transform),
    style: pickField('style', existing.style, incoming.style),
    enemyJunglerId: pickField(
      'enemyJunglerId',
      existing.enemyJunglerId,
      incoming.enemyJunglerId
    ),
    enemyChampionIds:
      existing.enemyChampionIds.length > 0
        ? existing.enemyChampionIds
        : incoming.enemyChampionIds,
    allyChampionIds:
      existing.allyChampionIds.length > 0
        ? existing.allyChampionIds
        : incoming.allyChampionIds,
    stats: {
      kills: pickField('kills', existing.stats.kills, incoming.stats.kills),
      deaths: pickField('deaths', existing.stats.deaths, incoming.stats.deaths),
      assists: pickField('assists', existing.stats.assists, incoming.stats.assists),
      laneMinionsKilled: pickField(
        'laneMinionsKilled',
        existing.stats.laneMinionsKilled,
        incoming.stats.laneMinionsKilled
      ),
      jungleMinionsKilled: pickField(
        'jungleMinionsKilled',
        existing.stats.jungleMinionsKilled,
        incoming.stats.jungleMinionsKilled
      ),
      totalCs: pickField('totalCs', existing.stats.totalCs, incoming.stats.totalCs),
      totalDamageToChampions: pickField(
        'totalDamageToChampions',
        existing.stats.totalDamageToChampions,
        incoming.stats.totalDamageToChampions
      ),
      visionScore: pickField(
        'visionScore',
        existing.stats.visionScore,
        incoming.stats.visionScore
      ),
      controlWardsBought: pickField(
        'controlWardsBought',
        existing.stats.controlWardsBought,
        incoming.stats.controlWardsBought
      ),
      wardsKilled: pickField(
        'wardsKilled',
        existing.stats.wardsKilled,
        incoming.stats.wardsKilled
      ),
      teamKills: pickField(
        'teamKills',
        existing.stats.teamKills,
        incoming.stats.teamKills
      ),
      items:
        existing.stats.items.length > 0 ? existing.stats.items : incoming.stats.items,
      keystoneRuneId: pickField(
        'keystoneRuneId',
        existing.stats.keystoneRuneId,
        incoming.stats.keystoneRuneId
      ),
      perkVars: pickField('perkVars', existing.stats.perkVars, incoming.stats.perkVars),
      totalTimeSpentDeadSec: pickField(
        'totalTimeSpentDeadSec',
        existing.stats.totalTimeSpentDeadSec,
        incoming.stats.totalTimeSpentDeadSec
      ),
      challenges: pickField(
        'challenges',
        existing.stats.challenges,
        incoming.stats.challenges
      ),
    },
    timeline: mergedTl.timeline,
    postGameReview: existing.postGameReview ?? incoming.postGameReview,
  });
}

export interface IngestedMatchRecord {
  match: NormalizedPersonalMatch;
  rawPayload: unknown;
  source: PersonalMatchSource;
}

const LCU_SUMMONER_TIMEOUT_MS = 5_000;
const LCU_HISTORY_TIMEOUT_MS = 15_000;

export async function fetchPersonalMatchesFromLcu(params: {
  adapter: LcuClientAdapter;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
}): Promise<{ records: IngestedMatchRecord[]; historyCount: number; warning: string | null }> {
  const creds = await params.adapter.discoverCredentials();
  if (!creds) {
    return {
      records: [],
      historyCount: 0,
      warning: 'Cliente de LoL cerrado o no detectado.',
    };
  }

  const summoner = await params.adapter.getJson<Record<string, unknown>>(
    creds,
    '/lol-summoner/v1/current-summoner',
    LCU_SUMMONER_TIMEOUT_MS
  );
  const puuid = typeof summoner.puuid === 'string' ? summoner.puuid : '';
  const summonerId = Number(summoner.summonerId);
  if (!puuid || !Number.isInteger(summonerId) || summonerId <= 0) {
    return {
      records: [],
      historyCount: 0,
      warning: 'No se pudo identificar tu cuenta local desde el cliente.',
    };
  }

  const matchList = await params.adapter.getJson<unknown>(
    creds,
    `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches`,
    LCU_HISTORY_TIMEOUT_MS
  );
  const games = extractGamesFromMatchList(matchList);
  const records: IngestedMatchRecord[] = [];

  for (const g of games) {
    const gameSummary = asRecord(g);
    const gameId = Number(gameSummary?.gameId);
    if (!Number.isInteger(gameId) || gameId <= 0) continue;
    const gameDetail = await params.adapter
      .getJson<unknown>(creds, `/lol-match-history/v1/games/${gameId}`, LCU_HISTORY_TIMEOUT_MS)
      .catch(() => null);
    if (!gameDetail) continue;

    const timeline = await params.adapter
      .getJson<unknown>(
        creds,
        `/lol-match-history/v1/game-timelines/${gameId}`,
        LCU_HISTORY_TIMEOUT_MS
      )
      .catch(() => null);

    const normalized = normalizeLcuPersonalMatch({
      gameDetail,
      timeline,
      localSummonerId: summonerId,
      itemsById: params.itemsById,
    });
    if (!normalized) continue;

    records.push({
      match: normalized,
      rawPayload: { gameDetail, timeline },
      source: 'LCU',
    });
  }

  const warning =
    games.length <= 1
      ? 'El cliente LCU devolvió 1 partida o menos (posible bug reportado en oct 2026). Podés complementar con RIOT_API_KEY.'
      : null;

  return { records, historyCount: games.length, warning };
}

export async function fetchPersonalMatchesFromRiotApi(params: {
  apiKey: string;
  gameName: string;
  tagLine: string;
  region?: 'americas' | 'europe' | 'asia';
  maxKaynMatches?: number;
  maxScanMatches?: number;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  fetchFn?: typeof fetch;
  rateLimiter?: RiotRateLimiter;
}): Promise<{ records: IngestedMatchRecord[]; scannedCount: number; warning: string | null }> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    return {
      records: [],
      scannedCount: 0,
      warning: 'RIOT_API_KEY no configurada. Seguimos usando solo LCU.',
    };
  }
  const region = params.region ?? 'americas';
  const maxKayn = Math.min(50, Math.max(1, params.maxKaynMatches ?? 50));
  const maxScan = Math.min(200, Math.max(10, params.maxScanMatches ?? 100));
  const limiter = params.rateLimiter ?? new RiotRateLimiter();
  const fetchFn = params.fetchFn ?? fetch;

  try {
    const accountUrl = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
      params.gameName.trim()
    )}/${encodeURIComponent(params.tagLine.trim())}`;
    const account = await limiter.requestJson<{ puuid?: string }>(
      accountUrl,
      apiKey,
      fetchFn
    );
    if (!account?.puuid) {
      return {
        records: [],
        scannedCount: 0,
        warning: `No se encontró el Riot ID ${params.gameName}#${params.tagLine} en ${region}.`,
      };
    }

    const matchIdsUrl = `https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
      account.puuid
    )}/ids?start=0&count=${maxScan}`;
    const ids =
      (await limiter.requestJson<string[]>(matchIdsUrl, apiKey, fetchFn)) ?? [];

    const records: IngestedMatchRecord[] = [];
    let scannedCount = 0;

    for (const matchId of ids) {
      if (records.length >= maxKayn) break;
      scannedCount++;

      const matchDetail = await limiter.requestJson<unknown>(
        `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
        apiKey,
        fetchFn
      );
      if (!matchDetail) continue;

      // Quick filter for Kayn before downloading timeline to save API budget
      const info = asRecord(asRecord(matchDetail)?.info);
      const hasKayn = asArray(info?.participants).some((p) => {
        const obj = asRecord(p);
        return obj?.puuid === account.puuid && Number(obj?.championId) === KAYN_CHAMPION_ID;
      });
      if (!hasKayn) continue;

      const timeline = await limiter
        .requestJson<unknown>(
          `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`,
          apiKey,
          fetchFn
        )
        .catch(() => null);

      const normalized = normalizeRiotApiPersonalMatch({
        match: matchDetail,
        timeline,
        trackedPuuid: account.puuid,
        itemsById: params.itemsById,
      });
      if (!normalized) continue;

      records.push({
        match: normalized,
        rawPayload: { matchDetail, timeline },
        source: 'RIOT_API',
      });
    }

    return { records, scannedCount, warning: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('401') || msg.includes('403') || msg.includes('RIOT_API_KEY')) {
      return {
        records: [],
        scannedCount: 0,
        warning:
          'Tu RIOT_API_KEY venció o fue rechazada (401/403). Seguimos funcionando con LCU sin problemas.',
      };
    }
    return {
      records: [],
      scannedCount: 0,
      warning: `Error al sincronizar Riot API: ${msg}`,
    };
  }
}

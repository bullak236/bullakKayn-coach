import { z } from 'zod';
import { buildMatchDebrief, type MatchDebriefReport } from '@/engine/debriefEngine';
import {
  computeMatchSignals,
  type MapZoneId,
  type MatchSignalsReport,
} from '@/engine/matchSignalsEngine';
import {
  extractMatchMetrics,
  type ExtractedMatchMetrics,
} from '@/engine/personalCoachEngine';
import type { ItemStaticData } from '@/engine/types';
import type { AiProviderAdapter } from '@/lib/aiProviderAdapter';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type NarrativeFallbackReason =
  | 'NO_AI_KEY'
  | 'QUOTA_OR_ERROR'
  | 'ANTI_HALLUCINATION_GUARD'
  | null;

export interface PostMatchNarrativeSummary {
  win: boolean | null;
  kdaText: string;
  durationLabel: string;
  enemyJunglerName: string;
  csPerMin: number | null;
  formLabel: string;
  patchVersion: string;
}

export interface PostMatchNarrativeReport {
  matchKey: string;
  source: 'GEMINI' | 'DETERMINISTIC_FALLBACK';
  verified: true;
  fallbackReason: NarrativeFallbackReason;
  modelUsed: string | null;
  hasTimeline: boolean;
  headline: string;
  whatWentWell: string[];
  whatCostTheGame: string[];
  nextGameFocus: string;
  precisionNote: string;
  matchSummary: PostMatchNarrativeSummary;
}

const NarrativePayloadSchema = z.object({
  headline: z.string().trim().min(8).max(220),
  whatWentWell: z.array(z.string().trim().min(8).max(320)).min(1).max(3),
  whatCostTheGame: z.array(z.string().trim().min(8).max(320)).min(1).max(3),
  nextGameFocus: z.string().trim().min(8).max(340),
});

export type NarrativePayload = z.infer<typeof NarrativePayloadSchema>;

const FORBIDDEN_TECHNICAL_PATTERN =
  /\b(deathsPreObjective|deathsPre10|deathsPreTransform|controlWardsBought|csPerMinPost15|csPerMin|goldDiffAt10|xpDiffAt10|csDiffAt10|goldDiffAt14|jungleCsAt10|firstBackMin|firstItemMin|secondItemMin|avgUnspentGoldBeforeDeath|killParticipation|transformMin|DEATH_PRE_OBJECTIVE|DEATH_WITH_LOSS|DEATH_UNSPENT_GOLD|DEATH_ISOLATED|SLOW_FIRST_CLEAR|POOR_RECALL|TOWER_BUILDING|INHIBITOR_BUILDING|BOT_LANE|TOP_LANE|MID_LANE|TOP_RIVER|BOT_RIVER|BLUE_JUNGLE|RED_JUNGLE|matchKey|LA2_|BR1_|NA1_|EUW1_|EUN1_|KR_|OC1_)\b/i;

const ZONE_LABELS_ES: Readonly<Record<MapZoneId, string>> = {
  TOP_LANE: 'la línea de Top',
  MID_LANE: 'la línea de Mid',
  BOT_LANE: 'la línea de Bot',
  TOP_RIVER: 'el río de Top',
  BOT_RIVER: 'el río de Bot',
  BLUE_JUNGLE: 'tu jungla azul',
  RED_JUNGLE: 'tu jungla roja',
  BASE: 'la base',
  UNKNOWN: 'el mapa',
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatPatchShort(gameVersion: string): string {
  const parts = gameVersion.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : gameVersion;
}

function resolveFormLabel(match: NormalizedPersonalMatch): string {
  const transform = match.postGameReview?.transform ?? match.transform;
  const style = match.postGameReview?.style ?? match.style;
  if (transform === 'SHADOW_ASSASSIN' || style === 'BLUE') return 'Asesino Sombrío';
  if (transform === 'RHAAST' && style === 'PURPLE') return 'Rhaast (Morado)';
  if (transform === 'RHAAST') return 'Rhaast (Rojo)';
  if (style === 'PURPLE') return 'Kayn Morado';
  if (style === 'RED') return 'Kayn Rojo';
  return 'Sin transformar';
}

function formatLostEntryHuman(raw: string): string {
  const [kindPart, timePart] = raw.split('@');
  const kind = (kindPart ?? '').toUpperCase();
  let label = 'un objetivo';
  if (kind.startsWith('DRAGON')) label = 'Dragón';
  else if (kind.startsWith('HORDE')) label = 'Larvas del Vacío';
  else if (kind.startsWith('RIFTHERALD')) label = 'Heraldo';
  else if (kind.startsWith('BARON')) label = 'Barón';
  else if (kind.startsWith('ATAKHAN')) label = 'Atakhan';
  else if (kind.includes('TOWER')) {
    if (kind.includes('BOT')) label = 'la torre de Bot';
    else if (kind.includes('TOP')) label = 'la torre de Top';
    else if (kind.includes('MID')) label = 'la torre de Mid';
    else label = 'una torre';
  } else if (kind.includes('INHIBITOR')) {
    label = 'un inhibidor';
  }
  return timePart ? `${label} (${timePart})` : label;
}

function joinListEs(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} y ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function addNumberToken(set: Set<string>, n: number | null | undefined) {
  if (n === null || n === undefined || !Number.isFinite(n)) return;
  const abs = Math.abs(n);
  set.add(String(abs));
  set.add(String(Math.round(abs)));
  const r1 = Math.round(abs * 10) / 10;
  const r2 = Math.round(abs * 100) / 100;
  set.add(String(r1));
  set.add(String(r2));
  set.add(String(r1).replace('.', ','));
  set.add(String(r2).replace('.', ','));
}

function buildFactWhitelist(params: {
  match: NormalizedPersonalMatch;
  metrics: ExtractedMatchMetrics;
  signals: MatchSignalsReport;
  debrief: MatchDebriefReport;
}): { allowedNumbers: Set<string>; allowedTimestamps: Set<string> } {
  const { match, metrics, signals, debrief } = params;
  const allowedNumbers = new Set<string>(['0', '1', '4', '10', '14', '15', '60', '90']);
  const allowedTimestamps = new Set<string>();

  const durationLabel = formatDuration(match.gameDurationSec);
  allowedTimestamps.add(durationLabel);
  addNumberToken(allowedNumbers, Math.floor(match.gameDurationSec / 60));
  addNumberToken(allowedNumbers, Math.round(match.gameDurationSec / 60));

  addNumberToken(allowedNumbers, match.stats.kills);
  addNumberToken(allowedNumbers, match.stats.deaths);
  addNumberToken(allowedNumbers, match.stats.assists);
  addNumberToken(allowedNumbers, match.stats.totalCs);
  addNumberToken(allowedNumbers, match.stats.laneMinionsKilled);
  addNumberToken(allowedNumbers, match.stats.jungleMinionsKilled);
  addNumberToken(allowedNumbers, match.stats.visionScore);
  addNumberToken(allowedNumbers, match.stats.controlWardsBought);
  addNumberToken(allowedNumbers, match.stats.wardsKilled);
  addNumberToken(allowedNumbers, match.stats.teamKills);

  addNumberToken(allowedNumbers, metrics.csPerMin);
  addNumberToken(allowedNumbers, metrics.csPerMinPost15);
  addNumberToken(allowedNumbers, metrics.goldDiffAt10);
  addNumberToken(allowedNumbers, metrics.xpDiffAt10);
  addNumberToken(allowedNumbers, metrics.csDiffAt10);
  addNumberToken(allowedNumbers, metrics.goldDiffAt14);
  addNumberToken(allowedNumbers, metrics.xpDiffAt14);
  addNumberToken(allowedNumbers, metrics.csDiffAt14);
  addNumberToken(allowedNumbers, metrics.jungleCsAt10);
  addNumberToken(allowedNumbers, metrics.deathsPre10);
  addNumberToken(allowedNumbers, metrics.deathsPreTransform);
  addNumberToken(allowedNumbers, metrics.deathsPreObjective);
  addNumberToken(allowedNumbers, metrics.transformMin);
  addNumberToken(allowedNumbers, metrics.firstBackMin);
  addNumberToken(allowedNumbers, metrics.firstItemMin);
  addNumberToken(allowedNumbers, metrics.secondItemMin);
  addNumberToken(allowedNumbers, metrics.avgUnspentGoldBeforeDeath);
  addNumberToken(allowedNumbers, metrics.killParticipation);
  addNumberToken(allowedNumbers, metrics.kda);

  const patchParts = match.gameVersion.split('.');
  if (patchParts[0]) allowedNumbers.add(patchParts[0]);
  if (patchParts[1]) allowedNumbers.add(patchParts[1]);

  if (signals.hasTimeline) {
    const fc = signals.firstClearEfficiency;
    addNumberToken(allowedNumbers, fc.jungleCsAt4);
    addNumberToken(allowedNumbers, fc.levelAt4);
    addNumberToken(allowedNumbers, fc.benchmarkCs);
    addNumberToken(allowedNumbers, fc.benchmarkLevel);

    for (const d of signals.deaths) {
      allowedTimestamps.add(d.minuteLabel);
      addNumberToken(allowedNumbers, d.goldDiffAtTime);
      addNumberToken(allowedNumbers, d.levelDiffAtTime);
      addNumberToken(allowedNumbers, d.unspentGold);
      addNumberToken(allowedNumbers, d.secToNextObjective);
      addNumberToken(allowedNumbers, d.participantsInvolved);
      for (const lost of d.lostAfterDeath) {
        const tsMatch = lost.match(/@(\d{1,2}:\d{2})/);
        if (tsMatch?.[1]) allowedTimestamps.add(tsMatch[1]);
      }
    }

    for (const obj of signals.objectives) {
      allowedTimestamps.add(obj.minuteLabel);
      addNumberToken(allowedNumbers, obj.goldDiffAtTime);
      addNumberToken(allowedNumbers, obj.levelDiffAtTime);
    }

    for (const rec of signals.recallQualities) {
      allowedTimestamps.add(rec.minuteLabel);
      addNumberToken(allowedNumbers, rec.goldBeforeRecall);
      addNumberToken(allowedNumbers, rec.goldSpent);
      if (rec.spendEfficiency !== null) {
        addNumberToken(allowedNumbers, Math.round(rec.spendEfficiency * 100));
      }
    }

    for (const m of debrief.moments) {
      allowedTimestamps.add(m.minuteLabel);
    }
    if (match.timeline?.transformMinuteSec != null) {
      allowedTimestamps.add(formatDuration(match.timeline.transformMinuteSec));
    }
    // Allow "1200" threshold referenced in nextGameFocus advice
    allowedNumbers.add('1200');
  }

  return { allowedNumbers, allowedTimestamps };
}

function combinedNarrativeText(payload: NarrativePayload): string {
  return [
    payload.headline,
    ...payload.whatWentWell,
    ...payload.whatCostTheGame,
    payload.nextGameFocus,
  ].join(' ');
}

/**
 * Verifies every timestamp `m:ss`, every numeric token, and absence of raw
 * technical identifiers so the narrator never hallucinates facts.
 */
export function hasFabricatedMatchFacts(
  payload: NarrativePayload,
  allowedNumbers: ReadonlySet<string>,
  allowedTimestamps: ReadonlySet<string>
): boolean {
  const full = combinedNarrativeText(payload);

  if (FORBIDDEN_TECHNICAL_PATTERN.test(full)) {
    return true;
  }

  const timestamps = full.match(/\b\d{1,2}:\d{2}\b/g) ?? [];
  for (const ts of timestamps) {
    if (!allowedTimestamps.has(ts)) return true;
  }

  // Strip validated timestamps and patch tokens like "16.24" before checking standalone numbers
  const withoutTimestamps = full.replace(/\b\d{1,2}:\d{2}\b/g, ' ');
  const tokens = withoutTimestamps.match(/\b\d+(?:[.,]\d+)?\b/g) ?? [];
  for (const raw of tokens) {
    const normalizedDot = raw.replace(',', '.');
    const num = Number(normalizedDot);
    if (!Number.isFinite(num)) return true;
    const candidates = [
      raw,
      normalizedDot,
      String(num),
      String(Math.round(num)),
    ];
    if (!candidates.some((c) => allowedNumbers.has(c))) {
      return true;
    }
  }

  return false;
}

function buildPrecisionNote(hasTimeline: boolean): string {
  if (!hasTimeline) {
    return 'Esta partida no tiene timeline detallada, así que no se citan minutos exactos de replay ni métricas minuto a minuto.';
  }
  return 'Basado en eventos exactos y frames de 1 minuto de Riot API: no juzga micro-mecánicas ni qué visión tenías en cada jugada.';
}

function buildSummary(
  match: NormalizedPersonalMatch,
  metrics: ExtractedMatchMetrics,
  enemyJunglerName: string
): PostMatchNarrativeSummary {
  const k = match.stats.kills ?? '—';
  const d = match.stats.deaths ?? '—';
  const a = match.stats.assists ?? '—';
  return {
    win: match.win,
    kdaText: `${k}/${d}/${a}`,
    durationLabel: formatDuration(match.gameDurationSec),
    enemyJunglerName,
    csPerMin: metrics.csPerMin,
    formLabel: resolveFormLabel(match),
    patchVersion: formatPatchShort(match.gameVersion),
  };
}

function composeDeterministicPayload(params: {
  match: NormalizedPersonalMatch;
  metrics: ExtractedMatchMetrics;
  signals: MatchSignalsReport;
  debrief: MatchDebriefReport;
  enemyJunglerName: string;
}): NarrativePayload {
  const { match, metrics, signals, debrief, enemyJunglerName } = params;
  const k = match.stats.kills ?? 0;
  const d = match.stats.deaths ?? 0;
  const a = match.stats.assists ?? 0;
  const durationLabel = formatDuration(match.gameDurationSec);
  const outcomeWord =
    match.win === true ? 'Victoria' : match.win === false ? 'Derrota' : 'Partida';

  const well: string[] = [];
  const cost: string[] = [];

  // Positive highlights grounded in actual data
  if (signals.hasTimeline) {
    const fc = signals.firstClearEfficiency;
    if (fc.jungleCsAt4 !== null && fc.levelAt4 !== null && fc.metBenchmark) {
      well.push(
        `Cerraste un primer clear sólido al minuto 4 con ${fc.jungleCsAt4} CS y nivel ${fc.levelAt4}, llegando bien parado al primer cangrejo.`
      );
    }
  }

  if (metrics.goldDiffAt10 !== null && metrics.goldDiffAt10 >= 150) {
    well.push(
      `Al minuto 10 ya ibas +${metrics.goldDiffAt10} de oro arriba contra ${enemyJunglerName}${
        metrics.csDiffAt10 !== null && metrics.csDiffAt10 > 0
          ? ` (+${metrics.csDiffAt10} CS)`
          : ''
      }, marcando buen ritmo en el arranque.`
    );
  } else if (metrics.csDiffAt10 !== null && metrics.csDiffAt10 >= 4) {
    well.push(
      `En el minuto 10 sacaste +${metrics.csDiffAt10} CS sobre ${enemyJunglerName}, sosteniendo bien tu tempo de farmeo.`
    );
  }

  if (metrics.killParticipation !== null && metrics.killParticipation >= 55) {
    well.push(
      `Participaste en el ${Math.round(metrics.killParticipation)}% de las kills de tu equipo (${k}/${d}/${a}), manteniendo presencia activa en las peleas.`
    );
  }

  if (metrics.csPerMin !== null && metrics.csPerMin >= 6.5) {
    well.push(
      `Sostuviste un buen promedio de ${metrics.csPerMin} CS por minuto a lo largo de ${
        signals.hasTimeline ? durationLabel : 'la partida'
      }.`
    );
  }

  if (well.length === 0) {
    well.push(
      `Terminaste ${k}/${d}/${a} frente a ${enemyJunglerName}${
        metrics.csPerMin !== null ? ` con ${metrics.csPerMin} CS por minuto` : ''
      }.`
    );
  }
  if (well.length < 2) {
    if (metrics.transformMin !== null && metrics.transformMin <= 13) {
      well.push(
        `Conseguiste la transformación temprano (minuto ${metrics.transformMin}), habilitando tu pico de poder en mid game.`
      );
    } else if (match.stats.wardsKilled !== null && match.stats.wardsKilled >= 2) {
      well.push(
        `Limpiaste ${match.stats.wardsKilled} centinelas rivales durante la partida, ayudando a negar visión en el mapa.`
      );
    } else {
      well.push(
        `Tu lectura de línea en ${outcomeWord.toLowerCase()} dejó una base estable para seguir ajustando detalles concretos.`
      );
    }
  }

  // Costly mistakes with exact m:ss timestamps when timeline exists
  let primaryFix =
    'Antes de cada objetivo grande, backeá con tiempo para llegar con oro gastado y al menos 1 centinela de control.';

  if (signals.hasTimeline) {
    const deathSignalsBySec = new Map(signals.deaths.map((ds) => [ds.timestampSec, ds]));

    for (const m of debrief.moments) {
      if (cost.length >= 3) break;
      const ds = deathSignalsBySec.get(m.timestampSec);
      const zoneLabel = ds ? ZONE_LABELS_ES[ds.mapZone] : 'el mapa';

      if (m.category === 'DEATH_PRE_OBJECTIVE' && ds) {
        const lostHuman = ds.lostAfterDeath.map(formatLostEntryHuman);
        const lostSentence =
          lostHuman.length > 0
            ? ` y después se perdió ${joinListEs(lostHuman)}`
            : '';
        cost.push(
          `Al ${m.minuteLabel} moriste en ${zoneLabel} ${ds.secToNextObjective} segundos antes del objetivo${lostSentence}.`
        );
        if (cost.length === 1) {
          primaryFix =
            'Llegá a los objetivos sin arriesgar peleas previas: si te falta tiempo o oro, backeá 60 segundos antes y esperá a tu equipo.';
        }
      } else if (m.category === 'DEATH_WITH_LOSS' && ds) {
        const lostHuman = ds.lostAfterDeath.map(formatLostEntryHuman);
        cost.push(
          `Al ${m.minuteLabel} caíste en ${zoneLabel} y el rival aprovechó para llevarse ${joinListEs(lostHuman)}.`
        );
      } else if (m.category === 'DEATH_UNSPENT_GOLD' && ds && ds.unspentGold !== null) {
        cost.push(
          `Al ${m.minuteLabel} moriste en ${zoneLabel} con ${ds.unspentGold} de oro sin gastar en mano.`
        );
        if (cost.length === 1) {
          primaryFix =
            'Cortá el clear y backeá apenas superes los 1200 de oro sin gastar para no pelear en desventaja de ítems.';
        }
      } else if (m.category === 'SLOW_FIRST_CLEAR') {
        const fc = signals.firstClearEfficiency;
        cost.push(
          `Tu primer clear quedó un poco lento al minuto 4 (${fc.jungleCsAt4} CS y nivel ${fc.levelAt4 ?? 1}); el objetivo base es 24 CS y nivel 4.`
        );
      } else if (m.category === 'DEATH_ISOLATED' && ds) {
        cost.push(
          `Al ${m.minuteLabel} moriste en ${zoneLabel}${
            ds.unspentGold !== null && ds.unspentGold >= 900
              ? ` con ${ds.unspentGold} de oro sin gastar`
              : ''
          }.`
        );
      }
    }
  }

  if (cost.length < 3 && match.stats.controlWardsBought === 0) {
    cost.push(
      'Cerraste la partida con 0 centinelas de control comprados, dejando más difícil pelear visión en objetivos.'
    );
    if (!signals.hasTimeline || debrief.moments.length === 0) {
      primaryFix =
        'Comprá al menos 1 centinela de control antes de cada Dragón o Heraldo para asegurar el setup.';
    }
  }

  if (cost.length === 0) {
    if (d >= 6) {
      cost.push(
        `Acumulaste ${d} muertes en total, regalando demasiado tiempo muerto y espacio al equipo de ${enemyJunglerName}.`
      );
      primaryFix =
        'Ponete como meta cerrar la próxima partida con menos muertes evitables antes de cada objetivo.';
    } else if (metrics.csPerMin !== null && metrics.csPerMin < 5.5) {
      cost.push(
        `Tu ritmo de farmeo cerró en ${metrics.csPerMin} CS por minuto, por debajo de lo ideal para escalar cómodo con Kayn.`
      );
      primaryFix =
        'Encadená campamentos y waves libres apenas salgas de base para sostener un CS por minuto más alto.';
    } else {
      cost.push(
        `No aparecieron errores graves registrados en el resumen base contra ${enemyJunglerName}; la diferencia fina estuvo en las decisiones de equipo.`
      );
    }
  }

  if (cost.length < 2) {
    if (metrics.goldDiffAt10 !== null && metrics.goldDiffAt10 < -250) {
      cost.push(
        `Al minuto 10 ya arrancabas ${metrics.goldDiffAt10} de oro abajo contra ${enemyJunglerName}.`
      );
    } else if (metrics.deathsPre10 !== null && metrics.deathsPre10 >= 2) {
      cost.push(
        `Tuviste ${metrics.deathsPre10} muertes antes del minuto 10, frenando tu ritmo de clear y transformación.`
      );
    } else if (match.win === false && d >= 4) {
      cost.push(
        `Con ${d} muertes en una derrota, cada salida de mapa sin equipo terminó pesando caro.`
      );
    } else {
      cost.push(
        signals.hasTimeline
          ? 'Revisá el momento más tenso antes del primer objetivo para llegar siempre con mejor posición.'
          : 'Sin timeline detallada no podemos señalar el minuto exacto del quiebre, pero el resumen base sirve para seguir tu tendencia.'
      );
    }
  }

  const headline = signals.hasTimeline && debrief.moments[0]
    ? `${outcomeWord} contra ${enemyJunglerName} (${k}/${d}/${a}): el punto clave a revisar fue al ${debrief.moments[0].minuteLabel}.`
    : `${outcomeWord} contra ${enemyJunglerName} (${k}/${d}/${a})${
        metrics.csPerMin !== null ? ` con ${metrics.csPerMin} CS/min` : ''
      }.`;

  return {
    headline,
    whatWentWell: well.slice(0, 3),
    whatCostTheGame: cost.slice(0, 3),
    nextGameFocus: primaryFix,
  };
}

export function buildDeterministicMatchNarrative(params: {
  match: NormalizedPersonalMatch;
  championNamesById?: ReadonlyMap<number, string>;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  completedItemIds: ReadonlySet<number>;
  fallbackReason: NarrativeFallbackReason;
}): PostMatchNarrativeReport {
  const { match, championNamesById, itemsById, completedItemIds, fallbackReason } = params;
  const enemyJunglerName =
    (match.enemyJunglerId && championNamesById?.get(match.enemyJunglerId)) ||
    'el jungla rival';
  const metrics = extractMatchMetrics(match, completedItemIds);
  const signals = computeMatchSignals(match, itemsById);
  const debrief = buildMatchDebrief(match, itemsById);

  const payload = composeDeterministicPayload({
    match,
    metrics,
    signals,
    debrief,
    enemyJunglerName,
  });

  return {
    matchKey: match.matchKey,
    source: 'DETERMINISTIC_FALLBACK',
    verified: true,
    fallbackReason,
    modelUsed: null,
    hasTimeline: signals.hasTimeline,
    ...payload,
    precisionNote: buildPrecisionNote(signals.hasTimeline),
    matchSummary: buildSummary(match, metrics, enemyJunglerName),
  };
}

function parseNarrativeJson(raw: string): NarrativePayload | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    const parsed = NarrativePayloadSchema.safeParse(JSON.parse(cleaned));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function generatePostMatchReport(params: {
  match: NormalizedPersonalMatch;
  championNamesById?: ReadonlyMap<number, string>;
  itemsById?: ReadonlyMap<number, ItemStaticData>;
  completedItemIds: ReadonlySet<number>;
  aiAdapter?: AiProviderAdapter | null;
}): Promise<PostMatchNarrativeReport> {
  const { match, championNamesById, itemsById, completedItemIds, aiAdapter } = params;
  const enemyJunglerName =
    (match.enemyJunglerId && championNamesById?.get(match.enemyJunglerId)) ||
    'el jungla rival';
  const metrics = extractMatchMetrics(match, completedItemIds);
  const signals = computeMatchSignals(match, itemsById);
  const debrief = buildMatchDebrief(match, itemsById);

  const fallback = (reason: NarrativeFallbackReason): PostMatchNarrativeReport => ({
    matchKey: match.matchKey,
    source: 'DETERMINISTIC_FALLBACK',
    verified: true,
    fallbackReason: reason,
    modelUsed: null,
    hasTimeline: signals.hasTimeline,
    ...composeDeterministicPayload({
      match,
      metrics,
      signals,
      debrief,
      enemyJunglerName,
    }),
    precisionNote: buildPrecisionNote(signals.hasTimeline),
    matchSummary: buildSummary(match, metrics, enemyJunglerName),
  });

  if (!aiAdapter || !aiAdapter.isConfigured()) {
    return fallback('NO_AI_KEY');
  }

  const factPack = {
    resultado:
      match.win === true ? 'Victoria' : match.win === false ? 'Derrota' : 'Sin dato',
    duracion: formatDuration(match.gameDurationSec),
    parche: formatPatchShort(match.gameVersion),
    forma: resolveFormLabel(match),
    junglaRival: enemyJunglerName,
    kda: `${match.stats.kills ?? 0}/${match.stats.deaths ?? 0}/${match.stats.assists ?? 0}`,
    csTotal: match.stats.totalCs,
    csPorMinuto: metrics.csPerMin,
    participacionKillsPct:
      metrics.killParticipation !== null ? Math.round(metrics.killParticipation) : null,
    centinelasDeControl: match.stats.controlWardsBought,
    centinelasDestruidos: match.stats.wardsKilled,
    tieneTimeline: signals.hasTimeline,
    ...(signals.hasTimeline
      ? {
          primerClearMin4: {
            cs: signals.firstClearEfficiency.jungleCsAt4,
            nivel: signals.firstClearEfficiency.levelAt4,
            cumplioMeta: signals.firstClearEfficiency.metBenchmark,
          },
          diferenciaMin10: {
            oro: metrics.goldDiffAt10,
            xp: metrics.xpDiffAt10,
            cs: metrics.csDiffAt10,
          },
          transformacionMinuto: metrics.transformMin,
          primerItemMinuto: metrics.firstItemMin,
          muertesAntesMin10: metrics.deathsPre10,
          momentosClave: debrief.moments.map((m) => ({
            minuto: m.minuteLabel,
            resumen: m.title,
            detalle: m.evidence
              .replace(/TOWER_BUILDING_BOT_LANE/gi, 'torre de Bot')
              .replace(/TOWER_BUILDING_TOP_LANE/gi, 'torre de Top')
              .replace(/TOWER_BUILDING_MID_LANE/gi, 'torre de Mid')
              .replace(/DRAGON/gi, 'Dragón')
              .replace(/HORDE/gi, 'Larvas')
              .replace(/RIFTHERALD/gi, 'Heraldo')
              .replace(/BARON_NASHOR/gi, 'Barón'),
          })),
        }
      : {}),
  };

  const systemInstruction = [
    'Sos el coach personal de Kayn de BullakKayn Coach.',
    'Escribí en español rioplatense natural, cercano, directo y sin jerga técnica ni nombres de variables.',
    'PROHIBIDO inventar números, minutos o eventos que no estén en el JSON de hechos.',
    'PROHIBIDO escribir códigos de partida (LA2_, etc.), nombres de variables en inglés o etiquetas en mayúsculas como DEATH_PRE_OBJECTIVE o TOWER_BUILDING.',
    'Devolvé únicamente JSON válido con esta estructura exacta:',
    '{"headline": string, "whatWentWell": string[], "whatCostTheGame": string[], "nextGameFocus": string}',
    'Mantené 2 a 3 puntos cortos en whatWentWell, 2 a 3 puntos cortos en whatCostTheGame y 1 sola acción concreta en nextGameFocus.',
  ].join('\n');

  const prompt = [
    'Redactá el resumen post-partida usando ÚNICAMENTE estos hechos reales:',
    JSON.stringify(factPack, null, 2),
    signals.hasTimeline
      ? 'Citá los minutos exactos (m:ss) de los momentos clave en whatCostTheGame cuando ayude a ubicar la jugada en el replay.'
      : 'No inventes ningún minuto m:ss porque no hay timeline disponible.',
  ].join('\n\n');

  const aiResult = await aiAdapter.generateText({
    tier: 'CAPABLE',
    jsonMode: true,
    maxOutputTokens: 2048,
    timeoutMs: 22_000,
    systemInstruction,
    prompt,
  });

  if (!aiResult) {
    return fallback('QUOTA_OR_ERROR');
  }

  const parsed = parseNarrativeJson(aiResult.text);
  if (!parsed) {
    return fallback('ANTI_HALLUCINATION_GUARD');
  }

  const { allowedNumbers, allowedTimestamps } = buildFactWhitelist({
    match,
    metrics,
    signals,
    debrief,
  });

  if (hasFabricatedMatchFacts(parsed, allowedNumbers, allowedTimestamps)) {
    return fallback('ANTI_HALLUCINATION_GUARD');
  }

  return {
    matchKey: match.matchKey,
    source: 'GEMINI',
    verified: true,
    fallbackReason: null,
    modelUsed: aiResult.modelUsed,
    hasTimeline: signals.hasTimeline,
    ...parsed,
    precisionNote: buildPrecisionNote(signals.hasTimeline),
    matchSummary: buildSummary(match, metrics, enemyJunglerName),
  };
}

import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { MatchSignalsReport } from '@/engine/matchSignalsEngine';
import type { OtpComparisonResult } from '@/engine/otpComparisonEngine';
import type { PersonalCoachDiagnosis } from '@/engine/personalCoachEngine';
import type { CoachMemoryFile } from '@/lib/coachMemoryStore';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type CoachChatMode =
  | 'POST_MATCH'
  | 'PRE_MATCH_MATCHUP'
  | 'WEEKLY_REVIEW'
  | 'FREE_QUESTION';

function scrubPiiText(text: string): string {
  return text
    .replace(/[A-Za-z0-9_.\s]{2,16}#[A-Za-z0-9]{2,8}/g, '[riot-id]')
    .replace(/puuid[-_A-Za-z0-9]*/gi, '[puuid]')
    .replace(/RGAPI-[A-Za-z0-9_-]+/g, '[key]')
    .replace(/AQ\.[A-Za-z0-9_-]+/g, '[key]')
    .replace(/AIza[A-Za-z0-9_-]+/g, '[key]');
}

export function queryRecentMatches(
  matches: readonly NormalizedPersonalMatch[],
  limit = 5
) {
  return matches.slice(0, limit).map((m) => ({
    matchKey: m.matchKey,
    patch: m.gameVersion.split('.').slice(0, 2).join('.'),
    win: m.win,
    durationMin: Math.round((m.gameDurationSec / 60) * 10) / 10,
    style: m.style,
    transform: m.transform,
    kills: m.stats.kills,
    deaths: m.stats.deaths,
    assists: m.stats.assists,
    totalCs: m.stats.totalCs,
    controlWardsBought: m.stats.controlWardsBought,
    wardsKilled: m.stats.wardsKilled,
  }));
}

export function queryLpLeaksAndRoutine(diag: PersonalCoachDiagnosis) {
  return {
    comparableMatchCount: diag.comparableMatchCount,
    lpLeaksStatus: diag.lpLeaksStatus,
    lpLeaks: diag.lpLeaks.slice(0, 5).map((l) => ({
      metric: l.metric,
      label: l.label,
      sampleSize: l.sampleSize,
      currentMedian: l.currentMedian,
      personalTarget: l.personalTarget,
      highEloCeiling: l.highEloCeiling,
      matchKeys: l.matchKeys.slice(0, 4),
    })),
    routine: {
      primary: diag.routine.primary.label,
      secondaries: diag.routine.secondaries.map((s) => s.label),
    },
  };
}

export function queryMatchupStats(
  diag: PersonalCoachDiagnosis,
  enemyJunglerQuery?: string
) {
  const q = enemyJunglerQuery?.trim().toLowerCase() ?? '';
  const hits = q
    ? diag.matchupNotebook.filter((row) =>
        row.enemyJunglerName.toLowerCase().includes(q)
      )
    : diag.matchupNotebook.slice(0, 5);
  return hits.map((row) => ({
    enemyJunglerName: row.enemyJunglerName,
    games: row.games,
    wins: row.wins,
    winrate: row.winrate,
    avgGoldDiffAt10: row.avgGoldDiffAt10,
    avgCsDiffAt10: row.avgCsDiffAt10,
    note: scrubPiiText(row.note),
  }));
}

export function queryDeathPatterns(diag: PersonalCoachDiagnosis) {
  return {
    mostFrequentCause: diag.deathAnalysis.mostFrequentCause,
    countsByCause: diag.deathAnalysis.countsByCause,
  };
}

export function queryOtpComparison(otpComparison: OtpComparisonResult | null) {
  if (!otpComparison) return null;
  return {
    mySampleSize: otpComparison.mySampleSize,
    otpSampleSize: otpComparison.otpSampleSize,
    metrics: otpComparison.metrics.slice(0, 8).map((m) => ({
      label: m.label,
      mine: m.mine,
      otp: m.otp,
      delta: m.delta,
    })),
  };
}

export function queryCoachMemory(memory: CoachMemoryFile) {
  return {
    goals: memory.goals.map(scrubPiiText).slice(0, 5),
    recommendations: memory.recommendations.slice(0, 5).map((r) => ({
      text: scrubPiiText(r.text),
      targetMetric: r.targetMetric,
      baselineMedian: r.baselineMedian,
      status: r.status,
    })),
  };
}

export function selectToolsForTurn(params: {
  mode: CoachChatMode;
  question: string;
  enemyJunglerQuery?: string;
  matches: readonly NormalizedPersonalMatch[];
  diagnosis: PersonalCoachDiagnosis;
  memory: CoachMemoryFile;
  otpComparison: OtpComparisonResult | null;
  matchSignals?: readonly MatchSignalsReport[];
  knowledgeEntries?: readonly KaynKnowledgeEntry[];
}): { toolsUsed: string[]; payload: Record<string, unknown> } {
  const q = params.question.toLowerCase();
  const payload: Record<string, unknown> = {};
  const toolsUsed: string[] = [];

  if (params.mode === 'POST_MATCH') {
    toolsUsed.push('queryRecentMatches', 'queryLpLeaksAndRoutine', 'queryDeathPatterns');
    payload.recentMatches = queryRecentMatches(params.matches, 3);
    payload.lpLeaksAndRoutine = queryLpLeaksAndRoutine(params.diagnosis);
    payload.deathPatterns = queryDeathPatterns(params.diagnosis);
  } else if (params.mode === 'PRE_MATCH_MATCHUP') {
    toolsUsed.push('queryMatchupStats', 'queryLpLeaksAndRoutine');
    payload.matchups = queryMatchupStats(params.diagnosis, params.enemyJunglerQuery);
    payload.lpLeaksAndRoutine = queryLpLeaksAndRoutine(params.diagnosis);
  } else if (params.mode === 'WEEKLY_REVIEW') {
    toolsUsed.push('queryLpLeaksAndRoutine', 'queryDeathPatterns', 'queryCoachMemory', 'queryOtpComparison');
    payload.lpLeaksAndRoutine = queryLpLeaksAndRoutine(params.diagnosis);
    payload.deathPatterns = queryDeathPatterns(params.diagnosis);
    payload.coachMemory = queryCoachMemory(params.memory);
    payload.otpComparison = queryOtpComparison(params.otpComparison);
  } else {
    toolsUsed.push('queryLpLeaksAndRoutine', 'queryRecentMatches');
    payload.lpLeaksAndRoutine = queryLpLeaksAndRoutine(params.diagnosis);
    payload.recentMatches = queryRecentMatches(params.matches, 4);
    if (q.includes('muert') || q.includes('invade')) {
      toolsUsed.push('queryDeathPatterns');
      payload.deathPatterns = queryDeathPatterns(params.diagnosis);
    }
    if (q.includes('matchup') || q.includes('contra') || q.includes('vs ')) {
      toolsUsed.push('queryMatchupStats');
      payload.matchups = queryMatchupStats(params.diagnosis, params.enemyJunglerQuery);
    }
    if (q.includes('otp') || q.includes('cesar') || q.includes('void')) {
      toolsUsed.push('queryOtpComparison');
      payload.otpComparison = queryOtpComparison(params.otpComparison);
    }
    if (q.includes('meta') || q.includes('objetiv') || q.includes('recomend')) {
      toolsUsed.push('queryCoachMemory');
      payload.coachMemory = queryCoachMemory(params.memory);
    }
  }

  if (params.matchSignals && params.matchSignals.length > 0) {
    toolsUsed.push('queryMatchSignals');
    payload.matchSignals = params.matchSignals.slice(0, 3).map((s) => ({
      matchKey: s.matchKey,
      hasTimeline: s.hasTimeline,
      firstClearCsAt4: s.firstClearEfficiency.jungleCsAt4,
      firstClearLevelAt4: s.firstClearEfficiency.levelAt4,
      firstClearPrecision: s.firstClearEfficiency.precision,
      deathsWithLossAfter: s.deaths.filter((d) => d.lostAfterDeath.length > 0).length,
      earlyLaneKills: s.gankConversion.earlyLaneKills,
      earlyLaneDeaths: s.gankConversion.earlyLaneDeaths,
      objectivePrepRate: s.objectivePreparation.preparedRate,
    }));
  }

  if (params.knowledgeEntries && params.knowledgeEntries.length > 0) {
    toolsUsed.push('queryKaynKnowledge');
    payload.knowledge = params.knowledgeEntries.map((k) => ({
      id: k.id,
      title: k.title,
      category: k.category,
      verifiedByUser: k.verifiedByUser,
      confidence: k.confidence,
      rule: k.actionableRule,
    }));
  }

  return { toolsUsed, payload };
}

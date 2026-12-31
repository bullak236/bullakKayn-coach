import { NextResponse } from 'next/server';
import { buildBanAndPoolReport } from '@/engine/banAssistantEngine';
import { buildMatchDebrief } from '@/engine/debriefEngine';
import { buildDecisionQuizzes } from '@/engine/decisionTrainerEngine';
import { buildMatchupDossiers } from '@/engine/matchupDossierEngine';
import { extractSeasonKey } from '@/engine/patchDiffDetector';
import { analyzeSessions } from '@/engine/sessionAnalysisEngine';
import { loadKaynKnowledgeBase } from '@/lib/kaynKnowledgeStore';
import { readCachedOtpTimelines } from '@/lib/otpTimelineSync';
import { syncPatchData } from '@/lib/patchSync';
import {
  listPersonalMatches,
  readMatchupNotes,
} from '@/lib/personalCoachStore';

export const dynamic = 'force-dynamic';

function majorMinor(version: string): string {
  const parts = version.split('.');
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const season = url.searchParams.get('season')?.trim() || '';
  const patchFilter = url.searchParams.get('patch')?.trim() || '';
  const requestedMatchKey = url.searchParams.get('matchKey')?.trim() || '';

  const [matches, matchupNotes, knowledgeEntries, patch] = await Promise.all([
    listPersonalMatches(),
    readMatchupNotes(),
    loadKaynKnowledgeBase().catch(() => []),
    syncPatchData().catch(() => null),
  ]);

  const itemsById = new Map((patch?.items ?? []).map((i) => [i.id, i]));
  const completedItemIds = new Set(
    (patch?.items ?? []).filter((i) => i.totalGold >= 2200).map((i) => i.id)
  );
  const championNamesById = new Map(
    (patch?.champions ?? []).map((c) => [c.championId, c.name])
  );
  const cachedOtp = patch
    ? await readCachedOtpTimelines(patch.meta.patchVersion)
    : null;

  const soloqMatches = matches
    .filter((m) => !m.isRemake && m.queueBucket === 'SOLOQ')
    .filter((m) => !season || season === 'ALL' || extractSeasonKey(m.gameVersion) === season)
    .filter((m) => !patchFilter || majorMinor(m.gameVersion) === majorMinor(patchFilter))
    .sort((a, b) => b.gameCreation - a.gameCreation);

  const debriefTarget =
    (requestedMatchKey
      ? soloqMatches.find((m) => m.matchKey === requestedMatchKey)
      : undefined) ?? soloqMatches[0] ?? null;

  const debrief = debriefTarget
    ? buildMatchDebrief(debriefTarget, itemsById)
    : null;
  const availableDebriefMatches = soloqMatches.slice(0, 15).map((m) => ({
    matchKey: m.matchKey,
    win: m.win,
    enemyJunglerName: m.enemyJunglerId
      ? (championNamesById.get(m.enemyJunglerId) ?? `Campeón ${m.enemyJunglerId}`)
      : 'Rival s/d',
    hasTimeline: m.timeline !== null && m.timeline.frames.length > 0,
  }));

  const decisionTrainer = buildDecisionQuizzes({
    matches: soloqMatches,
    knowledgeEntries,
    championNamesById,
    itemsById,
    maxQuestions: 5,
  });

  const matchupDossiers = buildMatchupDossiers({
    mySoloqMatches: soloqMatches,
    otpMatches: cachedOtp?.matches ?? [],
    completedItemIds,
    championNamesById,
    matchupNotes,
    knowledgeEntries,
  });

  const banAssistant = buildBanAndPoolReport(soloqMatches, championNamesById);
  const sessionAnalysis = analyzeSessions(soloqMatches, -180);

  return NextResponse.json({
    soloqCount: soloqMatches.length,
    debrief,
    availableDebriefMatches,
    decisionTrainer,
    matchupDossiers,
    banAssistant,
    sessionAnalysis,
  });
}

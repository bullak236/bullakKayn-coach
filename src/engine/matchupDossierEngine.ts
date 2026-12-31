import type { KaynKnowledgeEntry } from '@/engine/kaynKnowledgeBase';
import type { OtpCachedMatch } from '@/engine/otpComparisonEngine';
import { extractMatchMetrics } from '@/engine/personalCoachEngine';
import type {
  MatchupNoteEntry,
  NormalizedPersonalMatch,
} from '@/lib/personalCoachSchemas';

export interface MatchupDossier {
  enemyJunglerId: number;
  enemyJunglerName: string;
  games: number;
  wins: number;
  winrate: number;
  avgGoldDiffAt10: number | null;
  avgCsDiffAt10: number | null;
  avgDeathsPre10: number | null;
  smallSampleWarning: string | null;
  otpReference: {
    sampleSize: number;
    medianGoldAt10: number | null;
    medianDeathsPre10: number | null;
    medianTransformMin: number | null;
  };
  note: string;
  plan: {
    knowledgeId: string;
    knowledgeTitle: string;
    verifiedByUser: boolean;
    summary: string;
    actionableRule: string;
  } | null;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]! * 100) / 100;
  return Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 100) / 100;
}

function getFrameGoldAt10(m: NormalizedPersonalMatch): number | null {
  const f = m.timeline?.frames.find((fr) => fr.minute === 10);
  return f?.gold ?? null;
}

/**
 * Automatically builds matchup dossiers combining personal SoloQ history,
 * anonymized OTP reference, editable personal note and KB tactical plan.
 */
export function buildMatchupDossiers(params: {
  mySoloqMatches: readonly NormalizedPersonalMatch[];
  otpMatches: readonly OtpCachedMatch[];
  completedItemIds: ReadonlySet<number>;
  championNamesById: ReadonlyMap<number, string>;
  matchupNotes: Readonly<Record<string, MatchupNoteEntry>>;
  knowledgeEntries: readonly KaynKnowledgeEntry[];
}): MatchupDossier[] {
  const grouped = new Map<number, NormalizedPersonalMatch[]>();
  for (const m of params.mySoloqMatches) {
    if (m.isRemake || m.queueBucket !== 'SOLOQ' || !m.enemyJunglerId) continue;
    const list = grouped.get(m.enemyJunglerId) ?? [];
    list.push(m);
    grouped.set(m.enemyJunglerId, list);
  }

  const dossiers: MatchupDossier[] = [];
  for (const [jgId, myGames] of grouped.entries()) {
    const wins = myGames.filter((m) => m.win === true).length;
    const winrate =
      myGames.length > 0 ? Math.round((wins / myGames.length) * 1000) / 10 : 0;
    const extracted = myGames.map((m) =>
      extractMatchMetrics(m, params.completedItemIds)
    );

    const otpGames = params.otpMatches
      .map((o) => o.match)
      .filter((m) => !m.isRemake && m.enemyJunglerId === jgId);
    const otpExtracted = otpGames.map((m) =>
      extractMatchMetrics(m, params.completedItemIds)
    );

    const kbMatch = params.knowledgeEntries.find(
      (e) =>
        e.category === 'MATCHUP' && e.conditions.enemyJunglerIds?.includes(jgId)
    );
    const noteEntry = params.matchupNotes[String(jgId)];

    dossiers.push({
      enemyJunglerId: jgId,
      enemyJunglerName:
        params.championNamesById.get(jgId) ?? `Campeón ${jgId}`,
      games: myGames.length,
      wins,
      winrate,
      avgGoldDiffAt10: avg(
        extracted.map((e) => e.goldDiffAt10).filter((v): v is number => v !== null)
      ),
      avgCsDiffAt10: avg(
        extracted.map((e) => e.csDiffAt10).filter((v): v is number => v !== null)
      ),
      avgDeathsPre10: avg(
        extracted.map((e) => e.deathsPre10).filter((v): v is number => v !== null)
      ),
      smallSampleWarning:
        myGames.length < 5
          ? `Muestra chica (${myGames.length}p): tratá este matchup como orientativo.`
          : null,
      otpReference: {
        sampleSize: otpGames.length,
        medianGoldAt10: median(
          otpGames.map(getFrameGoldAt10).filter((v): v is number => v !== null)
        ),
        medianDeathsPre10: median(
          otpExtracted
            .map((e) => e.deathsPre10)
            .filter((v): v is number => v !== null)
        ),
        medianTransformMin: median(
          otpExtracted
            .map((e) => e.transformMin)
            .filter((v): v is number => v !== null)
        ),
      },
      note: noteEntry?.note ?? '',
      plan: kbMatch
        ? {
            knowledgeId: kbMatch.id,
            knowledgeTitle: kbMatch.title,
            verifiedByUser: kbMatch.verifiedByUser,
            summary: kbMatch.summary,
            actionableRule: kbMatch.actionableRule,
          }
        : null,
    });
  }

  return dossiers.sort((a, b) => b.games - a.games || a.winrate - b.winrate);
}

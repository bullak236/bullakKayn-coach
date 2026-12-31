import type { KaynForm } from '@/engine/types';
import type { NormalizedPersonalMatch } from '@/lib/personalCoachSchemas';

export type BanSampleStatus = 'SOLID' | 'SMALL_SAMPLE' | 'INSUFFICIENT';

export interface BanCandidateRow {
  enemyJunglerId: number;
  enemyJunglerName: string;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
  impactScore: number;
  sampleStatus: BanSampleStatus;
  sampleWarning: string | null;
}

export interface StylePoolRow {
  style: KaynForm;
  games: number;
  wins: number;
  winrate: number;
  sampleWarning: string | null;
}

export interface BanAndPoolReport {
  totalGames: number;
  banCandidates: BanCandidateRow[];
  styleBreakdown: StylePoolRow[];
}

/**
 * Ranks enemy junglers where the player performs worst weighted by game volume
 * so an isolated 0-1 game does not bury a genuine 1-5 matchup problem.
 */
export function buildBanAndPoolReport(
  soloqMatches: readonly NormalizedPersonalMatch[],
  championNamesById: ReadonlyMap<number, string>
): BanAndPoolReport {
  const valid = soloqMatches.filter((m) => !m.isRemake && m.queueBucket === 'SOLOQ');
  const byJg = new Map<number, { wins: number; losses: number }>();
  const byStyle = new Map<KaynForm, { wins: number; losses: number }>();

  for (const m of valid) {
    if (m.enemyJunglerId && m.win !== null) {
      const prev = byJg.get(m.enemyJunglerId) ?? { wins: 0, losses: 0 };
      if (m.win) prev.wins++;
      else prev.losses++;
      byJg.set(m.enemyJunglerId, prev);
    }
    if (m.style && m.win !== null) {
      const prev = byStyle.get(m.style) ?? { wins: 0, losses: 0 };
      if (m.win) prev.wins++;
      else prev.losses++;
      byStyle.set(m.style, prev);
    }
  }

  const banCandidates: BanCandidateRow[] = Array.from(byJg.entries())
    .map(([id, rec]) => {
      const games = rec.wins + rec.losses;
      const winrate = Math.round((rec.wins / games) * 1000) / 10;
      const lossRate = (50 - winrate) / 50;
      // Weight loss rate against sample size so larger losing samples rank higher
      const impactScore = Math.round(lossRate * Math.min(games, 8) * 100) / 100;
      const sampleStatus: BanSampleStatus =
        games >= 5 ? 'SOLID' : games >= 2 ? 'SMALL_SAMPLE' : 'INSUFFICIENT';
      const sampleWarning =
        sampleStatus === 'SOLID'
          ? null
          : sampleStatus === 'SMALL_SAMPLE'
            ? `Muestra chica (${games}p): observá más partidas antes de fijar ban.`
            : 'Muestra insuficiente (1p): no saques conclusiones de una sola partida.';

      return {
        enemyJunglerId: id,
        enemyJunglerName: championNamesById.get(id) ?? `Campeón ${id}`,
        games,
        wins: rec.wins,
        losses: rec.losses,
        winrate,
        impactScore,
        sampleStatus,
        sampleWarning,
      };
    })
    .sort((a, b) => b.impactScore - a.impactScore || b.losses - a.losses);

  const styleOrder: KaynForm[] = ['BLUE', 'PURPLE', 'RED'];
  const styleBreakdown: StylePoolRow[] = styleOrder.map((style) => {
    const rec = byStyle.get(style) ?? { wins: 0, losses: 0 };
    const games = rec.wins + rec.losses;
    return {
      style,
      games,
      wins: rec.wins,
      winrate: games > 0 ? Math.round((rec.wins / games) * 1000) / 10 : 0,
      sampleWarning:
        games < 5
          ? `Muestra chica (${games}p) en estilo ${style}.`
          : null,
    };
  });

  return {
    totalGames: valid.length,
    banCandidates,
    styleBreakdown,
  };
}

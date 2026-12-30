import { isPatchVerified } from '@/engine/runePlaybookEngine';
import type { RunePlaybooksFile } from '@/lib/runePlaybooks';

export interface PatchGuardianReport {
  currentPatch: string;
  needsReview: boolean;
  unverifiedPlaybooks: Array<{ id: string; nameEs: string; verifiedPatch: string }>;
  timersNeedReview: boolean;
  clearGuideSeason: string;
  benchmarksNeedReview: boolean;
  benchmarksVerifiedPatch: string;
  summary: string;
}

export function evaluatePatchGuardian(params: {
  currentPatch: string;
  playbooks: RunePlaybooksFile;
  clearGuideSeason: string;
  clearGuideVerifiedPatch: string;
  benchmarksVerifiedPatch: string;
}): PatchGuardianReport {
  const unverifiedPlaybooks = params.playbooks.entries
    .filter((entry) => !isPatchVerified(entry.verifiedPatch, params.currentPatch))
    .map((entry) => ({
      id: entry.id,
      nameEs: entry.nameEs,
      verifiedPatch: entry.verifiedPatch,
    }));

  const timersNeedReview = !isPatchVerified(
    params.clearGuideVerifiedPatch,
    params.currentPatch
  );
  const benchmarksNeedReview = !isPatchVerified(
    params.benchmarksVerifiedPatch,
    params.currentPatch
  );

  const needsReview =
    unverifiedPlaybooks.length > 0 || timersNeedReview || benchmarksNeedReview;

  const parts: string[] = [];
  if (unverifiedPlaybooks.length > 0) {
    parts.push(`${unverifiedPlaybooks.length} playbooks de runas`);
  }
  if (timersNeedReview) parts.push(`timers de jungla (${params.clearGuideSeason})`);
  if (benchmarksNeedReview) parts.push('benchmarks personales');

  return {
    currentPatch: params.currentPatch,
    needsReview,
    unverifiedPlaybooks,
    timersNeedReview,
    clearGuideSeason: params.clearGuideSeason,
    benchmarksNeedReview,
    benchmarksVerifiedPatch: params.benchmarksVerifiedPatch,
    summary: needsReview
      ? `Parche ${params.currentPatch}: revisar ${parts.join(', ')}.`
      : `Todo verificado para el parche ${params.currentPatch}.`,
  };
}

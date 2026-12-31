import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { resolveProjectDataDir } from '@/lib/dataDir';
import {
  MatchupNoteEntrySchema,
  NormalizedPersonalMatchSchema,
  PersonalCoachBackupBundleSchema,
  PersonalCoachSettingsSchema,
  RankSnapshotSchema,
  RoutinePlanSchema,
  type MatchupNoteEntry,
  type NormalizedPersonalMatch,
  type PersonalCoachBackupBundle,
  type PersonalCoachSettings,
  type PostGameReview,
  type RankSnapshot,
  type RoutinePlan,
} from '@/lib/personalCoachSchemas';
import {
  mergePersonalMatches,
  type IngestedMatchRecord,
} from '@/lib/personalMatchIngest';

export interface PersonalCoachRepository {
  listMatches(dataDir?: string): Promise<NormalizedPersonalMatch[]>;
  saveRawAndUpsertMatches(
    records: readonly IngestedMatchRecord[],
    dataDir?: string
  ): Promise<{ added: number; merged: number; total: number }>;
  updateMatchPostGameReview(
    matchKey: string,
    reviewUpdate: Partial<PostGameReview>,
    dataDir?: string
  ): Promise<NormalizedPersonalMatch | null>;
  readSettings(dataDir?: string): Promise<PersonalCoachSettings>;
  writeSettings(
    settings: Partial<PersonalCoachSettings>,
    dataDir?: string
  ): Promise<PersonalCoachSettings>;
  readRoutine(dataDir?: string): Promise<RoutinePlan | null>;
  writeRoutine(plan: RoutinePlan, dataDir?: string): Promise<RoutinePlan>;
  readMatchupNotes(dataDir?: string): Promise<Record<string, MatchupNoteEntry>>;
  upsertMatchupNote(
    entry: Omit<MatchupNoteEntry, 'updatedAt'>,
    dataDir?: string
  ): Promise<Record<string, MatchupNoteEntry>>;
  readRankSnapshots(dataDir?: string): Promise<RankSnapshot[]>;
  appendRankSnapshots(
    snapshots: readonly RankSnapshot[],
    dataDir?: string
  ): Promise<RankSnapshot[]>;
  exportBackup(dataDir?: string): Promise<PersonalCoachBackupBundle>;
  importBackup(
    rawBundle: unknown,
    dataDir?: string
  ): Promise<{ added: number; merged: number; total: number }>;
}

export const DEFAULT_PERSONAL_COACH_SETTINGS: PersonalCoachSettings = {
  schemaVersion: 1,
  autoCaptureEnabled: false,
  tiltAlertEnabled: true,
  tiltLossStreakThreshold: 3,
  riotIdGameName: '',
  riotIdTagLine: '',
  riotPlatform: 'la2',
  riotRegion: 'americas',
  maxRiotScanMatches: 100,
  otpTimelinePoolSize: 8,
  riotKeyType: 'PERSONAL',
  riotKeySavedAt: null,
  riotKeyFingerprint: null,
  resolvedRiotAccount: null,
  lastBackupAt: null,
};

function getPersonalCoachDir(dataDir = resolveProjectDataDir()): string {
  return path.join(dataDir, 'personal-coach');
}

/**
 * Atomic JSON write using a temporary file + rename so closing the app mid-write
 * cannot corrupt match history, routine state, or settings.
 */
export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 7)}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmpPath, filePath);
}

export async function readJsonSafe<T>(
  filePath: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  fallback: T
): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return schema.parse(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/**
 * Atomic JSON file repository. Selected over SQLite because `better-sqlite3`
 * requires native C++ compilation on Windows (breaks zero-CLI `start-coach.bat`)
 * and `node:sqlite` is still experimental/not guaranteed in Next.js standalone
 * across Node LTS versions. With < 1,000 Kayn matches, reads complete in < 5 ms.
 */
export class JsonFilePersonalCoachRepository implements PersonalCoachRepository {
  async listMatches(dataDir = resolveProjectDataDir()): Promise<NormalizedPersonalMatch[]> {
    const filePath = path.join(getPersonalCoachDir(dataDir), 'matches.json');
    const list = await readJsonSafe(
      filePath,
      z.array(NormalizedPersonalMatchSchema),
      []
    );
    return list.sort((a, b) => b.gameCreation - a.gameCreation);
  }

  async saveRawAndUpsertMatches(
    records: readonly IngestedMatchRecord[],
    dataDir = resolveProjectDataDir()
  ): Promise<{ added: number; merged: number; total: number }> {
    const root = getPersonalCoachDir(dataDir);
    const rawDir = path.join(root, 'raw');
    await fs.mkdir(rawDir, { recursive: true });

    const existingList = await this.listMatches(dataDir);
    const byKey = new Map(existingList.map((m) => [m.matchKey, m]));

    let added = 0;
    let merged = 0;

    for (const rec of records) {
      const rawFilePath = path.join(
        rawDir,
        `${rec.match.matchKey}.${rec.source}.json`
      );
      await atomicWriteJson(rawFilePath, rec.rawPayload);

      const prev = byKey.get(rec.match.matchKey);
      if (!prev) {
        byKey.set(rec.match.matchKey, rec.match);
        added++;
      } else {
        const next = mergePersonalMatches(prev, rec.match);
        if (JSON.stringify(prev) !== JSON.stringify(next)) {
          byKey.set(rec.match.matchKey, next);
          merged++;
        }
      }
    }

    const finalMatches = Array.from(byKey.values()).sort(
      (a, b) => b.gameCreation - a.gameCreation
    );
    await atomicWriteJson(path.join(root, 'matches.json'), finalMatches);

    return { added, merged, total: finalMatches.length };
  }

  async updateMatchPostGameReview(
    matchKey: string,
    reviewUpdate: Partial<PostGameReview>,
    dataDir = resolveProjectDataDir()
  ): Promise<NormalizedPersonalMatch | null> {
    const matches = await this.listMatches(dataDir);
    const idx = matches.findIndex((m) => m.matchKey === matchKey);
    if (idx === -1) return null;

    const target = matches[idx]!;
    const prevReview: PostGameReview = target.postGameReview ?? {
      transform: target.transform,
      style: target.style,
      suggestedFormByEngine: null,
      deathTags: {},
      note: '',
      reviewedAt: null,
    };

    const nextReview: PostGameReview = {
      ...prevReview,
      ...reviewUpdate,
      deathTags: {
        ...prevReview.deathTags,
        ...(reviewUpdate.deathTags ?? {}),
      },
      reviewedAt: new Date().toISOString(),
    };

    const updated: NormalizedPersonalMatch = {
      ...target,
      transform: nextReview.transform ?? target.transform,
      style: nextReview.style ?? target.style,
      postGameReview: nextReview,
    };

    matches[idx] = NormalizedPersonalMatchSchema.parse(updated);
    await atomicWriteJson(
      path.join(getPersonalCoachDir(dataDir), 'matches.json'),
      matches
    );
    return matches[idx]!;
  }

  async readSettings(dataDir = resolveProjectDataDir()): Promise<PersonalCoachSettings> {
    return readJsonSafe(
      path.join(getPersonalCoachDir(dataDir), 'settings.json'),
      PersonalCoachSettingsSchema,
      DEFAULT_PERSONAL_COACH_SETTINGS
    );
  }

  async writeSettings(
    settings: Partial<PersonalCoachSettings>,
    dataDir = resolveProjectDataDir()
  ): Promise<PersonalCoachSettings> {
    const current = await this.readSettings(dataDir);
    const merged = PersonalCoachSettingsSchema.parse({
      ...current,
      ...settings,
      schemaVersion: 1,
    });
    await atomicWriteJson(
      path.join(getPersonalCoachDir(dataDir), 'settings.json'),
      merged
    );
    return merged;
  }

  async readRoutine(dataDir = resolveProjectDataDir()): Promise<RoutinePlan | null> {
    try {
      const raw = await fs.readFile(
        path.join(getPersonalCoachDir(dataDir), 'routine.json'),
        'utf-8'
      );
      return RoutinePlanSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async writeRoutine(
    plan: RoutinePlan,
    dataDir = resolveProjectDataDir()
  ): Promise<RoutinePlan> {
    const validated = RoutinePlanSchema.parse(plan);
    await atomicWriteJson(
      path.join(getPersonalCoachDir(dataDir), 'routine.json'),
      validated
    );
    return validated;
  }

  async readMatchupNotes(
    dataDir = resolveProjectDataDir()
  ): Promise<Record<string, MatchupNoteEntry>> {
    return readJsonSafe(
      path.join(getPersonalCoachDir(dataDir), 'matchup-notes.json'),
      z.record(z.string(), MatchupNoteEntrySchema),
      {}
    );
  }

  async upsertMatchupNote(
    entry: Omit<MatchupNoteEntry, 'updatedAt'>,
    dataDir = resolveProjectDataDir()
  ): Promise<Record<string, MatchupNoteEntry>> {
    const all = await this.readMatchupNotes(dataDir);
    all[String(entry.enemyJunglerId)] = MatchupNoteEntrySchema.parse({
      ...entry,
      updatedAt: new Date().toISOString(),
    });
    await atomicWriteJson(
      path.join(getPersonalCoachDir(dataDir), 'matchup-notes.json'),
      all
    );
    return all;
  }

  async readRankSnapshots(dataDir = resolveProjectDataDir()): Promise<RankSnapshot[]> {
    const filePath = path.join(getPersonalCoachDir(dataDir), 'rank-snapshots.json');
    const list = await readJsonSafe(filePath, z.array(RankSnapshotSchema), []);
    return list.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }

  async appendRankSnapshots(
    snapshots: readonly RankSnapshot[],
    dataDir = resolveProjectDataDir()
  ): Promise<RankSnapshot[]> {
    const existing = await this.readRankSnapshots(dataDir);
    const merged = [...existing, ...snapshots.map((s) => RankSnapshotSchema.parse(s))];
    await atomicWriteJson(
      path.join(getPersonalCoachDir(dataDir), 'rank-snapshots.json'),
      merged
    );
    return merged;
  }

  async exportBackup(
    dataDir = resolveProjectDataDir()
  ): Promise<PersonalCoachBackupBundle> {
    const [matches, routine, matchupNotes, settings] = await Promise.all([
      this.listMatches(dataDir),
      this.readRoutine(dataDir),
      this.readMatchupNotes(dataDir),
      this.readSettings(dataDir),
    ]);
    return PersonalCoachBackupBundleSchema.parse({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      matches,
      routine,
      matchupNotes,
      settings,
    });
  }

  async importBackup(
    rawBundle: unknown,
    dataDir = resolveProjectDataDir()
  ): Promise<{ added: number; merged: number; total: number }> {
    const bundle = PersonalCoachBackupBundleSchema.parse(rawBundle);
    const root = getPersonalCoachDir(dataDir);
    const existing = await this.listMatches(dataDir);
    const byKey = new Map(existing.map((m) => [m.matchKey, m]));

    let added = 0;
    let merged = 0;
    for (const incoming of bundle.matches) {
      const prev = byKey.get(incoming.matchKey);
      if (!prev) {
        byKey.set(incoming.matchKey, incoming);
        added++;
      } else {
        const next = mergePersonalMatches(prev, incoming);
        if (JSON.stringify(prev) !== JSON.stringify(next)) {
          byKey.set(incoming.matchKey, next);
          merged++;
        }
      }
    }

    const finalMatches = Array.from(byKey.values()).sort(
      (a, b) => b.gameCreation - a.gameCreation
    );
    await atomicWriteJson(path.join(root, 'matches.json'), finalMatches);

    if (bundle.routine) {
      await this.writeRoutine(bundle.routine, dataDir);
    }
    if (Object.keys(bundle.matchupNotes).length > 0) {
      const prevNotes = await this.readMatchupNotes(dataDir);
      await atomicWriteJson(path.join(root, 'matchup-notes.json'), {
        ...prevNotes,
        ...bundle.matchupNotes,
      });
    }
    if (bundle.settings) {
      await this.writeSettings(bundle.settings, dataDir);
    }

    return { added, merged, total: finalMatches.length };
  }
}

export const defaultPersonalCoachRepository = new JsonFilePersonalCoachRepository();

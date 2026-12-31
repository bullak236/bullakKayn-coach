import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  detectPatchChanges,
  type PatchSnapshotForDiff,
} from '@/engine/patchDiffDetector';
import { resolveProjectDataDir } from '@/lib/dataDir';
import {
  ChampionSpellSummarySchema,
  ItemStaticDataSchema,
  PatchMetaSchema,
  RuneStaticDataSchema,
} from '@/lib/schemas';

export const dynamic = 'force-dynamic';

async function loadSnapshotDir(dirPath: string): Promise<PatchSnapshotForDiff | null> {
  try {
    const [rawMeta, rawItems, rawRunes] = await Promise.all([
      fs.readFile(path.join(dirPath, 'meta.json'), 'utf-8'),
      fs.readFile(path.join(dirPath, 'items.normalized.json'), 'utf-8'),
      fs.readFile(path.join(dirPath, 'runes.normalized.json'), 'utf-8'),
    ]);
    const meta = PatchMetaSchema.parse(JSON.parse(rawMeta));
    const items = z.array(ItemStaticDataSchema).parse(JSON.parse(rawItems));
    const runes = z.array(RuneStaticDataSchema).parse(JSON.parse(rawRunes));
    let kaynSpells: PatchSnapshotForDiff['kaynSpells'] = [];
    try {
      const rawSpells = await fs.readFile(
        path.join(dirPath, 'kayn-spells.normalized.json'),
        'utf-8'
      );
      const parsedSpells = z.array(ChampionSpellSummarySchema).parse(JSON.parse(rawSpells));
      kaynSpells = parsedSpells.map((s) => ({
        slot: s.slot,
        name: s.name,
        cooldowns: s.cooldowns,
      }));
    } catch {
      kaynSpells = [];
    }

    return {
      patchVersion: meta.patchVersion,
      items: items.map((i) => ({
        id: i.id,
        name: i.name,
        totalGold: i.totalGold,
        stats: {
          ad: i.stats.ad,
          lethality: i.stats.lethality,
          armorPenPercent: i.stats.armorPenPercent,
          hp: i.stats.hp,
          abilityHaste: i.stats.abilityHaste,
        },
      })),
      kaynSpells,
      runes: runes.map((r) => ({
        id: r.id,
        name: r.name,
        tree: r.tree,
        isKeystone: r.isKeystone,
      })),
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const cacheRoot = path.join(resolveProjectDataDir(), 'cache');
  const entries = await fs.readdir(cacheRoot, { withFileTypes: true }).catch(() => []);
  const versions = entries
    .filter((d) => d.isDirectory() && /^\d+\.\d+/.test(d.name))
    .map((d) => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  if (versions.length === 0) {
    return NextResponse.json({
      available: false,
      message: 'No hay snapshots de parche cacheados en data/cache/.',
      diff: null,
    });
  }

  const latestSnap = await loadSnapshotDir(path.join(cacheRoot, versions[0]!));
  if (!latestSnap) {
    return NextResponse.json({
      available: false,
      message: 'El snapshot de parche más reciente no pudo leerse.',
      diff: null,
    });
  }

  const prevSnap =
    versions.length >= 2
      ? await loadSnapshotDir(path.join(cacheRoot, versions[1]!))
      : null;

  if (!prevSnap) {
    return NextResponse.json({
      available: true,
      cachedVersions: versions,
      comparedAgainstPrevious: false,
      message: `Solo está cacheado el parche ${latestSnap.patchVersion}. Cuando salga el 27.1 (o se sincronice otro parche), el detector comparará automáticamente ambos.`,
      diff: detectPatchChanges(latestSnap, latestSnap),
    });
  }

  return NextResponse.json({
    available: true,
    cachedVersions: versions,
    comparedAgainstPrevious: true,
    message: null,
    diff: detectPatchChanges(prevSnap, latestSnap),
  });
}

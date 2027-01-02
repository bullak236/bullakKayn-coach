'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArenaCanvas } from '@/components/warmup/ArenaCanvas';
import { WarmupAbilityBar, WarmupTopBar } from '@/components/warmup/WarmupHud';
import { WarmupSummaryCard } from '@/components/warmup/WarmupSummaryCard';
import {
  buildDailyDuelComparison,
  formatLocalDateKey,
} from '@/engine/warmup/dailyDuel';
import { deriveDailySeed } from '@/engine/warmup/patterns';
import type {
  WarmupCooldowns,
  WarmupEngineState,
  WarmupForm,
  WarmupPhase,
  WarmupSessionSummary,
} from '@/engine/warmup/types';
import type { WarmupCoachFeedback } from '@/engine/warmupCoachEngine';
import { useLcuStream } from '@/lib/useLcuStream';
import { resolveWarmupLcuDirective } from '@/lib/warmupLcuBridge';
import type { WarmupKeybinds, WarmupStatsFile } from '@/lib/warmupStore';

interface WarmupArenaViewProps {
  overrideSeed?: number;
  dailyDateKey?: string | null;
}

const DEFAULT_KEYBINDS: WarmupKeybinds = {
  q: 'Q',
  w: 'W',
  e: 'E',
  flash: 'D',
  smite: 'F',
  moveMode: 'RIGHT_CLICK',
};

const EMPTY_COOLDOWNS: WarmupCooldowns = {
  q: 0,
  w: 0,
  e: 0,
  flash: 0,
  smite: 0,
};

export function WarmupArenaView({
  overrideSeed,
  dailyDateKey = null,
}: WarmupArenaViewProps) {
  const lcuSnapshot = useLcuStream(true);
  const lcuDirective = useMemo(
    () => resolveWarmupLcuDirective(lcuSnapshot),
    [lcuSnapshot]
  );

  const [phase, setPhase] = useState<WarmupPhase>('PHASE_1');
  const [dailyMode, setDailyMode] = useState(false);
  const [form, setForm] = useState<WarmupForm>('SHADOW_ASSASSIN');
  const [runNonce, setRunNonce] = useState(1);
  const [manualPaused, setManualPaused] = useState(false);
  const [stats, setStats] = useState<WarmupStatsFile | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<WarmupCoachFeedback | null>(null);

  const [liveHud, setLiveHud] = useState<{
    elapsedSec: number;
    score: number;
    lives: number;
    maxLives: number;
    adaptiveMult: number;
    cooldownsMs: WarmupCooldowns;
    eActive: boolean;
    smiteActive: boolean;
    gameOver: boolean;
  }>({
    elapsedSec: 0,
    score: 0,
    lives: 3,
    maxLives: 3,
    adaptiveMult: 1,
    cooldownsMs: EMPTY_COOLDOWNS,
    eActive: false,
    smiteActive: false,
    gameOver: false,
  });

  const [lastSummary, setLastSummary] = useState<WarmupSessionSummary | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch('/api/personal-coach/warmup');
      if (res.ok) {
        const data = (await res.json()) as { stats: WarmupStatsFile };
        setStats(data.stats);
      }
    } catch {
      // Non-blocking initial load
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const todayDateKey = useMemo(
    () => dailyDateKey ?? formatLocalDateKey(),
    [dailyDateKey]
  );

  const activeDailyDateKey = dailyMode ? todayDateKey : dailyDateKey;

  const activeSeed = useMemo(() => {
    if (dailyMode) return deriveDailySeed(todayDateKey);
    if (typeof overrideSeed === 'number') return overrideSeed;
    return 10_000 + runNonce * 97 + (phase === 'PHASE_2' ? 11 : phase === 'PHASE_3' ? 23 : phase === 'PHASE_4' ? 37 : 0);
  }, [dailyMode, todayDateKey, overrideSeed, runNonce, phase]);

  const dailyComparison = useMemo(
    () =>
      dailyMode
        ? buildDailyDuelComparison(todayDateKey, stats?.dailyHistory ?? {})
        : null,
    [dailyMode, todayDateKey, stats?.dailyHistory]
  );

  const slotKey = `${phase}::${form}`;
  const bestSlot = stats?.bestBySlot[slotKey] ?? null;
  const keybinds = stats?.keybinds ?? DEFAULT_KEYBINDS;
  const ghostEnabled = stats?.ghostEnabled ?? true;
  const soundEnabled = stats?.soundEnabled ?? false;

  const persistSettings = async (patch: {
    soundEnabled?: boolean;
    ghostEnabled?: boolean;
    keybinds?: Partial<WarmupKeybinds>;
  }) => {
    setStats((prev) =>
      prev
        ? {
            ...prev,
            soundEnabled: patch.soundEnabled ?? prev.soundEnabled,
            ghostEnabled: patch.ghostEnabled ?? prev.ghostEnabled,
            keybinds: patch.keybinds ? { ...prev.keybinds, ...patch.keybinds } : prev.keybinds,
          }
        : prev
    );
    try {
      const res = await fetch('/api/personal-coach/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_settings', ...patch }),
      });
      if (res.ok) {
        const data = (await res.json()) as { stats: WarmupStatsFile };
        setStats(data.stats);
      }
    } catch {
      // Keep local toggle optimistic
    }
  };

  const handleRestart = useCallback(() => {
    setLastFeedback(null);
    setManualPaused(false);
    setRunNonce((n) => n + 1);
  }, []);

  const handleSnapshot = useCallback(
    (state: WarmupEngineState, summary: WarmupSessionSummary) => {
      setLiveHud({
        elapsedSec: state.elapsedMs / 1000,
        score: state.score,
        lives: state.lives,
        maxLives: state.maxLives,
        adaptiveMult: state.adaptiveMult,
        cooldownsMs: state.cooldownsMs,
        eActive: state.player.eRemainingMs > 0,
        smiteActive: Boolean(state.smiteRace && !state.smiteRace.resolved),
        gameOver: state.gameOver,
      });
      setLastSummary(summary);
    },
    []
  );

  const handleGameOver = useCallback(async (summary: WarmupSessionSummary) => {
    setLastSummary(summary);
    setSaving(true);
    try {
      const res = await fetch('/api/personal-coach/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'record_session', summary }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          stats: WarmupStatsFile;
          feedback: WarmupCoachFeedback;
        };
        setStats(data.stats);
        setLastFeedback(data.feedback);
      }
    } finally {
      setSaving(false);
    }
  }, []);

  // Show "Tu pulso actual" / Tiers ONLY when paused or run finished (never during active play)
  const showSummary = (manualPaused || lcuDirective.shouldPause || liveHud.gameOver) && lastSummary !== null;

  return (
    <div data-testid="warmup-arena-view" className="mx-auto w-full max-w-[1160px] space-y-3">
      <WarmupTopBar
        phase={phase}
        dailyMode={dailyMode}
        dailyDateKey={todayDateKey}
        form={form}
        elapsedSec={liveHud.elapsedSec}
        lives={liveHud.lives}
        maxLives={liveHud.maxLives}
        score={liveHud.score}
        bestScore={bestSlot?.score ?? null}
        adaptiveMult={liveHud.adaptiveMult}
        ghostEnabled={ghostEnabled}
        hasGhost={Boolean(bestSlot && bestSlot.ghostFrames.length > 0)}
        soundEnabled={soundEnabled}
        paused={manualPaused || lcuDirective.shouldPause}
        gameOver={liveHud.gameOver}
        lcuDirective={lcuDirective}
        keybinds={keybinds}
        onSelectPhase={(p) => {
          setDailyMode(false);
          setPhase(p);
          setLastFeedback(null);
          setManualPaused(false);
          setRunNonce((n) => n + 1);
        }}
        onToggleDailyMode={() => {
          setDailyMode((prev) => {
            const next = !prev;
            if (next) {
              setPhase('PHASE_4');
            }
            return next;
          });
          setLastFeedback(null);
          setManualPaused(false);
          setRunNonce((n) => n + 1);
        }}
        onSelectForm={(f) => {
          setForm(f);
          setLastFeedback(null);
          setManualPaused(false);
          setRunNonce((n) => n + 1);
        }}
        onToggleGhost={() => void persistSettings({ ghostEnabled: !ghostEnabled })}
        onToggleSound={() => void persistSettings({ soundEnabled: !soundEnabled })}
        onToggleMoveMode={() =>
          void persistSettings({
            keybinds: {
              moveMode:
                keybinds.moveMode === 'RIGHT_CLICK' ? 'FOLLOW_CURSOR' : 'RIGHT_CLICK',
            },
          })
        }
        onSwapSummoners={() =>
          void persistSettings({
            keybinds: {
              flash: keybinds.smite,
              smite: keybinds.flash,
            },
          })
        }
        onTogglePause={() => setManualPaused((p) => !p)}
        onRestart={handleRestart}
      />

      <ArenaCanvas
        phase={phase}
        form={form}
        seed={activeSeed}
        dailyDateKey={activeDailyDateKey}
        runNonce={runNonce}
        keybinds={keybinds}
        ghostEnabled={ghostEnabled}
        ghostFrames={bestSlot?.ghostFrames ?? []}
        soundEnabled={soundEnabled}
        lcuDirective={lcuDirective}
        manualPaused={manualPaused}
        onManualPauseChange={setManualPaused}
        onSnapshot={handleSnapshot}
        onGameOver={(s) => void handleGameOver(s)}
        onRestartRequested={handleRestart}
      />

      <WarmupAbilityBar
        phase={phase}
        cooldownsMs={liveHud.cooldownsMs}
        eActive={liveHud.eActive}
        smiteActive={liveHud.smiteActive}
        keybinds={keybinds}
      />

      {showSummary && lastSummary ? (
        <WarmupSummaryCard
          mode={liveHud.gameOver ? 'GAME_OVER' : 'PAUSED'}
          summary={lastSummary}
          feedback={lastFeedback}
          dailyComparison={dailyComparison}
          saving={saving}
          onResume={!liveHud.gameOver && !lcuDirective.shouldFreezeLoop ? () => setManualPaused(false) : undefined}
          onRestart={handleRestart}
          onSelectPhase={(p) => {
            setDailyMode(false);
            setPhase(p);
            setLastFeedback(null);
            setManualPaused(false);
            setRunNonce((n) => n + 1);
          }}
        />
      ) : null}
    </div>
  );
}

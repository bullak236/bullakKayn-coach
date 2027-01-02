import { expect, test, type Page } from '@playwright/test';

function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(todayKey: string): string {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  dt.setDate(dt.getDate() - 1);
  return formatLocalDateKey(dt);
}

async function mockLcuAndWarmupApi(
  page: Page,
  lcuPayload: { status: string; gameflowPhase: string | null } = {
    status: 'CONNECTED_IDLE',
    gameflowPhase: 'Matchmaking',
  }
) {
  const todayKey = formatLocalDateKey();
  const yesterdayKey = getYesterdayKey(todayKey);

  const memoryStats = {
    schemaVersion: 1,
    soundEnabled: false,
    ghostEnabled: true,
    keybinds: {
      q: 'Q',
      w: 'W',
      e: 'E',
      flash: 'D',
      smite: 'F',
      moveMode: 'RIGHT_CLICK',
    },
    bestBySlot: {
      'PHASE_2::SHADOW_ASSASSIN': {
        phase: 'PHASE_2',
        form: 'SHADOW_ASSASSIN',
        score: 420,
        survivalSec: 28,
        avgReactionMs: 192,
        dodgeRate: 84,
        avgSmiteErrorAbsHp: null,
        seed: 10205,
        achievedAt: '2027-01-01T12:00:00.000Z',
        ghostFrames: [
          { t: 0, x: 240, y: 270, e: 0 },
          { t: 200, x: 280, y: 245, e: 0 },
          { t: 400, x: 340, y: 230, e: 1 },
          { t: 800, x: 420, y: 255, e: 1 },
          { t: 1500, x: 520, y: 270, e: 0 },
        ],
      },
    },
    dailyHistory: {
      [yesterdayKey]: {
        dateKey: yesterdayKey,
        seed: 123456,
        bestScore: 950,
        bestSurvivalSec: 58,
        bestReactionMs: 204,
        attempts: 2,
        updatedAt: '2027-01-01T18:00:00.000Z',
      },
    },
    recentSessions: [],
  };

  await page.route('**/api/lcu-stream', async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
      body: `data: ${JSON.stringify({ ...lcuPayload, draft: null })}\n\n`,
    });
  });

  await page.route('**/api/personal-coach/warmup', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          stats: memoryStats,
          referenceTiers: [],
          tierDisclaimer:
            'Metas estimadas de referencia basadas en reacción humana y esports: no son datos oficiales ni mediciones de jugadores reales.',
        }),
      });
      return;
    }

    const body = route.request().postDataJSON() as {
      action: string;
      soundEnabled?: boolean;
      ghostEnabled?: boolean;
      keybinds?: Partial<typeof memoryStats.keybinds>;
    };
    if (body.action === 'update_settings') {
      if (typeof body.soundEnabled === 'boolean') memoryStats.soundEnabled = body.soundEnabled;
      if (typeof body.ghostEnabled === 'boolean') memoryStats.ghostEnabled = body.ghostEnabled;
      if (body.keybinds) {
        memoryStats.keybinds = { ...memoryStats.keybinds, ...body.keybinds };
      }
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ stats: memoryStats }),
    });
  });
}

test.describe('Arena de Calentamiento E2E (Fase 4)', () => {
  test('exercises all 4 phases, isolated keyboard focus, zero errors, zero overflow and zero leaked secrets', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('/api/lcu-stream')) {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await mockLcuAndWarmupApi(page);

    for (const vp of [
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.getByTestId('tab-warmup').click();
      await expect(page.getByTestId('warmup-arena-canvas')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `horizontal overflow at ${vp.width}x${vp.height}`).toBe(false);
    }

    // Secret safety check on rendered DOM
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/RGAPI-[A-Za-z0-9_-]{10,}/);
    expect(bodyText).not.toMatch(/AIza[A-Za-z0-9_-]{20,}/);
    expect(bodyText).not.toMatch(/AQ\.[A-Za-z0-9_-]{20,}/);

    // Phase 1: abilities locked
    await page.getByTestId('warmup-phase-PHASE_1').click();
    await expect(page.getByTestId('warmup-slot-q')).toContainText('Bloq.');

    // Phase 2: Ghost Replay ON with recorded frames + isolated keyboard focus check
    await page.getByTestId('warmup-phase-PHASE_2').click();
    await expect(page.getByTestId('warmup-ghost-toggle')).toContainText('Ghost: ON');
    await expect(page.getByTestId('warmup-ghost-toggle')).not.toContainText('vacío');

    // Focus OUTSIDE canvas -> pressing Q must NOT trigger cooldown
    await page.getByRole('heading', { name: 'BullakKayn Coach', exact: true }).click();
    await page.keyboard.press('q');
    await page.waitForTimeout(150);
    expect(Number(await page.getByTestId('warmup-slot-q').getAttribute('data-cooldown-ms'))).toBe(0);

    // Focus INSIDE canvas -> pressing Q triggers cooldown, summary stays hidden while playing
    const canvas = page.getByTestId('warmup-arena-canvas');
    await canvas.click();
    await page.waitForTimeout(150);
    await page.keyboard.press('q');
    await page.waitForTimeout(180);
    expect(Number(await page.getByTestId('warmup-slot-q').getAttribute('data-cooldown-ms'))).toBeGreaterThan(0);
    await expect(page.getByTestId('warmup-summary-card')).toHaveCount(0);

    // Ghost toggle OFF -> ON
    await page.getByTestId('warmup-ghost-toggle').click();
    await expect(page.getByTestId('warmup-ghost-toggle')).toContainText('Ghost: OFF');
    await page.getByTestId('warmup-ghost-toggle').click();
    await expect(page.getByTestId('warmup-ghost-toggle')).toContainText('Ghost: ON');

    // Phase 3: Blue <-> Rhaast toggle + W & E trigger cooldowns
    await page.getByTestId('warmup-phase-PHASE_3').click();
    await page.getByTestId('warmup-form-toggle').click();
    await expect(page.getByTestId('warmup-form-toggle')).toContainText('Rhaast');
    await canvas.click();
    await page.keyboard.press('w');
    await page.keyboard.press('e');
    await page.waitForTimeout(180);
    expect(Number(await page.getByTestId('warmup-slot-w').getAttribute('data-cooldown-ms'))).toBeGreaterThan(0);
    expect(Number(await page.getByTestId('warmup-slot-e').getAttribute('data-cooldown-ms'))).toBeGreaterThan(0);

    // Phase 4 & Daily Duel (Today vs Yesterday visible when paused)
    await page.getByTestId('warmup-phase-PHASE_4').click();
    await page.getByTestId('warmup-daily-toggle').click();
    await expect(page.getByTestId('warmup-daily-toggle')).toContainText('Duelo ');
    await page.getByTestId('warmup-pause-btn').click();
    await expect(page.getByTestId('warmup-summary-card')).toBeVisible();
    await expect(page.getByTestId('warmup-daily-comparison')).toBeVisible();
    await expect(page.getByTestId('warmup-daily-comparison')).toContainText('950');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('freezes the Arena automatically when LCU is in IN_PROGRESS_SILENT', async ({
    page,
  }) => {
    await mockLcuAndWarmupApi(page, {
      status: 'IN_PROGRESS_SILENT',
      gameflowPhase: 'InProgress',
    });

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByTestId('tab-warmup').click();
    await expect(page.getByTestId('warmup-lcu-status')).toContainText(
      'En partida · Arena congelada (0% CPU)'
    );
    await expect(page.getByTestId('warmup-pause-btn')).toBeDisabled();
    await expect(page.getByTestId('warmup-summary-card')).toBeVisible();
  });
});

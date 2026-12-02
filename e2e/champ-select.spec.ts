import path from 'node:path';
import { expect, test } from '@playwright/test';

const ARTIFACT_SCRATCH =
  'C:\\Users\\mirko\\.gemini\\antigravity\\brain\\fff27bdb-0ff1-4591-b650-96a22bb8da2f\\scratch';

test.describe('BullakKayn Coach — Champ Select Cockpit E2E', () => {
  test('completes <10s keyboard draft entry, renders Golden Draft 1 icons & SVG minimap, switches mapSide, swaps roles, and adds Leona ally with 0 console/network errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });
    page.on('requestfailed', (req) => {
      // Ignore intentional AbortController cancellations on superseded rapid updates
      if (req.failure()?.errorText?.includes('ERR_ABORTED')) return;
      failedRequests.push(`${req.method()} ${req.url()} -> ${req.failure()?.errorText}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Verify header & empty teaching state
    await expect(page.getByTestId('patch-version-badge')).toContainText('Parche 16.23.1');
    await expect(page.getByTestId('lcu-status-pill')).toContainText('LCU Desconectado · Manual');
    await expect(page.getByTestId('empty-draft-guide')).toBeVisible();

    // 1. Ultra-fast 100% keyboard draft entry (shortcut "1" -> type + Enter auto-advances across all 5 slots!)
    await page.keyboard.press('1');
    const searchInput = page.locator('#champion-search-input');
    await expect(searchInput).toBeFocused();

    for (const query of ['darius', 'lee sin', 'orianna', 'jinx', 'lulu']) {
      await searchInput.fill(query);
      await searchInput.press('Enter');
    }

    // Picker auto-closes after 5th enemy and analysis renders automatically
    await expect(searchInput).toHaveCount(0);
    const formCard = page.getByTestId('form-recommendation-card');
    await expect(formCard).toBeVisible();
    await expect(formCard).toHaveAttribute('data-recommended-form', 'BLUE');
    await expect(page.getByTestId('recommended-form-title')).toContainText(
      'Asesino Sombrío (Azul)'
    );

    // 2. Verify all 7 ordered build slots in exact sequence
    await expect(page.getByTestId('build-slot-starter-name')).toHaveText(
      'Gustwalker Hatchling'
    );
    await expect(page.getByTestId('build-slot-firstCore-name')).toHaveText('Hubris');
    await expect(page.getByTestId('build-slot-boots-name')).toHaveText(
      'Ionian Boots of Lucidity'
    );
    await expect(page.getByTestId('build-slot-secondCore-name')).toHaveText(
      "Serpent's Fang"
    );
    await expect(page.getByTestId('build-slot-thirdSlot-name')).toHaveText(
      "Serylda's Grudge"
    );
    await expect(page.getByTestId('build-slot-fourthSlot-name')).toHaveText(
      'Edge of Night'
    );
    await expect(page.getByTestId('build-slot-fifthSlot-name')).toHaveText(
      'Bastionbreaker'
    );

    // Verify Keystone Rune & Minimap SVG nodes + dangerZones
    await expect(page.getByTestId('keystone-rune-name')).toHaveText('Dark Harvest');
    const step1Node = page.getByTestId('map-step-node-1');
    await expect(step1Node).toHaveAttribute('data-node-id', 'BLUE_BLUE');
    const blueSideX = await step1Node.getAttribute('data-node-x');
    const blueSideY = await step1Node.getAttribute('data-node-y');
    expect(blueSideX).toBe('265');
    expect(blueSideY).toBe('455');

    await expect(page.getByTestId('danger-zone-marker-BOT_SCUTTLE')).toBeVisible();

    // Wait for all visible images (champion portraits, 7 items, 6 runes, map11.png) to finish loading and verify naturalWidth > 0
    await page.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.length >= 18 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    });

    // Capture full-page Golden Draft 1 screenshot for visual audit
    await page.screenshot({
      path: path.join(ARTIFACT_SCRATCH, 'phase3-golden-draft-1-blue.png'),
      fullPage: true,
    });

    // 3. Switch to RED_SIDE -> verify SVG route coordinates update immediately
    await page.getByTestId('map-side-red').click();
    await expect(page.getByTestId('map-step-node-1')).toHaveAttribute(
      'data-node-id',
      'RED_RED'
    );
    expect(await page.getByTestId('map-step-node-1').getAttribute('data-node-x')).toBe(
      '480'
    );
    expect(await page.getByTestId('map-step-node-1').getAttribute('data-node-y')).toBe(
      '275'
    );

    // Switch back to BLUE_SIDE
    await page.getByTestId('map-side-blue').click();
    await expect(page.getByTestId('map-step-node-1')).toHaveAttribute(
      'data-node-id',
      'BLUE_BLUE'
    );

    // 4. Swap roles of 2 enemies in 1 click (Slot 0 Darius TOP <-> Slot 1 Lee Sin JG)
    await page.getByTestId('enemy-swap-btn-0').click();
    await page.getByTestId('enemy-swap-btn-1').click();

    await expect(page.getByTestId('enemy-slot-0-role')).toHaveText('JG');
    await expect(page.getByTestId('enemy-slot-1-role')).toHaveText('TOP');
    await expect(page.getByTestId('macro-briefing-panel')).toContainText(
      'Duelo 1v1 vs Darius'
    );

    // Restore auto roles
    await page.getByTestId('reset-enemy-roles').click();
    await expect(page.getByTestId('macro-briefing-panel')).toContainText(
      'Duelo 1v1 vs Lee Sin'
    );

    // 5. Open optional allies collapsible panel and add Leona in SUPPORT
    await expect(page.getByTestId('lane-score-BOT')).toContainText('16,3 pts');
    await page.getByTestId('toggle-allies-button').click();
    await page.getByTestId('ally-select-trigger-SUPPORT').click();
    await page.locator('#champion-search-input').fill('leona');
    await page.locator('#champion-search-input').press('Enter');

    await expect(page.getByTestId('ally-slot-SUPPORT')).toContainText('Leona');
    await expect(page.getByTestId('lane-score-BOT')).toContainText('19,3 pts');

    // 6. Verify Gray Zone (PURPLE) preset & responsive layout (zero horizontal overflow)
    await page.getByTestId('preset-gray-zone').click();
    await expect(formCard).toHaveAttribute('data-recommended-form', 'PURPLE');
    await page.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      return imgs.length >= 18 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    });
    await page.screenshot({
      path: path.join(ARTIFACT_SCRATCH, 'phase3-preset-purple.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(failedRequests).toEqual([]);
  });
});

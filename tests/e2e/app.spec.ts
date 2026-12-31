import { expect, test } from '@playwright/test';

test.describe('BullakKayn Coach E2E (standalone)', () => {
  test('navigates all 4 tabs and sub-tabs with zero console errors, broken images, or leaked secrets', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('/api/lcu-stream')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    // Header and Champ Select presets
    await expect(page.getByRole('heading', { name: 'BullakKayn Coach', exact: true })).toBeVisible();
    await expect(page.getByTestId('first-use-guide')).toBeVisible();
    await page.getByRole('button', { name: 'vs Rango/Escudos' }).click();
    await expect(page.getByTestId('champ-select-first-screen')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Asesino Sombrío').first()).toBeVisible();

    // Navigate Champ Select detail sub-tabs
    await page.getByTestId('detail-tab-map').click();
    await expect(page.locator('svg[aria-label^="Ruta en minimapa:"]')).toBeVisible();
    await page.getByTestId('detail-tab-skills').click();
    await expect(page.getByText(/Orden de Habilidades/i)).toBeVisible();
    await page.getByTestId('detail-tab-playbook').click();
    await expect(page.getByTestId('rune-playbook-panel')).toBeVisible();
    await page.getByTestId('detail-tab-build').click();

    // Wait for freshly mounted DDragon images to finish loading
    await expect
      .poll(
        async () => {
          return page.evaluate(() =>
            Array.from(document.querySelectorAll('img'))
              .filter((img) => !img.complete || img.naturalWidth === 0)
              .map((img) => img.getAttribute('src'))
          );
        },
        { timeout: 15_000 }
      )
      .toEqual([]);

    // Switch to PURPLE_OTP mode
    await page.getByRole('button', { name: 'Build Kayn Morado (OTP)' }).click();
    await expect(page.getByTestId('purple-otp-audit-card')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Modo Automático' }).click();

    // Coach Personal — 5 subtabs
    await page.getByRole('tab', { name: 'Coach Personal' }).click();
    await expect(page.getByTestId('personal-coach-dashboard')).toBeVisible();
    await expect(page.getByTestId('coach-view-resumen')).toBeVisible();

    await page.getByTestId('coach-subtab-partidas').click();
    await expect(page.getByTestId('rank-evolution-chart')).toBeVisible();
    await expect(page.getByTestId('death-review-queue')).toBeVisible();

    await page.getByTestId('coach-subtab-mapa').click();
    await expect(page.getByTestId('match-map-telemetry')).toBeVisible();

    await page.getByTestId('coach-subtab-coach_ia').click();
    await expect(page.getByTestId('coach-chat-panel')).toBeVisible();

    await page.getByTestId('coach-subtab-herramientas').click();
    await expect(page.getByTestId('otp-comparison-panel')).toBeVisible();
    await expect(page.getByTestId('metric-trend-chart')).toBeVisible({ timeout: 10_000 });

    // Connections tab — verify NO plaintext secrets leaked
    await page.getByRole('tab', { name: 'Conexiones' }).click();
    await expect(page.getByText('Conexiones y Claves Locales')).toBeVisible();
    const connectionsText = await page.locator('body').innerText();
    expect(connectionsText).not.toMatch(/RGAPI-[A-Za-z0-9_-]{10,}/);
    expect(connectionsText).not.toMatch(/AIza[A-Za-z0-9_-]{20,}/);
    expect(connectionsText).not.toMatch(/AQ\.[A-Za-z0-9_-]{20,}/);

    // Diagnostics tab
    await page.getByRole('tab', { name: 'Diagnóstico' }).click();
    await expect(page.getByRole('heading', { name: /Diagnóstico/i }).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('patch-diff-card')).toBeVisible({ timeout: 10_000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});

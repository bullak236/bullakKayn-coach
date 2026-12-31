import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
] as const;

const MODES = [
  { label: 'Modo Automático', key: 'AUTO' },
  { label: 'Build Kayn Morado (OTP)', key: 'PURPLE_OTP' },
] as const;

interface LayoutAuditResult {
  overlaps: Array<{ a: string; b: string; area: number; detail: string }>;
  overflows: Array<{ parent: string; child: string; detail: string }>;
}

async function auditCockpitLayout(page: Page): Promise<LayoutAuditResult> {
  return page.evaluate(() => {
    const main = document.querySelector('#main-cockpit');
    if (!main) return { overlaps: [], overflows: [] };

    const getLabel = (el: Element): string => {
      const testId = el.getAttribute('data-testid');
      if (testId) return testId;
      const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      if (aria) return `${el.tagName.toLowerCase()}[${aria}]`;
      return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 32)}`;
    };

    const isVisible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    };

    // Check top-level section cards inside #main-cockpit (excluding nested sub-sections)
    const allSections = Array.from(main.querySelectorAll('section')).filter(isVisible);
    const sectionBlocks = allSections.filter((el) => {
      // Skip deeply nested sections inside other tracked sections unless they are distinct top cards
      let p = el.parentElement;
      while (p && p !== main) {
        if (p.tagName === 'SECTION') return false;
        p = p.parentElement;
      }
      return true;
    });

    const overlaps: Array<{ a: string; b: string; area: number; detail: string }> = [];
    for (let i = 0; i < sectionBlocks.length; i++) {
      const a = sectionBlocks[i]!;
      const ra = a.getBoundingClientRect();
      for (let j = i + 1; j < sectionBlocks.length; j++) {
        const b = sectionBlocks[j]!;
        if (a.contains(b) || b.contains(a)) continue;
        const rb = b.getBoundingClientRect();
        const xOverlap = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const yOverlap = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (xOverlap > 2 && yOverlap > 2) {
          const area = Math.round(xOverlap * yOverlap);
          if (area > 4) {
            overlaps.push({
              a: getLabel(a),
              b: getLabel(b),
              area,
              detail: `xOverlap=${Math.round(xOverlap)}px yOverlap=${Math.round(yOverlap)}px (aBottom=${Math.round(ra.bottom)} bTop=${Math.round(rb.top)})`,
            });
          }
        }
      }
    }

    // Check column wrappers and sections for vertical/horizontal child overflow
    const overflows: Array<{ parent: string; child: string; detail: string }> = [];
    const colContainers = Array.from(main.querySelectorAll('[class*="lg:col-span-"]')).filter(isVisible);
    for (const col of colContainers) {
      const rc = col.getBoundingClientRect();
      for (const child of Array.from(col.children).filter(isVisible)) {
        const rch = child.getBoundingClientRect();
        if (rch.bottom > rc.bottom + 2) {
          overflows.push({
            parent: getLabel(col),
            child: getLabel(child),
            detail: `childBottom=${Math.round(rch.bottom)} > parentBottom=${Math.round(rc.bottom)} (+${Math.round(rch.bottom - rc.bottom)}px)`,
          });
        }
        if (rch.right > rc.right + 2) {
          overflows.push({
            parent: getLabel(col),
            child: getLabel(child),
            detail: `childRight=${Math.round(rch.right)} > parentRight=${Math.round(rc.right)} (+${Math.round(rch.right - rc.right)}px)`,
          });
        }
      }
    }

    for (const sec of sectionBlocks) {
      const style = window.getComputedStyle(sec);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
      if (sec.scrollWidth > sec.clientWidth + 4) {
        overflows.push({
          parent: getLabel(sec),
          child: '(scrollWidth)',
          detail: `scrollWidth=${sec.scrollWidth} > clientWidth=${sec.clientWidth}`,
        });
      }
      if (style.overflowY !== 'auto' && style.overflowY !== 'scroll' && sec.scrollHeight > sec.clientHeight + 4) {
        overflows.push({
          parent: getLabel(sec),
          child: '(scrollHeight)',
          detail: `scrollHeight=${sec.scrollHeight} > clientHeight=${sec.clientHeight}`,
        });
      }
    }

    return { overlaps, overflows };
  });
}

async function prepareCleanPage(page: Page) {
  await page.addInitScript(() => {
    // Keep onboarding guide hidden so screenshots and layout audits measure the real cockpit
    window.localStorage.setItem('bullakkayn_hide_first_use_guide_v2', '1');
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  // Ensure manual mode if LCU auto-sync happened to fill something
  const syncBtn = page.getByRole('button', { name: /Sync Auto:/i });
  if (await syncBtn.isVisible().catch(() => false)) {
    const pressed = await syncBtn.getAttribute('aria-pressed');
    if (pressed === 'true') {
      await syncBtn.click();
    }
  }
}

test.describe('Multi-viewport layout overlap & overflow audit (v2.1 Fase 1)', () => {
  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      for (const enemyCount of [0, 5] as const) {
        test(`${vp.width}x${vp.height} · ${mode.key} · ${enemyCount} enemies`, async ({
          page,
        }) => {
          await page.setViewportSize(vp);
          await prepareCleanPage(page);

          await page.getByRole('button', { name: mode.label }).click();

          if (enemyCount === 5) {
            await page.getByRole('button', { name: 'vs Rango/Escudos' }).click();
            await expect(page.getByTestId('form-recommendation-card')).toBeVisible({
              timeout: 10_000,
            });
          } else {
            const clearBtn = page.getByRole('button', { name: 'Limpiar draft' });
            if (await clearBtn.isEnabled()) {
              await clearBtn.click();
            }
            if (mode.key === 'PURPLE_OTP') {
              await expect(page.getByTestId('form-recommendation-card')).toBeVisible({
                timeout: 10_000,
              });
            }
          }

          await page.waitForTimeout(250);
          const result = await auditCockpitLayout(page);

          expect(result.overlaps, `Overlaps detected: ${JSON.stringify(result.overlaps)}`).toEqual([]);
          expect(result.overflows, `Overflows detected: ${JSON.stringify(result.overflows)}`).toEqual([]);

          if (vp.width === 1366 && vp.height === 768 && mode.key === 'AUTO' && enemyCount === 5) {
            // Phase 3 rule: no computeTimeMs/technical text on main view + first screen fits without scroll
            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('Calculado en');
            const firstScreen = page.getByTestId('champ-select-first-screen');
            const box = await firstScreen.boundingBox();
            expect(box, 'first screen boundingBox missing').not.toBeNull();
            expect(
              (box?.y ?? 9999) + (box?.height ?? 9999),
              `First screen exceeds 1366x768 fold (bottom=${Math.round((box?.y ?? 0) + (box?.height ?? 0))}px)`
            ).toBeLessThanOrEqual(776);
          }

          if (mode.key === 'PURPLE_OTP' && enemyCount === 0) {
            // Phase 3 rule: without enemies, do NOT show "100% confianza"
            const badge = await page.getByTestId('form-confidence-badge').innerText();
            expect(badge).not.toContain('100%');
            expect(badge.toLowerCase()).toContain('preset otp');
          }
        });
      }
    }
  }

  test('visual regression snapshots on 1366x768 and 1024x768 (AUTO & PURPLE_OTP)', async ({
    page,
  }) => {
    const cases: Array<{ name: string; width: number; height: number; mode: string; loadPreset: boolean }> = [
      { name: 'champ-select-1366x768-auto-5.png', width: 1366, height: 768, mode: 'Modo Automático', loadPreset: true },
      { name: 'champ-select-1366x768-purple-0.png', width: 1366, height: 768, mode: 'Build Kayn Morado (OTP)', loadPreset: false },
      { name: 'champ-select-1024x768-auto-5.png', width: 1024, height: 768, mode: 'Modo Automático', loadPreset: true },
    ];

    for (const c of cases) {
      await page.setViewportSize({ width: c.width, height: c.height });
      await prepareCleanPage(page);
      await page.getByRole('button', { name: c.mode }).click();
      if (c.loadPreset) {
        await page.getByRole('button', { name: 'vs Rango/Escudos' }).click();
      } else {
        const clearBtn = page.getByRole('button', { name: 'Limpiar draft' });
        if (await clearBtn.isEnabled()) {
          await clearBtn.click();
        }
      }
      await expect(page.getByTestId('form-recommendation-card')).toBeVisible({ timeout: 10_000 });
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              Array.from(document.querySelectorAll('img')).every(
                (img) => img.complete && img.naturalWidth > 0
              )
            ),
          { timeout: 15_000 }
        )
        .toBe(true);

      await expect(page).toHaveScreenshot(c.name, {
        animations: 'disabled',
        maxDiffPixelRatio: 0.03,
        mask: [page.locator('[data-testid="lcu-status-badge"]')],
      });
    }
  });
});

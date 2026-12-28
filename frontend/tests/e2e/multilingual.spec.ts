import { test, expect } from '@playwright/test';

test.describe('Multilingual Public Website', () => {
  test('defaults to English, renders without errors, and switches enabled language buttons', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('header').first()).toBeVisible();

    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
    }

    const langGroup = page.getByRole('group', { name: 'Language / भाषा' }).locator('visible=true');
    const groupCount = await langGroup.count();
    if (groupCount > 0) {
      const buttons = langGroup.first().locator('button');
      const labels = await buttons.allTextContents();
      expect(labels).not.toContain('English');

      if (labels.includes('हिन्दी')) {
        await langGroup.first().getByRole('button', { name: 'हिन्दी' }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
        const nextLabels = await langGroup.first().locator('button').allTextContents();
        expect(nextLabels).not.toContain('हिन्दी');
        expect(nextLabels).toContain('English');
      }

      if (await langGroup.first().getByRole('button', { name: 'मराठी' }).count()) {
        await langGroup.first().getByRole('button', { name: 'मराठी' }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
        const mrLabels = await langGroup.first().locator('button').allTextContents();
        expect(mrLabels).not.toContain('मराठी');
        expect(mrLabels).toContain('English');
      }

      await langGroup.first().getByRole('button', { name: 'English' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    }

    for (const route of ['/medicines', '/price-list', '/store-info', '/faq']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});

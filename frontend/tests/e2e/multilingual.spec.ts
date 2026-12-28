import { test, expect } from '@playwright/test';

test.describe('Multilingual Public Website', () => {
  test('defaults to English, renders without errors, and switches enabled languages', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('header').first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    const langSelect = page.getByRole('combobox', { name: 'Language / भाषा' }).locator('visible=true');
    const selectCount = await langSelect.count();
    if (selectCount > 0) {
      const options = await langSelect.first().locator('option').allTextContents();
      expect(options[0]).toBe('English');
      if (options.includes('हिन्दी')) {
        await langSelect.first().selectOption('hi');
        await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
      }
      if (options.includes('मराठी')) {
        await langSelect.first().selectOption('mr');
        await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
      }
      await langSelect.first().selectOption('en');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    }

    for (const route of ['/medicines', '/price-list', '/store-info', '/faq']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});

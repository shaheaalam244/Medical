import { test, expect } from '@playwright/test';
import path from 'node:path';

const SCREENSHOTS_DIR = path.resolve(__dirname, '../../../screenshots');

test.describe('Neem Medical Store — Complete Public & Admin Verification', () => {
  test('single-page public site matches design spec, zero overlap, zero overflow, bilingual, modals work', async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    // Check responsive breakpoints (320 to 1920)
    await page.goto('/');
    for (const width of [320, 360, 375, 390, 412, 768, 1024, 1280, 1366, 1440, 1536, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.getByText(/Neem Medical/i).first()).toBeVisible();
      await expect(page.getByRole('heading', { name: /Find medicines|अपने नज़दीक/i })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Horizontal overflow at ${width}px`).toBe(false);
    }

    // Desktop 1440px screenshot + verify notice bar, hero image, and zero overlap
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await expect(page.getByText(/Last updated:|Medicine availability is currently/i).first()).toBeVisible();
    await expect(page.getByText('Popular searches')).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: 'Price list', exact: true })).toBeVisible();
    await expect(page.locator('header').getByRole('link', { name: 'Saved', exact: true })).toBeVisible();

    const searchBtnBox = await page.getByRole('button', { name: 'Search', exact: true }).boundingBox();
    const heroImgBox = await page
      .getByAltText('Medicines, capsules, blister packs and eucalyptus leaves')
      .boundingBox();
    expect(searchBtnBox).not.toBeNull();
    expect(heroImgBox).not.toBeNull();
    // Search button right edge must be strictly left of hero image left edge on desktop
    expect(searchBtnBox!.x + searchBtnBox!.width).toBeLessThanOrEqual(heroImgBox!.x);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-home.png'), fullPage: false });

    // Mobile 390px screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#stock').getByText('Dolo 650').locator('visible=true')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile-home.png'), fullPage: false });

    // Verify Browse by category section (4 featured cards, View all -> Show less, category filtering)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Browse by category' })).toBeVisible();
    for (const catName of ['Vitamins & supplements', 'Diabetes care', 'Baby care', 'First aid']) {
      await expect(page.locator('#categories button', { hasText: catName })).toBeVisible();
    }
    await page.locator('#categories').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-categories.png'), fullPage: false });

    // View all -> expands to 6 categories, Show less -> collapses to 4
    await page.getByRole('button', { name: 'View all', exact: true }).click();
    await expect(page.locator('#categories button', { hasText: 'Pain relief' })).toBeVisible();
    await page.getByRole('button', { name: 'Show less', exact: true }).click();
    await expect(page.locator('#categories button', { hasText: 'Pain relief' })).toBeHidden();

    // Click Diabetes care -> filters stock section
    await page.locator('#categories button', { hasText: 'Diabetes care' }).click();
    await expect(page.getByText('Category: Diabetes care')).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: 'Metformin 500 mg' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear Filter' }).click();
    await expect(page.getByText('Category: Diabetes care')).toBeHidden();

    // Verify Medicine availability section header, 5 featured products, badges, and heart favourite
    await page.locator('#stock').scrollIntoViewIfNeeded();
    await expect(page.locator('#stock').getByText('Dolo 650').locator('visible=true')).toBeVisible();
    await expect(page.getByRole('link', { name: /All medicines/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Licence & pharmacist', exact: true })).toBeVisible();
    await expect(page.locator('#stock tbody tr', { hasText: 'Dolo 650' })).toBeVisible();
    await expect(page.locator('#stock tbody tr', { hasText: 'Accu-Chek Active' })).toBeVisible();
    await expect(page.locator('#stock tbody tr', { hasText: 'Baby lotion' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-availability.png'), fullPage: false });

    // Click favourite heart on Dolo 650 -> must NOT open modal, persists on /medicines Saved filter
    await page.locator('#stock tbody tr', { hasText: 'Dolo 650' }).getByRole('button', { name: /Save favourite/i }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Click Saved nav link -> /saved (product card layout)
    await page.locator('header').getByRole('link', { name: 'Saved', exact: true }).click();
    await expect(page).toHaveURL(/\/saved/);
    await expect(page.locator('article', { hasText: 'Dolo 650' })).toBeVisible();

    // Click Medicines nav link -> /medicines (4-col grid, 12/page, Grid/List toggle, NO Print button)
    await page.locator('header').getByRole('link', { name: 'Medicines', exact: true }).click();
    await expect(page).toHaveURL(/\/medicines/);
    await expect(page.getByRole('heading', { name: 'Medicines & healthcare products' })).toBeVisible();
    await expect(page.getByText('Category: All stock')).toHaveCount(0);
    await expect(page.locator('main article').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-medicines.png'), fullPage: false });
    await page.getByRole('button', { name: 'List view' }).click();
    await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Grid view' }).click();

    // Click Price list nav link -> /price-list (7-column price table + Download PDF + Print list)
    await page.locator('header').getByRole('link', { name: 'Price list', exact: true }).click();
    await expect(page).toHaveURL(/\/price-list/);
    await expect(page.getByRole('heading', { name: 'Medicine price list' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', /\/api\/v1\/public\/medicines\/pdf/);
    await expect(page.getByRole('columnheader', { name: 'You save' })).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-price-list.png'), fullPage: false });
    await page.goto('/');

    // Verify Quick Access Cards & Visit the Pharmacy Banner
    await expect(page.locator('#stock tbody tr').first()).toBeVisible();
    await page.locator('#quick-access').scrollIntoViewIfNeeded();
    for (const title of ['Price list', 'Saved', 'Store info', 'Help']) {
      await expect(page.locator('#quick-access', { hasText: title })).toBeVisible();
    }
    await expect(page.locator('#visit-banner')).toBeVisible();
    await expect(page.locator('#visit-banner').getByText('VISIT THE PHARMACY')).toBeVisible();
    await expect(page.locator('#visit-banner').getByRole('link', { name: /Get Directions/i })).toHaveAttribute(
      'href',
      /maps\.google\.com|google\.com\/maps/
    );
    const visitImgLoaded = await page
      .locator('#visit-banner img')
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    expect(visitImgLoaded).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-quick-visit.png'), fullPage: false });

    // Visit Banner "Store details" link navigates to dedicated /store-info page
    await page.locator('#visit-banner a', { hasText: 'Store details' }).click();
    await expect(page).toHaveURL(/\/store-info/);
    await expect(page.getByRole('heading', { name: 'Pharmacy details' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registered pharmacists' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Opening hours' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Find our store' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download QR' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-store-info.png'), fullPage: false });
    await page.goto('/');

    // Help Modal opens & closes cleanly
    await page.locator('#quick-access button', { hasText: 'Help' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Help & Store Guide')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Saved empty state on /medicines?saved=1 (clear favourites first)
    await page.evaluate(() => localStorage.clear());
    await page.goto('/medicines?saved=1');
    await expect(page.getByText('No saved medicines yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Browse medicines' })).toBeVisible();
    await page.goto('/');

    // Mobile availability & quick-visit screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#stock').getByText('Dolo 650').locator('visible=true')).toBeVisible();
    await page.locator('#quick-access').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'mobile-quick-visit.png'), fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify NO duplicate language switcher exists
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Language / भाषा' }).locator('visible=true')).toHaveCount(1);

    // Verify Call Store tel: button in desktop navbar (no Staff demo in public navbar)
    await expect(page.locator('header a', { hasText: 'Staff demo' })).toHaveCount(0);
    const callBtn = page.locator('header a', { hasText: 'Call Store' });
    await expect(callBtn).toBeVisible();
    await expect(callBtn).toHaveAttribute('href', /^tel:/);

    // Verify desktop nav links & /store-info navigation
    for (const label of ['Home', 'Medicines', 'Price list', 'Store info', 'Saved']) {
      await expect(page.locator('header nav a', { hasText: label })).toBeVisible();
    }
    await page.locator('header nav a', { hasText: 'Store info' }).click();
    await expect(page).toHaveURL(/\/store-info/);
    await page.goto('/');

    // Verify legal pages
    for (const route of ['/privacy-policy', '/terms', '/disclaimer']) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
    }
    await page.goto('/');

    // Hindi switch translates navbar & page
    await page.getByRole('button', { name: 'Switch language' }).locator('visible=true').click();
    await expect(page.locator('header nav a', { hasText: 'दवाइयाँ' })).toBeVisible();
    await expect(page.locator('header a', { hasText: 'कॉल करें' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /अपने नज़दीक/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'दवाओं की उपलब्धता' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'hindi-results.png'), fullPage: false });
    await page.getByRole('button', { name: 'Switch language' }).locator('visible=true').click();

    // Mobile drawer + bottom action bar check (390px)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Mobile navigation' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Mobile navigation' })).toBeHidden();

    // Desktop 1280px interactions: modal, View all medicines, QR modal
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // Click first medicine row -> open details modal -> close with Escape
    await page.locator('tbody tr').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Please confirm current availability')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Dedicated /store-info page checks (pharmacists anchor & QR)
    await page.goto('/store-info');
    await expect(page.getByText('Raghavendra Verma')).toBeVisible();
    await expect(page.getByText('UPPC-DEMO-44812')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'store-details.png'), fullPage: false });

    // Footer verification & screenshot
    const footer = page.locator('footer');
    await footer.scrollIntoViewIfNeeded();
    await expect(footer.getByRole('heading', { name: 'Quick links' })).toBeVisible();
    await expect(footer.getByRole('heading', { name: 'Contact us' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'Kinetrexa Software Private Limited' })).toHaveAttribute(
      'href',
      'https://kinetrexa.com'
    );
    await expect(footer.getByRole('link', { name: 'UP Government Pharmacy Notice' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'desktop-footer.png'), fullPage: false });

    expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });

  test('admin login, navigation, rapid clicks, and all routes work cleanly', async ({ page }) => {
    test.setTimeout(90_000);
    const adminErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') adminErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/login');
    await page.locator('#username').fill('admin');
    await page.locator('#password').fill('DemoAdmin@2026!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(/Welcome back/i)).toBeVisible();
    await expect(page.getByText('Stock Overview')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Expiry Alerts' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'admin-dashboard.png'), fullPage: false });

    // Rapid sequential sidebar navigation test
    const navSequence = [
      { label: 'Medicines', url: /\/admin\/medicines$/, heading: 'Medicines' },
      { label: 'Categories', url: /\/admin\/categories$/, heading: 'Categories' },
      { label: 'Update Stock', url: /\/admin\/stock$/, heading: 'Update Stock' },
      { label: 'Expiry Alerts', url: /\/admin\/expiry-alerts$/, heading: 'Expiry Alerts' },
      { label: 'Weekly Review', url: /\/admin\/weekly-review$/, heading: 'Weekly Review' },
      { label: 'Dashboard', url: /\/admin$/, heading: 'Dashboard' },
    ];

    for (const step of navSequence) {
      await page.locator('aside nav').getByRole('link', { name: step.label, exact: true }).click();
      await expect(page).toHaveURL(step.url);
      await expect(page.locator('header h1')).toHaveText(step.heading);
      // Exactly 1 active sidebar item
      const activeLinks = page.locator('aside nav a[aria-current="page"]');
      await expect(activeLinks).toHaveCount(1);
      await expect(activeLinks.first()).toContainText(step.label);
    }

    // Browser Back & Forward + Refresh preservation
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/weekly-review$/);
    await expect(page.locator('aside nav a[aria-current="page"]')).toContainText('Weekly Review');
    await page.reload();
    await expect(page).toHaveURL(/\/admin\/weekly-review$/);
    await expect(page.locator('aside nav a[aria-current="page"]')).toContainText('Weekly Review');
    await page.goForward();
    await expect(page).toHaveURL(/\/admin$/);

    // Expiry Alerts 5-card + compact toolbar + Alert Settings verification
    await page.goto('/admin/expiry-alerts');
    await expect(page.getByRole('button', { name: 'Download Report' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alert Settings' })).toBeVisible();
    for (const card of ['Expired', 'Within 7 Days', 'Within 30 Days', 'Within 90 Days', 'Stock at Risk']) {
      await expect(page.getByRole('button', { name: new RegExp(card) }).first()).toBeVisible();
    }
    await page.getByRole('button', { name: 'Alert Settings' }).click();
    await expect(page.getByText('Expiry Alert Settings')).toBeVisible();
    await page.keyboard.press('Escape');

    // Legacy safe redirects
    await page.goto('/admin/inventory?filter=low_stock');
    await expect(page).toHaveURL(/\/admin\/stock\/low-stock/);
    await expect(page.locator('aside nav a[aria-current="page"]')).toContainText('Low Stock');

    await page.goto('/admin/inventory');
    await expect(page).toHaveURL(/\/admin\/medicines/);

    // Check remaining canonical admin routes
    for (const r of [
      '/admin/medicines/new',
      '/admin/import-export',
      '/admin/reports',
      '/admin/store-profile',
      '/admin/licences',
      '/admin/pharmacists',
      '/admin/homepage',
      '/admin/qr',
      '/admin/faqs',
      '/admin/staff',
      '/admin/activity-log',
      '/admin/settings',
    ]) {
      await page.goto(r);
      await expect(page).not.toHaveURL(/\/admin\/login/);
    }

    // Hindi language toggle in Topbar
    await page.getByRole('button', { name: 'Toggle admin language' }).click();
    await expect(page.locator('aside nav').getByRole('link', { name: 'डैशबोर्ड' })).toBeVisible();
    await page.getByRole('button', { name: 'Toggle admin language' }).click();

    await page.goto('/admin/store-profile');
    await expect(page.getByRole('button', { name: 'Store Details' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Location & Contact' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Opening Hours' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Logo & Photos' })).toBeVisible();
    await expect(page.getByText('Store Name (English)')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'admin-store-profile.png'), fullPage: false });

    await page.getByRole('button', { name: 'Location & Contact' }).click();
    await expect(page).toHaveURL(/tab=location/);
    await expect(page.getByRole('button', { name: 'Use My Current Location' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose on Map' })).toBeVisible();

    await page.getByRole('button', { name: 'Opening Hours' }).click();
    await expect(page).toHaveURL(/tab=hours/);
    await expect(page.getByRole('button', { name: 'Same hours every day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Different hours by day' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open 24 hours' })).toBeVisible();

    await page.getByRole('button', { name: 'Logo & Photos' }).click();
    await expect(page).toHaveURL(/tab=media/);
    await expect(page.getByText('Store Logo')).toBeVisible();
    await expect(page.getByText('Store Exterior Photo')).toBeVisible();
    await expect(page.getByText('Store Interior Photo')).toBeVisible();

    // Edit Medicine two-column layout & full-width alignment verification (1440px + collapsed sidebar + 360px)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin/medicines');
    await page.getByRole('link', { name: 'Edit' }).first().click();
    await expect(page).toHaveURL(/\/admin\/medicines\/[^/]+\/edit/);
    await expect(page.getByText('Website Visibility')).toBeVisible();
    await expect(page.getByText('Medicine Information')).toBeVisible();
    await expect(page.getByText('Product Preview')).toBeVisible();
    await expect(page.getByText('MRP (₹)')).toBeVisible();
    await expect(page.getByText('Selling Price (₹)')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'admin-edit-medicine.png'), fullPage: false });

    // Collapse sidebar -> main content expands smoothly with zero horizontal overflow
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    const overflow1440 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow1440).toBe(false);
    await page.getByRole('button', { name: 'Expand sidebar' }).click();

    // Mobile 360px check -> zero horizontal overflow
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow360 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow360).toBe(false);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Import & Export 3-card + 3-step workflow verification
    await page.goto('/admin/import-export');
    await expect(page.getByRole('heading', { name: 'Add New Medicines' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Update Stock & Prices' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Download Data' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download Template' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download Current Stock' })).toBeVisible();
    await page.getByRole('button', { name: 'Upload Updated File' }).click();
    await expect(page.getByText('Drop your Excel file here')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check File' })).toBeDisabled();
    await page.getByRole('button', { name: 'Download Report' }).click();
    await expect(page.getByRole('link', { name: 'Download File' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Reports & Analytics verification
    await page.goto('/admin/reports');
    await expect(page.getByText('Stock Overview')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stock Movement' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Inventory Report' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Medicine Price List' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Store QR Poster' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'admin-reports.png'), fullPage: false });
    await page.getByRole('button', { name: 'Preview' }).first().click();
    await expect(page.getByRole('link', { name: 'Excel' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/admin/qr');
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'admin-qr-poster.png'), fullPage: false });

    // Weekly Stock Update spreadsheet verification
    await page.goto('/admin/weekly-review');
    await expect(page.getByRole('heading', { name: 'Weekly Stock Update' })).toBeVisible();
    await expect(page.getByText('Last verified')).toBeVisible();
    await expect(page.getByText('Next review')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Upload Excel' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download Current Stock' })).toBeVisible();

    // Edit first medicine's New stock inline -> shows 1 medicine modified, Undo works
    const firstStockInput = page.locator('table tbody input[type="number"]').first();
    await expect(firstStockInput).toBeVisible();
    const origVal = await firstStockInput.inputValue();
    const nextVal = String((Number(origVal) || 0) + 1);
    await firstStockInput.fill(nextVal);
    await expect(page.getByText('1 medicine modified')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(page.getByText('0 medicines modified')).toBeVisible();

    // Verify & Publish dialog opens cleanly even with 0 edits
    await page.getByRole('button', { name: 'Verify & Publish' }).click();
    await expect(page.getByText('Verify & publish weekly stock?')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).last().click();

    await page.getByRole('button', { name: 'Sign Out' }).first().click();
    await expect(page).toHaveURL(/\/admin\/login/);
    expect(adminErrors, `Admin console errors: ${adminErrors.join('; ')}`).toEqual([]);
  });
});

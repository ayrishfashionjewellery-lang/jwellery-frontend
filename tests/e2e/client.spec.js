import { expect, getLoadedFontFaces, hasHorizontalOverflow, test } from './fixtures.js';

const APPROVED_COLOURS = {
  '--color-ivory': '#faf8f3',
  '--color-sand': '#e9dfd0',
  '--color-champagne': '#b69b69',
  '--color-charcoal': '#302a24',
  '--color-white': '#ffffff',
};

test.describe('customer storefront basics', () => {
  test('the homepage is the storefront, not the technical foundation screen', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('banner')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Elegance Beyond Time.' }),
    ).toBeVisible();
    await expect(page.getByText(/Phase 00/)).toHaveCount(0);
    await expect(page.getByTestId(/^swatch-/)).toHaveCount(0);
    await expect(page).toHaveTitle('Ayrish Jewels');
  });

  test('is responsive without horizontal overflow', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });

  test('loads the real Marcellus and Inter fonts (not fallbacks)', async ({ page }) => {
    await page.goto('/');
    // Browsers fetch a face only when text uses it. Storefront headings use Marcellus 400 and the
    // header Inter 400/500; request 600 explicitly so its self-hosted file is verified too.
    await page.evaluate(async () => {
      await document.fonts.load('600 16px Inter');
      await document.fonts.ready;
    });
    const faces = await getLoadedFontFaces(page);
    const loaded = (family, weight) =>
      faces.some(
        (f) => f.family === family && f.weight === String(weight) && f.status === 'loaded',
      );

    expect(loaded('Marcellus', 400), 'Marcellus 400').toBe(true);
    for (const weight of [400, 500, 600]) {
      expect(loaded('Inter', weight), `Inter ${weight}`).toBe(true);
    }

    // The header carries the logo artwork, so the live Marcellus text to check is the hero heading.
    const headingFont = await page
      .getByRole('heading', { level: 1 })
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(headingFont).toMatch(/^"?Marcellus"?,/);
    expect(await page.evaluate(() => document.fonts.check('400 16px Marcellus'))).toBe(true);
    expect(await page.evaluate(() => document.fonts.check('600 16px Inter'))).toBe(true);
  });

  test('renders the rupee sign with Inter (latin-ext subset loaded)', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('button', { name: 'Search', exact: true })
      .filter({ visible: true })
      .click();
    await expect(page.getByRole('dialog', { name: 'Search' }).getByText('₹1,85,000')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const faces = await getLoadedFontFaces(page);

    const rupeeFace = faces.find(
      (f) => f.family === 'Inter' && f.weight === '400' && f.unicodeRange.includes('U+20AD-20C0'),
    );
    expect(rupeeFace?.status).toBe('loaded');
  });

  test('exposes the exact approved colour tokens', async ({ page }) => {
    await page.goto('/');

    const tokens = await page.evaluate((names) => {
      const style = getComputedStyle(document.documentElement);
      return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name).trim()]));
    }, Object.keys(APPROVED_COLOURS));
    expect(tokens).toEqual(APPROVED_COLOURS);

    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe('rgb(250, 248, 243)');
  });

  test('navigates from an unknown route back home', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

    await page.getByRole('link', { name: 'Return to home' }).click();

    await expect(page).toHaveURL('/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Elegance Beyond Time.' }),
    ).toBeVisible();
  });

  test('skip link is the first focusable element', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');

    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  });
});

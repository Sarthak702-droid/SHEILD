import {expect, test, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const landingOn = (page: Page) =>
  page.route('**/api/v1/public/config', (r) => r.fulfill({json: {data: {public_landing: true}}}));

test.describe('Public landing page', () => {
  test.beforeEach(async ({page}) => {
    await page.route('**/api/v1/auth/config', r => r.fulfill({json: {data: {mode: 'local'}}}));
    await page.route('**/api/v1/session/status', r => r.fulfill({json: {data: {authenticated: false}}}));
  });

  test('landing, sign-in and public signup stay connected on desktop and mobile', async ({page}) => {
    await landingOn(page);
    for (const width of [1440, 1024, 375]) {
      await page.setViewportSize({width, height: 900});
      await page.goto('/');
      if (width < 1024) await page.getByRole('button', {name: 'Menu', exact: true}).click();
      await page.getByRole('banner').getByRole('link', {name: 'Sign up', exact: true}).click();
      await expect(page).toHaveURL('/signup');
      await expect(page.getByRole('heading', {name: 'Sign up for SHIELD'})).toBeVisible();
      await expect(page.getByLabel('Full name', {exact: true})).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', {name: 'Sign up for SHIELD'})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await page.getByRole('link', {name: 'Already have an account? Sign in', exact: true}).click();
      await expect(page).toHaveURL('/login');
      await expect(page.getByRole('heading', {name: 'Sign in to SHIELD', exact: true})).toBeVisible();
      await page.getByRole('link', {name: 'New to SHIELD? Sign up', exact: true}).click();
      await expect(page).toHaveURL('/signup');
      await page.goBack();
      await expect(page).toHaveURL('/login');
      await page.getByRole('link', {name: 'Back to home', exact: true}).click();
      await expect(page).toHaveURL('/');
      await expect(page.getByRole('heading', {level: 1})).toContainText('Prove what happened next.');
    }
  });

  test('L01 renders at / with product-grounded sections and working primary routes', async ({page}) => {
    await landingOn(page);
    await page.goto('/');
    await expect(page).toHaveURL('/');
    await expect(page).toHaveTitle(/Mining-dust field evidence/);
    await expect(page.getByRole('heading', {level: 1})).toContainText('Prove what happened next.');
    // Headings below the fold stay visibility:hidden until their scroll reveal fires, so include hidden nodes.
    for (const name of ['A map of complaints is not a response.', 'Five handoffs. Each one recorded.', 'Each role sees its job. Nothing more.', 'What SHIELD deliberately does not do.']) {
      await expect(page.getByRole('heading', {name, includeHidden: true})).toBeAttached();
    }
    const h2s = await page.locator('h2').allTextContents();
    expect(h2s.length).toBeGreaterThan(5);
    // Every in-page nav target exists.
    for (const href of await page.locator('nav[aria-label="Site"] a[href^="#"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!))) {
      await expect(page.locator(href)).toHaveCount(1);
    }
    // All images carry alt text and no broken image loaded.
    const broken = await page.locator('img').evaluateAll((imgs) =>
      imgs.filter((i) => !(i as HTMLImageElement).alt || ((i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0)).length,
    );
    expect(broken).toBe(0);
    // The hero sends visitors to the walkthrough; invited users sign in from the header.
    await expect(page.getByRole('link', {name: 'See how a case moves'})).toBeVisible();
    await page.getByRole('banner').getByRole('link', {name: 'Sign in'}).click();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', {name: 'Sign in to SHIELD', exact: true})).toBeVisible();
    await page.goto('/about');
    await expect(page.getByRole('heading', {level: 1})).toContainText('Dust reported on the haul road.');
    await page.getByRole('contentinfo').getByRole('link', {name: 'Help and safe capture'}).click();
    await expect(page).toHaveURL('/help');
  });

  test('L07 hero case dossier is a keyboard-operable tab list that stops auto-advancing once used', async ({page}) => {
    await landingOn(page);
    await page.goto('/');
    const tabs = page.getByRole('tablist', {name: 'Case custody steps'});
    await expect(tabs.getByRole('tab')).toHaveCount(5);
    // The headline never splits a colour change mid-line: each sentence is its own block.
    const lines = await page.locator('.hero-title .hero-line').evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
    expect(lines).toEqual(['block', 'block']);
    await tabs.getByRole('tab', {name: /03/}).click();
    await expect(tabs.getByRole('tab', {name: /03/})).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#dossier-panel')).toContainText('Under review');
    await page.keyboard.press('ArrowDown');
    await expect(tabs.getByRole('tab', {name: /04/})).toBeFocused();
    await expect(page.locator('#dossier-panel')).toContainText('Visit recorded');
    // Three seconds later the visitor's choice still stands.
    await page.waitForTimeout(3000);
    await expect(tabs.getByRole('tab', {name: /04/})).toHaveAttribute('aria-selected', 'true');
  });

  test('L02 explicit public_landing=false still routes / and /about to sign-in', async ({page}) => {
    await page.route('**/api/v1/public/config', (r) => r.fulfill({json: {data: {public_landing: false}}}));
    await page.goto('/');
    await expect(page).toHaveURL('/login');
    await page.goto('/about');
    await expect(page).toHaveURL('/login');
  });

  test('L03 has no horizontal overflow or clipped headings from 320px to 1440px', async ({page}) => {
    await landingOn(page);
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({width, height: 900});
      await page.goto('/');
      await expect(page.getByRole('heading', {level: 1})).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `overflow at ${width}px`).toBe(0);
      // `.landing` clips horizontal overflow, so also check every rendered box against the viewport.
      const clipped = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('.landing h1, .landing h2, .landing h3, .landing p, .landing li, .landing .btn, .landing figure, .landing .container'))
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => ({tag: el.tagName, text: (el.textContent ?? '').slice(0, 40), rect: el.getBoundingClientRect()}))
          .filter(({rect}) => rect.width > 0 && (rect.right > innerWidth + 1 || rect.left < -1))
          .map(({tag, text, rect}) => `${tag} "${text}" ${Math.round(rect.left)}..${Math.round(rect.right)}`),
      );
      expect(clipped, `clipped boxes at ${width}px`).toEqual([]);
    }
  });

  test('L04 mobile menu is keyboard operable and closes on Escape', async ({page}) => {
    await landingOn(page);
    await page.setViewportSize({width: 375, height: 812});
    await page.goto('/');
    const toggle = page.getByRole('button', {name: 'Menu'});
    await expect(page.getByRole('navigation', {name: 'Site'})).toBeHidden();
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', {name: 'Close'})).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('navigation', {name: 'Site'})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', {name: 'Menu'})).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', {name: 'Menu'})).toBeFocused();
    await toggle.click();
    // Phones get every section in the menu, including the ones the desktop nav omits.
    await expect(page.getByRole('navigation', {name: 'Site'}).getByRole('link', {name: 'Boundaries'})).toBeVisible();
    await page.getByRole('navigation', {name: 'Site'}).getByRole('link', {name: 'Roles'}).click();
    await expect(page.getByRole('navigation', {name: 'Site'})).toBeHidden();
    await expect(page.locator('#roles')).toBeInViewport();
  });

  test('L05 reduced motion leaves every section visible and skip link reaches main', async ({page}) => {
    await landingOn(page);
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto('/');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const hidden = await page.locator('[data-reveal]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== '1' || getComputedStyle(e).visibility === 'hidden').length);
    expect(hidden).toBe(0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', {name: 'Skip to main content'})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });

  test('L06 passes axe WCAG 2.2 AA checks', async ({page}) => {
    await landingOn(page);
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto('/');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});

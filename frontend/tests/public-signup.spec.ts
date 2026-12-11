import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const password = 'Public-password-2026!';

test('public signup creates an account without an invite and login opens its dashboard', async ({page}) => {
  const email = `public-${Date.now()}@example.test`;
  await page.goto('/signup');
  await page.getByLabel('Full name', {exact: true}).fill('Public User');
  await page.getByLabel('Email address', {exact: true}).fill(email);
  await page.getByLabel('Password', {exact: true}).fill(password);
  await page.getByLabel('Confirm password', {exact: true}).fill('Different-password!');
  await page.getByRole('button', {name: 'Create account', exact: true}).click();
  await expect(page.getByRole('alert')).toContainText('Passwords do not match');
  await page.getByLabel('Confirm password', {exact: true}).fill(password);
  await page.getByRole('button', {name: 'Create account', exact: true}).click();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByRole('heading', {name: 'Your dashboard', exact: true})).toBeVisible();
  await expect(page.getByText('Welcome, Public User.', {exact: true})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Open my workspace', exact: true})).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByText(email, {exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Sign out', exact: true}).click();
  await expect(page).toHaveURL('/login');
  await page.getByLabel('Identifier', {exact: true}).fill(email);
  await page.getByLabel('Password', {exact: true}).fill(password);
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await expect(page).toHaveURL('/dashboard');
  await expect(page.getByText('Welcome, Public User.', {exact: true})).toBeVisible();
});

test('public signup is accessible and fits mobile screens', async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  await page.goto('/signup');
  await expect(page.getByRole('heading', {name: 'Sign up for SHIELD'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);
});

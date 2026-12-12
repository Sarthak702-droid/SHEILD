import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import {english, odia, odiaStatus, setLanguage, statusLabels, t} from '../src/i18n';

const root = path.resolve(import.meta.dirname, '../..');
const credentials = JSON.parse(fs.readFileSync(path.join(root, '.runtime/demo-accounts.json'), 'utf8'));
async function login(page: Page, actor = 'reporter') {
  await page.goto('/login');
  await page.getByLabel('Identifier', {exact: true}).fill(actor + '@shield.demo');
  await page.getByLabel('Password', {exact: true}).fill(credentials.password);
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await expect(page).toHaveURL('/dashboard');
  await page.getByRole('link',{name:'Open my workspace',exact:true}).click();
  await expect(page).not.toHaveURL('/dashboard');
}
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const draftNotice = 'Odia text is a draft and has not been reviewed by a fluent speaker. Use English if anything is unclear.';

test('FEAT-19 dictionaries: every draft Odia key exists in English, keeps placeholders and falls back to English', () => {
  for (const [key, value] of Object.entries(odia)) {
    expect(english, key).toHaveProperty([key]);
    expect(value?.trim(), key).toBeTruthy();
    expect(placeholders(value!), key).toEqual(placeholders(english[key as keyof typeof english]));
  }
  for (const [key, value] of Object.entries(odiaStatus)) {
    if (key !== 'local') expect(statusLabels, key).toHaveProperty([key]);
    expect(value?.trim(), key).toBeTruthy();
  }
  const saved = odia['report.title'];
  try {
    setLanguage('or');
    expect(t('report.guidance')).toBe(odia['report.guidance']);
    delete odia['report.title'];
    expect(t('report.title')).toBe(english['report.title']);
  } finally {
    odia['report.title'] = saved;
    setLanguage('en');
  }
  expect(t('report.title')).toBe('Report dust');
});

test('FEAT-19 draft Odia: switching keeps typed report input, persists, never submits and returns to English', async ({page}) => {
  await login(page);
  await expect(page).toHaveURL('/app/report');
  const pendingCount = async () => Number((await page.locator('.connection').textContent())?.match(/(\d+)/)?.[1]);
  const pendingBefore = await pendingCount();
  await page.getByRole('button', {name: 'No photo / unsafe to capture'}).click();
  const landmark = 'SYNTHETIC ଛକ language switch ' + Date.now();
  const note = 'Typed before the language changed; must stay exactly as entered.';
  await page.getByLabel(/Landmark/).fill(landmark);
  await page.getByLabel(/What did you observe/).fill(note);
  await expect(page.getByText('Draft saved on this device. Not received yet.', {exact: true})).toBeVisible();

  const language = page.getByRole('combobox', {name: 'Language / ଭାଷା'});
  await expect(language).toHaveValue('en');
  await language.selectOption('or');

  await expect(page.getByRole('heading', {level: 1, name: 'ଧୂଳି ରିପୋର୍ଟ କରନ୍ତୁ'})).toBeVisible();
  await expect(page.getByText(draftNotice, {exact: true})).toBeVisible();
  await expect(page.locator('.language-draft [lang=or]').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'or');
  // Same form, same step, same input: the switch neither remounts nor resubmits.
  await expect(page).toHaveURL('/app/report');
  await expect(page.locator('#capture-landmark')).toHaveValue(landmark);
  await expect(page.locator('textarea[name=description]')).toHaveValue(note);
  await expect(page.getByRole('button', {name: 'ଏହି ଡିଭାଇସରେ ରିପୋର୍ଟ ସେଭ୍ କରନ୍ତୁ'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'ମୋର ରିପୋର୍ଟ', exact: true})).toBeVisible();
  expect(await pendingCount()).toBe(pendingBefore);
  // Odia glyphs come from the self-hosted face (precached by the service worker), not a remote font.
  for (const weight of [400, 700]) {
    const face = await page.request.get(`/fonts/noto-sans-oriya-oriya-${weight}-normal.woff2`);
    expect(face.ok()).toBe(true);
    expect((await face.body()).subarray(0, 4).toString('latin1')).toBe('wOF2');
  }
  expect(await page.evaluate(async () => (await (await fetch('/sw.js')).text()).includes('/fonts/noto-sans-oriya-oriya-400-normal.woff2'))).toBe(true);
  expect(await page.evaluate(async () => (await document.fonts.load('16px "Noto Sans Oriya"', 'ଓଡ଼ିଆ')).length)).toBeGreaterThan(0);
  const axe = await new AxeBuilder({page}).include('.app-header').include('.language-draft').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations).toEqual([]);

  await page.reload();
  await expect(page.getByRole('combobox', {name: 'Language / ଭାଷା'})).toHaveValue('or');
  await expect(page.getByRole('heading', {level: 1, name: 'ଧୂଳି ରିପୋର୍ଟ କରନ୍ତୁ'})).toBeVisible();
  await expect(page.getByText(draftNotice, {exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'ଆଗକୁ ବଢନ୍ତୁ', exact: true}).click();
  await expect(page.locator('#capture-landmark')).toHaveValue(landmark);
  await expect(page.locator('textarea[name=description]')).toHaveValue(note);

  await page.getByRole('link', {name: 'ସହାୟତା', exact: true}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'ସୁରକ୍ଷିତ କ୍ଷେତ୍ର କାମ ପାଇଁ ସହାୟତା'})).toBeVisible();
  await expect(page.getByRole('combobox', {name: 'Language / ଭାଷା'})).toHaveValue('or');
  await page.getByRole('link', {name: 'ରିପୋର୍ଟ', exact: true}).click();
  await page.getByRole('button', {name: 'ଆଗକୁ ବଢନ୍ତୁ', exact: true}).click();

  await page.getByRole('combobox', {name: 'Language / ଭାଷା'}).selectOption('en');
  await expect(page.getByRole('heading', {level: 1, name: 'Report dust'})).toBeVisible();
  await expect(page.getByText(draftNotice, {exact: true})).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByLabel(/Landmark/)).toHaveValue(landmark);
  await expect(page.getByLabel(/What did you observe/)).toHaveValue(note);
  await expect(page.getByRole('button', {name: 'Save report on this device'})).toBeVisible();
  await expect(page).toHaveURL('/app/report');
  expect(await pendingCount()).toBe(pendingBefore);
  await page.reload();
  await expect(page.getByRole('combobox', {name: 'Language / ଭାଷା'})).toHaveValue('en');
});

test('FEAT-19 draft Odia: switching on public Help, recovery button returns to English, console stays English', async ({page}) => {
  await page.goto('/help');
  await page.getByRole('combobox', {name: 'Language / ଭାଷା'}).selectOption('or');
  await expect(page.getByRole('heading', {level: 1, name: 'ସୁରକ୍ଷିତ କ୍ଷେତ୍ର କାମ ପାଇଁ ସହାୟତା'})).toBeVisible();
  await expect(page.getByText(draftNotice, {exact: true})).toBeVisible();
  await page.getByRole('button', {name: /Switch to English/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Help for safe field work'})).toBeVisible();
  await page.getByRole('combobox', {name: 'Language / ଭାଷା'}).selectOption('or');
  await login(page, 'reviewer');
  await expect(page).toHaveURL(/\/console\//);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('combobox', {name: 'Language / ଭାଷା'})).toHaveCount(0);
  await expect(page.getByText(draftNotice, {exact: true})).toHaveCount(0);
});

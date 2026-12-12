/* The Android app packages the `native` build. This suite builds that bundle, serves it from one
   origin and answers its API and identity-provider calls from two others, the way the app shell
   (https://localhost) reaches the SHIELD server: cross-origin, bearer token only, no service worker. */
import AxeBuilder from '@axe-core/playwright';
import {test, expect, type Page, type Route} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createServer, type Server} from 'node:http';
import path from 'node:path';

const frontend = path.resolve(import.meta.dirname, '..');
const bundle = path.resolve(frontend, '../.runtime/native-shell-bundle');
const API = 'https://api.shield.test';
const AUTH = 'https://auth.shield.test';
const actor = 'a1111111-1111-4111-8111-111111111111';
const site = 'b2222222-2222-4222-8222-222222222222';
const authUser = 'c3333333-3333-4333-8333-333333333333';
const session = 'd4444444-4444-4444-8444-444444444444';
const types: Record<string, string> = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2'};
let server: Server;
let shell = '';

test.beforeAll(async () => {
  execFileSync('npx', ['vite', 'build', '--mode', 'native', '--outDir', bundle, '--logLevel', 'error'], {
    cwd: frontend,
    env: {...process.env, VITE_SHIELD_API_ORIGIN: API, VITE_SHIELD_AUTH_ORIGIN: AUTH},
    stdio: 'inherit',
  });
  // Same contract as the app's local server: files as they are, every other path is the shell.
  server = createServer(async (request, response) => {
    const name = new URL(request.url || '/', 'http://shell').pathname;
    const file = path.extname(name) ? path.join(bundle, name) : path.join(bundle, 'index.html');
    try {
      const body = await readFile(file);
      response.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
      response.end(body);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  shell = 'http://127.0.0.1:' + (typeof address === 'object' && address ? address.port : 0);
});
test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken = () =>
  encode({alg: 'HS256', typ: 'JWT'}) + '.' +
  encode({sub: authUser, session_id: session, aal: 'aal1', aud: 'authenticated', iss: AUTH + '/auth/v1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600}) +
  '.fixture';

type Call = {method: string; path: string; authorization?: string; cookie?: string; origin?: string};

/** Answers the way the SHIELD server answers its named app shell: its origin, never credentials. */
async function stubServer(page: Page, role: string) {
  const calls: Call[] = [];
  const reply = (route: Route, status: number, data: unknown) =>
    route.fulfill({status, json: data, headers: {'access-control-allow-origin': shell, vary: 'Origin'}});
  await page.route(AUTH + '/auth/v1/**', (route) => {
    const url = route.request().url();
    const signedIn = {
      access_token: accessToken(), refresh_token: 'fixture-refresh-token', expires_in: 3600, token_type: 'bearer',
      user: {id: authUser, aud: 'authenticated', email: 'invited@example.test', email_confirmed_at: '2026-12-04T00:00:00Z', app_metadata: {}, user_metadata: {}},
    };
    return route.fulfill({json: url.includes('/verify') || url.includes('/token') ? signedIn : {}, headers: {'access-control-allow-origin': '*'}});
  });
  await page.route(API + '/api/v1/**', (route) => {
    const request = route.request();
    const headers = request.headers();
    const name = new URL(request.url()).pathname.replace('/api/v1', '');
    calls.push({method: request.method(), path: name, authorization: headers.authorization, cookie: headers.cookie, origin: headers.origin});
    if (name === '/auth/config') return reply(route, 200, {data: {mode: 'supabase', url: AUTH, publishable_key: 'sb_publishable_fixture', google_enabled: true, email_enabled: true, email_otp_enabled: true}});
    if (!headers.authorization?.startsWith('Bearer ')) return reply(route, 401, {detail: 'Sign in to send. Your local records are preserved.'});
    if (name === '/session') return reply(route, 200, {data: {id: actor, identifier: 'invited@example.test', display_name: 'Fixture ' + role, csrf_token: 'fixture-csrf', memberships: [{site_id: site, site_name: 'Fixture site', role}]}});
    if (name === '/bootstrap') return reply(route, 200, {data: {site_id: site, expires_at: new Date(Date.now() + 86400000).toISOString(), schema_version: 1}});
    return reply(route, 404, {detail: 'Not part of this fixture.'});
  });
  return calls;
}

async function signIn(page: Page) {
  await page.getByLabel('Email address', {exact: true}).fill('invited@example.test');
  await page.getByRole('button', {name: 'Send sign-in code', exact: true}).click();
  await page.getByLabel('Verification code', {exact: true}).fill('12345678');
  await page.getByRole('button', {name: 'Verify and sign in', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Hello, Fixture'})).toBeVisible();
}

test('The app shell opens on sign-in, without the public landing page, Google or a service worker', async ({page}) => {
  const calls = await stubServer(page, 'reporter');
  await page.goto(shell + '/');
  await expect(page).toHaveURL(shell + '/login');
  await expect(page.getByLabel('Email address', {exact: true})).toBeVisible();
  // Google refuses embedded web views; an email code reaches the same account.
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Back to home'})).toHaveCount(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain(`connect-src 'self' ${API} ${AUTH}`);
  expect(calls.map((call) => call.path)).toContain('/auth/config');
  expect(calls.some((call) => call.path === '/public/config')).toBe(false);
});

test('A reporter signs in by email code, is ready for the field and keeps the session across a restart', async ({page}) => {
  const calls = await stubServer(page, 'reporter');
  await page.goto(shell + '/');
  await signIn(page);
  const sessionCall = calls.find((call) => call.path === '/session');
  expect(sessionCall?.authorization).toMatch(/^Bearer /);
  expect(sessionCall?.origin).toBe(shell);
  // Bearer only: nothing the shell sends may carry a cookie.
  expect(calls.every((call) => !call.cookie)).toBe(true);
  // Prepared for offline work with no service worker involved.
  await expect.poll(() => calls.some((call) => call.path === '/bootstrap')).toBe(true);

  // Home leads with the next action and the app's own chrome: one bar, bottom tabs, no web header.
  await expect(page.getByRole('navigation', {name: 'Field workspace'}).getByRole('link')).toHaveText(['Home', 'Report', 'My reports', 'Sync']);
  await expect(page.locator('.app-header, .scope-bar, .field-nav')).toHaveCount(0);
  await page.getByRole('button', {name: /^Report dust/}).click();
  await expect(page).toHaveURL(shell + '/app/report');
  // The embedded file chooser has no camera entry, so the app offers capture as its own control.
  await expect(page.locator('input[type="file"][capture="environment"][accept="image/*"]')).toHaveCount(1);
  await expect(page.getByText('Take a photo', {exact: true})).toBeVisible();
  await expect(page.getByText('Choose from gallery', {exact: true})).toBeVisible();

  // Android may end the process at any time; the field worker must still be signed in afterwards.
  const before = calls.length;
  await page.goto(shell + '/');
  await expect(page).toHaveURL(shell + '/app/report');
  expect(calls.slice(before).find((call) => call.path === '/session')?.authorization).toMatch(/^Bearer /);
});

test('The account sheet holds language, help and sign-out, and Android back closes it', async ({page}) => {
  await stubServer(page, 'reporter');
  await page.goto(shell + '/');
  await signIn(page);
  await page.getByRole('button', {name: 'Account and settings'}).click();
  const sheet = page.getByRole('dialog', {name: 'Account and settings'});
  await expect(sheet.getByText('invited@example.test')).toBeVisible();
  await expect(sheet.getByRole('combobox')).toHaveValue('en');
  await expect(sheet.getByRole('button', {name: 'Sign out'})).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(shell + '/dashboard');
  await page.getByRole('button', {name: 'Account and settings'}).click();
  await sheet.getByRole('button', {name: 'Help & safe capture'}).click();
  await expect(page).toHaveURL(shell + '/help');
  await expect(sheet).toHaveCount(0);
});

test('Home, capture and the account sheet pass WCAG 2.2 AA checks at phone size', async ({page}) => {
  await page.setViewportSize({width: 393, height: 852});
  await stubServer(page, 'reporter');
  await page.goto(shell + '/');
  await signIn(page);
  const violations = async () =>
    (await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map(
      (item) => item.id + ': ' + item.nodes.map((node) => node.target.join(' ')).join(', '),
    );
  expect(await violations()).toEqual([]);
  await page.getByRole('button', {name: /^Report dust/}).click();
  await expect(page.getByText('Take a photo', {exact: true})).toBeVisible();
  expect(await violations()).toEqual([]);
  await page.getByRole('button', {name: 'Account and settings'}).click();
  await expect(page.getByRole('dialog', {name: 'Account and settings'})).toBeVisible();
  await page.waitForTimeout(400);
  expect(await violations()).toEqual([]);
});

test('Review consoles stay on the web: a reviewer gets the field workspace and a pointer to the site', async ({page}) => {
  await stubServer(page, 'reviewer');
  await page.goto(shell + '/');
  await signIn(page);
  await page.getByRole('navigation', {name: 'Field workspace'}).getByRole('link', {name: 'Report', exact: true}).click();
  await expect(page).toHaveURL(shell + '/app/report');
  await expect(page.getByRole('link', {name: /console/i})).toHaveCount(0);
  await page.goto(shell + '/console/review');
  await expect(page.getByRole('heading', {name: 'Open this on the web'})).toBeVisible();
  await expect(page.getByText('api.shield.test')).toBeVisible();
});

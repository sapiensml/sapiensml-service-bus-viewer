import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Any script error, or anything the content security policy blocks, fails the test
let problems;
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(m.text()); });
});
test.afterEach(() => expect(problems).toEqual([]));

const rows = (page) => page.locator('.rows tbody tr');

test('goes from the namespace to a message', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'demo-namespace' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('demo-namespace');
  await expect(page.locator('.tile', { hasText: 'Dead-letter' })).toContainText('7');
  await page.getByRole('link', { name: 'orders' }).click();
  await expect(rows(page)).toHaveCount(100);
  await page.getByRole('button', { name: 'Peek from start' }).click();
  await expect(rows(page).first()).toContainText('9e3779b1');
  await rows(page).first().click();
  const detail = page.getByRole('region', { name: 'Message 1', exact: true });
  await expect(detail.locator('pre')).toContainText('"orderId": "ORD-10401"');
  await detail.getByRole('tab', { name: /properties/ }).click();
  await expect(detail.getByRole('row', { name: /^region/ })).toContainText('west');
  await expect(detail.getByRole('row', { name: /^Content type/ })).toContainText('application/json');
});

test('shows the newest messages first, then older ones, and sorts', async ({ page }) => {
  await page.goto('/#/demo/queue/orders/explorer');
  const first = rows(page).first().locator('td').first();
  await expect(rows(page)).toHaveCount(100);
  await expect(first).toHaveText('130');
  await expect(rows(page).last().locator('td').first()).toHaveText('31');
  await page.getByRole('button', { name: 'Load older messages' }).click();
  await expect(rows(page)).toHaveCount(130);
  await expect(first).toHaveText('130');
  await expect(page.getByRole('status')).toContainText('no older messages');
  await expect(page.getByRole('columnheader', { name: 'Enqueued time' })).toHaveAttribute('aria-sort', 'descending');
  await page.getByRole('button', { name: 'Enqueued time' }).click();
  await expect(first).toHaveText('1');
  await page.getByRole('button', { name: 'Peek latest' }).click();
  await expect(rows(page)).toHaveCount(100);
  await expect(first).toHaveText('130');
});

test('peeks further, from a number, and filters', async ({ page }) => {
  await page.goto('/#/demo/queue/orders/explorer');
  await expect(rows(page)).toHaveCount(100);
  await page.getByRole('button', { name: 'Peek from start' }).click();
  await page.getByRole('button', { name: 'Peek next messages' }).click();
  await expect(rows(page)).toHaveCount(130);
  await expect(page.getByRole('status')).toContainText('end reached');
  await page.getByPlaceholder(/Filter loaded/).fill('ORD-10405');
  await expect(rows(page)).toHaveCount(1);
  await page.getByPlaceholder(/Filter loaded/).fill('');
  await page.getByRole('button', { name: 'Peek with options' }).click();
  await page.getByLabel('From sequence number').fill('125');
  await page.getByRole('button', { name: 'Peek', exact: true }).click();
  await expect(rows(page)).toHaveCount(6);
  await expect(rows(page).first()).toContainText('125');
});

test('shows why messages were dead-lettered', async ({ page }) => {
  await page.goto('/#/demo/queue/orders/explorer');
  await page.getByRole('tab', { name: 'Dead-letter (6)' }).click();
  await expect(rows(page)).toHaveCount(6);
  await expect(page.locator('.rows')).toContainText('MaxDeliveryCountExceeded');
});

test('opens topics, subscriptions, properties and empty queues', async ({ page }) => {
  await page.goto('/#/demo/topics');
  await page.getByRole('link', { name: 'shipments' }).click();
  await page.getByRole('link', { name: 'tracking' }).click();
  await expect(rows(page)).toHaveCount(9);
  await page.getByRole('link', { name: 'Properties' }).click();
  await expect(page.getByRole('row', { name: /Sessions/ })).toContainText('Enabled');
  await page.goto('/#/demo/queue/archive/explorer');
  await expect(page.getByText('No messages to show')).toBeVisible();
  await page.goto('/#/demo/queue/missing/explorer');
  await expect(page.getByText(/could not find this queue/)).toBeVisible();
});

test('works with the keyboard', async ({ page }) => {
  await page.goto('/#/demo/queue/invoices/explorer');
  await page.getByRole('button', { name: 'Peek from start' }).click();
  await expect(rows(page).first().locator('td').first()).toHaveText('1');
  await rows(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.detail pre')).toContainText('INV-2201');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.detail pre')).toContainText('INV-2202');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.detail')).toHaveCount(0);
});

test('exports the loaded messages', async ({ page }) => {
  await page.goto('/#/demo/queue/notifications/explorer');
  await expect(rows(page)).toHaveCount(43);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  expect(file.suggestedFilename()).toBe('notifications-active.json');
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toHaveLength(43);
});

test('explains a wrong connection and clears the key when closed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const input = page.getByLabel(/^Connection string/);
  await expect(input).toHaveAttribute('type', 'password');
  await expect(input).toHaveAttribute('placeholder', /^Endpoint=sb:\/\/my-namespace/);
  await expect(input).toHaveValue('');
  await input.fill('Endpoint=sb://example.com/;SharedAccessKeyName=a;SharedAccessKey=b');
  await page.locator('form').getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/namespace must look like/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(input).toHaveValue('');
});

for (const theme of ['light', 'dark']) {
  test(`looks right in the ${theme} theme`, async ({ page }) => {
    const shot = (name) => (process.env.SCREENSHOTS ? page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}-${theme}.png` }) : undefined);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto('/#/demo/overview');
    await expect(page.locator(`.app.${theme}`)).toBeVisible();
    await expect(page.locator('.tile')).toHaveCount(4);
    await shot('overview');
    await page.goto('/#/demo/queue/orders/explorer');
    await rows(page).nth(2).click();
    await expect(page.locator('.detail pre')).toBeVisible();
    await shot('explorer');
    await page.locator('.detail').getByRole('tab', { name: /properties/ }).click();
    await shot('properties');
    await page.goto('/#/demo/queue/orders/overview');
    await expect(page.locator('.tile')).toHaveCount(4);
    await shot('queue');
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByLabel(/^Connection string/)).toBeVisible();
    await page.waitForTimeout(500);
    await shot('connect');
    await page.getByRole('tab', { name: 'Name and key' }).click();
    await expect(page.getByLabel(/^Key/)).toHaveAttribute('placeholder', /example/);
    await shot('connect-fields');
    await page.setViewportSize({ width: 400, height: 800 });
    await page.goto('/#/demo/queue/orders/explorer');
    await page.reload();
    await expect(rows(page)).toHaveCount(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await shot('phone');
  });
}
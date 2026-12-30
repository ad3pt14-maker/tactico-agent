import { readFileSync } from 'fs';
import { test, expect } from '@playwright/test';

const card = page => page.getByRole('img', { name: 'Lamine Yamal compared with Bukayo Saka' });

test('a shared link opens the card', async ({ page }) => {
    await page.goto('/compare.html?a=Yamal&b=Saka');
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator('image')).toHaveAttribute('href', /^data:image\/png/);
    await expect(page).toHaveTitle(/Lamine Yamal vs Bukayo Saka/);
});

test('picking players makes a link that survives going back', async ({ page }) => {
    await page.goto('/compare.html');
    await expect(page.locator('#compare-message')).toContainText('Pick two players');
    await page.fill('#player-a', 'Lamine Yamal');
    await page.fill('#player-b', 'Bukayo Saka');
    await page.click('text="Compare"');
    await expect(card(page)).toBeVisible();
    await expect(page).toHaveURL(/a=Lamine\+Yamal&b=Bukayo\+Saka/);
    await page.goBack();
    await expect(card(page)).toBeHidden();
});

test('explains a player it does not have, as plain text', async ({ page }) => {
    await page.goto(`/compare.html?${new URLSearchParams({ a: 'Saka', b: '<img src=x>' })}`);
    await expect(page.locator('#compare-message')).toContainText('"<img src=x>" is not in the data');
    await expect(page.locator('#compare-result')).toBeHidden();
});

test('copies the link and saves the card as a picture', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/compare.html?a=Yamal&b=Saka');
    await page.click('text=Copy link');
    await expect(page.locator('#compare-message')).toHaveText('Link copied.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

    const saving = page.waitForEvent('download');
    await page.click('text=Save as image');
    const download = await saving;
    expect(download.suggestedFilename()).toBe('Lamine Yamal vs Bukayo Saka.png');
    const file = readFileSync(await download.path());
    expect(file.subarray(1, 4).toString()).toBe('PNG');
    expect(file.length).toBeGreaterThan(10_000);
});

test('a comparison in the chat links to its card', async ({ page }) => {
    await page.goto('/');
    await page.click('text=Yamal vs Saka');
    await page.click('text=See the comparison card');
    await expect(card(page)).toBeVisible();
});

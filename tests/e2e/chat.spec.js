import { test, expect } from '@playwright/test';

const lastReply = page => page.locator('.message.agent .bubble').last();

test.beforeEach(async ({ page }) => {
    await page.goto('/');
});

async function ask(page, text) {
    await page.fill('#agent-input', text);
    await page.click('#send-btn');
}

test('loads the landing page', async ({ page }) => {
    await expect(page).toHaveTitle(/Tactico AI/);
    await expect(page.locator('h1')).toContainText('Unlock the Pitch');
});

test('answers a quick prompt', async ({ page }) => {
    await page.click('text=⚡ Lamine Yamal Stats');
    await expect(lastReply(page)).toContainText('Answer to: Stats: Lamine Yamal');
    await expect(lastReply(page).locator('strong').last()).toHaveText('Answer');
    await expect(lastReply(page).locator('.answer-source')).toHaveText('Source: StatsBomb: Euro 2024.');
});

test('says when a ranking leaves players out', async ({ page }) => {
    await ask(page, 'rank');
    await expect(lastReply(page).locator('.answer-note'))
        .toHaveText('Note: 2 players who fit are left out because the data has no xG for them.');
});

test('answers a typed question on Enter', async ({ page }) => {
    await page.fill('#agent-input', 'find me creative players');
    await page.keyboard.press('Enter');
    await expect(lastReply(page)).toContainText('Answer to: find me creative players');
    await expect(page.locator('#send-btn')).toBeEnabled();
});

test('shows the server message when the AI is busy', async ({ page }) => {
    await ask(page, 'busy');
    await expect(lastReply(page)).toContainText('The AI is busy right now');
});

test('shows a clear message when the server is unreachable', async ({ page }) => {
    await page.route('**/api/agent', route => route.abort());
    await ask(page, 'hello');
    await expect(lastReply(page)).toContainText("Couldn't reach Tactico");
});

test('never runs HTML from the visitor or the AI', async ({ page }) => {
    await ask(page, 'inject');
    await expect(lastReply(page)).toContainText('<img src=x');
    await ask(page, '<img src=x onerror="window.hacked=true">');
    await expect(lastReply(page)).toContainText('Answer to: <img src=x');
    await expect(page.locator('#chat-output img')).toHaveCount(0);
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('shows the same spotlight figures as the data', async ({ page, request }) => {
    const { spotlight, playerCount, sources } = await (await request.get('/api/overview')).json();
    await expect(page.locator('#spotlight-name')).toHaveText(spotlight.name);
    await expect(page.locator('#spotlight-goals')).toHaveText(String(spotlight.stats.goals));
    await expect(page.locator('#player-count')).toHaveText(playerCount.toLocaleString('en-US'));
    await expect(page.locator('#data-sources li')).toHaveCount(sources.length);
    await expect(page.locator('#data-sources').getByAltText('StatsBomb')).toBeVisible();
});
